import { clamp, smooth } from './sim.ts'
import type { View } from './optics.ts'

// Each strip carries cross-section, tangent and taper. The shader reconstructs
// the rounded front surface at pixel resolution, even inside one membrane.
export const GLASS = 0, FLESH = 1, THREAD = 2, BEAD = 3, VACUOLE = 4, DUST = 5,
  CHLOROPLAST = 6, BLOOM = 7, PIGMENT = 8, SHELL = 9, CYTOPLASM = 10
export type Knot = [number, number, number]
export const FLOATS = 12
export class Mesh {
  private capacity=65536
  data = new Float32Array(this.capacity * FLOATS)
  colors = new Uint32Array(this.data.buffer)
  indices = new Uint32Array(this.capacity * 3)
  vertices = 0
  count = 0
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
  private scale = 1
  private relief = 0
  private bounds?: {x:number,y:number,w:number,h:number}
  // Screen-space size of one local unit in pixels.
  px = 1
  // Fade subordinate structures before omitting them. A nearby contact
  // keeps its full geometry even at the smallest drawing resolution.
  get detail() { return this.resolve(.48) }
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
    this.vertices = this.count = 0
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
    this.cos = Math.cos(a); this.sin = Math.sin(a)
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
    while(this.capacity<this.vertices+n) this.capacity*=2
    const data=new Float32Array(this.capacity*FLOATS),indices=new Uint32Array(this.capacity*3)
    data.set(this.data); indices.set(this.indices)
    this.data=data; this.colors=new Uint32Array(data.buffer); this.indices=indices
  }
  private vertex(x: number, y: number, u: number, v: number, dx: number, dy: number, mode: number, rgba: number, extent=0) {
    const k = this.vertices++ * FLOATS, d = this.data
    d[k] = this.cx + (this.cos * x - this.sin * y) * this.unit
    d[k+1] = this.cy + (this.sin * x + this.cos * y) * this.unit
    d[k+2] = this.textureX+x*this.textureUnit; d[k+3] = this.textureY+y*this.textureUnit
    d[k+4] = u; d[k+5] = v
    d[k+6] = this.cos * dx - this.sin * dy
    d[k+7] = this.sin * dx + this.cos * dy
    d[k+8] = mode; d[k+9] = this.depth; d[k+10] = extent*this.unit
    this.colors[k+11] = rgba
  }
  private quad() {
    const v = this.vertices - 4, k = this.count, i = this.indices
    i[k] = v; i[k+1] = v+1; i[k+2] = v+2
    i[k+3] = v+2; i[k+4] = v+1; i[k+5] = v+3
    this.count += 6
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
    const ca=Math.cos(angle),sa=Math.sin(angle),tint=this.tint(rgb,alpha)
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
      d[k+4]=u; d[k+5]=v; d[k+6]=dx; d[k+7]=dy
      d[k+8]=mode; d[k+9]=this.depth; d[k+10]=rise*this.unit
      colors[k+11]=tint
    }
    this.vertices+=4
    this.quad()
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
    if (axial) {
      // Broad shells use parallel slices. Tilting them into a tight bend
      // folds the inner rim over itself. Each edge still has its own slope.
      this.vertex(x,y-half,(dy-dr)/dx,-1,1,0,mode,c,extent)
      this.vertex(x,y+half,(-dy-dr)/dx,1,1,0,mode,c,extent)
      return
    }
    const l = Math.sqrt(dx*dx+dy*dy) || .0001
    const tx = dx / l, ty = dy / l, s = -dr / l
    this.vertex(x+ty*half,y-tx*half,s,-1,tx,ty,mode,c,extent)
    this.vertex(x-ty*half,y+tx*half,s,1,tx,ty,mode,c,extent)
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
    const depth=this.depth
    for (let i=0; i<=n; i++) {
      const t = i/n, a = 1-t
      if(heights) this.depth=this.focalDistance+this.unit*(a*a*heights[0]+2*t*a*heights[1]+t*t*heights[2])
      this.pair(a*a*x+2*t*a*bx+t*t*ex, a*a*y+2*t*a*by+t*t*ey, r*(a+t*end),
        a*(bx-x)+t*(ex-bx),a*(by-y)+t*(ey-by),0,THREAD,rgb,alpha)
      if (i) this.quad()
    }
    this.depth=depth
  }
  // Catmull-Rom centreline interpolates both radius and position.
  loft(points: Knot[], rgb: number, alpha: number, mode = GLASS, detail = 4, axial = false) {
    const last = points.length-1
    if(this.bounds && this.px>1.5 && !this.inView(points[0][0],points[0][1],points[0][2])) {
      // At high power whole organs can lie outside the frame. In each
      // axis the two negative Catmull-Rom weights total at most 1/8 in
      // magnitude, so include that overshoot and the widest swept radius.
      let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,r=0
      for(const q of points) {
        const x=this.cos*q[0]-this.sin*q[1],y=this.sin*q[0]+this.cos*q[1]
        left=Math.min(left,x);right=Math.max(right,x)
        bottom=Math.min(bottom,y);top=Math.max(top,y)
        r=Math.max(r,q[2])
      }
      const b=this.bounds,margin=Math.max(.68/this.px,r*1.125)
      if(Math.abs(this.cx-b.x+(left+right)*.5*this.unit)>b.w+((right-left)*.625+margin)*this.unit ||
        Math.abs(this.cy-b.y+(bottom+top)*.5*this.unit)>b.h+((top-bottom)*.625+margin)*this.unit) return
    }
    if (this.px > 4) detail = Math.min(detail*3,Math.ceil(detail*Math.sqrt(this.px/4)))
    if(this.px<.48*this.relief) detail=Math.min(detail,this.px<.16*this.relief?1:2)
    else if (this.px < .65) {
      let bend=0, radius=0
      for(let i=1;i<last;i++) {
        const a=points[i-1],b=points[i],c=points[i+1]
        radius=Math.max(radius,b[2])
        bend=Math.max(bend,Math.abs(a[0]-2*b[0]+c[0]),Math.abs(a[1]-2*b[1]+c[1]),Math.abs(a[2]-2*b[2]+c[2]))
      }
      if(radius*this.px<6) detail=Math.min(detail,Math.max(1,Math.ceil(Math.sqrt(bend*this.px*1.5))))
    }
    const n = last * detail
    if(this.vertices+2*(n+1)>this.capacity) this.grow(2*(n+1))
    if(detail===1) {
      for(let i=0;i<=last;i++) {
        const a=points[Math.max(0,i-1)],b=points[i],c=points[Math.min(last,i+1)]
        this.pair(b[0],b[1],Math.max(.02,b[2]),c[0]-a[0],c[1]-a[1],c[2]-a[2],mode,rgb,alpha,axial)
        if(i) this.quad()
      }
      return
    }
    for (let i=0; i<=n; i++) {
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
      if (i) this.quad()
    }
  }
}
