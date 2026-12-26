import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,divisionSample,mouth,step,stir,STEP} from '../src/sim.ts'
import {Camera} from '../src/camera.ts'
import {Field} from '../src/field.ts'
import {Playback} from '../src/playback.ts'

function observe(species,offset=0,seed=26) {
  const w=species==='paramecium'?divisionSample(seed).world:createWorld(seed)
  const field=new Field(w), camera=new Camera(), alpha=.375
  for(let i=0;i<offset;i++) { step(w);field.advect(w) }
  camera.resize(1280,720)
  camera.travel(w.animals.find(a=>a.species===species),true,true)
  camera.update(STEP,alpha)
  const play=new Playback(w,field,camera,alpha)
  function run(n) {
    for(let i=0;i<n;i++) play.advance()
    camera.update(STEP,alpha)
  }
  function frame() {
    const {random,...state}=w
    assert.ok(w.animals.includes(camera.follow))
    for(const d of field.motes) if(d.source) assert.ok(w.animals.includes(d.source))
    for(const a of w.animals) {
      if(a.prey) assert.equal(a.prey,w.cells.find(c=>c.owner===a.id))
      if(a.daughter) assert.ok(w.animals.includes(a.daughter))
    }
    return {scene:structuredClone(state),seed:random.state,motes:field.snapshot(),view:{...camera.view}}
  }
  return {w,camera,play,run,frame,alpha}
}

test('all five close-ups step backwards and forwards across a key movement and replay the identical field',()=>{
  for(const [species,tick] of [['rotifer',229],['paramecium',504],['daphnia',154],['tardigrade',277],['volvox',240]]) {
    const {w,camera,play,run,frame,alpha}=observe(species)
    const start=w.tick
    assert.ok(!play.canBack)
    play.back()
    assert.equal(w.tick,start)
    run(tick-1)
    const before=frame()
    run(1)
    const during=frame()
    if(species==='paramecium') assert.ok(camera.follow.daughter)
    if(species==='daphnia') assert.ok(w.events.some(e=>e.kind==='strain' && e.tick===w.tick))
    if(species==='rotifer') assert.ok(camera.follow.swallowed)
    play.back()
    camera.update(STEP,alpha,true)
    assert.equal(w.tick,start+tick-1)
    assert.deepEqual(frame(),before)
    run(1)
    assert.deepEqual(frame(),during)
    play.cycleSpeed()
    play.replay()
    assert.equal(play.speed,.5)
    assert.equal(play.elapsed(alpha),0)
    run(tick)
    assert.equal(play.elapsed(alpha),tick*STEP)
    assert.deepEqual(frame(),during)
  }
})

test('a replay at a different speed reproduces a jet, a released meal and a subsequent feed',()=>{
  const {w,camera,play,run,frame}=observe('daphnia',83,52)
  const start=w.tick, id=camera.follow.id
  run(82)
  const c=camera.follow.prey
  stir(w,c.x,c.y,273,-151,96)
  play.record()
  run(7)
  assert.ok(w.events.some(e=>e.actor===id && e.kind==='interrupted'))
  const escaped=frame()
  run(152)
  w.feedRequested=camera.follow
  play.record()
  run(239)
  assert.equal(camera.follow.lastFeed,start+241)
  const later=frame()
  for(const speed of [.5,.25,.1,1]) {
    play.cycleSpeed()
    assert.equal(play.speed,speed)
  }
  play.replay()
  run(89)
  assert.deepEqual(frame(),escaped)
  run(391)
  assert.deepEqual(frame(),later)
  play.replay()
  run(11)
  stir(w,0,0,37,12,100)
  play.record()
  run(469)
  assert.equal(camera.follow.lastFeed,undefined)
  assert.ok(!w.events.some(e=>e.actor===id && e.kind==='interrupted'))
})

test('replaying keeps optical controls and a changed viewport, with no effect on the simulation',()=>{
  const {w,camera,play,run,alpha}=observe('rotifer',180)
  camera.view.light=.74
  camera.focusOffset=-34
  const lip=mouth(camera.follow,1)
  stir(w,lip.x,lip.y,380,-101,90)
  play.record()
  run(30)
  const source={...camera.follow}
  camera.resize(390,844)
  play.replay()
  run(30)
  assert.deepEqual(camera.follow,source)
  assert.equal(camera.view.light,.74)
  assert.equal(camera.focusOffset,-34)
  assert.equal(camera.view.width,390)
  assert.equal(camera.view.height,844)
  assert.equal(camera.path.width,390)
  assert.equal(play.elapsed(alpha),.5)
})

test('the opening frame survives eviction of earlier step checkpoints in a long close-up',()=>{
  const {w,play,run,frame}=observe('tardigrade',57,108)
  run(60)
  const early=frame()
  run(2016)
  const late=frame()
  play.back()
  run(1)
  assert.deepEqual(frame(),late)
  play.replay()
  assert.equal(w.tick,57)
  assert.equal(play.canBack,false)
  run(60)
  assert.deepEqual(frame(),early)
})

test('rotating a paused view keeps the same point under the lens across repeated backward steps',()=>{
  const {camera,play,run,frame,alpha}=observe('daphnia')
  run(154)
  const {x,y,focus}=camera.view
  camera.resize(390,844)
  camera.update(STEP,alpha,true)
  assert.deepEqual([camera.view.x,camera.view.y,camera.view.focus],[x,y,focus])
  const portrait=frame()
  for(let i=0;i<20;i++) play.back()
  run(20)
  assert.deepEqual(frame(),portrait)
})

test('multiple strokes per step replay in order through a checkpoint without double-applying the current',()=>{
  const {w,camera,play,run,frame}=observe('tardigrade')
  run(18)
  for(let i=0;i<13;i++){
    const a=camera.follow
    for(let j=0;j<4;j++) {
      stir(w,a.x+j*9,a.y-i*3,140+i*15,80-j*24,112)
      play.record()
    }
    run(1)
  }
  assert.equal(w.eddies.length,32)
  assert.ok(camera.follow.alarm>0)
  const braced=frame()
  for(let j=0;j<10;j++) play.back()
  run(10)
  assert.deepEqual(frame(),braced)
  play.replay()
  run(31)
  assert.deepEqual(frame(),braced)
})
