import assert from 'node:assert/strict'
import test from 'node:test'
import {applyPreset,capturePreset,clipPreset,comparisonChoice,parsePresets,presetLink,readPreset} from '../src/annotationPresets.ts'
import {observations,readClip} from '../src/clip.ts'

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

const site='https://catouse.github.io/microcosmos/'

test('saving a received clip preserves the original switches, hidden geometry and positions after edits',()=>{
  const url=new URL(site+'?seed=26&view=filtering#clip=105-225&speed=0.25&name=1_0.9_0.8_0.28&scale=0_1.25_0.8_0.45&captions=1&v=1&tick=1&id=4')
  const received={...readClip(url).notes,title:'水蚤 · 片段布局'}
  const switches=inputs(0),layout={}
  applyPreset(received,switches,layout)
  switches.name.checked=false
  layout.name.center.x=.2
  layout.scale.size=1.6
  const current=capturePreset('我的调整',switches,layout)
  const saved=clipPreset(received,[current])
  const presets=parsePresets(JSON.stringify([saved,current]))
  assert.deepEqual(presets[0],{...readClip(url).notes,title:received.title})
  applyPreset(presets[0],switches,layout)
  assert.deepEqual(switches,inputs(5))
  assert.deepEqual(layout.scale,{size:1.25,center:{x:.8,y:.45}})
  assert.deepEqual(presets[1],current)
})

test('clip layouts reuse an equivalent preset and never overwrite a different one with the same name',()=>{
  const p=capturePreset('轮虫 · 片段布局',inputs(1),{scale:{size:.75}})
  const local=[capturePreset(p.title,inputs(1),{}),capturePreset(p.title+' 2',inputs(3),p.layout)]
  const next=clipPreset(p,local)
  assert.equal(next.title,p.title+' 3')
  assert.equal(clipPreset(p,[...local,next]),next)
  const named={...p,title:'我的取食布局'}
  assert.equal(clipPreset(p,[...local,named]),named)
  assert.equal(local.length,2)
})

test('comparison remembers the chosen source even when a local copy matches the shared layout',()=>{
  const clip=capturePreset('轮虫 · 片段布局',inputs(5),{scale:{size:.8}})
  const copy={...clip,title:'收藏'}
  const left=capturePreset('左侧',inputs(1),{name:{size:.9,center:{x:.2,y:.4}}})
  const off=capturePreset('无标注',inputs(0),{})
  const items=[copy,left,off]
  assert.deepEqual(comparisonChoice(clip,clip,items),{source:'original',local:left})
  assert.deepEqual(comparisonChoice(clip,clip,items,copy.title,copy.title),{source:'local',local:copy})
  assert.deepEqual(comparisonChoice(clip,clip,items,copy.title),{source:'original',local:copy})
  assert.deepEqual(comparisonChoice(clip,off,items,left.title),{source:'local',local:off})
  assert.deepEqual(comparisonChoice(clip,clip,items,off.title),{source:'original',local:off})
  assert.deepEqual(comparisonChoice(clip,clip,[copy]),{source:'original',local:copy})
  assert.deepEqual(comparisonChoice(clip,clip,[]),{source:'original',local:undefined})
})

test('comparison detects edits and rechecks deleted or replaced presets without changing either source',()=>{
  const clip=capturePreset('水蚤 · 片段布局',inputs(1),{scale:{size:.8}})
  const local=capturePreset('我的布局',inputs(1),{scale:{size:1.2}})
  const before=structuredClone([clip,local])
  const flags=inputs(0),layout={}
  for(const source of [clip,local,clip,local]) {
    applyPreset(source,flags,layout)
    assert.deepEqual(capturePreset(source.title,flags,layout),source)
  }
  layout.scale.size=1.3
  const edited=capturePreset(local.title,flags,layout)
  assert.deepEqual(comparisonChoice(clip,edited,[local],local.title,local.title),{source:undefined,local})
  assert.deepEqual(comparisonChoice(clip,local,[edited],local.title,local.title),{source:undefined,local:edited})
  assert.deepEqual(comparisonChoice(clip,local,[],local.title,local.title),{source:undefined,local:undefined})
  assert.deepEqual([clip,local],before)
})

test('preset links preserve hidden geometry and defaults exactly, independent of the source clip',()=>{
  const base='https://name:password@example.org/lens/?view=old&token=private#clip=1-90&actions=jets'
  for(const [species,[view]] of Object.entries(observations)) for(let mask=0;mask<8;mask++) {
    const p=capturePreset('绿藻 🌱 +#% & /?= 侧栏',inputs(mask),{
      name:{size:.6,center:{x:0,y:1}},scale:{size:1.6},captions:{size:.95,center:{x:1e-7,y:1/3}}
    })
    const link=presetLink(p,species,base),url=new URL(link)
    assert.ok(link.startsWith('https://example.org/lens/?seed=26&view='+view+'#preset='))
    assert.ok(!/password|private|clip=|actions=|jets/.test(link))
    assert.equal(readClip(url),null)
    const decoded=readPreset(url.hash)
    assert.deepEqual(decoded,p)
    assert.equal(presetLink(decoded,species,link),link)
    const target=inputs(7-mask),layout={}
    applyPreset(decoded,target,layout)
    assert.deepEqual(capturePreset(p.title,target,layout),p)
  }
})

test('offline shares use the public site and only include fields from the selected preset',()=>{
  const p=capturePreset('藻'.repeat(32),inputs(0),{})
  const link=presetLink({...p,debug:'private'},'daphnia','file:///some/local/file.html')
  assert.ok(link.startsWith(site+'?seed=26&view=filtering#preset='))
  assert.ok(!link.includes('local') && !link.includes('private'))
  assert.deepEqual(readPreset(new URL(link).hash),p)
})

test('damaged or partial links never load a partial layout',()=>{
  const valid='#preset=Demo&name=1_0.9_0.8_0.28&scale=0&captions=1_1.25&v=1'
  assert.equal(readPreset(valid).title,'Demo')
  for(let i=0;i<valid.length;i++) assert.equal(readPreset(valid.slice(0,i)),null)
  for(const raw of ['#clip=0-120',valid+'&scale=1',valid.replace('&scale=0',''),
    valid.replace('v=1','v=2'),valid.replace('Demo','+'),valid.replace('Demo','%00'),
    valid.replace('Demo','x'.repeat(33)),valid.replace('Demo','x'.repeat(2000))]) {
    assert.equal(readPreset(raw),null)
  }
  for(const bad of ['','2','true','0_','1_1_0','1_0.55','1_1.65','1_0.81','1_NaN',
    '1_1_0_1_2','1_1_-0.1_0','1_1_0_1.1','1_1_0_','1_1_Infinity_0','0_1_0_+']) {
    assert.equal(readPreset(valid.replace('scale=0','scale='+bad)),null)
  }
})
