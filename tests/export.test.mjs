import assert from 'node:assert/strict'
import test from 'node:test'
import {openClip,readClip} from '../src/clip.ts'
import {encodeSelection,exportPlan} from '../src/export.ts'
import {rates} from '../src/playback.ts'
import {STEP,stir} from '../src/sim.ts'

function scene(view,id,start,end,speed=.25) {
  const tick=view==='division'?1740:1
  const url=new URL(`https://example.org/?seed=26&view=${view}#clip=${start}-${end}&speed=${speed}&alpha=0.625&light=83&focus=-17&tick=${tick}&id=${id}`)
  return openClip(readClip(url),1280,720)
}

test('one pass has the selected slow-motion duration, without frame delay drift',()=>{
  for(const format of ['gif','mp4']) for(const speed of rates) for(const ticks of [1,2,3,29,89,120,2100]) {
    const p=exportPlan(format,ticks,speed,877,1899)
    const scale=format==='gif'?100:1e6
    assert.ok(p.count>0 && p.time(0)===0)
    assert.ok(Math.abs(p.time(p.count)/scale-ticks*STEP/speed)<=.5001/scale)
    for(let i=0;i<p.count;i++) assert.ok(p.time(i+1)-p.time(i)>=(format==='gif'?2:1))
    assert.equal(p.width%2+p.height%2,0)
    assert.ok(p.height<=(format==='gif'?640:1920))
    assert.ok(Math.abs(p.width-p.height*877/1899)<1.5)
  }
  const video=exportPlan('mp4',120,.25,1280,720)
  assert.deepEqual([video.width,video.height,video.count,video.time(96)],[1280,720,240,3200000])
  for(const [w,h] of [[1920,1080],[1080,1920]]) {
    const hd=exportPlan('mp4',120,.5,w*2,h*2)
    assert.deepEqual([hd.width,hd.height],[w,h])
  }
})

test('all five exports match the live optics and motion at the in-point, key moment and last subframe',async()=>{
  for(const [view,id,mark] of [['filtering',4,153],['feeding',1,228],['division',2,504],
    ['climbing',5,298],['colony',3,462]]) {
    const start=mark-12
    const {camera,field,world,playback:p}=await scene(view,id,start,mark+12)
    const check=p.selectionFrames(48)
    let alpha=p.startAlpha
    for(let i=0;i<48;i++) {
      const sample=check.next().value
      assert.equal(sample.alpha,alpha)
      assert.equal(sample.world.tick,world.tick)
      assert.notEqual(sample.camera.follow,camera.follow)
      if(i===0 || i===24 || i===47) {
        camera.update(0,alpha)
        assert.deepEqual(sample.camera.view,camera.view)
        assert.deepEqual(sample.camera.follow,camera.follow)
        assert.deepEqual(sample.field.snapshot(),field.snapshot())
      }
      alpha=p.move(alpha+.5)
    }
    assert.ok(check.next().done)
    assert.equal(p.position,start)
    assert.equal(alpha,p.startAlpha)
  }
})

test('a cancelled or completed export replays recorded currents without modifying a paused, reframed scene',async()=>{
  const {camera,field,world,playback:p}=await scene('filtering',4,53,144)
  p.seek(73)
  const prey=camera.follow.prey
  stir(world,prey.x,prey.y,360,-147,123)
  p.record()
  p.seek(90)
  camera.resize(390,844)
  p.reframe()
  camera.update(0,p.startAlpha)
  const before=structuredClone({view:camera.view,subject:camera.follow,motes:field.snapshot(),
    tick:world.tick,seed:world.random.state,clip:p.clip,moments:p.moments})
  const partial=p.selectionFrames(91)
  partial.next()
  partial.return()
  let count=0
  for(const sample of p.selectionFrames(91)) {
    if(count===37) {
      assert.deepEqual(sample.field.snapshot(),before.motes)
      assert.deepEqual(sample.camera.view,before.view)
      assert.deepEqual(sample.camera.follow,before.subject)
    }
    count++
  }
  assert.equal(count,91)
  assert.deepEqual(structuredClone({view:camera.view,subject:camera.follow,motes:field.snapshot(),
    tick:world.tick,seed:world.random.state,clip:p.clip,moments:p.moments}),before)
  p.clearLoop()
  assert.ok(p.selectionFrames(1).next().done)
})

test('GIF is self-contained and repeats forever, and aborting discards the unfinished file',async t=>{
  const {playback}=await scene('filtering',4,105,117,.5)
  const canvas={width:64,height:48}
  const pixels=new Uint8ClampedArray(canvas.width*canvas.height*4)
  const ctx={drawImage(source){ assert.equal(source,canvas) },getImageData:()=>({data:pixels})}
  globalThis.document={createElement:type=>{assert.equal(type,'canvas');return {getContext:()=>ctx}}}
  t.after(()=>{delete globalThis.document})
  const job=new AbortController()
  let count=0
  const draw=()=>{
    for(let i=0;i<pixels.length;i++) pixels[i]=(i+count)%256
    count++
  }
  const blob=await encodeSelection('gif',playback,canvas,draw,job.signal,()=>{})
  const data=Buffer.from(await blob.arrayBuffer())
  assert.equal(count,6)
  assert.equal(blob.type,'image/gif')
  assert.equal(data.toString('ascii',0,6),'GIF89a')
  assert.equal(data.readUInt16LE(6),64)
  assert.equal(data.readUInt16LE(8),48)
  assert.ok(data.includes(Buffer.from('NETSCAPE2.0\x03\x01\0\0\0')))
  assert.equal(data.at(-1),0x3b)
  await assert.rejects(encodeSelection('gif',playback,canvas,()=>job.abort(),job.signal,()=>{}),{name:'AbortError'})
  assert.equal(playback.position,105)
})

test('cancelling during the last video flush releases the encoder and every frame',async t=>{
  const {playback}=await scene('filtering',4,105,117,.5)
  const job=new AbortController()
  const frames=[]
  let closed=0
  globalThis.VideoFrame=class {
    constructor(_,timing) { frames.push(timing) }
    close() { closed++ }
  }
  globalThis.VideoEncoder=class {
    configure() {}
    encode() {}
    flush() {
      return new Promise((_,reject)=>{
        this.stop=reject
        queueMicrotask(()=>job.abort())
      })
    }
    close() {
      this.state='closed'
      this.stop(job.signal.reason)
    }
  }
  t.after(()=>{delete globalThis.VideoFrame;delete globalThis.VideoEncoder})
  const result=encodeSelection('mp4',playback,{width:640,height:360},()=>{},job.signal,()=>{})
  await assert.rejects(result,{name:'AbortError'})
  assert.equal(closed,12)
  assert.equal(frames[0].timestamp,0)
  assert.equal(frames.at(-1).timestamp+frames.at(-1).duration,400000)
  assert.equal(playback.position,105)
})
