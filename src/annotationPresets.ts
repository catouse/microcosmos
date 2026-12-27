import {Check, createElement, Link, Trash2} from 'lucide'
import type {Layout, Note} from './annotations.ts'
import {keys, readLayout, validLayout, writeLayout, type AnnotationLayout} from './annotationLayout.ts'
import {observationUrl} from './clip.ts'
import type {Species} from './sim.ts'

const storageKey='microcosmos.annotation-presets.v1'
type Inputs=Record<Note,HTMLInputElement>
export type Preset=AnnotationLayout & {title:string}

// Store only switches and relative geometry. Text, scale readings, visible
// cues and safe margins belong to the destination shot.
export function captureLayout(inputs:Inputs,layout:Layout):AnnotationLayout {
  const visible={name:inputs.name.checked,scale:inputs.scale.checked,captions:inputs.captions.checked}
  return {visible,layout:structuredClone(layout)}
}

export function capturePreset(title:string,inputs:Inputs,layout:Layout):Preset {
  return {title,...captureLayout(inputs,layout)}
}

export function applyPreset(preset:AnnotationLayout,inputs:Inputs,layout:Layout) {
  for(const k of keys) {
    inputs[k].checked=preset.visible[k]
    if(preset.layout[k]) layout[k]=structuredClone(preset.layout[k])
    else delete layout[k]
  }
}

function validTitle(title:string) {
  return typeof title==='string' && !!title && title===title.trim() && title.length<=32
}

export function parsePresets(raw:string|null):Preset[] {
  if(!raw) return []
  let data:unknown
  try { data=JSON.parse(raw) } catch { return [] }
  if(!Array.isArray(data)) return []
  const titles=new Set<string>()
  return data.filter((p:Preset)=>{
    if(!validTitle(p?.title) || !validLayout(p) || titles.has(p.title)) return false
    titles.add(p.title)
    return true
  })
}

// Share a single layout on a fresh specimen. The fragment contains no
// recording, clip settings or other presets. Keep full coordinate precision.
export function presetLink(p:Preset,species:Species,base:string) {
  const url=observationUrl(base,species,26)
  const data=new URLSearchParams({preset:p.title})
  writeLayout(data,p)
  url.hash=data.toString()
  return url.href
}

export function readPreset(hash:string):Preset|null {
  if(!hash.startsWith('#preset=') || hash.length>1024) return null
  const data=new URLSearchParams(hash.slice(1))
  if(data.size!==keys.length+2) return null
  const title=data.get('preset')!
  if(!validTitle(title) || /[\x00-\x1f\x7f]/.test(title)) return null
  const notes=readLayout(data)
  return notes?{title,...notes}:null
}

function sameLayout(a:AnnotationLayout,b:AnnotationLayout) {
  return keys.every(k=>{
    const x=a.layout[k],y=b.layout[k]
    return a.visible[k]===b.visible[k] && (x?.size??1)===(y?.size??1) &&
      x?.center?.x===y?.center?.x && x?.center?.y===y?.center?.y
  })
}

// Clip URLs carry no preset name. Reuse an identical local layout or suggest
// a free name without replacing a different layout from the same specimen.
export function clipPreset(clip:Preset,presets:Preset[]):Preset {
  const match=presets.find(p=>sameLayout(p,clip))
  if(match) return match
  const titles=new Set(presets.map(p=>p.title))
  let title=clip.title
  for(let n=2;titles.has(title);n++) title=clip.title+' '+n
  return {...clip,title}
}

// The original and a local copy can look identical. Only an explicit choice
// should put the local copy first. Otherwise offer a different layout if possible.
export function comparisonChoice(clip:AnnotationLayout,current:AnnotationLayout,presets:Preset[],
  previous?:string,applied?:string) {
  const original=sameLayout(clip,current)
  const selected=presets.find(p=>p.title===applied && sameLayout(p,current))
  const match=selected??(original?undefined:presets.find(p=>sameLayout(p,current)))
  if(match) return {source:'local' as const,local:match}
  const local=presets.find(p=>p.title===previous)??presets.find(p=>!sameLayout(p,clip))??presets[0]
  return {source:original?'original' as const:undefined,local}
}

export function bindAnnotationPresets(layout:Layout,inputs:Inputs,applied:()=>void,share:(p:Preset)=>void) {
  const get=(id:string)=>document.getElementById(id)!
  const menu=get('notePresets'),choices=get('noteChoices'),open=get('openPresets')
  const list=get('presetList'),heading=get('presetHeading'),form=get('presetForm')
  const add=get('newPreset')
  const name=get('presetName') as HTMLInputElement
  const confirm=get('presetConfirm'),action=get('confirmPreset'),error=get('presetError')
  const bar=menu.querySelector<HTMLElement>('.presetBar')!,offer=get('presetOffer')
  const useShared=get('useShared'),closeShared=get('closeShared')
  let presets:Preset[]=[]
  let active:string|undefined
  let incoming:Preset|undefined
  let clip:Preset|undefined
  let appliedLocal:string|undefined

  function mode(view:'list'|'save'|'confirm'|'offer') {
    bar.hidden=view==='offer'
    offer.hidden=!incoming || (view!=='offer' && view!=='list')
    if(incoming && !offer.hidden) {
      useShared.textContent=incoming.title
      useShared.title='套用分享预设「'+incoming.title+'」'
      useShared.setAttribute('aria-label',useShared.title)
    }
    closeShared.hidden=view!=='offer'
    heading.hidden=list.hidden=view!=='list'
    form.hidden=view!=='save'
    confirm.hidden=view!=='confirm'
    error.hidden=true
  }
  function fail(text:string) {
    error.textContent=text
    error.hidden=false
  }
  function read() {
    try {
      presets=parsePresets(localStorage.getItem(storageKey))
      return true
    } catch {
      fail('浏览器未允许读取本地预设')
      return false
    }
  }
  function back() {
    if(list.hidden && presets.length) render()
    else {
      menu.hidden=true
      choices.hidden=false
      open.focus({preventScroll:true})
    }
  }
  function write(items:Preset[],selected:string|undefined) {
    try {
      localStorage.setItem(storageKey,JSON.stringify(items))
    } catch {
      fail('保存失败，请检查存储权限和空间')
      return
    }
    presets=items
    active=selected
    if(items.length || incoming || clip) render()
    else back()
  }
  function ask(title:string,replacement?:Preset) {
    mode('confirm')
    const verb=replacement?'替换':'删除'
    const text=confirm.querySelector('span')!
    text.textContent=text.title='「'+title+'」'
    action.textContent='确认'+verb
    action.setAttribute('aria-label','确认'+verb+'预设「'+title+'」')
    action.onclick=()=>{
      if(!read()) return
      const rest=presets.filter(p=>p.title!==title)
      if(replacement) write([replacement,...rest],title)
      else write(rest,active===title?undefined:active)
    }
    get('presetBack').focus({preventScroll:true})
  }
  function saved(p:Preset) {
    return presets.some(item=>item.title===p.title && sameLayout(item,p))
  }
  function apply(p:Preset) {
    applyPreset(p,inputs,layout)
    appliedLocal=active=p===clip?undefined:p.title
  }
  function compare(previous:string) {
    if(!clip) return
    const items=read()?presets:undefined
    return {clip,items,...comparisonChoice(clip,captureLayout(inputs,layout),items??[],previous,appliedLocal)}
  }
  function render() {
    if(clip) incoming=clipPreset(clip,presets)
    if(incoming && saved(incoming)) {
      active??=incoming.title
      incoming=undefined
    }
    mode('list')
    list.replaceChildren()
    const current=captureLayout(inputs,layout)
    for(const p of presets) {
      const row=document.createElement('div')
      const use=document.createElement('button'),remove=document.createElement('button')
      const label=document.createElement('span')
      label.textContent=use.title=p.title
      use.append(label)
      if(p.title===active && sameLayout(p,current)) {
        use.setAttribute('aria-current','true')
        use.append(createElement(Check))
      }
      use.onclick=()=>{
        apply(p)
        applied()
      }
      const link=document.createElement('button')
      link.title='分享预设「'+p.title+'」'
      link.setAttribute('aria-label',link.title)
      link.append(createElement(Link))
      link.onclick=()=>share(p)
      remove.title='删除预设「'+p.title+'」'
      remove.setAttribute('aria-label',remove.title)
      remove.append(createElement(Trash2))
      remove.onclick=()=>ask(p.title)
      row.append(use,link,remove)
      list.append(row)
    }
    list.scrollTop=0
    add.focus({preventScroll:true})
  }
  function startSave() {
    mode('save')
    let n=1
    while(presets.some(p=>p.title==='布局 '+n)) n++
    name.value='布局 '+n
    name.focus({preventScroll:true})
    name.select()
  }
  open.onclick=()=>{
    choices.hidden=true
    menu.hidden=false
    mode('list')
    add.hidden=!read()
    if(add.hidden) {
      presets=[]
      list.hidden=true
      get('presetBack').focus({preventScroll:true})
      return
    }
    if(presets.length || incoming || clip) render()
    else startSave()
  }
  get('presetBack').onclick=back
  add.onclick=startSave
  name.oninput=()=>{error.hidden=true}
  function save(entry:Preset) {
    if(!read()) return
    const existing=presets.find(p=>p.title===entry.title)
    if(entry===incoming && saved(entry)) {
      active=entry.title
      render()
    } else if(existing) ask(entry.title,entry)
    else write([entry,...presets],entry.title)
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const title=name.value.trim()
    if(!title) { fail('请输入预设名称');name.focus();return }
    save(capturePreset(title,inputs,layout))
  }
  function setClip(p?:Preset) {
    // Defer storage access until the recipient opens presets or comparison.
    clip=p
    appliedLocal=undefined
    incoming=undefined
    if(p) applyPreset(p,inputs,layout)
  }
  function receive(p:Preset) {
    applyPreset(p,inputs,layout)
    if(read() && saved(p)) {
      active=p.title
      return false
    }
    incoming=p
    choices.hidden=true
    menu.hidden=false
    mode('offer')
    return true
  }
  useShared.onclick=()=>{
    if(!incoming) return
    applyPreset(incoming,inputs,layout)
    appliedLocal=active=undefined
    applied()
  }
  get('saveShared').onclick=()=>{if(incoming) save(incoming)}
  closeShared.onclick=applied
  menu.onkeydown=e=>{
    if(e.key!=='Escape') return
    e.stopPropagation()
    if(!e.isComposing) {
      if(bar.hidden) applied()
      else back()
    }
  }
  return {menu,receive,setClip,compare,apply,get offering(){return !menu.hidden && !!bar.hidden}}
}
