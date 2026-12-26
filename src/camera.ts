import { clamp, interpolate, mealAge, mix, mouth, point, pose, RADIUS, smooth, type Animal, type XY } from './sim.ts'
import type {View} from './optics.ts'

export const MAX_ZOOM = 400
export function scaleAtOne(width: number,height: number) {
  return Math.max(width*.225,Math.min(width*.72,height*.49)) / (2*RADIUS)
}
export function toWorld(v: View, x: number, y: number) {
  return {x:v.x+(x-v.width*.5)/v.scale, y:v.y+(v.height*v.axis-y)/v.scale}
}
export function toScreen(v: View, x: number, y: number) {
  return {x:(x-v.x)*v.scale+v.width*.5, y:(v.y-y)*v.scale+v.height*v.axis}
}
export function fieldScale(v: View) {
  const ideal = (v.width<=720 ? 50:86) / v.scale
  const power = 10**Math.floor(Math.log10(ideal))
  const m = [1,2,5,10].reduce((best,n)=>Math.abs(Math.log(ideal/power/n))<Math.abs(Math.log(ideal/power/best))?n:best)
  const size = power*m
  return { width:size*v.scale, label:size>=1000? (size/1000)+' mm':size+' μm' }
}

export function framing(a: Animal, width: number, height: number) {
  const compact = height<=620 && width>520
  const portrait = width<=720 && !compact
  const freeWidth = width * (portrait?.80:.66)
  const freeHeight = Math.max(140, height - (compact?153:portrait?356:260))
  const dimensions = {
    rotifer:[465,247],volvox:[176,157],paramecium:[243,209],daphnia:[663,574],tardigrade:[420,267]
  }
  const [x,y]=dimensions[a.species]
  const span = a.daughter ? 1+1.03*(1-smooth(1.05,3.4,a.age)) : 1+.58*a.division
  return clamp(Math.min(freeWidth/x,freeHeight/y)/(span*a.size*scaleAtOne(width,height)), 3.68, MAX_ZOOM)
}

// Leave room above the central rotifer for the algal bed, and to the left
// for the water flea's swimming stroke. Portrait retains the central trio.
function pondFrame(width:number,height:number) {
  const span=Math.min(width/1640,height/988)
  const wide=smooth(.86,1.37,width/height)
  return {x:-44*wide,y:92*wide,zoom:clamp(span/scaleAtOne(width,height),6.7,10.5)}
}

function aim(a: Animal, alpha:number, offset: XY) {
  const p=pose(a,alpha)
  const x=a.species==='rotifer' ? (52+offset.x)*(1-.49*p.contraction) : offset.x
  const y=a.species==='tardigrade' ? offset.y-14 : offset.y
  const at=point(p,x*a.size,y*a.size)
  if(a.daughter) {
    const weight=.5*(1-smooth(1.05,3.4,a.age))
    const second=pose(a.daughter,alpha)
    at.x=mix(at.x,second.x,weight)
    at.y=mix(at.y,second.y,weight)
  }
  return at
}

// Keep the capture cone in view until contact. The same cell then becomes the
// centre of the optical field as the mastax and the gut take over.
function mealFrame(a:Animal, alpha:number, v:View) {
  const p=pose(a,alpha), s=a.size
  const wide=framing(a,v.width,v.height)
  const body=point(p,52*s*(1-.49*p.contraction),0)
  if(!a.prey) return {...body,zoom:wide}
  const cell=interpolate(a.prey.previous,a.prey,alpha)
  const lips=mouth(p,s)
  const u=mealAge(a,alpha)
  const bite=smooth(.02,.97,u), release=smooth(3,3.52,u)
  const dx=cell.x-lips.x, dy=cell.y-lips.y
  const x=lips.x+dx*.47-12*s*Math.cos(p.a)
  const y=lips.y+dy*.47-12*s*Math.sin(p.a)
  const compact=v.height<=620 && v.width>520
  const portrait=v.width<=720 && !compact
  const w=v.width*(portrait?.78:.7),h=Math.max(140,v.height-(compact?150:portrait?360:240))
  const width=mix((portrait?106:133)*s+Math.abs(dx),(portrait?82:106)*s,bite)
  const height=mix(122*s+Math.abs(dy),73*s,bite)
  const zoom=clamp(Math.min(w/width,h/height)/scaleAtOne(v.width,v.height),wide,MAX_ZOOM)
  return {x:mix(mix(x,cell.x,bite),body.x,release), y:mix(mix(y,cell.y,bite),body.y,release),
    z:p.z,zoom:mix(zoom,wide,Math.max(release,.46*smooth(.08,.93,p.contraction)))}
}

export class Camera {
  view: View = {x:0,y:0,zoom:1,scale:1,width:1,height:1,axis:.45,focus:0,light:1}
  follow: Animal | null = null
  feeding = false
  offset: XY = {x:0,y:0}
  focusOffset = 0
  target = {x:0,y:0,zoom:1}
  flight: {from:XY & {zoom:number,focus:number},time:number,duration:number,pullback:number,same:boolean} | null = null
  private autoFit = false
  private velocity = {x:0,y:0,zoom:0}
  private lastAlpha = 1
  private surfaceAxis = .459
  private fieldAxis = .459
  resize(width:number,height:number) {
    const v=this.view
    v.width=width;v.height=height
    const compact = height<=620 && width>520
    const portrait = width<=720 && !compact
    this.fieldAxis = portrait ? .443 : .459
    const radius=RADIUS*scaleAtOne(width,height)
    const reserved=compact?139:portrait?246:202
    this.surfaceAxis = clamp((height-reserved-.97*radius)/height,.324,this.fieldAxis)
    this.updateOptics()
    if(this.follow && this.autoFit) this.target.zoom=framing(this.follow,width,height)
  }
  private updateOptics() {
    const v=this.view
    v.axis=mix(this.surfaceAxis,this.fieldAxis,smooth(1,2.35,v.zoom))
    v.scale=scaleAtOne(v.width,v.height)*v.zoom
  }
  travel(to:'home'|'pond'|Animal, instant=false, feeding=false) {
    const v=this.view
    const same=to===this.follow
    this.follow=typeof to==='object'?to:null
    this.feeding=feeding && this.follow?.species==='rotifer'
    this.velocity={x:0,y:0,zoom:0}
    this.autoFit=!!this.follow
    if(!same) this.focusOffset=0
    this.offset={x:0,y:0}
    const end=this.follow
      ? this.feeding ? mealFrame(this.follow,this.lastAlpha,v) :
        {...aim(this.follow,this.lastAlpha,this.offset),zoom:framing(this.follow,v.width,v.height)}
      : to==='pond' ? pondFrame(v.width,v.height) : {x:0,y:0,zoom:1}
    const {x,y,zoom}=end
    this.target={x,y,zoom}
    const travel=Math.hypot(v.x-end.x,v.y-end.y)
    const pullback=Math.max(0,Math.log(Math.min(v.zoom,zoom)*travel*scaleAtOne(v.width,v.height)/v.width*1.25))
    const duration = .62+.37*Math.abs(Math.log(v.zoom/zoom))+.38*pullback
    this.flight={from:{...v},time:0,duration:instant?.001:Math.min(2.12,duration),pullback,same}
  }
  detach() {
    this.follow=null
    this.feeding=false
    this.autoFit=false
    this.flight=null
    this.offset={x:0,y:0}
    this.focusOffset=this.view.focus
    this.target={x:this.view.x,y:this.view.y,zoom:this.view.zoom}
  }
  // Manual zoom takes over from the current visual centre, including any lag.
  private stopFeeding() {
    if(!this.feeding || !this.follow) return
    this.feeding=false
    const at=aim(this.follow,this.lastAlpha,this.offset)
    this.target={x:at.x,y:at.y,zoom:this.view.zoom}
    this.shift(this.view.x-at.x,this.view.y-at.y)
  }
  private bound() {
    const t=this.target
    const limit=(RADIUS-64)*smooth(1,3.7,t.zoom)
    const d=Math.hypot(t.x,t.y)
    if(d>limit) { t.x*=limit/d; t.y*=limit/d }
  }
  // Offsets in body coordinates rotate with a moving specimen. A water flea's
  // eye can remain in frame even when the field is smaller than its carapace.
  private shift(dx:number,dy:number) {
    this.target.x+=dx; this.target.y+=dy
    const a=this.follow
    if(a) {
      const p=pose(a,this.lastAlpha)
      const stretch=a.species==='rotifer' ? 1-.49*p.contraction : 1
      this.offset.x+=(dx*Math.cos(p.a)+dy*Math.sin(p.a))/(a.size*stretch)
      this.offset.y+=(dy*Math.cos(p.a)-dx*Math.sin(p.a))/a.size
    }
    this.bound()
  }
  zoomTo(next:number, x?:number,y?:number) {
    const v=this.view
    next=clamp(next,1,MAX_ZOOM)
    if (this.flight || (next<3.45 && this.follow)) this.detach()
    this.stopFeeding()
    this.autoFit=false
    const before=this.target.zoom
    this.target.zoom=next
    const k=(1/before-1/next)/scaleAtOne(v.width,v.height)
    this.shift(x===undefined ? 0 : (x-v.width*.5)*k, y===undefined ? 0 : (v.height*v.axis-y)*k)
  }
  pan(px:number,py:number,keepTracking=false) {
    if(this.flight || (this.follow && !keepTracking)) this.detach()
    this.stopFeeding()
    const x=this.target.x, y=this.target.y
    this.shift(-px/this.view.scale,py/this.view.scale)
    this.view.x+=this.target.x-x
    this.view.y+=this.target.y-y
  }
  // A critically damped response rounds the start of a new capture and a
  // sudden release without overshooting the retracting head.
  private ease(key:'x'|'y'|'zoom',rate:number,dt:number) {
    const d=this.view[key]-this.target[key]
    const slope=this.velocity[key]+rate*d
    const decay=Math.exp(-dt*rate)
    this.velocity[key]=(this.velocity[key]-rate*slope*dt)*decay
    this.view[key]=this.target[key]+(d+slope*dt)*decay
  }
  update(dt:number,alpha:number,hold=false) {
    const v=this.view,a=this.follow,t=this.target
    let focus=this.focusOffset
    this.lastAlpha=alpha
    if(a) {
      if (this.autoFit && a.species==='paramecium') t.zoom=framing(a,v.width,v.height)
      const x=t.x, y=t.y
      const close=this.feeding ? mealFrame(a,alpha,v) : null
      const p=close || aim(a,alpha,this.offset)
      if(close) t.zoom=close.zoom
      t.x=p.x; t.y=p.y
      focus+=p.z
      this.bound()
      if(!this.flight && !close) { v.x+=t.x-x; v.y+=t.y-y }
    }
    const f=this.flight
    if(f) {
      f.time+=dt
      const q=smooth(0,1,f.time/f.duration)
      const s=Math.sin(q*Math.PI)
      const xy=f.from.zoom>t.zoom ? q*q : 1-(1-q)**2
      v.x=mix(f.from.x,t.x,xy); v.y=mix(f.from.y,t.y,xy)
      v.zoom=Math.max(1,Math.exp(mix(Math.log(f.from.zoom),Math.log(t.zoom),q)-f.pullback*s*s))
      v.focus=mix(f.from.focus,focus,q)
      if(q===1) this.flight=null
    } else if(this.feeding) {
      if(!hold) {
        const rate=a?.alarm && a.swallowed ? 23 : 14
        this.ease('x',rate,dt)
        this.ease('y',rate,dt)
        this.ease('zoom',a?.alarm ? 21 : 10,dt)
      }
      v.focus=mix(v.focus,focus,1-Math.exp(-dt*16))
    } else {
      const k=1-Math.exp(-dt*16)
      const lerp=(x:number,y:number) => Math.abs(x-y)<.00012 ? y : mix(x,y,k)
      // Interpolate travel in inverse magnification to hold the cursor fixed.
      const before=v.zoom
      v.zoom=Math.exp(lerp(Math.log(before),Math.log(t.zoom)))
      if(Math.abs(before-t.zoom)>.0000001) {
        const travel=(1/before-1/v.zoom)/(1/before-1/t.zoom)
        v.x=mix(v.x,t.x,travel); v.y=mix(v.y,t.y,travel)
      } else {
        v.x=lerp(v.x,t.x); v.y=lerp(v.y,t.y)
      }
      v.focus=lerp(v.focus,focus)
    }
    this.updateOptics()
  }
}
