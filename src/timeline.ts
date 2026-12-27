import {clamp, STEP} from './sim.ts'
import {visibleMoments} from './moments.ts'
import type {Playback} from './playback.ts'

const seconds=(frame:number)=>(frame*STEP).toFixed(3)+' s'

export function bindTimeline(paused:()=>boolean, jump:(frame:number,play?:boolean)=>void) {
  const root=document.getElementById('timeline')!
  const rail=document.getElementById('rail')!
  const track=rail.querySelector<HTMLElement>('.track')!
  const needle=rail.querySelector<HTMLElement>('.needle')!
  const marks=document.getElementById('marks')!
  const segment=document.getElementById('segment')!
  const hint=document.getElementById('preview')!
  const loop=document.getElementById('loop')!
  const actions=document.getElementById('selectionActions')!
  const input=(id:string)=>document.getElementById(id) as HTMLInputElement
  const seek=input('seek'), left=input('loopStart'), right=input('loopEnd')
  const startGrip=left.parentElement, endGrip=right.parentElement
  let p:Playback|null=null
  let drag:{id:number,mode:'start'|'end'|'select'|'seek',at:number,x:number,resume:boolean}|null=null
  let lastMarks:Playback['moments']|null=null
  let count=0, width=0, end=0
  let selection:Playback['loop']=null
  let buttons:HTMLButtonElement[]=[]
  let active:HTMLButtonElement|undefined
  // Reading layout after every lens and timecode write forces a new
  // layout pass. Re-measure on connection or when the rail changes size.
  window.addEventListener('resize',()=>{width=0})

  function percent(frame:number) {
    return 100*clamp((frame-p!.start)/(p!.end-p!.start))+'%'
  }
  function setRange(el:HTMLInputElement,min:number,max:number,frame:number) {
    if(+el.min!==min) el.min=String(min)
    if(+el.max!==max) el.max=String(max)
    if(el.valueAsNumber!==Math.round(frame)) el.valueAsNumber=Math.round(frame)
    const time=seconds(frame)
    if(el.getAttribute('aria-valuetext')!==time) el.setAttribute('aria-valuetext',time)
  }
  function draw(alpha:number) {
    if(!p) return
    const frame=p.elapsed(alpha)/STEP
    const w=width || rail.clientWidth
    if(w!==width || end!==p.end || lastMarks!==p.moments || count!==p.moments.length) {
      width=w
      end=p.end
      count=p.moments.length
      lastMarks=p.moments
      const cues=visibleMoments(p.moments,p.start,p.end,width)
      const edge=(tick:number)=>{
        const time=Math.round(tick*STEP)+'s'
        const room=width/(p!.end-p!.start)
        return cues.some(m=>Math.abs(m.frame-tick)*room < time.length*6+10)?'':time
      }
      rail.dataset.start=edge(p.start)
      rail.dataset.end=edge(p.end)
      const focus=document.activeElement
      buttons=cues.map(m=>{
        const b=document.createElement('button')
        b.dataset.frame=String(m.frame)
        b.dataset.action=m.description
        b.textContent=m.label
        b.style.left=percent(m.frame)
        b.setAttribute('aria-label',m.label+'，'+m.description+'，'+seconds(m.frame))
        b.onclick=e=>{if(!e.detail) scrub(m.frame)}
        return b
      })
      marks.replaceChildren(...buttons)
      if(focus instanceof HTMLButtonElement && focus.dataset.frame)
        buttons.find(b=>b.dataset.frame===focus.dataset.frame)?.focus({preventScroll:true})
    }
    const at=percent(frame)
    needle.style.left=at
    if(!p.loop) track.style.setProperty('--at',at)
    setRange(seek,p.start,p.end,clamp(frame,p.start,p.end))
    const current=buttons.find(b=>Math.abs(Number(b.dataset.frame)-frame)<6)
    if(active!==current) {
      active?.removeAttribute('aria-current')
      active=current
      active?.setAttribute('aria-current','true')
    }
    if(selection!==p.loop) {
      selection=p.loop
      actions.hidden=segment.hidden=!selection
      loop.ariaPressed=String(!!selection)
      loop.title=selection?'退出循环（L）':'循环慢放（L），拖动两端选取片段'
      if(selection) {
        const {start,end}=selection
        segment.style.left=percent(start)
        segment.style.right='calc(100% - '+percent(end)+')'
        setRange(left,p.start,end-1,start)
        setRange(right,start+1,p.end,end)
      }
    }
  }

  function scrub(frame:number) {
    if(!p) return
    if(p.loop && (frame<p.loop.start || frame>=p.loop.end)) p.clearLoop()
    jump(frame)
  }
  function trim(side:'start'|'end',frame:number) {
    if(!p?.loop) return
    if(side==='start') p.select(Math.min(frame,p.loop.end-1),p.loop.end)
    else p.select(p.loop.start,Math.max(frame,p.loop.start+1))
    jump(side==='start'?p.loop!.start:p.loop!.end-1)
  }
  seek.oninput=()=>scrub(seek.valueAsNumber)
  left.oninput=()=>trim('start',left.valueAsNumber)
  right.oninput=()=>trim('end',right.valueAsNumber)

  function point(e:PointerEvent) {
    const box=rail.getBoundingClientRect()
    const marker=(e.target as HTMLElement).closest('button')
    const t=clamp((e.clientX-box.left)/box.width)
    return marker && !drag ? Number(marker.dataset.frame) : Math.round(p!.start+t*(p!.end-p!.start))
  }
  function preview(frame:number,label='') {
    hint.textContent=(label?label+' · ':'')+seconds(frame)
    hint.style.left=percent(frame)
    hint.hidden=false
  }
  function adjust(e:PointerEvent) {
    if(!p || !drag || e.pointerId!==drag.id) return
    const {at,mode,x}=drag
    const delta=e.clientX-x
    const frame=Math.abs(delta)<3 ? at : mode==='start'||mode==='end' ?
      at+Math.round(delta/(width || rail.clientWidth)*(p.end-p.start)) : point(e)
    if(mode==='select') {
      if(at===frame) scrub(at)
      else {
        p.select(Math.min(at,frame),Math.max(at,frame))
        jump(frame>at?frame-1:frame)
      }
    } else if(mode==='seek') scrub(frame)
    else trim(mode,frame)
    const range=p.loop
    if(range && mode!=='seek') {
      preview(mode==='end'?range.end:mode==='start'?range.start:frame)
      hint.textContent=seconds(range.start)+' – '+seconds(range.end)
    } else preview(frame)
  }
  rail.onpointerdown=e=>{
    if(!p || drag || !e.isPrimary || e.button!==0) return
    e.preventDefault()
    if(document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const target=e.target as HTMLElement
    const mode=e.shiftKey?'select':p.loop && target===startGrip?'start':p.loop && target===endGrip?'end':'seek'
    const at=mode==='start'?p.loop!.start:mode==='end'?p.loop!.end:point(e)
    drag={id:e.pointerId,mode,at,x:e.clientX,resume:mode==='select'||!paused()}
    rail.setPointerCapture(e.pointerId)
    adjust(e)
  }
  rail.onpointermove=e=>{
    if(!p) return
    if(drag) return adjust(e)
    if(e.pointerType==='touch') return
    if(p.loop && (e.target===startGrip || e.target===endGrip))
      preview(e.target===startGrip?p.loop.start:p.loop.end,e.target===startGrip?'循环起点':'循环终点')
    else preview(point(e),(e.target as HTMLElement).dataset.action)
  }
  rail.onpointerleave=()=>{if(!drag) hint.hidden=true}
  rail.onlostpointercapture=e=>{
    if(!drag || drag.id!==e.pointerId) return
    if(p?.loop && drag.mode!=='seek' && drag.resume) jump(p.loop.start,true)
    drag=null
    hint.hidden=true
  }

  function connect(next:Playback|null) {
    p=next
    width=0
    root.hidden=!p
    hint.hidden=true
    drag=null
    lastMarks=null
    if(!p) {
      marks.replaceChildren()
      buttons=[]
      active=undefined
      selection=null
      actions.hidden=segment.hidden=true
      loop.ariaPressed='false'
      loop.title='循环慢放（L），拖动两端选取片段'
    }
  }
  return {connect,draw}
}
