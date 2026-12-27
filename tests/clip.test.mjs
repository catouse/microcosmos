import assert from 'node:assert/strict'
import test from 'node:test'
import {Camera} from '../src/camera.ts'
import {clipLink, openClip, readClip} from '../src/clip.ts'
import {Field} from '../src/field.ts'
import {Playback, Recording} from '../src/playback.ts'
import {createWorld, divisionSample, STEP, step, stir} from '../src/sim.ts'

const base='https://catouse.github.io/microcosmos/'

function scene(species,seed=26,id) {
  const world=species==='paramecium'?divisionSample(seed,id).world:createWorld(seed)
  const field=new Field(world), camera=new Camera(), recording=new Recording()
  const next=()=>{step(world);field.advect(world)}
  if(!world.tick) next()
  function follow(alpha=0) {
    camera.resize(1280,720)
    camera.travel(world.animals.find(a=>a.species===species && (!id || a.id===id)),true,true)
    camera.update(STEP,alpha)
    return new Playback(world,field,camera,alpha,recording)
  }
  return {world,field,camera,recording,follow,next}
}

function state({world,field,camera},alpha) {
  camera.update(STEP,alpha,true)
  const {random,...simulation}=world
  return structuredClone({simulation,rng:random.state,field:field.snapshot(),
    path:camera.path,view:camera.view,subject:camera.follow.id})
}

async function reopen(playback,width=1280,height=720) {
  const url=clipLink(playback.clip,base+'?seed=999&tracking=example#stale')
  assert.ok(!url.includes('tracking') && !url.includes('stale'))
  const clip=readClip(new URL(url))
  assert.ok(clip)
  const restored=await openClip(clip,width,height)
  assert.deepEqual(restored.playback.loop,playback.loop)
  assert.equal(restored.playback.speed,playback.speed)
  assert.equal(restored.playback.position,playback.loop.start)
  assert.equal(restored.playback.end,playback.end)
  assert.equal(restored.playback.start,playback.start)
  assert.equal(clipLink(restored.playback.clip,base),url)
  return restored
}

test('a selected inspection keeps its framing in exports and links, then returns to the original path',async()=>{
  const original=scene('daphnia'),p=original.follow(.375)
  p.select(154,170)
  p.seek(161)
  const camera=original.camera
  camera.focusOffset=-7
  const tracked=state(original,.375)
  const link=clipLink(p.clip,base)
  camera.zoomTo(185,655,351)
  camera.pan(31,-15)
  for(let i=0;i<90;i++) camera.update(STEP,.375,true)
  const manual={...camera.view}
  const copy=await reopen(p)
  assert.equal(copy.camera.inspecting,true)
  copy.playback.seek(161)
  copy.camera.update(STEP,.375,true)
  const exported=Array.from(p.selectionFrames(16),s=>({...s.camera.view}))[7]
  for(const v of [copy.camera.view,exported]) {
    for(const key of ['x','y','zoom','focus','scale']) assert.ok(Math.abs(v[key]-manual[key])<1e-8,key)
  }
  copy.camera.resumeCloseup(true)
  copy.camera.update(STEP,.375,true)
  assert.deepEqual(state(copy,.375),tracked)
  assert.equal(clipLink(copy.playback.clip,base),link)
  for(const lens of ['1_0','100_0_Infinity','401_3_50','12_3_1e38','0_0_0'])
    assert.equal(readClip(new URL(link+'&lens='+lens)),null)
})

test('panning against the edge of the drop cannot build up hidden drag or break a shared view',async()=>{
  const {camera,follow}=scene('daphnia'),p=follow()
  p.select(132,200)
  p.seek(161)
  const settle=()=>{for(let i=0;i<80;i++) camera.update(STEP,0,true)}
  settle()
  camera.zoomTo(1)
  settle()
  for(let i=0;i<5;i++) camera.pan(730,0)
  settle()
  assert.ok(Math.abs(camera.view.x)<1e-6)
  camera.zoomTo(60)
  settle()
  assert.ok(Math.hypot(camera.view.x,camera.view.y)<1e-6)
  camera.pan(-65,0)
  settle()
  assert.ok(Math.abs(camera.view.x*camera.view.scale-65)<.01)
  await reopen(p)
})

test('all five shared close-ups start at the in-point and repeat the exact marked frames',async()=>{
  for(const [species,tick,rate] of [
    ['daphnia',153,.25],['paramecium',504,.5],['rotifer',228,.1],['tardigrade',298,1],['volvox',462,.25]
  ]) {
    const original=scene(species)
    const p=original.follow()
    assert.equal(p.clip,null)
    original.camera.view.light=.87
    original.camera.focusOffset=13
    p.select(tick-24,tick+28)
    while(p.speed!==rate) p.cycleSpeed()
    const restored=await reopen(p), copy=restored.playback
    assert.ok(clipLink(p.clip,base).length<150)
    p.seek(tick-24)
    const initial=state(original,0)
    assert.deepEqual(state(restored,0),initial)
    const expected=p.move(24)
    assert.equal(copy.move(24),expected)
    assert.deepEqual(state(restored,0),state(original,0))
    assert.equal(copy.move(28),0)
    assert.deepEqual(state(restored,0),initial)
    p.clearLoop()
    copy.clearLoop()
    assert.equal(copy.speed,p.speed)
  }
})

test('share preserves the chosen individual, elapsed pond time, exact phase, strokes and targeted food',async()=>{
  const original=scene('daphnia',52,17)
  const {world:w,recording,next}=original
  for(let i=0;i<82;i++) {
    if(i===6) {
      w.feedRequested=w.animals[0]
      recording.record(w)
    }
    if(i===32) {
      stir(w,122.375,83.535,300,-181,127.25)
      recording.record(w)
    }
    next()
  }
  const alpha=.3535764571237705
  const p=original.follow(alpha)
  p.seek(4)
  w.feedRequested=original.camera.follow
  p.record()
  p.seek(12)
  const cell=original.camera.follow.prey
  assert.ok(cell)
  for(let i=0;i<37;i++) {
    stir(w,cell.x+i*.31,cell.y-i*.17,333+i*19,-195,128)
    p.record()
  }
  p.seek(14)
  assert.ok(w.events.some(e=>e.kind==='interrupted' && e.actor===17))
  p.seek(70)
  stir(w,-33,172,-22,127,100)
  p.record()
  p.select(7,63)
  const restored=await reopen(p)
  const copy=restored.playback
  assert.equal(copy.startAlpha,alpha)
  assert.equal(copy.recording.actions.size,4)
  assert.equal(copy.recording.actions.get(p.clip.tick+12).jets.length,32)
  for(const t of [7,13,14,37,61,12,13,7]) {
    p.seek(t)
    copy.seek(t)
    assert.deepEqual(state(restored,alpha),state(original,alpha))
  }
  copy.seek(8)
  copy.finish()
  assert.ok(!copy.recording.actions.has(p.clip.tick+12))
  assert.equal(copy.recording.actions.size,3)
})

test('expired rail history, a single-frame selection and a different aspect ratio survive sharing',async()=>{
  const original=scene('paramecium',108,6)
  const p=original.follow(.625)
  for(let i=0;i<2220;i++) p.advance()
  assert.ok(p.start>0)
  p.select(p.start,p.start+1)
  p.seek(p.start)
  const restored=await reopen(p,390,844)
  const copy=restored.playback
  assert.equal(restored.camera.view.width,390)
  assert.equal(restored.camera.follow.id,6)
  assert.equal(copy.move(.625+35),.625)
  assert.equal(copy.position,p.start)
  const current=state(restored,.625),source=state(original,.625)
  assert.deepEqual(current.simulation,source.simulation)
  assert.deepEqual(current.field,source.field)
  copy.replay()
  assert.equal(copy.loop,null)
  assert.equal(copy.position,0)
  assert.equal(copy.end,600)
})

test('a change of current after opening a shared clip replaces future actions when sharing again',async()=>{
  const original=scene('rotifer',26)
  const p=original.follow()
  p.seek(124)
  const a=original.camera.follow
  stir(original.world,a.prey.x,a.prey.y,340,220,129)
  p.record()
  p.select(76,187)
  const loaded=await reopen(p)
  const copy=loaded.playback
  copy.seek(86)
  const food=loaded.camera.follow.prey
  stir(loaded.world,food.x,food.y,-386,-71,110)
  copy.record()
  copy.select(80,110)
  copy.cycleSpeed()
  const again=await reopen(copy)
  assert.deepEqual([...again.playback.recording.actions.keys()],[copy.clip.tick+86])
  copy.seek(94)
  again.playback.seek(94)
  assert.deepEqual(state(again,0),state(loaded,0))
})

test('consecutive drag samples reuse motion data losslessly across ticks and gaps',()=>{
  const {world,recording,follow}=scene('rotifer')
  const p=follow()
  for(const frame of [0,1,2,7,8,16]) {
    p.seek(frame)
    for(let i=0;i<6;i++) {
      const vx=i<3?87.37:-173.2, radius=i===4?102.8125:88
      stir(world,22.491+i*3.11,-106.32-frame*.7,vx,213.53,radius)
    }
    if(frame===1) world.feedRequested=world.animals[3]
    p.record()
  }
  p.select(0,37)
  const link=clipLink(p.clip,base)
  const restored=readClip(new URL(link))
  assert.deepEqual(restored.recording.actions,recording.actions)
  assert.equal(clipLink(restored,base),link)
  assert.ok(link.length<1600)
})

test('a clip can include the current layout once without changing subsequent clean shares',async()=>{
  const original=scene('daphnia'),p=original.follow(.625)
  original.camera.view.light=.87
  original.camera.focusOffset=-13
  stir(original.world,22,-106,38,77,88)
  p.record()
  p.select(105,225)
  while(p.speed!==.25) p.cycleSpeed()
  const clean=clipLink(p.clip,base)
  const layout={name:{size:.6,center:{x:0,y:1/3}},scale:{size:1.6},captions:{size:.95,center:{x:1e-7,y:1}}}
  for(let mask=0;mask<8;mask++) {
    const visible={name:!!(mask&1),scale:!!(mask&2),captions:!!(mask&4)}
    const link=clipLink(p.clip,'file:///local.html',{title:'private',visible,layout})
    assert.ok(link.startsWith(base) && !/private|preset=/.test(link))
    const c=readClip(new URL(link))
    assert.deepEqual(c.notes,{visible,layout})
    assert.equal(clipLink(c,link,c.notes),link)
    assert.equal(clipLink(c,link),clean)
    assert.equal(readClip(new URL(clean)).notes,undefined)
  }
  const notes={visible:{name:true,scale:false,captions:true},layout}
  const c=readClip(new URL(clipLink(p.clip,base,notes)))
  const restored=await openClip(c,390,844),copy=restored.playback
  assert.equal(clipLink(copy.clip,base),clean)
  assert.equal(copy.position,105)
  assert.equal(copy.speed,.25)
  assert.equal(copy.caption(c.alpha).label,'引流')
  copy.move(c.alpha+48)
  assert.equal(copy.caption(c.alpha).label,'截留')
  copy.move(c.alpha+72)
  assert.equal(copy.position,105)
  assert.equal(copy.caption(c.alpha).label,'引流')
})

test('old clip URLs stay identical and incomplete or ambiguous layouts cannot be applied',()=>{
  const clean=base+'?seed=26&view=filtering#clip=105-225&speed=0.25&tick=1&id=4'
  const clip=readClip(new URL(clean))
  const notes={visible:{name:false,scale:true,captions:true},layout:{scale:{size:.85}}}
  const link=clipLink(clip,clean,notes)
  assert.equal(clipLink(clip,link),clean)
  assert.deepEqual(readClip(new URL(link)).notes,notes)
  for(const field of ['name=0','scale=1_0.85','captions=1','v=1']) {
    assert.equal(readClip(new URL(link.replace('&'+field,''))),null)
    assert.equal(readClip(new URL(link+'&'+field)),null)
  }
  for(const bad of ['','2','0_0.55','1_1.65','1_1_0','1_1_0_NaN','1_1_-1_1','1_1_2_0','1_1_0_0_1'])
    assert.equal(readClip(new URL(link.replace('name=0','name='+bad))),null)
  assert.equal(readClip(new URL(link.replace('v=1','v=2'))),null)
  assert.equal(readClip(new URL(link.slice(0,link.indexOf('&tick')))),null)
})

test('offline files produce public links and bad or excessive parameters cannot launch a replay',async()=>{
  const original=scene('daphnia'),p=original.follow()
  p.select(105,225)
  const link=clipLink(p.clip,'file:///private/tmp/local/microcosmos.html')
  assert.ok(link.startsWith(base+'?seed=26&view=filtering#clip=105-225&speed=0.5'))
  for(const [from,to] of [['105-225','105-105'],['105-225','-1-75'],['105-225','0-601'],
    ['speed=0.5','speed=5'],['filtering','nope'],['tick=1','tick=1e100'],
    ['tick=1','tick=5.9'],['tick=1','tick=0'],['id=4','id=-4'],['seed=26','seed=NaN']])
    assert.equal(readClip(new URL(link.replace(from,to))),null,to)
  for(const suffix of ['&light=24','&focus=171','&rail=630','&alpha=1','&alpha=NaN',
    '&actions=','&actions=bad!','&actions=AAAA','&actions='+'A'.repeat(270000)])
    assert.equal(readClip(new URL(link+suffix)),null)
  await assert.rejects(openClip(readClip(new URL(link.replace('id=4','id=3'))),1280,720))
  assert.throws(()=>clipLink({...p.clip,tick:1e8},base))
  original.recording.set(10,4,[])
  const feed=clipLink(p.clip,base)
  assert.equal(readClip(new URL(feed.slice(0,feed.indexOf('actions=')+12))),null)
  for(const id of [3,4,999]) {
    original.recording.set(20,id,[])
    await assert.rejects(openClip(readClip(new URL(clipLink(p.clip,base))),1280,720))
  }
})
