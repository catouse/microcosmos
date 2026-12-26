import type {Boxes, Layout, Note} from './annotations.ts'
import {bindAnnotationPresets, type Preset} from './annotationPresets.ts'
import {clamp} from './sim.ts'

export function bindAnnotationEditor(lens:HTMLCanvasElement,inputs:Record<Note,HTMLInputElement>,changed:()=>void,share:(p:Preset)=>void) {
  const panel=document.getElementById('annotations')!
  const toggle=document.getElementById('annotate')!
  const visibility=document.getElementById('toggleNotes')!
  const preview=document.getElementById('annotationPreview')!
  const choices=document.getElementById('noteChoices')!
  const tools=document.getElementById('noteTools')!
  const size=document.getElementById('noteSize') as HTMLInputElement
  const targets=document.getElementById('annotationTargets')!
  const buttons=targets.querySelectorAll('button')
  const titles={name:'名称',scale:'比例尺',captions:'字幕'}
  const layout:Layout={}
  const presets=bindAnnotationPresets(layout,inputs,()=>{
    show(false)
    showNotes(true)
    toggle.focus({preventScroll:true})
  },share)
  let selected:Note|undefined
  let boxes:Boxes={}
  let drag:{id:number,x:number,y:number,original:Layout[Note]}|undefined

  function showSize() {
    const value=size.value+'%'
    size.setAttribute('aria-valuetext',value)
    tools.querySelector('output')!.value=value
  }
  function show(open:boolean,key?:Note) {
    drag=undefined
    selected=key
    for(const b of buttons) b.ariaPressed=String(b.dataset.note===key)
    choices.hidden=!!key
    tools.hidden=!key
    presets.menu.hidden=true
    if(key) {
      tools.querySelector('label')!.textContent=titles[key]+'大小'
      size.value=String(Math.round((layout[key]?.size??1)*100))
      showSize()
    }
    panel.hidden=!open
    toggle.setAttribute('aria-expanded',String(open))
  }
  function receive(p:Preset) {
    show(true)
    if(!presets.receive(p)) show(false)
    changed()
  }
  // Temporarily hide the ink without disturbing the switches or moving the
  // lens controls. On return the preview samples the current frame again.
  function showNotes(visible:boolean) {
    visibility.ariaPressed=String(visible)
    visibility.ariaLabel=visible?'隐藏标注':'显示标注'
    visibility.title=visible?'隐藏标注，查看纯净画面':'显示标注'
    preview.ariaHidden=String(!visible)
    if(!visible) update({})
    changed()
  }
  function setClip(p?:Preset) {
    if(!p && visibility.hidden) return
    visibility.hidden=!p
    presets.setClip(p)
    if(!p && visibility.ariaPressed==='false') {
      for(const input of Object.values(inputs)) input.checked=false
    }
    showNotes(true)
  }
  visibility.onclick=()=>showNotes(visibility.ariaPressed!=='true')
  toggle.onclick=()=>show(!!panel.hidden || !!selected || presets.offering)
  choices.onchange=()=>showNotes(true)
  size.oninput=()=>{
    if(!selected) return
    layout[selected]={...layout[selected],size:size.valueAsNumber/100}
    showSize()
    changed()
  }
  document.getElementById('noteReset')!.onclick=()=>{
    if(!selected) return
    delete layout[selected]
    show(true,selected)
    changed()
  }
  document.getElementById('noteDone')!.onclick=()=>show(false)

  function move(key:Note,x:number,y:number) {
    const center={x:clamp(x/lens.clientWidth),y:clamp(y/lens.clientHeight)}
    layout[key]={center,size:layout[key]?.size??1}
    changed()
  }
  // Only the visible ink has a hit target. Pointer capture keeps a drag from
  // turning into a pan or a current when the pointer leaves the annotation.
  for(const b of buttons) {
    const key=b.dataset.note as Note
    b.title='拖动调整位置，点按调整大小'
    b.onpointerdown=e=>{
      const box=boxes[key]
      if(!box || drag || e.button!==0 || !e.isPrimary) return
      b.setPointerCapture(e.pointerId)
      show(true,key)
      drag={id:e.pointerId,x:box.x+box.width/2-e.clientX,y:box.y+box.height/2-e.clientY,original:layout[key]}
    }
    b.onpointermove=e=>{
      if(drag?.id===e.pointerId) move(key,e.clientX+drag.x,e.clientY+drag.y)
    }
    b.onpointercancel=e=>{
      if(drag?.id!==e.pointerId) return
      layout[key]=drag.original
      drag=undefined
      changed()
    }
    b.onlostpointercapture=b.onpointerup=e=>{
      if(drag?.id===e.pointerId) drag=undefined
    }
    b.onclick=e=>{
      if(!e.detail) {
        show(true,key)
        size.focus({preventScroll:true})
      }
    }
    b.onkeydown=e=>{
      const box=boxes[key]
      if(!box || !e.key.startsWith('Arrow') || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      e.stopPropagation()
      show(true,key)
      const step=e.shiftKey?10:1
      const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0
      const dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0
      move(key,box.x+box.width/2+dx,box.y+box.height/2+dy)
    }
  }

  function update(next:Boxes) {
    boxes=next
    targets.hidden=!boxes.name && !boxes.scale && !boxes.captions
    for(const b of buttons) {
      const box=boxes[b.dataset.note as Note]
      b.hidden=!box
      if(!box) continue
      b.style.left=box.x+box.width/2+'px'
      b.style.top=box.y+box.height/2+'px'
      b.style.width=box.width+8+'px'
      b.style.height=box.height+8+'px'
    }
  }
  return {layout,show,receive,setClip,update,get offering(){return presets.offering},
    get dragging(){return !!drag || !!selected && size.matches(':active')}}
}
