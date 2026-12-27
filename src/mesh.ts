import { clamp, smooth } from './sim.ts'
import type { View } from './optics.ts'

// Each strip carries cross-section, tangent and taper. The shader reconstructs
// the rounded front surface at pixel resolution, even inside one membrane.
export const GLASS = 0, FLESH = 1, THREAD = 2, BEAD = 3, VACUOLE = 4, DUST = 5,
  CHLOROPLAST = 6, BLOOM = 7, PIGMENT = 8, SHELL = 9, CYTOPLASM = 10
export type Knot = [number, number, number]
// The transverse coordinate is always -1 or +1. Its sign and the
// material number share a slot, leaving both optical distances intact.
export const FLOATS = 11

// Keep the original paint order in each optical plane. The vertices are
// shared, only the indices of strips visible in that plane travel to it.
const initialCapacity=65534 // WebGL 2 reserves 0xffff for primitive restart.
class Plane {
  indices:Uint16Array|Uint32Array=new Uint16Array(initialCapacity*3)
  count=0
  grow(capacity:number) {
    const length=capacity*3
    const next=this.indices.byteLength>=length*4 ?
      new Uint32Array(this.indices.buffer) : new Uint32Array(length)
    // Widen backwards so the two views can share the same storage.
    for(let j=this.count-1;j>=0;j--) next[j]=this.indices[j]
    this.indices=next
  }
  strip(first:number,end:number) {
    const i=this.indices
    let k=this.count
    for(let v=first;v<end-2;v+=2) {
      i[k]=v; i[k+1]=v+1; i[k+2]=v+2
      i[k+3]=v+2; i[k+4]=v+1; i[k+5]=v+3
      k+=6
    }
    this.count=k
  }
}

export class Mesh {
  private capacity=initialCapacity
  data = new Float32Array(this.capacity * FLOATS)
  colors = new Uint32Array(this.data.buffer)
  layers = [new Plane(),new Plane(),new Plane()]
  vertices = 0
  private cx = 0
  private cy = 0
  private cos = 1
  private sin = 0
  private unit = 1
  private textureX = 0
  private textureY = 0
  private textureUnit = 1
  private alpha = 1
  private depth = 0
  private focalDistance = 0
  private face = 1
  clearRange = 8
  gain = .013
  private soft = this.clearRange+1/this.gain
  private far = this.clearRange+2/this.gain
  private scale = 1
  private relief = 0
  private bounds?: {x:number,y:number,w:number,h:number}
  // Screen-space size of one local unit in pixels.
  px = 1
  // Fade subordinate structures before omitting them. A nearby contact
  // keeps its full geometry even at the smallest drawing resolution.
  get detail() { return this.resolve(.64) }
  resolve(scale:number) {
    return this.relief?smooth(scale*this.relief,2*scale*this.relief,this.px):1
  }
  // Optical sections are distances from the current focal plane in micrometres.
  defocus(distance: number) {
    return clamp((Math.abs(distance)-this.clearRange)*this.gain,0,2)
  }
  section(offset = 0) {
    this.depth=this.focalDistance + offset*this.unit
    this.face=offset<0 ? -1 : 1
    return this.defocus(this.depth)
  }
  reset(scale: number, zoom = 1, view?:View, relief=0) {
    this.gain = .013+.022*smooth(7,95,zoom)+.061*smooth(96,350,zoom)
    this.clearRange = 8-6.6*smooth(15,185,zoom)
    this.soft = this.clearRange+1/this.gain
    this.far = this.clearRange+2/this.gain
    // A dense cluster may only cross the lens once in several minutes.
    // Leave headroom before switching back; retain both GPU and CPU buffers.
    if(this.capacity>initialCapacity && this.vertices<initialCapacity*.75) {
      this.capacity=initialCapacity
      for(const layer of this.layers) layer.indices=new Uint16Array(layer.indices.buffer)
    }
    this.vertices = 0
    for(const layer of this.layers) layer.count=0
    this.scale = scale
    this.relief = relief
    // Below 3.12× the curved cap displaces objects according to their depth.
    // Beyond it, leave room for the widest out-of-focus filament in all passes.
    this.bounds=view && zoom>=3.12 ? {
      x:view.x,y:view.y+(view.axis-.5)*view.height/scale,
      w:(view.width*.5+12)/scale,h:(view.height*.5+12)/scale
    } : undefined
    this.transform(0, 0, 0, 1, 0)
  }
  inView(x:number,y:number,r:number) {
    const b=this.bounds
    return !b || (Math.abs(this.cx+(this.cos*x-this.sin*y)*this.unit-b.x)<=b.w+r*this.unit &&
      Math.abs(this.cy+(this.sin*x+this.cos*y)*this.unit-b.y)<=b.h+r*this.unit)
  }
  transform(x: number, y: number, a: number, size: number, focalDistance: number, alpha = 1) {
    this.cx = x; this.cy = y
    this.cos = a===0?1:Math.cos(a); this.sin = a===0?0:Math.sin(a)
    this.unit = size; this.alpha = alpha; this.focalDistance = focalDistance
    this.section()
    this.px = size * this.scale
  }
  // Keep the texture on a moving cell or dividing half even as its
  // centre travels through the specimen's local coordinate system.
  material(x = 0, unit = 1, y = 0) {
    this.textureX = x
    this.textureY = y
    this.textureUnit = unit
  }
  // A captured cell keeps its own texture coordinates and orientation while
  // being drawn between the back and front surfaces of the animal.
  inset(x:number, y:number, angle:number, size:number, alpha:number, draw:()=>void) {
    const ox=this.cx, oy=this.cy, c=this.cos, s=this.sin, u=this.unit, a=this.alpha
    this.cx+=u*(c*x-s*y); this.cy+=u*(s*x+c*y)
    this.cos=c*Math.cos(angle)-s*Math.sin(angle)
    this.sin=s*Math.cos(angle)+c*Math.sin(angle)
    this.alpha*=alpha
    this.unit*=size
    this.px=this.unit*this.scale
    draw()
    this.cx=ox; this.cy=oy; this.cos=c; this.sin=s
    this.unit=u; this.alpha=a; this.px=u*this.scale
  }
  // A strip adds six indices for every two new vertices, at most.
  private grow(n:number) {
    this.capacity=this.data.length/FLOATS
    if(this.capacity<this.vertices+n) {
      this.capacity=Math.max(this.vertices+n,this.capacity*2)
      const data=new Float32Array(this.capacity*FLOATS)
      data.set(this.data)
      this.data=data; this.colors=new Uint32Array(data.buffer)
    }
    for(const layer of this.layers) layer.grow(this.capacity)
  }
  // The shader blends adjacent planes across one unit of defocus.
  // Bound the whole surface, including its rise and float rounding.
  private strip(first:number,depth:number,extent=0) {
    const d=Math.abs(depth),near=d-extent-.001,far=d+extent+.001
    if(near<this.soft) this.layers[0].strip(first,this.vertices)
    if(far>this.clearRange && near<this.far) this.layers[1].strip(first,this.vertices)
    if(far>this.soft) this.layers[2].strip(first,this.vertices)
  }
  private tint(rgb: number, alpha: number) {
    return (rgb >> 16) | (rgb & 0xff00) | ((rgb & 255) << 16) | (Math.round(clamp(alpha * this.alpha) * 255) << 24)
  }
  ellipse(x: number, y: number, rx: number, ry: number, angle: number, rgb: number, alpha: number, mode = BEAD, rise = mode===VACUOLE ? Math.min(12,rx,ry)*.75 : 0) {
    if (rx <= 0 || ry <= 0 || alpha < .003 || !this.inView(x,y,rx+ry)) return
    // Specks smaller than one sensor sample otherwise sparkle as they cross it.
    if(mode===BEAD) {
      const radius=Math.max(rx,ry)*this.px
      if(radius<.28) alpha*=smooth(.15,.28,radius)
    }
    if(alpha*this.alpha<.5/255) return
    if(this.vertices+4>this.capacity) this.grow(4)
    // All four corners share a tangent, optical section and pigment.
    const ca=angle===0?1:Math.cos(angle),sa=angle===0?0:Math.sin(angle),tint=this.tint(rgb,alpha)
    const tx=ca*rx,ty=sa*rx,nx=-sa*ry,ny=ca*ry
    const dx=this.cos*ca-this.sin*sa,dy=this.sin*ca+this.cos*sa
    const d=this.data, colors=this.colors
    let k=this.vertices*FLOATS
    for(let i=0;i<4;i++,k+=FLOATS) {
      const u=i<2?-1:1,v=(i&1)?1:-1
      const a=x+u*tx+v*nx,b=y+u*ty+v*ny
      d[k]=this.cx+(this.cos*a-this.sin*b)*this.unit
      d[k+1]=this.cy+(this.sin*a+this.cos*b)*this.unit
      d[k+2]=this.textureX+a*this.textureUnit; d[k+3]=this.textureY+b*this.textureUnit
      d[k+4]=u; d[k+5]=v*(mode+1); d[k+6]=dx; d[k+7]=dy
      d[k+8]=rise*this.unit; d[k+9]=this.depth
      colors[k+10]=tint
    }
    this.vertices+=4
    this.strip(this.vertices-4,this.depth,Math.abs(rise)*this.unit)
  }
  dot(x: number, y: number, r: number, rgb: number, alpha: number, mode = BEAD) {
    this.ellipse(x,y,r,r,0,rgb,alpha,mode)
  }
  private pair(x: number, y: number, r: number, dx: number, dy: number, dr: number, mode: number, rgb: number, alpha: number, axial = false) {
    const half = Math.max(.68 / this.px, r)
    const c = this.tint(rgb,alpha * Math.min(1, r / half))
    // A transparent strip bows towards its side of the specimen. Its
    // nominal section stays at the mean height, even when refocusing.
    // Threads use the same slot for their physical half-width so that
    // even the coarsest section can conserve their projected coverage.
    const extent=mode===THREAD ? half : mode===GLASS || mode===SHELL ? this.face*Math.min(18,r*.44) : 0
    const length=axial?1:Math.sqrt(dx*dx+dy*dy) || .0001
    const tx=axial?1:dx/length,ty=axial?0:dy/length
    // Broad shells use parallel slices with an independent edge slope.
    // Both sides of a strip share a tangent, section and material.
    const u=axial?(dy-dr)/dx:-dr/length
    const a=x+ty*half,b=y-tx*half,p=x-ty*half,q=y+tx*half
    const k=this.vertices*FLOATS,j=k+FLOATS,d=this.data
    this.vertices+=2
    d[k]=this.cx+(this.cos*a-this.sin*b)*this.unit
    d[k+1]=this.cy+(this.sin*a+this.cos*b)*this.unit
    d[j]=this.cx+(this.cos*p-this.sin*q)*this.unit
    d[j+1]=this.cy+(this.sin*p+this.cos*q)*this.unit
    d[k+2]=this.textureX+a*this.textureUnit; d[k+3]=this.textureY+b*this.textureUnit
    d[j+2]=this.textureX+p*this.textureUnit; d[j+3]=this.textureY+q*this.textureUnit
    d[k+4]=u; d[k+5]=-(mode+1)
    d[j+4]=axial?(-dy-dr)/dx:u; d[j+5]=mode+1
    d[k+6]=d[j+6]=this.cos*tx-this.sin*ty
    d[k+7]=d[j+7]=this.sin*tx+this.cos*ty
    d[k+8]=d[j+8]=extent*this.unit; d[k+9]=d[j+9]=this.depth
    this.colors[k+10]=this.colors[j+10]=c
  }
  // Quadratic tapered filament. Used for cilia, flagella, setae and canaliculi.
  hair(x: number, y: number, bx: number, by: number, ex: number, ey: number,
    r: number, rgb: number, alpha: number, end = .13, n = 5, heights?:Knot) {
    if (r * this.px * alpha * this.alpha < .018) return
    // A quadratic stays inside its control triangle. Test all of it so a
    // moving tip can enter the frame before its root does.
    if (this.bounds && !this.inView(bx,by,r*Math.max(1,end)+Math.max(
      Math.abs(x-bx)+Math.abs(y-by),Math.abs(ex-bx)+Math.abs(ey-by)))) return
    if (this.px > 4) n = Math.min(n*3,Math.ceil(n*Math.sqrt(this.px/4)))
    // Maximum projected deviation from a chord is |P0-2P1+P2| / (4 n²).
    // Include the depth curve of a beating flagellum, even seen end on.
    const bend=Math.max(Math.abs(x-2*bx+ex),Math.abs(y-2*by+ey),
      heights?Math.abs(heights[0]-2*heights[1]+heights[2]):0)
    const tolerance=.36+.52*this.relief
    n=Math.min(n,Math.max(this.px<.5?1:2,Math.ceil(Math.sqrt(bend*this.px/tolerance))))
    if(this.vertices+2*(n+1)>this.capacity) this.grow(2*(n+1))
    const depth=this.depth,first=this.vertices
    for (let i=0; i<=n; i++) {
      const t = i/n, a = 1-t
      if(heights) this.depth=this.focalDistance+this.unit*(a*a*heights[0]+2*t*a*heights[1]+t*t*heights[2])
      this.pair(a*a*x+2*t*a*bx+t*t*ex, a*a*y+2*t*a*by+t*t*ey, r*(a+t*end),
        a*(bx-x)+t*(ex-bx),a*(by-y)+t*(ey-by),0,THREAD,rgb,alpha)
    }
    this.depth=depth
    if(heights) {
      const low=Math.min(heights[0],heights[1],heights[2]),high=Math.max(heights[0],heights[1],heights[2])
      this.strip(first,this.focalDistance+(low+high)*.5*this.unit,(high-low)*.5*this.unit)
    } else this.strip(first,depth)
  }
  // Negative Catmull-Rom weights total at most 1/8. A segment between
  // b and c stays in their range plus that fraction of the full span
  // of a..d. Include the radius as well as the centreline.
  private spanVisible(points:Knot[],i:number) {
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)]
    const reach=Math.abs(b[0]-c[0])+Math.abs(b[1]-c[1])
    const span=reach+Math.abs(b[0]-a[0])+Math.abs(b[1]-a[1])+Math.abs(d[0]-c[0])+Math.abs(d[1]-c[1])
    const radius=Math.max(.02,.68/this.px,1.125*Math.max(a[2],b[2],c[2],d[2]))
    return this.inView((b[0]+c[0])*.5,(b[1]+c[1])*.5,reach*.5+span*.125+radius)
  }
  // Catmull-Rom centreline interpolates both radius and position.
  loft(points: Knot[], rgb: number, alpha: number, mode = GLASS, detail = 4, axial = false) {
    if(alpha*this.alpha<.5/255) return
    const last = points.length-1
    let start=0,end=last
    if(this.bounds && this.px>1.5) {
      // Trim invisible ends of long membranes without moving their
      // control points or changing the tangent at the first visible knot.
      while(start<end && !this.spanVisible(points,start)) start++
      if(start===end) return
      while(end>start+1 && !this.spanVisible(points,end-1)) end--
    }
    if (this.px > 4) detail = Math.min(detail*3,Math.ceil(detail*Math.sqrt(this.px/4)))
    if(this.px<.64*this.relief) detail=Math.min(detail,this.px<.24*this.relief?1:2)
    else if (this.px < .65) {
      let bend=0, radius=0
      for(let i=1;i<last;i++) {
        const a=points[i-1],b=points[i],c=points[i+1]
        radius=Math.max(radius,b[2])
        bend=Math.max(bend,Math.abs(a[0]-2*b[0]+c[0]),Math.abs(a[1]-2*b[1]+c[1]),Math.abs(a[2]-2*b[2]+c[2]))
      }
      if(radius*this.px<6) detail=Math.min(detail,Math.max(1,Math.ceil(Math.sqrt(bend*this.px*1.5))))
    }
    const n = (end-start)*detail
    if(this.vertices+2*(n+1)>this.capacity) this.grow(2*(n+1))
    const first=this.vertices,extent=mode===GLASS || mode===SHELL ? 18*this.unit : 0
    if(detail===1) {
      for(let i=start;i<=end;i++) {
        const a=points[Math.max(0,i-1)],b=points[i],c=points[Math.min(last,i+1)]
        this.pair(b[0],b[1],Math.max(.02,b[2]),c[0]-a[0],c[1]-a[1],c[2]-a[2],mode,rgb,alpha,axial)
      }
      this.strip(first,this.depth,extent)
      return
    }
    for (let i=start*detail; i<=end*detail; i++) {
      const k = Math.min(last-1, Math.floor(i/detail)), t = i/detail-k
      const a = points[Math.max(0,k-1)], b = points[k], c = points[k+1], d = points[Math.min(last,k+2)]
      const t2 = t*t, t3 = t*t2
      const f0 = -.5*t3 + t2 - .5*t, f1 = 1.5*t3 - 2.5*t2 + 1
      const f2 = -1.5*t3 + 2*t2 + .5*t, f3 = .5*t3 - .5*t2
      const g0 = -1.5*t2 + 2*t - .5, g1 = 4.5*t2 - 5*t
      const g2 = -4.5*t2 + 4*t + .5, g3 = 1.5*t2 - t
      this.pair(
        f0*a[0]+f1*b[0]+f2*c[0]+f3*d[0], f0*a[1]+f1*b[1]+f2*c[1]+f3*d[1],
        Math.max(.02,f0*a[2]+f1*b[2]+f2*c[2]+f3*d[2]),
        g0*a[0]+g1*b[0]+g2*c[0]+g3*d[0], g0*a[1]+g1*b[1]+g2*c[1]+g3*d[1],
        g0*a[2]+g1*b[2]+g2*c[2]+g3*d[2],mode,rgb,alpha,axial)
    }
    this.strip(first,this.depth,extent)
  }
}
