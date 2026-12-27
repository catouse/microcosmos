// Adapt the microscope to delivered frames, not the phone model. Keep one
// CSS pixel per sample on low-DPI screens. The UI and lens stay in CSS units.
const ratios=[1,.88,.74,.60]
const windowMs=240
export function drawingScale(width:number,height:number,dpr:number,quality=1) {
  const full=Math.min(dpr || 1,2.25,Math.sqrt(2640000/width/height))
  return Math.min(full,Math.max(1,full*quality))
}

export class FrameQuality {
  private level=0
  private pixels=0
  private samples=0
  private elapsed=0
  private late=0
  private busy=0
  private work=0
  private steady=0
  private delay=2400
  private probe=0
  private motion=0
  private load=0
  private zoom=1
  private fixed=0

  get scale() { return ratios[this.pixels] }
  private clear() {
    this.samples=this.elapsed=this.late=this.busy=this.work=0
  }
  // Only live frames inform the sustained rendering budget. During a
  // paused pinch the very first stationary frame must be fully resolved.
  sample(ms:number,work:number,zoom:number,held=false,interval=0,tracking=false) {
    const travel=Math.abs(Math.log(zoom/this.zoom))
    this.zoom=zoom
    // A visible, overloaded phone may exceed 200 ms several times in
    // succession. A visibility change explicitly restarts the clock at 0.
    const gap=ms<=0 || ms>1000
    const speed=gap?0:Math.min(1,travel*1300/ms)
    if(held || gap) {
      this.clear()
      this.steady=this.motion=this.fixed=this.probe=0
      return held?speed*.46:this.load
    }
    this.motion=Math.max(0,this.motion-ms/windowMs,speed)
    // Fade in the recovered detail more gradually than we shed it.
    const target=this.level/3
    this.load=Math.max(this.load-ms/480,Math.min(target,this.load+ms/140))
    this.measure(ms,work,interval,tracking)
    return Math.min(1,this.load+this.motion*.7)
  }
  private measure(ms:number,work:number,interval:number,tracking:boolean) {
    // A phone in power-saving mode can deliver a steady 30 Hz even for
    // an almost idle page. Avoid progressively blurring a clock-limited view.
    this.fixed=Math.abs(ms-1000/30)<1.5 && work<14?this.fixed+ms:0
    this.elapsed+=ms
    this.work+=work
    if(work>=12 && interval<24) this.busy++
    this.samples++
    // A deliberately spaced reflection or slow-motion frame only counts
    // as late if we also missed its intended refresh.
    if(ms>Math.max(24,interval+9)) this.late++
    // A single collection, compilation or slow touch event is not a trend.
    const busy=this.busy*3>=this.samples*2
    const urgent=this.busy>=3 && this.late>=3 && !this.fixed
    if(this.samples<3 || this.elapsed<(urgent?windowMs/2:windowMs)) return
    const cost=this.work/this.samples
    if(this.probe>0) {
      this.probe-=this.elapsed
      if(this.probe<=0) this.delay=2400
    }
    const capped=this.fixed>=windowMs
    if(this.late>=3 && this.late*5>=this.samples && !capped) {
      if(this.probe>0) this.delay=Math.min(18000,this.delay*2)
      this.probe=0
      this.steady=0
      // When tissue preparation dominates, keep fine detail on a steady
      // subject. Allow one extra pixel step during a sustained zoom only
      // if geometry is already at its lightest and frames are still late.
      if(cost<13 || (this.level===3 && this.pixels<(this.motion>.25?2:1)))
        this.pixels=Math.min(ratios.length-1,this.pixels+1)
      this.level=Math.min(3,this.level+(cost>24?2:1))
    } else if(busy && !capped) {
      // A long spell spent close to a full 60 Hz frame leaves little
      // room for input or a clock drop. Ease geometry before missing
      // refreshes, without reallocating the optical planes.
      this.level=Math.min(3,this.level+1)
      this.steady=0
    } else if(this.level && (this.late<=1 || capped) && (tracking || this.motion<.1)) {
      // A follow shot can change magnification on every feeding cycle.
      // Count timely frames there, but wait for a manual zoom to settle.
      this.steady+=this.elapsed*(cost<8.5 || capped?1:.33)
      if(this.steady>=this.delay) {
        this.probe=1300
        this.level=Math.max(0,this.level-1)
        this.pixels=Math.max(0,this.pixels-1)
        this.steady=0
      }
    } else this.steady=0
    this.clear()
  }
}
