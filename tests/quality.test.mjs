import test from 'node:test'
import assert from 'node:assert/strict'
import {drawingScale,FrameQuality} from '../src/quality.ts'

const sample=(q,count,interval=1000/60,work=6)=>{
  let relief=0
  for(let i=0;i<count;i++) relief=q.sample(interval,work,1)
  return relief
}

test('the pixel budget keeps a CSS-pixel floor without upscaling very large canvases',()=>{
  assert.equal(drawingScale(360,780,3),2.25)
  assert.equal(drawingScale(360,780,1.25,.6),1)
  assert.equal(drawingScale(780,360,1,.6),1)
  for(const q of [1,.88,.74,.6]) {
    const r=drawingScale(3840,2160,2,q)
    assert.ok(r*r*3840*2160<=2640000.01)
    assert.equal(r,drawingScale(2160,3840,2,q))
  }
})

test('a zoom sweep saves geometry without permanently softening a fast screen',()=>{
  const q=new FrameQuality()
  q.sample(0,0,1)
  for(let i=1;i<=180;i++) assert.ok(q.sample(1000/90,7,Math.exp(5.9*i/180))>0)
  assert.equal(q.scale,1)
  assert.equal(sample(q,70),0)
  sample(q,1,138,102)
  assert.equal(sample(q,80),0)
  assert.equal(q.scale,1)
})

test('a paused pinch fully resolves on its first still frame without changing the live budget',()=>{
  const q=new FrameQuality()
  sample(q,40,50,7)
  const scale=q.scale
  assert.ok(scale<1)
  assert.equal(q.sample(0,0,1,true),0)
  for(let i=1;i<=240;i++) assert.ok(q.sample(16,3,Math.exp(5.9*i/240),true)>0)
  assert.equal(q.sample(16,3,Math.exp(5.9),true),0)
  assert.equal(q.scale,scale)
  assert.equal(q.sample(0,3,400,true),0)
})

test('sustained preparation cost reduces distant detail before cutting resolution',()=>{
  const q=new FrameQuality()
  assert.ok(sample(q,8,50,37)>.5)
  assert.equal(q.scale,1)
  assert.equal(sample(q,52,50,37),1)
  assert.equal(q.scale,.88)
  assert.equal(sample(q,600),0)
  assert.equal(q.scale,1)
})

test('a stalled frame is isolated but repeated 200 ms stalls still trigger relief',()=>{
  const q=new FrameQuality()
  sample(q,1,270,244)
  sample(q,10)
  assert.equal(q.scale,1)
  assert.equal(sample(q,1),0)
  let relief=0
  for(let i=0;i<12;i++) relief=q.sample(i%2?154:206,138,1)
  assert.equal(relief,1)
  assert.equal(q.scale,.88)
  sample(q,20,4000,5)
  assert.equal(q.scale,.88)
})

test('pixel pressure has a floor, and interruptions do not count as spare frames',()=>{
  const q=new FrameQuality()
  sample(q,48,50,7)
  assert.equal(q.scale,.6)
  sample(q,120)
  sample(q,1,4000)
  sample(q,60)
  assert.equal(q.scale,.6)
  sample(q,100)
  assert.equal(q.scale,.74)
  // If a sharper buffer immediately overloads the device, wait longer
  // before another attempt instead of reallocating every few seconds.
  sample(q,10,50,5)
  assert.equal(q.scale,.6)
  sample(q,200)
  assert.equal(q.scale,.6)
  sample(q,120)
  assert.equal(q.scale,.74)
})

test('a stable 30 Hz power-saving cadence keeps full detail',()=>{
  const q=new FrameQuality()
  for(let i=0;i<220;i++) {
    assert.equal(q.sample(1000/30,7,1),0)
    assert.equal(q.scale,1)
  }
  sample(q,30,50,6)
  assert.ok(q.scale<1)
})

test('sustained busy frames reserve headroom for touch before a clock drop',()=>{
  const q=new FrameQuality()
  assert.equal(sample(q,90,1000/60,13),1)
  assert.equal(q.scale,1)
  assert.equal(sample(q,620),0)
  // A run of missed refreshes needs a faster response than steady work.
  assert.ok(sample(q,5,1000/30,25)>0)
  assert.equal(q.scale,1)
})

test('intentional slow motion and surface glints are not missed refreshes',()=>{
  const q=new FrameQuality()
  for(const interval of [1000/15,1000/30]) {
    for(let i=0;i<240;i++) {
      assert.equal(q.sample(interval+Math.sin(i)*2,17,1,false,interval),0)
      assert.equal(q.scale,1)
    }
  }
  // Still react if the device misses even the paced refresh.
  for(let i=0;i<60;i++) q.sample(50,6,1,false,1000/30)
  assert.equal(q.scale,.6)
  for(let i=0;i<200;i++) q.sample(1000/15,4,1,false,1000/15)
  assert.equal(q.scale,1)
})

test('only a sustained overloaded zoom takes the extra pixel step on a busy CPU',()=>{
  const q=new FrameQuality()
  sample(q,20,50,23)
  assert.equal(q.scale,.88)
  for(let i=1;i<=42;i++) q.sample(50,23,Math.exp(i/8))
  assert.equal(q.scale,.74)
  // An uninterrupted run of timely but still expensive frames is not
  // enough to pay for a higher resolution. Wait for sustained headroom.
  sample(q,215,1000/60,10)
  assert.equal(q.scale,.74)
  assert.equal(sample(q,600),0)
  assert.equal(q.scale,1)
})

test('a tracking shot recovers after throttling while a manual zoom defers resizing',()=>{
  const tracking=new FrameQuality(),manual=new FrameQuality()
  for(const q of [tracking,manual]) {
    sample(q,36,50,6)
    assert.equal(q.scale,.6)
  }
  // As the rotifer draws in food, its camera keeps moving between
  // roughly 25x and 55x, even after the clock has fully recovered.
  const sizes=new Set()
  for(let i=0;i<720;i++) {
    const zoom=37*Math.exp(.39*Math.sin(i/60))
    tracking.sample(1000/60,4,zoom,false,0,true)
    manual.sample(1000/60,4,zoom)
    sizes.add(tracking.scale)
    assert.equal(manual.scale,.6)
  }
  assert.deepEqual([...sizes],[.6,.74,.88,1])
  sample(manual,600)
  assert.equal(manual.scale,1)
})
