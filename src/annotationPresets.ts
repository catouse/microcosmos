import {Check, createElement, Link, Trash2} from 'lucide'
import type {Layout, Note} from './annotations.ts'
import {observationUrl} from './clip.ts'
import type {Species} from './sim.ts'

const storageKey='microcosmos.annotation-presets.v1'
const keys=['name','scale','captions'] as const
type Inputs=Record<Note,HTMLInputElement>
export type Preset={title:string,visible:Record<Note,boolean>,layout:Layout}

// Store only switches and relative geometry. Text, scale readings, visible
// cues and safe margins belong to the destination shot.
export function capturePreset(title:string,inputs:Inputs,layout:Layout):Preset {
  const visible={name:inputs.name.checked,scale:inputs.scale.checked,captions:inputs.captions.checked}
  return {title,visible,layout:structuredClone(layout)}
}

export function applyPreset(preset:Preset,inputs:Inputs,layout:Layout) {
  for(const k of keys) {
    inputs[k].checked=preset.visible[k]
    if(preset.layout[k]) layout[k]=structuredClone(preset.layout[k])
    else delete layout[k]
  }
}

function validPreset(p:Preset) {
  if(typeof p?.title!=='string' || !p.title || p.title!==p.title.trim() || p.title.length>32 ||
    !p.layout || typeof p.layout!=='object' || Array.isArray(p.layout)) return false
  const unit=(x:number)=>Number.isFinite(x) && x>=0 && x<=1
  for(const k of keys) {
    if(typeof p.visible?.[k]!=='boolean') return false
    const item=p.layout[k]
    if(item===undefined) continue
    if(!Number.isFinite(item?.size) || item.size<.6 || item.size>1.6 || !Number.isInteger(item.size*20)) return false
    if(item.center!==undefined && !(unit(item.center?.x) && unit(item.center?.y))) return false
  }
  return true
}

export function parsePresets(raw:string|null):Preset[] {
  if(!raw) return []
  let data:unknown
  try { data=JSON.parse(raw) } catch { return [] }
  if(!Array.isArray(data)) return []
  const titles=new Set<string>()
  return data.filter((p:Preset)=>{
    if(!validPreset(p) || titles.has(p.title)) return false
    titles.add(p.title)
    return true
  })
}

// Share a single layout on a fresh specimen. The fragment contains no
// recording, clip settings or other presets. Keep full coordinate precision.
export function presetLink(p:Preset,species:Species,base:string) {
  const url=observationUrl(base,species,26)
  const data=new URLSearchParams({preset:p.title})
  for(const k of keys) {
    const fields=[Number(p.visible[k])]
    const item=p.layout[k]
    if(item) fields.push(item.size)
    if(item?.center) fields.push(item.center.x,item.center.y)
    data.set(k,fields.join('_'))
  }
  data.set('v','1') // A truncated link must not silently drop a note.
  url.hash=data.toString()
  return url.href
}

export function readPreset(hash:string):Preset|null {
  if(!hash.startsWith('#preset=') || hash.length>1024) return null
  const data=new URLSearchParams(hash.slice(1))
  if(data.size!==keys.length+2 || data.get('v')!=='1') return null
  const title=data.get('preset')!
  if(/[\x00-\x1f\x7f]/.test(title)) return null
  const visible={name:false,scale:false,captions:false},layout:Layout={}
  for(const k of keys) {
    const fields=data.get(k)?.split('_')
    if(!fields || ![1,2,4].includes(fields.length) || !/^[01]$/.test(fields[0]) ||
      fields.some(s=>!s.trim())) return null
    visible[k]=fields[0]==='1'
    if(fields.length>1) {
      const size=Number(fields[1])
      layout[k]=fields.length===2?{size}:{size,center:{x:Number(fields[2]),y:Number(fields[3])}}
    }
  }
  const result={title,visible,layout}
  return validPreset(result)?result:null
}

function sameLayout(a:Preset,b:Preset) {
  return keys.every(k=>{
    const x=a.layout[k],y=b.layout[k]
    return a.visible[k]===b.visible[k] && (x?.size??1)===(y?.size??1) &&
      x?.center?.x===y?.center?.x && x?.center?.y===y?.center?.y
  })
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

  function mode(view:'list'|'save'|'confirm'|'offer') {
    bar.hidden=view==='offer'
    offer.hidden=!incoming || (view!=='offer' && view!=='list')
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
    if(items.length || incoming) render()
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
  function render() {
    if(incoming && saved(incoming)) incoming=undefined
    mode('list')
    list.replaceChildren()
    const current=capturePreset('',inputs,layout)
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
        applyPreset(p,inputs,layout)
        active=p.title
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
    if(presets.length || incoming) render()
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
  function receive(p:Preset) {
    applyPreset(p,inputs,layout)
    if(read() && saved(p)) {
      active=p.title
      return false
    }
    incoming=p
    useShared.textContent=p.title
    useShared.title='套用分享预设「'+p.title+'」'
    useShared.setAttribute('aria-label',useShared.title)
    choices.hidden=true
    menu.hidden=false
    mode('offer')
    return true
  }
  useShared.onclick=()=>{
    if(!incoming) return
    applyPreset(incoming,inputs,layout)
    active=undefined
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
  return {menu,receive,get offering(){return !menu.hidden && !!bar.hidden}}
}
