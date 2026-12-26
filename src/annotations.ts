import {fieldScale} from './camera.ts'
import type {Moment} from './moments.ts'
import type {View} from './optics.ts'
import {clamp} from './sim.ts'

export type Note='name'|'scale'|'captions'
export type Layout=Partial<Record<Note,{size:number,center?:{x:number,y:number}}>>
export type Bounds={top:number,bottom:number,rail?:{left:number,top:number,bottom:number}}
export type Boxes=Partial<Record<Note,{x:number,y:number,width:number,height:number}>>
export type Annotations={
  name?:readonly [string,string],scale:boolean,captions:boolean,layout?:Layout,bounds?:Bounds
}

const sans='-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

// Measure once in the lens's CSS coordinates. The preview and encoders only
// differ in pixel density, including when an encoder rounds to even dimensions.
export function annotate(ctx:CanvasRenderingContext2D,view:View,options:Annotations,cue?:Moment) {
  const {width:w,height:h}=view
  const base=Math.max(11,Math.min(w*.052,h*.042))
  const pad=Math.round(Math.min(w,h)*.045)
  const {top=pad,bottom=h-pad,rail}=options.bounds??{}
  const boxes:Boxes={}
  const white='#f8fff5'
  ctx.save()
  ctx.scale(ctx.canvas.width/w,ctx.canvas.height/h)
  ctx.lineJoin='round'
  ctx.textBaseline='middle'
  ctx.fillStyle=white
  ctx.strokeStyle='rgba(0,14,12,.8)'

  // Keep a moved note centred as the lens tracks or the subtitle changes.
  // Refit the actual box at the edges without overwriting its chosen centre.
  function place(key:Note,width:number,height:number) {
    const center=options.layout?.[key]?.center
    const y=center?clamp(center.y*h-height/2,top,bottom-height):key==='captions'?bottom-height:top
    const edge=center?Math.min(10,pad):pad
    function fit(y:number) {
      const right=rail && y+height>rail.top && y<rail.bottom?rail.left:w-edge
      const span=Math.min(width,right-edge)
      const left=center?center.x*w-span/2:key==='scale'?w-pad-span:key==='name'?pad:(w-span)/2
      return {x:clamp(left,edge,right-span),y,width:span,height}
    }
    let box=fit(y)
    // On a shorter screen the safe margins can push distinct rows together.
    // Only refit rows that were separate before clamping, in the nearest gap.
    if(center && key!=='name') {
      const earlier=key==='scale'?[boxes.name]:[boxes.name,boxes.scale]
      const overlaps=(a:typeof box,b:typeof box)=>a.x<b.x+b.width && b.x<a.x+a.width &&
        a.y<b.y+b.height && b.y<a.y+a.height
      const crowded=earlier.some(b=>{
        if(!b || !overlaps(box,b)) return false
        const other=options.layout?.[b===boxes.name?'name':'scale']?.center
        return other && Math.abs(center.y-other.y)*h>=(b.height+height)/2
      })
      if(crowded) {
        let distance=Infinity
        for(const b of earlier) if(b) for(const row of [b.y-height-4,b.y+b.height+4]) {
          if(row<top || row+height>bottom || Math.abs(row-y)>=distance) continue
          const next=fit(row)
          if(earlier.some(other=>other && overlaps(next,other))) continue
          distance=Math.abs(row-y)
          box=next
        }
      }
    }
    return boxes[key]=box
  }
  function text(value:string,x:number,y:number) {
    ctx.strokeText(value,x,y)
    ctx.fillText(value,x,y)
  }
  if(options.name) {
    const size=base*(options.layout?.name?.size??1)
    const [name,latin]=options.name
    const nameFont='600 '+size*1.16+'px '+sans
    ctx.font=nameFont
    const width=ctx.measureText(name).width
    const offset=width+size*.64
    const latinSize=size*.86
    ctx.font='italic '+latinSize+'px Georgia, serif'
    const latinWidth=ctx.measureText(latin).width
    const both=offset+latinWidth
    const showLatin=both+pad<w*(options.scale?.66:.95)
    const box=place('name',showLatin?both:width,size*1.64)
    const y=box.y+size*.82
    ctx.lineWidth=Math.max(2,size*.13)
    ctx.font=nameFont
    text(name,box.x,y)
    if(showLatin) {
      const fit=Math.min(1,(box.width-offset)/latinWidth)
      ctx.font='italic '+latinSize*fit+'px Georgia, serif'
      text(latin,box.x+offset,y+size*.08)
    }
  }
  if(options.scale) {
    const factor=options.layout?.scale?.size??1
    const size=base*factor
    const scale=fieldScale(view,factor)
    ctx.font='500 '+size*.82+'px Menlo, monospace'
    ctx.textAlign='right'
    const box=place('scale',Math.max(scale.width,ctx.measureText(scale.label).width),size*1.64)
    const x=box.x+box.width,y=box.y+size*1.48
    ctx.lineWidth=Math.max(2,size*.13)
    text(scale.label,x,box.y+size*.46)
    ctx.beginPath()
    ctx.moveTo(x-scale.width,y-size*.34)
    ctx.lineTo(x-scale.width,y)
    ctx.lineTo(x,y)
    ctx.lineTo(x,y-size*.34)
    ctx.lineWidth=Math.max(3,size*.21)
    ctx.stroke()
    ctx.strokeStyle=white
    ctx.lineWidth=Math.max(1.5,size*.105)
    ctx.stroke()
  }
  if(options.captions && cue) {
    const size=base*(options.layout?.captions?.size??1)
    const {label,description}=cue
    ctx.textAlign='left'
    ctx.font='500 '+size+'px '+sans
    const width=ctx.measureText(description).width
    let prefix=description.includes(label)?0:ctx.measureText(label).width+size
    let box=place('captions',width+prefix+2*size,size*2)
    if(prefix && box.width<width+prefix+2*size) {
      prefix=0
      box=place('captions',width+2*size,size*2)
    }
    let lines=[description]
    if(box.width<width+2*size && bottom-top>=size*3.2) {
      const split=description.indexOf('，')+1 || Math.ceil(description.length/2)
      lines=[description.slice(0,split),description.slice(split)]
      const longest=Math.max(...lines.map(s=>ctx.measureText(s).width))
      box=place('captions',longest+2*size,size*3.2)
    }
    const x=box.x+size,y=box.y+size
    ctx.fillStyle='rgba(2,19,17,.8)'
    ctx.beginPath()
    ctx.roundRect(box.x,box.y,box.width,box.height,size*.55)
    ctx.fill()
    if(prefix) {
      ctx.fillStyle='#d2ffa1'
      ctx.fillText(label,x,y)
    }
    ctx.fillStyle=white
    ctx.textAlign='center'
    for(const [i,line] of lines.entries()) {
      ctx.fillText(line,box.x+(box.width+prefix)/2,y+i*size*1.2,box.width-2*size-prefix)
    }
  }
  ctx.restore()
  return boxes
}
