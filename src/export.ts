import {GIFEncoder, applyPalette, quantize} from 'gifenc/dist/gifenc.esm.js'
import {ArrayBufferTarget, Muxer} from 'mp4-muxer'
import {annotate, type Annotations} from './annotations.ts'
import {STEP, type World} from './sim.ts'
import type {Camera} from './camera.ts'
import type {Field} from './field.ts'
import type {Playback} from './playback.ts'

export type Format='gif'|'mp4'
type Plan=ReturnType<typeof exportPlan>
type Draw=(world:World,field:Field,camera:Camera,alpha:number)=>void

// Use the duration of the selection, independent of rendering throughput.
// Round cumulative time, not the individual delays, to avoid drift.
export function exportPlan(format:Format,ticks:number,speed:number,w:number,h:number) {
  const seconds=ticks*STEP/speed
  const gif=format==='gif'
  const fps=gif?Math.max(8,Math.min(15,Math.floor(360/seconds))):30
  const count=Math.max(1,Math.round(seconds*fps))
  // Fit videos to landscape or portrait Full HD. Limit the pixel budget
  // for unusually long, slow loops without cutting the selection short.
  const area=gif?Math.min(250000,100000000/count):140000000/seconds
  const fit=gif?640/Math.max(w,h):Math.min(1920/Math.max(w,h),1080/Math.min(w,h))
  const ratio=Math.min(1,fit,Math.sqrt(area/(w*h)))
  const even=(n:number)=>Math.max(2,2*Math.round(n*ratio/2))
  const time=(i:number)=>Math.round(i*seconds*(gif?100:1e6)/count)
  return {width:even(w),height:even(h),count,seconds,time}
}

function frameBuffer({width,height}:Plan,readback:boolean) {
  const surface=document.createElement('canvas')
  surface.width=width
  surface.height=height
  const ctx=surface.getContext('2d',{alpha:false,willReadFrequently:readback})!
  ctx.imageSmoothingQuality='high'
  return ctx
}

function gifWriter({width,height,count,time}:Plan,ctx:CanvasRenderingContext2D) {
  const gif=GIFEncoder({auto:false})
  const parts:Blob[]=[]
  const sample=new Uint32Array(Math.ceil(width*height/23))
  gif.writeHeader()
  return {
    write(i:number) {
      const pixels=ctx.getImageData(0,0,width,height).data
      // Build the palette from a sparse sample of this frame. Quantize
      // every pixel against it, retaining fine highlights without trails.
      const rgba=new Uint32Array(pixels.buffer)
      for(let k=0;k<sample.length;k++) sample[k]=rgba[k*23]
      const palette=quantize(new Uint8ClampedArray(sample.buffer),256)
      gif.writeFrame(applyPalette(pixels,palette),width,height,{
        first:i===0,palette,delay:(time(i+1)-time(i))*10,repeat:0
      })
      if(i===count-1) gif.finish()
      // Keep compressed frames only. Reuse the LZW scratch buffer.
      parts.push(new Blob([gif.bytesView()]))
      gif.reset()
    },
    finish() { return new Blob(parts,{type:'image/gif'}) }
  }
}

function videoConfig(width:number,height:number):VideoEncoderConfig {
  return {codec:'avc1.420028',width,height,framerate:30,bitrate:Math.max(1500000,width*height*7),
    avc:{format:'avc'}}
}

export async function supportsVideo() {
  if(typeof VideoEncoder==='undefined' || typeof VideoFrame==='undefined') return false
  try { return (await VideoEncoder.isConfigSupported(videoConfig(1280,720))).supported }
  catch { return false }
}

function videoWriter({width,height,count,time}:Plan,canvas:HTMLCanvasElement) {
  const target=new ArrayBufferTarget()
  const muxer=new Muxer({target,video:{codec:'avc',width,height},fastStart:{expectedVideoChunks:count}})
  let failure:unknown,written=0
  const encoder=new VideoEncoder({
    output(chunk,meta) {
      try {
        muxer.addVideoChunk(chunk,meta)
        written++
      } catch(error) { failure=error }
    },
    error(error) { failure=error }
  })
  return {
    get pending() { return !failure && encoder.encodeQueueSize>4 },
    write(i:number) {
      if(failure) throw failure
      if(!i) encoder.configure(videoConfig(width,height))
      const frame=new VideoFrame(canvas,{timestamp:time(i),duration:time(i+1)-time(i)})
      try { encoder.encode(frame,{keyFrame:i%60===0}) }
      finally { frame.close() }
    },
    async finish() {
      await encoder.flush()
      if(failure || written!==count) throw Error('Incomplete video')
      muxer.finalize()
      return new Blob([target.buffer],{type:'video/mp4'})
    },
    close() { if(encoder.state!=='closed') encoder.close() }
  }
}

export async function encodeSelection(format:Format,p:Playback,canvas:HTMLCanvasElement,draw:Draw,
  signal:AbortSignal,progress:(percent:number)=>void,options?:Annotations) {
  if(!p.loop) throw Error('Missing selection')
  const plan=exportPlan(format,p.loop.end-p.loop.start,p.speed,canvas.width,canvas.height)
  // GIF already needs a 2D downsample. Plain video still goes straight
  // from WebGL to the encoder without a second canvas or pixel readback.
  const notes=options?.name || options?.scale || options?.captions?options:null
  const ctx=format==='gif' || notes?frameBuffer(plan,format==='gif'):null
  const video=format==='mp4'?videoWriter(plan,ctx?.canvas??canvas):null
  const writer=video??gifWriter(plan,ctx!)
  try {
    if(video) {
      signal.addEventListener('abort',video.close,{once:true})
      canvas.width=plan.width
      canvas.height=plan.height
    }
    let i=0,deadline=performance.now()+12
    for(const {world,field,camera,alpha,caption} of p.selectionFrames(plan.count,options?.captions)) {
      signal.throwIfAborted()
      draw(world,field,camera,alpha)
      if(ctx) {
        ctx.drawImage(canvas,0,0,plan.width,plan.height)
        if(notes) annotate(ctx,camera.view,notes,caption)
      }
      writer.write(i++)
      if(performance.now()>=deadline || video?.pending) {
        progress(Math.min(99,Math.floor(i*100/plan.count)))
        do { await new Promise(resolve=>setTimeout(resolve,0)) }
        while(video?.pending && !signal.aborted)
        deadline=performance.now()+12
      }
    }
    signal.throwIfAborted()
    return await writer.finish()
  } finally {
    if(video) {
      signal.removeEventListener('abort',video.close)
      video.close()
    }
  }
}
