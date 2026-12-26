import {Check, createElement, Trash2} from 'lucide'
import type {Layout, Note} from './annotations.ts'

const storageKey='microcosmos.annotation-presets.v1'
const keys=['name','scale','captions'] as const
type Inputs=Record<Note,HTMLInputElement>
type Preset={title:string,visible:Record<Note,boolean>,layout:Layout}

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

export function parsePresets(raw:string|null):Preset[] {
  if(!raw) return []
  let data:unknown
  try { data=JSON.parse(raw) } catch { return [] }
  if(!Array.isArray(data)) return []
  const titles=new Set<string>()
  const unit=(x:number)=>Number.isFinite(x) && x>=0 && x<=1
  return data.filter((p:Preset)=>{
    if(typeof p?.title!=='string' || !p.title || p.title!==p.title.trim() || p.title.length>32 || titles.has(p.title) ||
      !p.layout || typeof p.layout!=='object' || Array.isArray(p.layout)) return false
    for(const k of keys) {
      if(typeof p.visible?.[k]!=='boolean') return false
      const item=p.layout[k]
      if(item===undefined) continue
      if(!Number.isFinite(item?.size) || item.size<.6 || item.size>1.6 || !Number.isInteger(item.size*20)) return false
      if(item.center!==undefined && !(unit(item.center?.x) && unit(item.center?.y))) return false
    }
    titles.add(p.title)
    return true
  })
}

export function bindAnnotationPresets(layout:Layout,inputs:Inputs,applied:()=>void) {
  const get=(id:string)=>document.getElementById(id)!
  const menu=get('notePresets'),choices=get('noteChoices'),open=get('openPresets')
  const list=get('presetList'),heading=get('presetHeading'),form=get('presetForm')
  const add=get('newPreset')
  const name=get('presetName') as HTMLInputElement
  const confirm=get('presetConfirm'),action=get('confirmPreset'),error=get('presetError')
  let presets:Preset[]=[]
  let active:string|undefined

  function mode(view:'list'|'save'|'confirm') {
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
    if(items.length) render()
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
  function render() {
    mode('list')
    list.replaceChildren()
    for(const p of presets) {
      const row=document.createElement('div')
      const use=document.createElement('button'),remove=document.createElement('button')
      const label=document.createElement('span')
      label.textContent=use.title=p.title
      use.append(label)
      const matches=p.title===active && keys.every(k=>{
        const a=p.layout[k],b=layout[k]
        return inputs[k].checked===p.visible[k] && (a?.size??1)===(b?.size??1) &&
          a?.center?.x===b?.center?.x && a?.center?.y===b?.center?.y
      })
      if(matches) {
        use.setAttribute('aria-current','true')
        use.append(createElement(Check))
      }
      use.onclick=()=>{
        applyPreset(p,inputs,layout)
        active=p.title
        applied()
      }
      remove.title='删除预设「'+p.title+'」'
      remove.setAttribute('aria-label',remove.title)
      remove.append(createElement(Trash2))
      remove.onclick=()=>ask(p.title)
      row.append(use,remove)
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
    if(presets.length) render()
    else startSave()
  }
  get('presetBack').onclick=back
  add.onclick=startSave
  name.oninput=()=>{error.hidden=true}
  form.onsubmit=e=>{
    e.preventDefault()
    const title=name.value.trim()
    if(!title) { fail('请输入预设名称');name.focus();return }
    if(!read()) return
    const entry=capturePreset(title,inputs,layout)
    if(presets.some(p=>p.title===title)) ask(title,entry)
    else write([entry,...presets],title)
  }
  menu.onkeydown=e=>{
    if(e.key!=='Escape') return
    e.stopPropagation()
    if(!e.isComposing) back()
  }
  return menu
}
