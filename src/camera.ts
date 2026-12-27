import { clamp, clawTarget, daughterColony, daphniaGut, FILTER_REST, FILTER_RETRY, INGEST, STRAIN, TRANSIT,
  STEP, interpolate, mealAge, mix, mouth, point, pose, RADIUS, smooth, type Animal, type XY } from './sim.ts'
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
export function fieldScale(v: View, factor=1) {
  const ideal = (v.width<=720 ? 50:86) / v.scale
  const power = 10**Math.floor(Math.log10(ideal))
  const m = [1,2,5,10].reduce((best,n)=>Math.abs(Math.log(ideal/power/n))<Math.abs(Math.log(ideal/power/best))?n:best)
  // The annotated bar can change length. Its reading must change with it.
  const size = factor===1?power*m:Number((power*m*factor).toPrecision(6))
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
    at.x+=(second.x-p.x)*weight
    at.y+=(second.y-p.y)*weight
    at.z=mix(p.z,second.z,weight)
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

function magnification(v:View,width:number,height:number) {
  const landscape=v.height<=620 && v.width>520, narrow=v.width<=720 && !landscape
  const w=v.width*(narrow?.76:.69)
  const h=Math.max(130,v.height-(landscape?157:narrow?354:242))
  return clamp(Math.min(w/width,h/height)/scaleAtOne(v.width,v.height),3.68,MAX_ZOOM)
}

function divisionFrame(a:Animal,alpha:number,v:View) {
  const p=pose(a,alpha), s=a.size
  const wide=framing(a,v.width,v.height)
  // Allow for the two rows of playback controls. As the lobes separate,
  // centre them between the timeline and the specimen strip.
  const compact=v.height<=620 && v.width>520, portrait=v.width<=720 && !compact
  const top=compact?87:portrait?(v.width<=365?154:162):
    v.width<=930?177:85+Math.max(27,v.height*.041)
  const bottom=compact?80:portrait?187+clamp(v.width*.109,36,52):
    Math.max(30,v.height*.046)+clamp(v.height*.066,48,66)+36
  const room=Math.max(120,v.height-top-bottom)
  const shift=top+room*.5-v.height*(portrait?.443:.459)
  const unit=scaleAtOne(v.width,v.height)
  const fit=(w:number,h:number,pair=1)=>{
    const zoom=magnification(v,w,h)
    return mix(zoom,clamp((room-16)*.91/(h*unit),3.68,zoom),pair)
  }
  if(a.daughter) {
    const q=pose(a.daughter,alpha)
    const release=smooth(1.75,3.38,a.age)
    const weight=.5*(1-release)
    const w=Math.abs(q.x-p.x)+s*(102+99*Math.abs(Math.cos(p.a)))
    const h=Math.abs(q.y-p.y)+s*(102+99*Math.abs(Math.sin(p.a)))
    const zoom=mix(fit(w,h),wide,release)
    return {x:mix(p.x,q.x,weight),y:mix(p.y,q.y,weight)+shift*(1-release)/(zoom*unit),z:mix(p.z,q.z,weight),zoom}
  }
  if(a.fissions && !a.division) return {...p,zoom:wide}
  // Follow the separating nuclei and the furrow. Ease back before scission
  // so both cells are visible at the instant two IDs begin swimming.
  const d=a.division
  const l=24+104*smooth(.18,.68,d)+115*smooth(.69,.98,d)
  const pad=65+14*smooth(.41,.75,d)
  const w=(l*Math.abs(Math.cos(p.a))+pad)*s, h=(l*Math.abs(Math.sin(p.a))+pad)*s
  const center=point(p,-8*s*(1-smooth(0,.36,d)),4*s*(1-d))
  const pair=smooth(.5,.87,d)
  const zoom=mix(wide,fit(w,h,pair),smooth(30.38,32.4,a.age))
  return {...center,y:center.y+shift*pair/(zoom*unit),zoom}
}

function filterFrame(a:Animal,alpha:number,v:View) {
  const p=pose(a,alpha),s=a.size
  // Include the upstream water between meals, before a new cell appears.
  const chamber=point(p,-12*s,-91*s)
  const resting=magnification(v,297*s,283*s)
  if(!a.prey && a.rest<=FILTER_RETRY) return {...chamber,zoom:resting}
  // Let the cell break down before pulling out to the next intake.
  const end=daphniaGut(TRANSIT)
  const cell=a.prey?interpolate(a.prey.previous,a.prey,alpha):point(p,end.x*s,end.y*s)
  const u=a.prey?Math.max(0,a.filtering-(1-alpha)*STEP):INGEST
  const age=a.prey?mealAge(a,alpha):TRANSIT+FILTER_REST-a.rest
  const approach=smooth(.13,STRAIN+.07,u)
  const bite=smooth(STRAIN+.35,INGEST,u)
  const finish=smooth(TRANSIT-.12,TRANSIT+FILTER_REST-FILTER_RETRY,age)
  const start=smooth(0,.9,u)
  const weight=(.41*start+.49*approach+.1*bite)*(1-finish)
  const w=(297-81*start-70*approach-49*bite)*s
  const h=(283-98*start-84*approach-25*bite)*s
  return {x:mix(chamber.x,cell.x,weight),y:mix(chamber.y,cell.y,weight),
    z:mix(p.z,cell.z,.65),zoom:mix(magnification(v,w,h),resting,finish)}
}

function clawFrame(a:Animal,alpha:number,v:View) {
  const p=pose(a,alpha),s=a.size
  const claw=clawTarget(a,p,3,true,Math.max(0,a.age-(1-alpha)*STEP))
  // Keep a patch of the substrate in frame. The claw lifts off it rather
  // than dragging the camera up and down on every stride.
  const lift=smooth(.29,.68,claw.phase)*(1-smooth(.87,1,claw.phase))
  const cycle=p.phase-3*1.47
  const tight=.5+.5*Math.cos(cycle*.5+.16)
  // Widen once every four strides to show how the other feet bear the load.
  const whole=(1-tight)**2*(.5+.5*Math.sin(.25*cycle))
  const at=point(p,(claw.x-27+20*tight-63*whole)*s,(claw.y-.73*claw.lift+25-13*tight+19*whole)*s)
  const w=(213-104*tight-9*lift+168*whole)*s, h=(142-76*tight-7*lift+102*whole)*s
  return {...at,z:p.z+5*s,zoom:magnification(v,w,h)}
}

type Framing = XY & {z:number,zoom:number}
function closeFrame(a:Animal,alpha:number,v:View):Framing {
  switch(a.species) {
    case 'rotifer':return mealFrame(a,alpha,v)
    case 'paramecium':return divisionFrame(a,alpha,v)
    case 'daphnia':return filterFrame(a,alpha,v)
    case 'tardigrade':return clawFrame(a,alpha,v)
    case 'volvox':{
      const p=pose(a,alpha),s=a.size
      const bud=daughterColony(p.phase,5)
      const at=point(p,bud.x*s,bud.y*s)
      // Focus just inside the near wall, keeping both the rim and the
      // internal cells legible as the colony crosses the equator.
      return {...at,z:p.z+(bud.z+.53*bud.r)*s,zoom:magnification(v,49*s,36*s)}
    }
  }
}

function track(a:Animal,v:View) {
  return {previous:closeFrame(a,0,v),current:closeFrame(a,1,v),
    velocity:{x:0,y:0,zoom:0},age:a.age,width:v.width,height:v.height}
}

export class Camera {
  view: View = {x:0,y:0,zoom:1,scale:1,width:1,height:1,axis:.45,focus:0,light:1}
  follow: Animal | null = null
  path: ReturnType<typeof track> | null = null
  get closeup() { return !!this.path && this.autoFit }
  get inspecting() { return !!this.path && !this.autoFit }
  get inspection() { return this.inspecting ? {...this.offset,zoom:this.target.zoom} : undefined }
  offset: XY = {x:0,y:0}
  focusOffset = 0
  focusGoal = 0
  target = {x:0,y:0,zoom:1}
  flight: {from:XY & {zoom:number,focus:number},time:number,duration:number,pullback:number,same:boolean} | null = null
  private autoFit = true
  private lastAlpha = 1
  private anchored = false
  private surfaceAxis = .459
  private fieldAxis = .459
  resize(width:number,height:number) {
    const v=this.view
    const resized=v.width!==width || v.height!==height
    v.width=width;v.height=height
    const compact = height<=620 && width>520
    const portrait = width<=720 && !compact
    this.fieldAxis = portrait ? .443 : .459
    const radius=RADIUS*scaleAtOne(width,height)
    const reserved=compact?139:portrait?246:202
    this.surfaceAxis = clamp((height-reserved-.97*radius)/height,.324,this.fieldAxis)
    if(this.follow && this.autoFit && resized) {
      if(this.closeup) {
        this.trackStep()
        if(!this.flight) v.zoom=this.target.zoom=this.framing(this.lastAlpha).zoom
      } else this.target.zoom=framing(this.follow,width,height)
    }
    this.updateOptics()
  }
  private axisAt(zoom:number) {
    return mix(this.surfaceAxis,this.fieldAxis,smooth(1,2.35,zoom))
  }
  // Vertical distance from the field axis, in specimen coordinates. On a
  // short screen the drop starts higher to leave room for the controls.
  private axisOffset(zoom:number) {
    const {width,height}=this.view
    return (this.axisAt(zoom)-this.fieldAxis)*height/(scaleAtOne(width,height)*zoom)
  }
  private updateOptics() {
    const v=this.view
    v.axis=this.axisAt(v.zoom)
    v.scale=scaleAtOne(v.width,v.height)*v.zoom
  }
  travel(to:'home'|'pond'|Animal, instant=false, closeup=false) {
    const v=this.view
    const same=to===this.follow
    this.follow=typeof to==='object'?to:null
    this.path=closeup && this.follow ? track(this.follow,v) : null
    this.autoFit=!!this.follow
    if(!same) this.focusOffset=0
    this.offset={x:0,y:0}
    const end=this.follow
      ? this.closeup ? this.framing(this.lastAlpha) :
        {...aim(this.follow,this.lastAlpha,this.offset),zoom:framing(this.follow,v.width,v.height)}
      : to==='pond' ? pondFrame(v.width,v.height) : {x:0,y:0,zoom:1}
    const {x,y,zoom}=end
    this.target={x,y,zoom}
    this.flyFrom(v,instant,same)
  }
  flyFrom(v:View, instant=false, same=false) {
    const {x,y,zoom}=this.target
    const travel=Math.hypot(v.x-x,v.y-y)
    const pullback=Math.max(0,Math.log(Math.min(v.zoom,zoom)*travel*scaleAtOne(v.width,v.height)/v.width*1.25))
    const span=Math.abs(Math.log(v.zoom/zoom))
    // Give the focus pull through the cap time to resolve, in either direction.
    const surface=(1-smooth(1,2.8,Math.min(v.zoom,zoom)))*smooth(.18,1.7,span)
    const duration=.62+.37*span+.38*pullback+.76*surface
    this.flight={from:{...v},time:0,duration:instant?.001:Math.min(this.closeup?1.55:2.12+.3*surface,duration),pullback,same}
  }
  detach() {
    this.follow=null
    this.path=null
    this.autoFit=false
    this.flight=null
    this.offset={x:0,y:0}
    this.focusOffset=this.view.focus
    this.target={x:this.view.x,y:this.view.y,zoom:this.view.zoom}
  }
  // Keep tracking on the simulation clock while the observer moves the lens.
  // The manual offset is local to this view, never part of a rewind point.
  private inspect() {
    if(!this.closeup || !this.follow) return
    this.flight=null
    this.autoFit=false
    const {x,y,zoom}=this.view
    this.target={x,y,zoom}
  }
  // A shared or exported frame needs the settled crop on its first draw.
  // Offsets are relative to the specimen, not to the sender's screen.
  applyInspection({x,y,zoom}:XY & {zoom:number},alpha:number) {
    this.autoFit=false
    this.flight=null
    this.offset={x,y}
    const v=this.view
    this.target={x:v.x,y:v.y,zoom}
    v.zoom=zoom
    this.update(0,alpha)
  }
  resumeCloseup(instant=false) {
    if(!this.inspecting) return
    this.autoFit=true
    this.offset={x:0,y:0}
    this.target=this.framing(this.lastAlpha)
    this.flyFrom(this.view,instant,true)
  }
  private bound() {
    const t=this.target
    // An off-axis point moves with inverse scale as the rim leaves the view.
    const limit=(RADIUS-64)*Math.min(1,1.46*(1-1/t.zoom))
    const d=Math.hypot(t.x,t.y)
    if(d>limit) { t.x*=limit/d; t.y*=limit/d }
  }
  // Offsets in body coordinates rotate with a moving specimen. A water flea's
  // eye can remain in frame even when the field is smaller than its carapace.
  private shift(dx:number,dy:number) {
    this.target.x+=dx; this.target.y+=dy
    this.bound()
    const a=this.follow
    if(a) {
      const p=pose(a,this.lastAlpha)
      // Store the reachable point. A drag against the rim must not build
      // up an invisible offset that reappears on zoom or in a shared clip.
      const origin=aim(a,this.lastAlpha,{x:0,y:0})
      const x=this.target.x-origin.x, y=this.target.y-origin.y
      const stretch=a.species==='rotifer' ? 1-.49*p.contraction : 1
      this.offset.x=(x*Math.cos(p.a)+y*Math.sin(p.a))/(a.size*stretch)
      this.offset.y=(y*Math.cos(p.a)-x*Math.sin(p.a))/a.size
    }
  }
  private manualZoom(next:number) {
    if(!this.path && (this.flight || (next<3.45 && this.follow))) this.detach()
    this.inspect()
    this.autoFit=false
  }
  // A pinch moves and scales one optical section in the same frame. Start
  // from the visible lens, even in the middle of a dive or a wheel zoom.
  pinch(from:XY,to:XY,factor:number) {
    const v=this.view, next=clamp(v.zoom*factor,1,MAX_ZOOM)
    this.manualZoom(next)
    this.anchored=false
    this.target={x:v.x,y:v.y,zoom:next}
    const at=toWorld(v,from.x,from.y)
    const outside=v.zoom<1.74 && Math.hypot(at.x,at.y)>RADIUS*.89
    v.zoom=next
    this.updateOptics()
    const under=toWorld(v,to.x,to.y)
    if(outside) this.shift((from.x-to.x)/v.scale,(to.y-from.y)/v.scale)
    else this.shift(at.x-under.x,at.y-under.y)
    v.x=this.target.x; v.y=this.target.y
  }
  zoomTo(next:number, x?:number,y?:number,instant=false) {
    const v=this.view
    next=clamp(next,1,MAX_ZOOM)
    this.manualZoom(next)
    const before=this.target.zoom
    this.target.zoom=next
    const k=(1/before-1/next)/scaleAtOne(v.width,v.height)
    this.anchored=y!==undefined
    this.shift(x===undefined ? 0 : (x-v.width*.5)*k, y===undefined ? 0 :
      (v.height*this.fieldAxis-y)*k+this.axisOffset(before)-this.axisOffset(next))
    if(instant) {
      Object.assign(v,this.target)
      this.updateOptics()
    }
  }
  pan(px:number,py:number,keepTracking=false) {
    if(!this.path && (this.flight || (this.follow && !keepTracking))) this.detach()
    this.inspect()
    const x=this.target.x, y=this.target.y
    this.shift(-px/this.view.scale,py/this.view.scale)
    this.view.x+=this.target.x-x
    this.view.y+=this.target.y-y
  }
  // Advance the damped tracking path on the same clock as the subject.
  // Rendering extra frames in slow motion must not change the camera lag.
  trackStep() {
    const a=this.follow, path=this.path, v=this.view
    if(!path || !a) return
    if(path.width!==v.width || path.height!==v.height) {
      // The point being followed is in specimen coordinates. Reproject only
      // the magnification, retaining the lag of the lens through a rotation.
      const old={...v,width:path.width,height:path.height}
      const ratio=closeFrame(a,1,v).zoom/closeFrame(a,1,old).zoom
      path.previous.zoom=clamp(path.previous.zoom*ratio,3.68,MAX_ZOOM)
      path.current.zoom=clamp(path.current.zoom*ratio,3.68,MAX_ZOOM)
      path.velocity.zoom*=ratio
      path.width=v.width; path.height=v.height
    }
    if(path.age===a.age) return
    const p=path.previous=path.current
    const target=closeFrame(a,1,v)
    const ease=(key:'x'|'y'|'zoom',rate:number)=>{
      const d=p[key]-target[key]
      const slope=path.velocity[key]+rate*d
      const decay=Math.exp(-STEP*rate)
      path.velocity[key]=(path.velocity[key]-rate*slope*STEP)*decay
      return target[key]+(d+slope*STEP)*decay
    }
    const rate=a.species==='rotifer' ? (a.alarm && a.swallowed ? 23:14) :
      a.species==='daphnia' && !a.prey ? 11 : a.alarm ? 34:22
    path.current={x:ease('x',rate),y:ease('y',rate),
      zoom:ease('zoom',a.species==='daphnia'?8:a.alarm?21:a.species==='paramecium'?16:10),
      z:mix(p.z,target.z,1-Math.exp(-STEP*16))}
    path.age=a.age
  }
  private framing(alpha:number) {
    const {previous:p,current:q}=this.path!
    return {...interpolate(p,q,alpha),zoom:mix(p.zoom,q.zoom,alpha)}
  }
  update(dt:number,alpha:number,hold=false) {
    const v=this.view,a=this.follow,t=this.target
    let focus=this.focusOffset
    this.lastAlpha=alpha
    if(a) {
      if (this.autoFit && a.species==='paramecium') t.zoom=framing(a,v.width,v.height)
      const x=t.x, y=t.y
      if(this.path) this.trackStep()
      const shot=this.path ? this.framing(alpha) : null
      const close=this.autoFit && shot
      const p=close || aim(a,alpha,this.offset)
      if(close) t.zoom=close.zoom
      t.x=p.x; t.y=p.y
      focus+=shot?.z ?? p.z
      this.bound()
      if(!this.flight && !close) { v.x+=t.x-x; v.y+=t.y-y }
    }
    // A paused optical section must not keep settling towards a moving
    // subject. Apply only changes from the focus control until the next step.
    if(hold && a && !this.flight && !this.closeup) v.focus+=focus-this.focusGoal
    this.focusGoal=focus
    const f=this.flight
    if(f) {
      f.time+=dt
      const q=smooth(0,1,f.time/f.duration)
      const s=Math.sin(q*Math.PI)
      v.zoom=q===1 ? t.zoom : Math.max(1,Math.exp(mix(Math.log(f.from.zoom),Math.log(t.zoom),q)-f.pullback*s*s))
      // A straight dive has a single vanishing point on the slide. Follow it
      // in inverse scale so the same landmark leads both entry and return.
      const dive=!f.pullback && Math.min(f.from.zoom,t.zoom)===1 && Math.abs(t.zoom-f.from.zoom)>.001
      const xy=dive ? (1/f.from.zoom-1/v.zoom)/(1/f.from.zoom-1/t.zoom) : f.from.zoom>t.zoom ? q*q : 1-(1-q)**2
      v.x=mix(f.from.x,t.x,xy); v.y=mix(f.from.y,t.y,xy)
      v.focus=mix(f.from.focus,focus,q)
      if(q===1) this.flight=null
    } else if(this.closeup) {
      v.x=t.x; v.y=t.y; v.zoom=t.zoom; v.focus=focus
    } else {
      const k=1-Math.exp(-dt*16)
      const lerp=(x:number,y:number) => Math.abs(x-y)<.00012 ? y : mix(x,y,k)
      // Interpolate travel in inverse magnification to hold the cursor fixed.
      const before=v.zoom, delta=Math.log(t.zoom/before)
      v.zoom=Math.abs(delta)<.00012 ? t.zoom : before*Math.exp(delta*k)
      if(Math.abs(before-t.zoom)>.0000001) {
        const travel=(1/before-1/v.zoom)/(1/before-1/t.zoom)
        v.x=mix(v.x,t.x,travel); v.y=mix(v.y,t.y,travel)
        if(this.anchored && Math.min(before,t.zoom)<2.35)
          v.y+=mix(this.axisOffset(before),this.axisOffset(t.zoom),travel)-this.axisOffset(v.zoom)
      } else {
        v.x=lerp(v.x,t.x); v.y=lerp(v.y,t.y)
      }
      if(this.inspecting) v.focus=focus
      else if(!hold || !a) v.focus=lerp(v.focus,focus)
    }
    this.updateOptics()
  }
}
