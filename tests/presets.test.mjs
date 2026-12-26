import assert from 'node:assert/strict'
import test from 'node:test'
import {applyPreset,capturePreset,parsePresets} from '../src/annotationPresets.ts'

function inputs(mask) {
  return {name:{checked:!!(mask&1)},scale:{checked:!!(mask&2)},captions:{checked:!!(mask&4)}}
}

test('a saved layout restores every switch combination, including the geometry of hidden notes',()=>{
  for(let mask=0;mask<8;mask++) {
    const source=inputs(mask)
    const layout={name:{center:{x:0,y:.25},size:.6},scale:{size:1.6},captions:{center:{x:.7,y:1},size:.95}}
    const saved=capturePreset('右侧留白',source,layout)
    const [preset]=parsePresets(JSON.stringify([saved]))
    const target=inputs(7-mask),next={}
    applyPreset(preset,target,next)
    assert.deepEqual(target,source)
    assert.deepEqual(next,layout)
    assert.deepEqual(preset,saved)
    source.scale.checked=!source.scale.checked
    layout.name.center.x=.5
    next.captions.center.y=.2
    assert.equal(saved.visible.scale,!!(mask&2))
    assert.equal(saved.layout.name.center.x,0)
    assert.equal(preset.layout.captions.center.y,1)
  }
})

test('applying a preset replaces custom positions and sizes with defaults where omitted',()=>{
  const target=inputs(7),layout={name:{size:.9,center:{x:.7,y:.3}},scale:{size:.65}}
  const partial={name:{size:1.1}}
  applyPreset(capturePreset('仅名称',inputs(1),partial),target,layout)
  assert.deepEqual(layout,partial)
  assert.deepEqual(target,inputs(1))
  applyPreset(capturePreset('纯净',inputs(0),{}),target,layout)
  assert.deepEqual(layout,{})
  assert.deepEqual(target,inputs(0))
})

test('unreadable data, duplicate titles and invalid entries leave other presets usable',()=>{
  for(const raw of [null,'','[','null','{}','1']) assert.deepEqual(parsePresets(raw),[])
  const good=Array.from({length:21},(_,i)=>capturePreset('布局 '+i,inputs(5),{scale:{size:(60+5*i)/100}}))
  const first=good[0]
  const bad=[null,{},first,{...first,title:' '},{...first,title:'x'.repeat(33)},
    {...first,title:'a',visible:{...first.visible,scale:1}},{...first,title:'b',layout:[]}]
  for(const item of [null,{}, {size:'1'}, {size:.55}, {size:1.65}, {size:1.01}, {size:1,center:null},
    {size:1,center:{x:0}}, {size:1,center:{x:-.2,y:0}}, {size:1,center:{x:1,y:1.1}}]) {
    bad.push({...first,title:'坏数据 '+bad.length,layout:{captions:item}})
  }
  assert.deepEqual(parsePresets(JSON.stringify([first,...bad,...good.slice(1)])),good)
})
