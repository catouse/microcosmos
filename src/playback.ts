import {clamp, random, STEP, step, type Animal, type Eddy, type World} from './sim.ts'
import {Camera} from './camera.ts'
import {Field} from './field.ts'
import {moment, type Moment} from './moments.ts'

const rates=[1,.5,.25,.1]
const checkpointSteps=20
const block=5/STEP
const historyLimit=30/STEP
// Millisecond frame times do not divide evenly by 1/60. Round only the
// floating-point residue so contact and its displayed frame agree.
const snap=(n:number)=>Math.abs(n-Math.round(n))<1e-9?Math.round(n):n

type Scene = {world:World,field:Field,camera:Camera}
type Frame = ReturnType<typeof capture>
type Segment = {start:number,end:number}

function capture({world,field,camera}:Scene) {
  const {random,...state}=world
  // Clone the graph together so prey, offspring and pending feeds retain
  // their identities across a capture or a division.
  return {seed:random.state,scene:structuredClone({state,path:camera.path}),field:field.snapshot()}
}

function restore({world,field,camera}:Scene,frame:Frame,id:number) {
  const {state,path}=structuredClone(frame.scene)
  Object.assign(world,state)
  world.random.state=frame.seed
  field.restore(world,frame.field)
  camera.follow=world.animals.find(a=>a.id===id)!
  camera.flight=null
  camera.path=path
  camera.trackStep()
}

export class Playback {
  private live:Scene
  private preview:Scene|null=null
  private first:Frame
  private recent=new Map<number,Frame>()
  private subjects=new Map<number,Animal>()
  private forwardPaths=new Map<number,Camera['path']>()
  private inputs=new Map<number,{eddies:Eddy[],feed:boolean}>()
  private lastInput=-1
  private prepared=0
  private rate=0
  private autoSlow=false
  private id:number
  private initialPhase:number
  private span:number
  readonly startAlpha:number
  start=0
  end:number
  loop:Segment|null=null
  moments:Moment[]=[]

  constructor(world:World,field:Field,camera:Camera,alpha:number) {
    this.live={world,field,camera}
    this.first=capture(this.live)
    const a=camera.follow!
    this.id=a.id
    this.initialPhase=a.phase
    this.end=this.span=(a.species==='tardigrade'?6:10)/STEP
    this.startAlpha=alpha
  }

  get speed() { return rates[this.rate] }
  cycleSpeed() {
    this.autoSlow=false
    this.rate=(this.rate+1)%rates.length
  }
  get position() { return this.live.world.tick-this.first.scene.state.tick }
  get canBack() { return !!this.loop || this.position>this.start }
  elapsed(alpha:number) {
    return Math.max(0,(this.position+alpha-this.startAlpha)*STEP)
  }

  record() {
    const w=this.live.world, at=this.position
    // A gesture replaces the future, including its predicted events and
    // particle motion. Several strokes on one tick share the final jet field.
    this.forwardPaths.clear()
    if(at<this.lastInput) for(const t of this.inputs.keys()) if(t>at) this.inputs.delete(t)
    this.lastInput=at
    this.inputs.set(at,{eddies:w.eddies.slice(),feed:!!w.feedRequested})
    this.preview=null
    if(this.prepared>at) {
      for(let t=at+1;t<=this.prepared;t++) this.subjects.delete(t)
      this.prepared=at
      for(const t of this.recent.keys()) if(t>at) this.recent.delete(t)
      this.moments=this.moments.filter(m=>m.frame<=at)
    }
  }

  private simulate(scene:Scene) {
    const {world:w,field,camera}=scene
    const frame=w.tick-this.first.scene.state.tick+1
    const input=this.inputs.get(frame-1)
    if(input) {
      w.eddies=input.eddies.slice()
      w.feedRequested=input.feed && camera.follow!
    }
    const a=camera.follow!, alarm=a.alarm>0
    step(w)
    field.advect(w)
    const path=this.forwardPaths.get(frame)
    if(scene===this.live && path) {
      camera.path=path
      this.forwardPaths.delete(frame)
    }
    camera.trackStep()
    if(frame>this.prepared) {
      this.subjects.set(frame,structuredClone(a))
      const cue=moment(w,a,frame,this.initialPhase,alarm)
      if(cue) this.moments.push(cue)
      this.prepared=frame
    }
    if(frame%checkpointSteps===0 && !this.recent.has(frame))
      this.recent.set(frame,capture(scene))
  }

  // Warm the same deterministic simulation off-camera, in small slices.
  // No live clock, resource, PRNG or camera advances while building the rail.
  prepare(budget=4) {
    if(this.prepared>=this.end) return
    const deadline=performance.now()+budget
    if(!this.preview || this.preview.world.tick<this.live.world.tick-checkpointSteps) {
      const {world,camera}=this.live
      const copy={...world,random:random(world.random.state)}
      const lens=new Camera()
      lens.resize(camera.view.width,camera.view.height)
      this.preview={world:copy,field:new Field(world),camera:lens}
      restore(this.preview,capture(this.live),this.id)
    }
    do this.simulate(this.preview)
    while(this.prepared<this.end && performance.now()<deadline)
  }

  // A change of aspect ratio affects the lens' damped zoom over many steps.
  // Re-track just the subject, so a seek and a continuous approach agree
  // without advancing the water or re-simulating the whole observation.
  reframe() {
    const {width,height}=this.live.camera.view
    const first=this.start?this.recent.get(this.start)!:this.first
    if(first.scene.path?.width===width && first.scene.path.height===height) return
    this.forwardPaths.clear()
    const lens=new Camera()
    lens.resize(width,height)
    lens.travel(first.scene.state.animals.find(a=>a.id===this.id)!,true,true)
    if(this.start) lens.path=structuredClone(first.scene.path)
    const preview=this.preview
    if(preview) preview.camera.resize(width,height)
    for(let t=this.start;t<=this.prepared;t++) {
      if(t>this.start) lens.follow=this.subjects.get(t)!
      lens.trackStep()
      const cached=t===this.start?first:this.recent.get(t)
      if(cached) cached.scene.path=structuredClone(lens.path)
      if(t===this.position) this.live.camera.path=structuredClone(lens.path)
      if(preview && t===preview.world.tick-this.first.scene.state.tick)
        preview.camera.path=structuredClone(lens.path)
    }
  }

  advance() {
    this.simulate(this.live)
    if(this.position>this.end) {
      this.end+=block
      this.start=Math.max(0,this.end-historyLimit-block)
      for(const t of this.recent.keys()) if(t<this.start) this.recent.delete(t)
      for(const t of this.subjects.keys()) if(t<=this.start) this.subjects.delete(t)
      for(const t of this.forwardPaths.keys()) if(t<this.start) this.forwardPaths.delete(t)
      this.moments=this.moments.filter(m=>m.frame>=this.start)
    }
  }
  seek(frame:number) {
    const target=clamp(Math.round(frame),this.start,this.end)
    const anchor=Math.floor(Math.min(target,this.prepared)/checkpointSteps)*checkpointSteps
    this.live.camera.flight=null
    if(this.position>target || this.position<anchor)
      restore(this.live,anchor?this.recent.get(anchor)!:this.first,this.id)
    while(this.position<target) this.simulate(this.live)
  }
  back() {
    if(!this.canBack) return
    // Preserve a reprojection made between checkpoints across a resize.
    this.forwardPaths.set(this.position,this.live.camera.path)
    this.seek(this.position-1)
  }

  select(start:number,end:number) {
    start=clamp(Math.round(start),this.start,this.end-1)
    end=clamp(Math.round(end),start+1,this.end)
    if(!this.loop && this.rate===0) {
      this.rate=1
      this.autoSlow=true
    }
    this.loop={start,end}
  }
  clearLoop() {
    this.loop=null
    if(this.autoSlow) this.rate=0
    this.autoSlow=false
  }
  // Wrap in simulation time. Fractional frames and overshoot survive even
  // a long render frame spanning several very short loops.
  move(alpha:number) {
    alpha=snap(alpha)
    const loop=this.loop
    if(loop) {
      const length=loop.end-loop.start
      const offset=snap(this.position-loop.start+(alpha-this.startAlpha))
      if(offset<0 || offset>=length) {
        const wrapped=(offset%length+length)%length
        const phase=snap(this.startAlpha+wrapped)
        this.seek(loop.start+Math.floor(phase))
        return phase%1
      }
    }
    while(alpha>=1) { this.advance(); alpha-- }
    while(alpha<0) { this.back(); alpha++ }
    return alpha
  }
  replay() {
    this.loop=null
    this.autoSlow=false
    this.forwardPaths.clear()
    if(this.start) {
      this.recent.clear()
      this.subjects.clear()
      this.moments=[]
      this.prepared=0
      this.preview=null
    }
    this.start=0
    this.end=this.span
    restore(this.live,this.first,this.id)
    this.reframe()
  }
}
