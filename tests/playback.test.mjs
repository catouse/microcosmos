import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,divisionSample,mouth,step,stir,STEP} from '../src/sim.ts'
import {Camera} from '../src/camera.ts'
import {Field} from '../src/field.ts'
import {Playback} from '../src/playback.ts'
import {visibleMoments} from '../src/moments.ts'

function observe(species,offset=0,seed=26,alpha=.375) {
  const w=species==='paramecium'?divisionSample(seed).world:createWorld(seed)
  const field=new Field(w), camera=new Camera()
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
  return {w,field,camera,play,run,frame,alpha}
}

test('a manual inspection returns to the same damped shot without losing a paused selection',()=>{
  for(const species of ['rotifer','daphnia','tardigrade','volvox','paramecium']){
    const {camera,play,run,alpha,frame}=observe(species,1)
    run(173)
    play.cycleSpeed()
    play.cycleSpeed()
    play.select(105,225)
    const before=frame(), clip=play.clip
    camera.zoomTo(320,686,351)
    camera.pan(47,-18)
    for(let i=0;i<80;i++) camera.update(STEP,alpha,true)
    assert.ok(camera.inspecting && !camera.closeup)
    assert.equal(camera.view.zoom,320)
    camera.focusOffset=11
    camera.update(STEP,alpha,true)
    assert.ok(Math.abs(camera.view.focus-before.view.focus-11)<1e-8)
    const manual={...camera.view}
    camera.resumeCloseup()
    assert.deepEqual(camera.view,manual)
    for(let i=0;i<110;i++) camera.update(STEP,alpha,true)
    assert.ok(camera.closeup && !camera.inspecting && !camera.flight)
    before.view.focus+=11
    assert.deepEqual(frame(),before)
    assert.equal(play.position,173)
    assert.deepEqual(play.clip,{...clip,focus:11})
  }
})

test('manual framing survives seeks and looping, then rejoins the live tracking path after a resize',()=>{
  const manual=observe('daphnia',1), tracked=observe('daphnia',1)
  for(const o of [manual,tracked]){
    o.run(161)
    o.play.select(155,165)
    o.play.cycleSpeed()
  }
  const {camera,play,alpha}=manual
  camera.zoomTo(400)
  for(const o of [manual,tracked]){
    o.play.seek(155)
    o.camera.resize(390,844)
    o.play.reframe()
    o.play.move(alpha+18)
    for(let n=0;n<80;n++) o.camera.update(STEP,alpha)
  }
  assert.equal(camera.view.zoom,400)
  assert.ok(camera.inspecting)
  camera.resumeCloseup()
  for(let i=0;i<110;i++){
    for(const o of [manual,tracked]){
      const a=o.play.move(o.alpha+o.play.speed)
      o.alpha=a
      o.camera.update(STEP,a)
    }
    if(i===10) assert.ok(camera.flight,'looping should not snap a returning lens to the subject')
  }
  assert.ok(!camera.flight)
  assert.deepEqual(manual.frame(),tracked.frame())
  assert.deepEqual(play.clip,tracked.play.clip)
  camera.zoomTo(114)
  camera.detach()
  assert.ok(!camera.inspecting && !camera.path && !camera.follow)
})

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

test('warming the rail leaves the live field untouched and out-of-order seeks match linear playback',()=>{
  const rows=[
    ['rotifer',1,'捕获',228],
    ['paramecium',0,'分离',504],
    ['daphnia',1,'截留',153],
    ['tardigrade',1,'落爪',298],
    ['volvox',1,'90°',462]
  ]
  for(const [species,offset,label,tick] of rows) {
    const {play,frame,run}=observe(species,offset)
    run(0) // Resolve the final optical projection after the opening flight.
    const before=frame()
    play.prepare(Infinity)
    assert.deepEqual(frame(),before)
    assert.ok(play.moments.some(m=>m.frame===tick && m.label===label),species)
    for(const width of [263,310,512]) {
      const cues=visibleMoments(play.moments,play.start,play.end,width)
      assert.ok(cues.some(m=>m.frame===tick))
      for(let i=1;i<cues.length;i++) assert.ok((cues[i].frame-cues[i-1].frame)*width/play.end>=26)
    }
    const expected=observe(species,offset)
    const records=new Map([[0,before]])
    const ticks=[...play.moments.map(m=>m.frame),play.end]
    for(const t of ticks) {
      expected.run(t-expected.play.position)
      records.set(t,expected.frame())
    }
    const marks=structuredClone(play.moments)
    for(const t of [play.end,...ticks.reverse(),0,tick,play.end]) {
      play.seek(t)
      run(0)
      assert.deepEqual(frame(),records.get(t))
    }
    assert.deepEqual(play.moments,marks)
  }
})

test('a new current cancels predicted captures and moves fission and claw cues to the actual step',()=>{
  for(const [species,tick,label] of [['daphnia',87,'截留'],['rotifer',128,'捕获'],['paramecium',290,'分离'],['tardigrade',87,'落爪']]) {
    const {play,camera,w,run,frame}=observe(species)
    play.prepare(Infinity)
    const predicted=play.moments.find(m=>m.frame>tick && m.label===label)
    assert.ok(predicted)
    play.seek(tick)
    const a=camera.follow, at=a.prey??a
    stir(w,at.x,at.y,360,-198,130)
    play.record()
    assert.ok(!play.moments.some(m=>m.frame>tick))
    play.prepare(Infinity)
    const first=play.moments.find(m=>m.frame>tick)
    assert.equal(first.frame,tick+1)
    assert.equal(first.label,a.prey?'脱离':species==='paramecium'?'暂缓':'抓紧')
    assert.ok(!play.moments.some(m=>m.frame===predicted.frame && m.label===label))
    const revised=play.moments.find(m=>m.frame>tick && m.label===label)
    if(revised) assert.ok(revised.frame>predicted.frame)
    const check=revised?.frame??play.end
    play.seek(check)
    run(0)
    const state=frame()
    play.replay()
    run(check)
    assert.deepEqual(frame(),state)
  }
})

test('loop wrapping, stepping and fractional overshoot reproduce the same capture without drift',()=>{
  const {play,run,alpha,frame}=observe('daphnia',1)
  play.prepare(Infinity)
  play.select(146,159)
  assert.equal(play.speed,.5)
  play.seek(146)
  run(0)
  const beginning=frame()
  let fraction=alpha
  for(let i=0;i<32;i++) fraction=play.move(fraction+3.25)
  run(0)
  assert.equal(fraction,alpha)
  assert.deepEqual(frame(),beginning)
  fraction=play.move(fraction-1)
  assert.equal(play.position,158)
  fraction=play.move(fraction+1)
  assert.equal(play.position,146)
  fraction=play.move(fraction+39.875)
  assert.ok(fraction>=0 && fraction<1)
  assert.equal(play.elapsed(fraction),146.875*STEP)
  play.clearLoop()
  assert.equal(play.speed,1)
  play.cycleSpeed()
  play.cycleSpeed()
  play.select(play.end,play.end)
  assert.deepEqual(play.loop,{start:play.end-1,end:play.end})
  assert.equal(play.speed,.25)
  play.seek(play.end-1)
  fraction=play.move(alpha+9.875)
  assert.equal(play.elapsed(fraction),(play.end-.125)*STEP)
  play.replay()
  assert.equal(play.loop,null)
  assert.equal(play.speed,.25)
  assert.equal(play.position,0)
})

test('a long observation bounds the rail, keeps both seek limits and can branch after replay',()=>{
  const {play,w,run,camera}=observe('rotifer',90)
  const length=play.end
  run(220)
  w.feedRequested=camera.follow
  play.record()
  run(2080)
  play.prepare(Infinity)
  assert.ok(play.start>0 && play.end-play.start<=35/STEP)
  assert.ok(play.moments.every(m=>m.frame>=play.start && m.frame<=play.end))
  play.seek(-500)
  assert.equal(play.position,play.start)
  assert.equal(play.canBack,false)
  play.seek(1e6)
  assert.equal(play.position,play.end)
  play.replay()
  assert.equal(play.start,0)
  assert.equal(play.end,length)
  run(34)
  stir(w,0,0,110,20,68)
  play.record()
  play.prepare(Infinity)
  play.seek(301)
  assert.equal(camera.follow.lastFeed,undefined)
})

test('a 0.25× loop reaches the exact contact step despite fractional millisecond frame times',()=>{
  const {play:p,w}=observe('daphnia',1,26,0)
  p.select(121,199)
  p.cycleSpeed()
  assert.equal(p.speed,.25)
  p.seek(121)
  let fraction=0
  for(let i=0;i<752;i++) fraction=p.move(fraction+p.speed*(1-1e-13))
  assert.equal(p.position,153)
  assert.equal(fraction,0)
  assert.equal(p.elapsed(fraction),153*STEP)
  assert.ok(w.events.some(e=>e.kind==='strain' && e.tick===w.tick))
})

test('short loops preserve the exact in-point without repeated simulation or accumulating trim points',()=>{
  const {play,field,run,frame,camera,alpha}=observe('daphnia',1)
  run(139)
  const initial=frame()
  play.openLoop({start:139,end:145,rail:play.end,speed:.5,automatic:false})
  play.prepare(Infinity)
  const count=play.recent.size
  let steps=0
  const advect=field.advect.bind(field)
  field.advect=w=>{steps++;advect(w)}
  for(let i=0;i<40;i++){
    play.move(alpha+5)
    assert.equal(play.move(alpha+1),alpha)
    camera.update(STEP,alpha)
  }
  assert.equal(steps,40*5)
  assert.deepEqual(frame(),initial)
  for(let start=160;start>90;start--){
    play.select(start,200)
    play.seek(start)
    assert.ok(play.recent.size<=count)
  }
  play.clearLoop()
  assert.equal(play.recent.size,count-1)
  play.seek(139)
  camera.update(STEP,alpha)
  assert.deepEqual(frame(),initial)
})

test('rotating the screen reprojects the entire lens path, including the preview and loop entrance',()=>{
  for(const species of ['rotifer','paramecium','daphnia','tardigrade','volvox']) {
    const {play,camera,run,frame}=observe(species)
    play.prepare(Infinity)
    const marks=structuredClone(play.moments)
    play.seek(marks[0].frame)
    for(const [width,height] of [[390,844],[844,390],[1280,720]]) {
      camera.resize(width,height)
      play.reframe()
      for(const m of marks) {
        play.seek(m.frame)
        run(0)
        const at=frame()
        const start=Math.max(0,m.frame-59)
        play.seek(start)
        run(m.frame-start)
        assert.deepEqual(frame(),at)
      }
      assert.deepEqual(play.moments,marks)
    }
  }
})
