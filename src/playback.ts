import {STEP, step, type Eddy, type World} from './sim.ts'
import type {Camera} from './camera.ts'
import type {Field} from './field.ts'

const rates=[1,.5,.25,.1]
const checkpointSteps=24
const historyLimit=30/STEP/checkpointSteps

function capture(w:World,field:Field,camera:Camera,cursor:number) {
  const {random,...state}=w
  // Clone the whole graph together so prey, offspring and pending feeds
  // retain their identities across a capture or a division.
  return {cursor,seed:random.state,scene:structuredClone({state,path:camera.path}),field:field.snapshot()}
}

// A close-up always keeps its opening frame. Sparse inputs reproduce the
// observation; recent checkpoints keep a backward step under 24 updates.
export class Playback {
  private world:World
  private field:Field
  private camera:Camera
  private first:ReturnType<typeof capture>
  private recent:ReturnType<typeof capture>[]
  private forwardPaths=new Map<number,Camera['path']>()
  private inputs:{tick:number,eddies:Eddy[],feed:boolean}[]=[]
  private cursor=0
  private rate=0
  readonly startAlpha:number

  constructor(w:World,field:Field,camera:Camera,alpha:number) {
    this.world=w
    this.field=field
    this.camera=camera
    this.first=capture(w,field,camera,0)
    this.recent=[this.first]
    this.startAlpha=alpha
  }

  get speed() { return rates[this.rate] }
  cycleSpeed() { this.rate=(this.rate+1)%rates.length }
  get canBack() { return this.world.tick>this.recent[0].scene.state.tick }
  elapsed(alpha:number) {
    return Math.max(0,(this.world.tick-this.first.scene.state.tick+alpha-this.startAlpha)*STEP)
  }

  record() {
    const w=this.world
    // A new gesture during replay takes over at this frame.
    this.forwardPaths.clear()
    this.inputs.length=this.cursor
    this.inputs.push({tick:w.tick,eddies:w.eddies.slice(),feed:!!w.feedRequested})
  }
  advance() {
    const w=this.world
    const input=this.inputs[this.cursor]
    if(input?.tick===w.tick) {
      w.eddies=input.eddies.slice()
      w.feedRequested=input.feed && this.camera.follow!
      this.cursor++
    }
    step(w)
    this.field.advect(w)
    const path=this.forwardPaths.get(w.tick)
    if(path) {
      this.camera.path=path
      this.forwardPaths.delete(w.tick)
    }
    this.camera.trackStep()
    if((w.tick-this.first.scene.state.tick)%checkpointSteps===0) {
      this.recent.push(capture(w,this.field,this.camera,this.cursor))
      if(this.recent.length>historyLimit+1) this.recent.shift()
    }
  }
  private restore(frame:ReturnType<typeof capture>) {
    const w=this.world, camera=this.camera, id=camera.follow!.id
    const {state,path}=structuredClone(frame.scene)
    this.cursor=frame.cursor
    Object.assign(w,state)
    w.random.state=frame.seed
    this.field.restore(w,frame.field)
    camera.follow=w.animals.find(a=>a.id===id)!
    camera.flight=null
    camera.path=path
    camera.trackStep()
  }
  back() {
    if(!this.canBack) return
    const target=this.world.tick-1
    // A resize between checkpoints can change the damped zoom. Retain the
    // exact view to revisit when the observer steps forward again.
    this.forwardPaths.set(this.world.tick,this.camera.path)
    if(this.recent.at(-1)!.scene.state.tick>target) this.recent.pop()
    this.restore(this.recent.at(-1)!)
    while(this.world.tick<target) this.advance()
  }
  replay() {
    this.forwardPaths.clear()
    this.recent=[this.first]
    this.restore(this.first)
  }
}
