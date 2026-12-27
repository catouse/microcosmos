import assert from 'node:assert/strict'
import test from 'node:test'
import {antennaStroke, clawTarget, createWorld, current, MAX_CURRENT, mouth, point, step, STEP, stir} from '../src/sim.ts'
import {flowSize, sampleFlow} from '../src/optics.ts'
import {scaleAtOne, toWorld} from '../src/camera.ts'
import {WaterStroke} from '../src/flow.ts'
import {Recording} from '../src/playback.ts'

function drag(hz,distance=30,displayHz=60) {
  const w=createWorld(26),a=w.animals[0],stroke=new WaterStroke(),recording=new Recording()
  while(w.tick<60) step(w)
  const at=mouth(a,a.size)
  const view={...at,width:1280,height:720,axis:.5,scale:58*scaleAtOne(1280,720)}
  const sample=i=>({x:640-distance/2+distance*i/hz,y:360,time:i*1000/hz})
  let i=1,prev=sample(0),peak=0
  for(let frame=1;frame<=displayHz*2;frame++) {
    const now=frame*1000/displayHz
    while(i<=hz && i*1000/hz<=now+1e-7) {
      const p=sample(i++)
      if(p.x-sample(0).x<4) continue
      stroke.move(prev,p)
      prev=p
      if(i>hz) stroke.end()
    }
    while(w.tick<60+Math.floor(now/(1000*STEP)+1e-7)) {
      if(stroke.apply(w,view,(w.tick-59)*1000*STEP)) recording.record(w)
      step(w)
      peak=Math.max(peak,current(w,at.x,at.y,{}).x)
    }
  }
  const lost=w.events.find(e=>e.actor===a.id && e.kind==='interrupted')?.tick
  return {peak,lost,actions:recording.actions}
}

test('equal strokes at different pointer and paint rates give the same current and feeding outcome',()=>{
  for(const distance of [24,28,29,30,75]){
    const baseline=drag(60,distance)
    assert.equal(!!baseline.lost,distance>28)
    for(const [input,render] of [[30,60],[120,60],[240,120],[60,30]]) {
      const trial=drag(input,distance,render)
      assert.equal(trial.lost,baseline.lost)
      assert.ok(Math.abs(trial.peak-baseline.peak)<.01)
      assert.equal(trial.actions.size,baseline.actions.size)
    }
  }
})

test('short strokes keep their final displacement and never inject extra energy when subdivided',()=>{
  const w=createWorld(),stroke=new WaterStroke()
  const view={x:0,y:0,width:800,height:480,axis:.5,scale:2}
  stroke.move({x:350,y:220,time:0},{x:430,y:240,time:7})
  stroke.end()
  assert.equal(stroke.apply(w,view,40),true)
  assert.equal(stroke.apply(w,view,50),false)
  assert.ok(w.eddies.length>=4)
  assert.ok(Math.abs(w.eddies.reduce((s,e)=>s+e.vx,0)-80*10.5)<1e-6)
  assert.ok(Math.abs(w.eddies.reduce((s,e)=>s+e.vy,0)+20*10.5)<1e-6)
  stroke.move({x:100,y:100,time:50},{x:140,y:140,time:90})
  stroke.clear()
  assert.equal(stroke.apply(w,view,500),false)
})

test('a reversal inside a single paint retains the turn without stirring during a hold',()=>{
  const w=createWorld(),stroke=new WaterStroke()
  const view={x:0,y:0,width:800,height:480,axis:.5,scale:2}
  const pts=[{x:400,y:200,time:0},{x:425,y:200,time:8},{x:404,y:200,time:14}]
  stroke.move(pts[0],pts[1])
  stroke.move(pts[1],pts[2])
  stroke.apply(w,view,80)
  assert.ok(w.eddies.some(e=>e.vx>0) && w.eddies.some(e=>e.vx<0))
  assert.ok(Math.abs(w.eddies.reduce((s,e)=>s+Math.abs(e.vx),0)-46*10.5)<1e-7)
  assert.equal(stroke.apply(w,view,1000),false)
})

test('one disturbance reaches different neighbours in sequence and leaves distant animals alone',()=>{
  const w=createWorld(),hit=new Map()
  stir(w,-4,-52,430,0,560)
  const [rotifer,swimmer,colony,flea,bear]=w.animals
  for(let i=0;i<32;i++) {
    step(w)
    for(const a of w.animals) if(a.alarm && !hit.has(a)) hit.set(a,w.tick)
  }
  assert.equal(hit.get(rotifer),1)
  assert.ok(hit.get(swimmer)<hit.get(colony) && hit.get(colony)<hit.get(flea) && hit.get(flea)<hit.get(bear))
  assert.ok(rotifer.contraction>.9 && bear.contraction>.7 && flea.phase>flea.anchor.phase+4)
  assert.ok(colony.x>colony.anchor.x && w.wakes.length>0)
  assert.ok(!hit.has(w.animals.at(-1)))
  for(let i=0;i<200;i++) step(w)
  assert.equal(w.eddies.length+w.wakes.length,0)
  assert.ok(w.animals.every(a=>!a.alarm))
})

test('the flow seen through the lens includes early strokes and respects the axes after zoom and pan',()=>{
  const w=createWorld(), grid=new Uint8Array(flowSize*flowSize*2)
  stir(w,127,-38,380,-121,202)
  for(let i=0;i<8;i++) stir(w,-1370,i*70,-302,117,110)
  assert.equal(current(w,273,-38,{}).x,0)
  for(let i=0;i<9;i++) step(w)
  assert.ok(current(w,273,-38,{}).x>current(w,-19,-38,{}).x)
  for(const v of [{width:390,height:844,axis:.443,x:-42,y:14,scale:.68},
                   {width:1366,height:768,axis:.459,x:175,y:-30,scale:9.1}]) {
    sampleFlow(w,v,w.tick-.25,grid)
    let peak=0
    for(let j=0;j<flowSize;j++) for(let i=0;i<flowSize;i++) {
      const pos=toWorld(v,(i+.5)*v.width/flowSize,(1-(j+.5)/flowSize)*v.height)
      const speed=current(w,pos.x,pos.y,{},w.tick-.25)
      peak=Math.max(peak,speed.x)
      for(const [k,value] of [speed.x,speed.y].entries()) {
        const u=(grid[2*(j*flowSize+i)+k]-128)*MAX_CURRENT/127
        assert.ok(Math.abs(value-u)<=MAX_CURRENT/254)
      }
    }
    assert.ok(peak>155)
  }
})

test('a stroke at the anterior reverses the cilia, a posterior stroke accelerates forward swimming',()=>{
  for(const sign of [1,-1]) {
    const w=createWorld(),a=w.animals[1],p={...a}
    const tip=point(a,sign*76*a.size,0)
    stir(w,tip.x,tip.y,381,0,48)
    assert.equal(current(w,a.x,a.y,{}).x,0)
    for(let i=0;i<9;i++) step(w)
    const displacement=(a.x-p.x)*Math.cos(p.a)+(a.y-p.y)*Math.sin(p.a)
    assert.ok(a.alarm && -sign*displacement>8 && -sign*(a.phase-p.phase)>2)
  }
})

test('the side of the jet determines colony spin and the loaded antenna determines the escape turn',()=>{
  for(const side of [-1,0,1]) {
    const w=createWorld(),colony=w.animals[2],flea=w.animals[3]
    stir(w,colony.x,colony.y+side*47,381,0,107)
    if(side) {
      const tip=antennaStroke(flea.phase,side>0)
      const at=point(flea,tip.tipX*flea.size,tip.tipY*flea.size)
      stir(w,at.x,at.y,381,0,48)
    }
    step(w)
    const spin=colony.a-colony.previous.a-.14*STEP
    if(!side) assert.ok(Math.abs(spin)<1e-9)
    else {
      assert.ok(-side*spin>.01)
      assert.ok(flea.alarm && -side*(flea.a-flea.previous.a)>.05)
    }
  }
})

test('a flea wake moves a nearby colony without becoming another user gesture',()=>{
  const w=createWorld(),control=createWorld(),replay=createWorld(),recording=new Recording()
  const flea=w.animals[3]
  stir(w,flea.x,flea.y,380,0,48)
  recording.record(w)
  const launches=[]
  for(let i=0;i<90;i++) {
    recording.apply(control)
    recording.apply(replay)
    step(w); step(control); step(replay)
    control.wakes.length=0
    if(w.wakes.at(-1)?.birth===w.tick) {
      launches.push(w.tick)
      recording.record(w)
    }
    assert.deepEqual(w.wakes,replay.wakes)
  }
  assert.ok(launches.length>=2 && launches[0]<launches[1])
  assert.equal(recording.actions.size,1)
  const a=w.animals[2],b=control.animals[2]
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>.6 && !a.alarm)
  assert.deepEqual(a,replay.animals[2])
})

test('a narrow disturbance at either end of the substrate braces the tardigrade',()=>{
  for(const i of [0,3]) {
    const w=createWorld(),a=w.animals[4]
    const tip=clawTarget(a,a,i,true,0),at=point(a,tip.x*a.size,tip.y*a.size)
    stir(w,at.x,at.y,350,0,48)
    assert.equal(current(w,a.x,a.y,{}).x,0)
    for(let j=0;j<30;j++) step(w)
    assert.ok(a.alarm && a.contraction>.8)
  }
})
