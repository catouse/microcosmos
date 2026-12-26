import type {Layout, Note} from './annotations.ts'

export const keys=['name','scale','captions'] as const
export type AnnotationLayout={visible:Record<Note,boolean>,layout:Layout}

export function validLayout(p:AnnotationLayout) {
  if(!p.layout || typeof p.layout!=='object' || Array.isArray(p.layout)) return false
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

// Clip and preset links share only the switches and relative geometry.
// Keep hidden positions and full precision, even when the lens refits a note.
export function writeLayout(data:URLSearchParams,p:AnnotationLayout) {
  for(const k of keys) {
    const fields=[Number(p.visible[k])]
    const item=p.layout[k]
    if(item) fields.push(item.size)
    if(item?.center) fields.push(item.center.x,item.center.y)
    data.set(k,fields.join('_'))
  }
  data.set('v','1')
}

// A clean clip has no layout fields. Reject partial layouts as a unit.
export function readLayout(data:URLSearchParams):AnnotationLayout|undefined|null {
  if(!data.has('v') && !keys.some(k=>data.has(k))) return undefined
  if(data.get('v')!=='1' || data.getAll('v').length!==1) return null
  const visible={name:false,scale:false,captions:false},layout:Layout={}
  for(const k of keys) {
    const values=data.getAll(k)
    if(values.length!==1 || values[0].length>128) return null
    const fields=values[0].split('_')
    if(![1,2,4].includes(fields.length) || !/^[01]$/.test(fields[0]) ||
      fields.some(s=>!s.trim())) return null
    visible[k]=fields[0]==='1'
    if(fields.length>1) {
      const size=Number(fields[1])
      layout[k]=fields.length===2?{size}:{size,center:{x:Number(fields[2]),y:Number(fields[3])}}
    }
  }
  const result={visible,layout}
  return validLayout(result)?result:null
}
