import {clamp, MAX_EDDIES, random, STEP, step, type Animal, type Eddy, type Species, type World} from './sim.ts'
import {Camera} from './camera.ts'
import {Field} from './field.ts'
import {moment, type Moment} from './moments.ts'

export const rates=[1,.5,.25,.1]
const checkpointSteps=20
const block=5/STEP
const historyLimit=30/STEP
export const initialSpan=(species:Species)=>(species==='tardigrade'?6:10)/STEP
export const railStart=(end:number)=>Math.max(0,end-historyLimit-block)
export const validRail=(species:Species,end:number)=>end>=initialSpan(species) && (end-initialSpan(species))%block===0
// Millisecond frame times do not divide evenly by 1/60. Round only the
// floating-point residue so contact and its displayed frame agree.
const snap=(n:number)=>Math.abs(n-Math.round(n))<1e-9?Math.round(n):n

type Scene = {world:World,field:Field,camera:Camera}
type Frame = ReturnType<typeof capture>
type Segment = {start:number,end:number}

// A close-up can begin after a swim through the pond. Keep user actions in
// world time, outside the snapshots, so the same past can travel in a link.
export class Recording {
  readonly actions=new Map<number,{feed:number,jets:Eddy[]}>()
  private last=-1

  set(tick:number,feed:number,jets:Eddy[]) {
    if(tick<this.last) for(const t of this.actions.keys()) if(t>tick) this.actions.delete(t)
    this.last=tick
    if(feed || jets.length) this.actions.set(tick,{feed,jets})
    else this.actions.delete(tick)
  }
  record(w:World) {
    const a=w.feedRequested===true?w.animals[0]:w.feedRequested
    this.set(w.tick,a?a.id:0,w.eddies.filter(e=>e.birth===w.tick))
  }
  apply(w:World) {
    const action=this.actions.get(w.tick)
    if(!action) return
    // The live scene may already contain this stroke. Replay only the jets
    // born at this step, retaining the older currents still in the water.
    w.eddies=w.eddies.filter(e=>e.birth!==w.tick).concat(action.jets).slice(-MAX_EDDIES)
    w.feedRequested=action.feed!==0 && w.animals.find(a=>a.id===action.feed)!
  }
}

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
  readonly recording:Recording
  private prepared=0
  private rate=0
  private autoSlow=false
  private id:number
  private initialPhase:number
  private span:number
  private leadingCue?:Moment
  readonly startAlpha:number
  start=0
  end:number
  loop:Segment|null=null
  moments:Moment[]=[]

  constructor(world:World,field:Field,camera:Camera,alpha:number,recording=new Recording()) {
    this.live={world,field,camera}
    this.recording=recording
    this.first=capture(this.live)
    const a=camera.follow!
    this.id=a.id
    this.initialPhase=a.phase
    this.end=this.span=initialSpan(a.species)
    this.startAlpha=alpha
  }

  get speed() { return rates[this.rate] }
  get preparing() { return this.prepared<this.end }
  private get origin() { return this.first.scene.state.tick }
  get clip() {
    if(!this.loop) return null
    const {world,camera}=this.live
    return {...this.loop,rail:this.end,speed:this.speed,automatic:this.autoSlow,
      seed:world.seed,id:this.id,species:camera.follow!.species,tick:this.origin,alpha:this.startAlpha,
      light:Math.round(camera.view.light*100),focus:camera.focusOffset,lens:camera.inspection,recording:this.recording}
  }
  finish() {
    // Leaving from a rewound frame abandons the old future.
    this.recording.record(this.live.world)
  }
  cycleSpeed() {
    this.autoSlow=false
    this.rate=(this.rate+1)%rates.length
  }
  get position() { return this.live.world.tick-this.origin }
  get canBack() { return !!this.loop || this.position>this.start }
  elapsed(alpha:number) {
    return Math.max(0,(this.position+alpha-this.startAlpha)*STEP)
  }

  // Preview and export share the timeline clock. A clip can start partway
  // through a simulation tick or a previous caption.
  private captionAt(frame:number,cues:Moment[]) {
    const cue=cues.findLast(m=>m.frame<=frame)??this.leadingCue
    return cue && (frame-cue.frame)*STEP<2?cue:undefined
  }
  caption(alpha:number) {
    return this.captionAt(snap(this.position+alpha-this.startAlpha),this.moments)
  }

  record() {
    const w=this.live.world, at=this.position
    // A gesture replaces the future, including its predicted events and
    // particle motion. Several strokes on one tick share the final jet field.
    this.forwardPaths.clear()
    this.recording.record(w)
    this.preview=null
    if(this.prepared>at) {
      for(let t=at+1;t<=this.prepared;t++) this.subjects.delete(t)
      this.prepared=at
      for(const t of this.recent.keys()) if(t>at) this.recent.delete(t)
      this.moments=this.moments.filter(m=>m.frame<=at)
    }
  }

  private simulate(scene:Scene,cache=true) {
    const {world:w,field,camera}=scene
    const frame=w.tick-this.origin+1
    this.recording.apply(w)
    const a=camera.follow!, alarm=a.alarm>0
    step(w)
    field.advect(w)
    const path=this.forwardPaths.get(frame)
    if(scene===this.live && path) {
      camera.path=path
      this.forwardPaths.delete(frame)
    }
    camera.trackStep()
    const cue=frame>this.prepared?moment(w,a,frame,this.initialPhase,alarm):undefined
    if(!cache) return cue
    if(frame>this.prepared) {
      this.subjects.set(frame,structuredClone(a))
      if(cue) this.moments.push(cue)
      this.prepared=frame
    }
    if((frame%checkpointSteps===0 || frame===this.loop?.start) && !this.recent.has(frame))
      this.recent.set(frame,capture(scene))
  }

  private copy(frame:Frame) {
    const {world,camera}=this.live
    const lens=new Camera()
    lens.resize(camera.view.width,camera.view.height)
    lens.view.light=camera.view.light
    lens.focusOffset=camera.focusOffset
    const scene={world:{...world,random:random(world.random.state)},field:new Field(world),camera:lens}
    restore(scene,frame,this.id)
    return scene
  }

  private anchor(target:number) {
    const at=Math.floor(Math.min(target,this.prepared)/checkpointSteps)*checkpointSteps
    // Retain one extra checkpoint at the active in-point. A very short
    // loop must not have to simulate up to 19 invisible steps on every wrap.
    const start=this.loop?.start
    return start!==undefined && start>at && start<=target && this.recent.has(start)?start:at
  }

  // Sample one pass of [start, end) on a private copy. Neither cancelling
  // halfway through nor encoding faster than real time moves the live lens.
  *selectionFrames(count:number,captions=false) {
    if(!this.loop) return
    const {start,end}=this.loop
    const at=this.anchor(start)
    const scene=this.copy(at?this.recent.get(at)!:this.first)
    const lens=this.live.camera.inspection
    // The rail may still be warming up. Collect new cues on the private
    // simulation, including those between two output frames.
    const cues=captions?this.moments.slice():undefined
    for(let i=0;i<count;i++) {
      const elapsed=(end-start)*i/count
      const offset=snap(this.startAlpha+elapsed)
      const tick=this.origin+start+Math.floor(offset)
      while(scene.world.tick<tick) {
        const cue=this.simulate(scene,false)
        if(cue) cues?.push(cue)
      }
      const alpha=offset%1
      if(lens && !i) scene.camera.applyInspection(lens,alpha)
      else scene.camera.update(0,alpha)
      const caption=cues && this.captionAt(start+elapsed,cues)
      yield {...scene,alpha,caption}
    }
  }

  // Warm the same deterministic simulation off-camera, in small slices.
  // No live clock, resource, PRNG or camera advances while building the rail.
  prepare(budget=4) {
    if(this.prepared>=this.end) return
    const deadline=performance.now()+budget
    if(!this.preview || this.preview.world.tick<this.live.world.tick-checkpointSteps)
      this.preview=this.copy(capture(this.live))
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
      if(preview && t===preview.world.tick-this.origin)
        preview.camera.path=structuredClone(lens.path)
    }
  }

  advance() {
    this.simulate(this.live)
    if(this.position>this.end) this.setRail(this.end+block)
  }
  private setRail(end:number) {
    this.end=end
    const start=railStart(end)
    // A subtitle can outlast its marker when the timeline scrolls.
    if(start!==this.start) this.leadingCue=this.moments.findLast(m=>m.frame<start)
    this.start=start
    for(const t of this.recent.keys()) if(t<this.start) this.recent.delete(t)
    for(const t of this.subjects.keys()) if(t<=this.start) this.subjects.delete(t)
    for(const t of this.forwardPaths.keys()) if(t<this.start) this.forwardPaths.delete(t)
    this.moments=this.moments.filter(m=>m.frame>=this.start)
  }
  openLoop({start,end,rail,speed,automatic}:Segment & {rail:number,speed:number,automatic:boolean}) {
    this.setRail(rail)
    this.select(start,end)
    this.rate=rates.indexOf(speed)
    this.autoSlow=automatic
    this.seek(start)
    // Shared clips arrive at the in-point before the selection is known.
    if(start%checkpointSteps && !this.recent.has(start)) this.recent.set(start,capture(this.live))
  }
  seek(frame:number) {
    const target=clamp(Math.round(frame),this.start,this.end)
    const anchor=this.anchor(target)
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

  private setLoop(next:Segment|null) {
    if(this.loop && this.loop.start!==next?.start && this.loop.start%checkpointSteps)
      this.recent.delete(this.loop.start)
    this.loop=next
  }
  select(start:number,end:number) {
    start=clamp(Math.round(start),this.start,this.end-1)
    end=clamp(Math.round(end),start+1,this.end)
    if(!this.loop && this.rate===0) {
      this.rate=1
      this.autoSlow=true
    }
    this.setLoop({start,end})
  }
  clearLoop() {
    this.setLoop(null)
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
        // Automatic wraps rewind the subject, not an in-flight camera move.
        const flight=this.live.camera.flight
        this.seek(loop.start+Math.floor(phase))
        this.live.camera.flight=flight
        return phase%1
      }
    }
    while(alpha>=1) { this.advance(); alpha-- }
    while(alpha<0) { this.back(); alpha++ }
    return alpha
  }
  replay() {
    this.setLoop(null)
    this.autoSlow=false
    this.forwardPaths.clear()
    if(this.start) {
      this.recent.clear()
      this.subjects.clear()
      this.moments=[]
      this.leadingCue=undefined
      this.prepared=0
      this.preview=null
    }
    this.start=0
    this.end=this.span
    restore(this.live,this.first,this.id)
    this.reframe()
  }
}
