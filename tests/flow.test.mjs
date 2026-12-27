import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld, current, mouth, step, STEP} from '../src/sim.ts'
import {scaleAtOne} from '../src/camera.ts'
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
