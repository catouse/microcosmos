import { clamp, smooth } from './sim.ts'

// Each strip carries cross-section, tangent and taper. The shader reconstructs
// the rounded front surface at pixel resolution, even inside one membrane.
export const GLASS = 0, FLESH = 1, THREAD = 2, BEAD = 3, VACUOLE = 4, DUST = 5,
  CHLOROPLAST = 6, BLOOM = 7, PIGMENT = 8, SHELL = 9, CYTOPLASM = 10
export type Knot = [number, number, number]
export const FLOATS = 12
export class Mesh {
  data = new Float32Array(65536 * FLOATS)
  colors = new Uint32Array(this.data.buffer)
  indices = new Uint32Array(65536 * 3)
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
  // Screen-space size of one local unit in pixels.
  px = 1
  // Optical sections are distances from the current focal plane in micrometres.
  defocus(distance: number) {
    return clamp((Math.abs(distance)-this.clearRange)*this.gain,0,2)
  }
  section(offset = 0) {
    this.depth=this.focalDistance + offset*this.unit
    this.face=offset<0 ? -1 : 1
    return this.defocus(this.depth)
  }
  reset(scale: number, zoom = 1) {
    this.gain = .013+.022*smooth(7,95,zoom)+.061*smooth(96,350,zoom)
    this.clearRange = 8-6.6*smooth(15,185,zoom)
    this.vertices = this.count = 0
    this.scale = scale
    this.transform(0, 0, 0, 1, 0)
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
  private reserve(n: number, m: number) {
    if ((this.vertices+n)*FLOATS > this.data.length) {
      const grow = new Float32Array(this.data.length * 2)
      grow.set(this.data)
      this.data = grow
      this.colors = new Uint32Array(grow.buffer)
    }
    if (this.count + m > this.indices.length) {
      const grow = new Uint32Array(this.indices.length * 2)
      grow.set(this.indices)
      this.indices = grow
    }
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
    if (rx <= 0 || ry <= 0 || alpha < .003) return
    this.reserve(4,6)
    const ca = Math.cos(angle), sa = Math.sin(angle)
    const tx = ca * rx, ty = sa * rx, nx = -sa * ry, ny = ca * ry
    const c = this.tint(rgb,alpha)
    this.vertex(x-tx-nx,y-ty-ny,-1,-1,ca,sa,mode,c,rise)
    this.vertex(x-tx+nx,y-ty+ny,-1, 1,ca,sa,mode,c,rise)
    this.vertex(x+tx-nx,y+ty-ny, 1,-1,ca,sa,mode,c,rise)
    this.vertex(x+tx+nx,y+ty+ny, 1, 1,ca,sa,mode,c,rise)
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
    if (r * this.px * alpha < .018) return
    if (this.px > 4) n = Math.min(n*3,Math.ceil(n*Math.sqrt(this.px/4)))
    this.reserve(2*(n+1),n*6)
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
    if (this.px > 4) detail = Math.min(detail*3,Math.ceil(detail*Math.sqrt(this.px/4)))
    const last = points.length-1, n = last * detail
    this.reserve((n+1)*2,n*6)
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
