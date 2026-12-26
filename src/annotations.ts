import {fieldScale} from './camera.ts'
import type {Moment} from './moments.ts'
import type {View} from './optics.ts'

export type Annotations={name?:readonly [string,string],scale:boolean,captions:boolean}

const sans='-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

// Scale the lens and optional preview bounds from CSS pixels to the drawing
// surface. Exports use their own margins at the encoded resolution.
export function annotate(ctx:CanvasRenderingContext2D,view:View,options:Annotations,cue?:Moment,
  bounds?:{top:number,bottom:number}) {
  const {width:w,height:h}=ctx.canvas
  const size=Math.max(11,Math.min(w*.052,h*.042))
  const pad=Math.round(Math.min(w,h)*.045)
  const top=bounds?bounds.top*h/view.height:pad
  const white='#f8fff5'
  ctx.save()
  ctx.lineJoin='round'
  ctx.textBaseline='middle'
  ctx.fillStyle=white
  ctx.strokeStyle='rgba(0,14,12,.8)'
  ctx.lineWidth=Math.max(2,size*.13)
  function text(value:string,x:number,y:number) {
    ctx.strokeText(value,x,y)
    ctx.fillText(value,x,y)
  }
  if(options.name) {
    const [name,latin]=options.name
    ctx.font='600 '+size*1.16+'px '+sans
    const y=top+size*.82
    text(name,pad,y)
    const x=pad+ctx.measureText(name).width+size*.64
    ctx.font='italic '+size*.86+'px Georgia, serif'
    if(x+ctx.measureText(latin).width<w*(options.scale?.66:.95)) text(latin,x,y+size*.08)
  }
  if(options.scale) {
    const scale=fieldScale(view)
    const length=scale.width*w/view.width
    const x=w-pad,y=top+size*1.48
    ctx.font='500 '+size*.82+'px Menlo, monospace'
    ctx.textAlign='right'
    text(scale.label,x,top+size*.46)
    ctx.beginPath()
    ctx.moveTo(x-length,y-size*.34)
    ctx.lineTo(x-length,y)
    ctx.lineTo(x,y)
    ctx.lineTo(x,y-size*.34)
    ctx.lineWidth=Math.max(3,size*.21)
    ctx.stroke()
    ctx.strokeStyle=white
    ctx.lineWidth=Math.max(1.5,size*.105)
    ctx.stroke()
  }
  if(options.captions && cue) {
    const {label,description}=cue
    const y=(bounds?bounds.bottom*h/view.height:h-pad)-size
    ctx.textAlign='left'
    ctx.font='500 '+size+'px '+sans
    const width=ctx.measureText(description).width
    const prefix=ctx.measureText(label).width+size
    const showLabel=!description.includes(label) && width+prefix+2*size<=w-2*pad
    const line=Math.min(w-2*pad-2*size,width+(showLabel?prefix:0))
    const x=(w-line)/2
    ctx.fillStyle='rgba(2,19,17,.8)'
    ctx.beginPath()
    ctx.roundRect(x-size,y-size,line+2*size,size*2,size*.55)
    ctx.fill()
    if(showLabel) {
      ctx.fillStyle='#d2ffa1'
      ctx.fillText(label,x,y)
    }
    ctx.fillStyle=white
    ctx.fillText(description,x+(showLabel?prefix:0),y,line)
  }
  ctx.restore()
}
