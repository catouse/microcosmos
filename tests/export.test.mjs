import assert from 'node:assert/strict'
import test from 'node:test'
import {openClip,readClip} from '../src/clip.ts'
import {annotate} from '../src/annotations.ts'
import {fieldScale} from '../src/camera.ts'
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

test('captions start on the marked frame, even before the rail is ready or between video samples',async()=>{
  for(const [view,id,mark,label] of [['filtering',4,153,'截留'],['feeding',1,228,'捕获'],
    ['division',2,504,'分离'],['climbing',5,298,'落爪'],['colony',3,462,'90°']]) {
    const {playback:p}=await scene(view,id,mark-13,mark+11)
    const before=structuredClone(p.moments)
    const sample=count=>Array.from(p.selectionFrames(count,true),s=>s.caption)
    const cold=sample(48)
    assert.deepEqual(p.moments,before)
    assert.notEqual(cold[25]?.label,label)
    assert.equal(cold[26].label,label)
    assert.equal(cold[26].frame,mark)
    p.prepare(Infinity)
    assert.deepEqual(sample(48),cold)
    for(const speed of rates) for(const format of ['gif','mp4']) {
      const {count}=exportPlan(format,24,speed,1280,720)
      assert.equal(sample(count).findIndex(m=>m?.frame===mark),Math.ceil(count*13/24))
    }
    assert.ok(Array.from(p.selectionFrames(4)).every(s=>!s.caption))
  }
})

test('live captions follow fractional playback, reverse scrubbing and loop wrap on all five subjects',async()=>{
  for(const [view,id,mark] of [['filtering',4,153],['feeding',1,228],['division',2,504],
    ['climbing',5,298],['colony',3,462]]) {
    const {playback:p}=await scene(view,id,mark-6,mark+6)
    const frames=Array.from(p.selectionFrames(48,true),s=>s.caption)
    assert.notEqual(frames[23]?.frame,mark)
    assert.equal(frames[24].frame,mark)
    let alpha=p.startAlpha
    for(const frame of frames) {
      assert.deepEqual(p.caption(alpha),frame)
      alpha=p.move(alpha+.25)
    }
    assert.deepEqual(p.caption(alpha),frames[0])
    alpha=p.move(alpha-1)
    assert.deepEqual(p.caption(alpha),frames.at(-4))
    for(const offset of [4,0,-1,-6,1]) {
      p.seek(mark+offset)
      assert.deepEqual(p.caption(p.startAlpha),frames[24+4*offset])
    }
  }
})

test('trimming carries a current caption and a new stroke replaces predicted actions without stale subtitles',async()=>{
  const {playback:p,camera,world}=await scene('filtering',4,65,221)
  p.prepare(Infinity)
  const captions=()=>Array.from(p.selectionFrames(156,true),s=>s.caption?.label)
  const original=captions()
  assert.equal(original[0],'引流')
  assert.equal(original[153-65],'截留')
  p.seek(73)
  const prey=camera.follow.prey
  stir(world,prey.x,prey.y,360,-147,123)
  p.record()
  const changed=captions()
  assert.equal(changed[74-65],'脱离')
  assert.ok(!changed.includes('截留'))
  assert.equal(changed[193-65],'脱离')
  assert.equal(changed[194-65],undefined)
  p.prepare(Infinity)
  assert.deepEqual(captions(),changed)
  for(const frame of [74,153,194,193,73]) {
    p.seek(frame)
    assert.equal(p.caption(p.startAlpha)?.label,changed[frame-65])
  }
  p.select(74,75)
  assert.equal(p.selectionFrames(1,true).next().value.caption.label,'脱离')
})

test('the left edge of a rolling timeline keeps a still-active caption without restoring an expired marker',async()=>{
  const url=new URL('https://example.org/?seed=26&view=filtering#clip=300-360&speed=0.1&rail=2400&tick=1&id=4')
  const {playback:p}=await openClip(readClip(url),390,844)
  assert.equal(p.start,300)
  assert.ok(p.moments.every(m=>m.frame>=p.start))
  const captions=Array.from(p.selectionFrames(60,true),s=>s.caption?.label)
  assert.equal(captions[0],'吞咽')
  assert.equal(captions[57],'入肠')
  assert.equal(p.caption(p.startAlpha).label,captions[0])
  assert.equal(p.selectionFrames(1).next().value.caption,undefined)
  p.replay()
  p.select(0,1)
  assert.equal(p.caption(p.startAlpha),undefined)
  assert.equal(p.selectionFrames(1,true).next().value.caption,undefined)
})

function renderNotes(view,options,cue,w=view.width,h=view.height) {
  const rows=[],lines=[]
  let sx=1,sy=1
  const ctx={
    canvas:{width:w,height:h},save(){},restore(){},beginPath(){},stroke(){},fill(){},strokeText(){},
    scale(x,y){sx=x;sy=y},
    measureText(s){return {width:s.length*parseFloat(this.font.match(/([\d.]+)px/)[1])*(this.font.startsWith('italic')?.52:1)}},
    fillText(s,x,y){rows.push([s,this.font,x*sx/w,y*sy/h])},
    moveTo(x){lines.push(x*sx)},lineTo(x){lines.push(x*sx)},
    roundRect(x,y,l,b){assert.ok(x>=0 && y>=0 && (x+l)*sx<=w+.001 && (y+b)*sy<=h+.001)}
  }
  const boxes=annotate(ctx,view,options,cue)
  return {boxes,rows,lines}
}

test('preview, GIF and MP4 share the same layout at different pixel densities and rounded dimensions',()=>{
  const view={width:390,height:844,scale:4.6}
  const cue={label:'截留',description:'滤毛截住藻细胞'}
  const bounds={top:202,bottom:645}
  const custom={
    name:{size:.75,center:{x:.38,y:.49}},scale:{size:1.25,center:{x:.74,y:.32}},
    captions:{size:1.1,center:{x:.46,y:.63}}
  }
  for(const layout of [undefined,custom]) {
    const options={name:['水蚤','Daphnia'],scale:true,captions:true,layout,bounds}
    const {boxes,rows}=renderNotes(view,options,cue,878,1899)
    for(const [w,h] of [[296,640],[878,1900],[192,416]]) {
      const output=renderNotes(view,options,cue,w,h)
      assert.deepEqual(output.boxes,boxes)
      assert.equal(output.rows.length,rows.length)
      output.rows.forEach(([s,font,x,y],i)=>{
        assert.deepEqual([s,font],rows[i].slice(0,2))
        assert.ok(Math.abs(x-rows[i][2])<1e-9 && Math.abs(y-rows[i][3])<1e-9)
      })
    }
    for(const [key,box] of Object.entries(boxes)) {
      assert.ok(box.y>=bounds.top && box.y+box.height<=bounds.bottom)
      if(layout) {
        const {x,y}=layout[key].center
        assert.ok(Math.abs((box.x+box.width/2)/view.width-x)<1e-9)
        assert.ok(Math.abs((box.y+box.height/2)/view.height-y)<1e-9)
      }
    }
  }
})

test('moving or resizing a single note keeps the others stable, including across disappearing captions',()=>{
  const view={width:1280,height:720,scale:4.73}
  const bounds={top:155,bottom:595,rail:{left:1135,top:225,bottom:525}}
  const layout={}
  const render=description=>renderNotes(view,{name:['水蚤','Daphnia'],scale:true,captions:true,bounds,layout},
    description?{label:'截留',description}:undefined).boxes
  const initial=render('滤毛截住藻细胞')
  layout.captions={size:.8,center:{x:.7,y:.68}}
  const moved=render('滤毛截住藻细胞')
  assert.deepEqual(moved.name,initial.name)
  assert.deepEqual(moved.scale,initial.scale)
  assert.ok(Math.abs(moved.captions.height/initial.captions.height-.8)<1e-9)
  assert.equal(render().captions,undefined)
  const next=render('胸肢扇动，水流带入绿藻')
  assert.notEqual(next.captions.width,moved.captions.width)
  assert.equal(next.captions.y,moved.captions.y)
  assert.equal(next.captions.x+next.captions.width/2,moved.captions.x+moved.captions.width/2)
  delete layout.captions
  assert.deepEqual(render('滤毛截住藻细胞'),initial)
})

test('a desktop preset fitted to a short screen keeps distinct rows clear without moving its anchors',()=>{
  const layout={name:{size:.9,center:{x:.8,y:.28}},scale:{size:1.25,center:{x:.8,y:.45}},
    captions:{size:.8,center:{x:.8,y:.76}}}
  const saved=structuredClone(layout)
  const cue={label:'截留',description:'滤毛截住藻细胞'}
  const bounds={top:127,bottom:232,rail:{left:489,top:154,bottom:196}}
  const view={width:568,height:320,scale:3.5}
  const options={name:['水蚤','Daphnia'],scale:true,captions:true,bounds,layout}
  const {boxes}=renderNotes(view,options,cue)
  assert.ok(boxes.name.y+boxes.name.height<=boxes.scale.y)
  assert.ok(boxes.scale.y+boxes.scale.height<=boxes.captions.y)
  assert.ok(boxes.scale.x+boxes.scale.width<=bounds.rail.left)
  assert.deepEqual(renderNotes(view,options,cue,640,360).boxes,boxes)
  assert.deepEqual(layout,saved)
  const desktop=renderNotes({width:1280,height:720,scale:4.73},{...options,bounds:{top:155,bottom:595}},cue)
  for(const [key,box] of Object.entries(desktop.boxes)) {
    assert.ok(Math.abs(box.y+box.height/2-saved[key].center.y*720)<.001)
  }
})

test('offscreen drags, changing captions and reframing respect the picture edges and zoom controls',()=>{
  const cue={label:'引流',description:'胸肢扇动，水流带入绿藻'}
  for(const [width,height,top,bottom,left] of [[390,844,202,645,278],[568,320,125,230,489],[1280,720,155,595,1135]]){
    const view={width,height,scale:3.5}
    const rail={left,top:top+40,bottom:bottom-40}
    for(const x of [0,1]) for(const y of [0,.5,1]) for(const size of [.6,1.6]) {
      const pos={size,center:{x,y}}
      const layout={name:pos,scale:pos,captions:pos}
      const {boxes}=renderNotes(view,{name:['草履虫','Paramecium'],scale:true,captions:true,layout,bounds:{top,bottom,rail}},cue)
      for(const box of Object.values(boxes)) {
        assert.ok(box.x>=0 && box.x+box.width<=width)
        assert.ok(box.y>=top && box.y+box.height<=bottom+.001)
        if(box.y+box.height>rail.top && box.y<rail.bottom)assert.ok(box.x+box.width<=rail.left+.001)
      }
      assert.deepEqual(pos,{size,center:{x,y}})
    }
  }
})

test('large labels beside the zoom rail keep the Latin name inside the target and wrap long Chinese captions',()=>{
  const view={width:390,height:844,scale:3.5}
  const bounds={top:202,bottom:645,rail:{left:275,top:290,bottom:556}}
  const moved={size:1.6,center:{x:1,y:.5}}
  const cue={label:'缢缩',description:'分裂沟加深，胞质桥收窄'}
  const options={name:['草履虫','Paramecium'],scale:false,captions:true,bounds,layout:{name:moved,captions:moved}}
  const {rows,boxes}=renderNotes(view,options,cue)
  const [latin,font,x]=rows[1]
  assert.equal(latin,'Paramecium')
  const end=x*view.width+parseFloat(font.split(' ')[1])*latin.length*.52
  assert.ok(end<=boxes.name.x+boxes.name.width+.001)
  assert.deepEqual(rows.slice(2).map(r=>r[0]),['分裂沟加深，','胞质桥收窄'])
  assert.ok(rows[2][3]<rows[3][3])
  assert.deepEqual(renderNotes(view,options,cue,296,640).boxes,boxes)
})

test('name, scale and caption are independent, with the physical scale preserved after resizing',()=>{
  const cue={label:'截留',description:'滤毛截住藻细胞'}
  for(const [width,height,w,h] of [[1280,720,640,360],[390,844,878,1900],[1920,1080,252,142]]) {
    for(const scale of [.06,.6,4.71,18,31]) for(let flags=0;flags<8;flags++) for(const size of [.6,1,1.15,1.6]) {
      const view={width,height,scale}
      const options={name:flags&1?['水蚤','Daphnia']:undefined,scale:!!(flags&2),captions:!!(flags&4),layout:{scale:{size}}}
      const {rows,lines}=renderNotes(view,options,cue,w,h)
      const texts=rows.map(r=>r[0])
      const {label}=fieldScale(view,size)
      assert.equal(texts.includes('水蚤'),!!(flags&1))
      assert.equal(texts.includes(label),!!(flags&2))
      assert.equal(texts.includes(cue.description),!!(flags&4))
      if(flags&2) {
        const microns=(lines[2]-lines[0])*width/w/scale
        assert.ok(Math.abs(microns-parseFloat(label)*(label.endsWith('mm')?1000:1))<1e-9)
        assert.ok(Math.abs(microns-fieldScale(view).width*size/scale)<1e-9)
      } else assert.equal(lines.length,0)
      if(!flags) assert.equal(texts.length,0)
    }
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
