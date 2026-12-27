import {clamp, mix, STEP, stir, type World, type XY} from './sim.ts'
import {toWorld} from './camera.ts'
import type {View} from './optics.ts'

type Sample = XY & {time:number}
const interval=STEP*1000
export const dragThreshold=4

// Sample the pointer path at 60 Hz, independent of delivery rate and playback
// speed. One interval of lookahead lets a 30 Hz device supply both half-steps.
export class WaterStroke {
  private cursor?:Sample
  private last?:Sample
  private pending:{from:Sample,to:Sample}[]=[]

  move(from:Sample,to:Sample) {
    const dt=to.time-from.time
    const at=(q:number)=>({x:mix(from.x,to.x,q),y:mix(from.y,to.y,q),time:mix(from.time,to.time,q)})
    if(!this.cursor) {
      // The click/drag threshold is crossed between two samples.
      this.cursor=at(Math.min(1,dragThreshold/Math.hypot(to.x-from.x,to.y-from.y)))
      this.pending.push({from,to:this.cursor})
    } else if((from.x-this.cursor.x)*(to.x-from.x)+(from.y-this.cursor.y)*(to.y-from.y)<0) {
      // Keep a sharp reversal even when both legs fit inside one time step.
      this.pending.push({from:this.cursor,to:from})
      this.cursor=from
    }
    this.last=to
    // Don't fill a long gap with synthetic motion if the user held still.
    // Measure from the threshold crossing, not from the initial press.
    if(to.time-this.cursor.time>interval*4) return this.end()
    while(this.cursor.time+interval<=to.time+1e-6) {
      const time=this.cursor.time+interval
      const next=at(clamp((time-from.time)/dt))
      this.pending.push({from:this.cursor,to:next})
      this.cursor=next
    }
  }
  end() {
    if(this.cursor && this.last && (this.cursor.x!==this.last.x || this.cursor.y!==this.last.y))
      this.pending.push({from:this.cursor,to:this.last})
    this.cursor=this.last=undefined
  }
  clear() {
    this.pending.length=0
    this.cursor=this.last=undefined
  }
  get active() { return !!this.last || !!this.pending.length }
  apply(w:World,v:View,now:number) {
    if(this.last && now-this.last.time>interval*3) this.end()
    let changed=false
    while(this.pending.length && this.pending[0].to.time<=now-interval+1e-6) {
      const {from,to}=this.pending.shift()!
      const dx=to.x-from.x, dy=to.y-from.y
      if(!dx && !dy) continue
      const count=Math.min(10,Math.ceil(Math.hypot(dx,dy)/19))
      const force=clamp(21/v.scale,8,37)/count
      const radius=clamp(153/v.scale,88,590)
      for(let i=0;i<count;i++) {
        const q=(i+.5)/count
        const at=toWorld(v,from.x+q*dx,from.y+q*dy)
        stir(w,at.x,at.y,dx*force,-dy*force,radius)
      }
      changed=true
    }
    return changed
  }
}
