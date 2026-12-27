import assert from 'node:assert/strict'
import test from 'node:test'
import { Camera, toScreen, toWorld, fieldScale } from '../src/camera.ts'
import { createWorld, step, stir, mouth, point, pose, STEP, clawTarget, bedY } from '../src/sim.ts'

function settle(cam) {
  for(let i=0;i<195;i++) cam.update(STEP,1)
}
function withinBounds(v,p) {
  const pixel=toScreen(v,p.x,p.y)
  assert.ok(pixel.x>0 && pixel.x<v.width && pixel.y>0 && pixel.y<v.height,
    JSON.stringify({pixel,viewport:[v.width,v.height]}))
}
const abs=Math.abs
test('continuous magnification and inverse cursor projection with a live micrometre scale', () => {
  const cam=new Camera(), v=cam.view
  cam.resize(1280,720)
  const w=createWorld()
  cam.travel(w.animals[0])
  for(let i=0;i<150;i++) {
    const z=v.zoom
    cam.update(STEP,1)
    assert.ok(v.zoom>=z && v.zoom<z*1.08)
  }
  const source=toWorld(v,747,287)
  cam.zoomTo(121,747,287)
  settle(cam)
  const match=toScreen(v,source.x,source.y)
  assert.ok(abs(match.x-747)<.004 && abs(match.y-287)<.004)
  const {width,label}=fieldScale(v)
  assert.ok(abs(width/v.scale-Number(label.split(' ')[0]))<1e-6)
  cam.travel('home')
  settle(cam)
  assert.equal(v.zoom,1)
  assert.ok(Math.hypot(v.x,v.y)<.001)
})

test('the same point stays under the cursor through a moving surface axis and an interrupted dive',()=>{
  for(const [width,height] of [[375,570],[718,660],[844,390],[1280,720]]) {
    for(const interrupt of [false,true]){
      const c=new Camera(),v=c.view
      c.resize(width,height)
      if(interrupt) {
        c.travel('pond')
        while(v.zoom<1.45) c.update(STEP,1)
      }
      const x=width*.56,y=height*v.axis-17
      const at=toWorld(v,x,y)
      for(const zoom of [1.68,2.21,9,2.21,1.68]) {
        c.zoomTo(zoom,x,y)
        for(let i=0;i<50;i++) {
          c.update(STEP,1)
          const q=toScreen(v,at.x,at.y)
          assert.ok(Math.hypot(q.x-x,q.y-y)<.01,JSON.stringify({width,height,zoom,i,q,x,y}))
        }
      }
      assert.equal(c.flight,null)
    }
  }
})

test('a two-finger zoom anchors the previous midpoint at the new midpoint in one draw',()=>{
  for(const [width,height] of [[390,844],[844,390],[375,570]]) {
    const camera=new Camera(),v=camera.view
    camera.resize(width,height)
    camera.travel('pond')
    while(v.zoom<1.25) camera.update(STEP,1)
    let from={x:width*.48,y:height*v.axis-9}
    const sample=toWorld(v,from.x,from.y)
    for(const zoom of [1.6,2.2,6.7,35,167,404,400,200,2.12,1.43]) {
      const to={x:width*.52+7*Math.sin(zoom),y:height*v.axis+9*Math.cos(zoom)}
      camera.pinch(from,to,zoom/v.zoom)
      assert.equal(camera.flight,null)
      assert.ok(abs(v.zoom-Math.min(400,zoom))<1e-9)
      for(const dt of [0,STEP,.125]){
        camera.update(dt,1,true)
        const q=toScreen(v,sample.x,sample.y)
        assert.ok(Math.hypot(q.x-to.x,q.y-to.y)<1e-7,JSON.stringify({width,zoom,q,to}))
      }
      from=to
    }
    camera.pinch(from,from,.01)
    assert.equal(v.zoom,1)
    assert.equal(Math.hypot(v.x,v.y),0)
  }
})

test('a close-up pinch is independent of sample rate and resumes the same tracking path',()=>{
  const w=createWorld(26)
  for(const a of w.animals.slice(0,5)) {
    let reference
    for(const n of [1,3,15,32]) {
      const c=new Camera(),v=c.view
      c.resize(390,844)
      c.travel(a,true,true)
      c.update(1,.6)
      const initial={...v},path=c.path
      const midpoint=t=>({x:159+48*t,y:319+96*t})
      const at=toWorld(v,159,319)
      for(let i=1;i<=n;i++) {
        const t=i/n,prev=(i-1)/n
        c.pinch(midpoint(prev),midpoint(t),(1+1.5*t)/(1+1.5*prev))
        c.update(STEP,.6,true)
      }
      const p=toScreen(v,at.x,at.y)
      assert.ok(Math.hypot(p.x-207,p.y-415)<1e-7)
      assert.ok(c.inspecting)
      reference??=c.inspection
      for(const k of ['x','y','zoom']) assert.ok(abs(reference[k]-c.inspection[k])<1e-8)
      c.resumeCloseup(true)
      c.update(STEP,.6,true)
      assert.equal(c.path,path)
      assert.equal(c.follow,a)
      for(const k of Object.keys(v)) assert.ok(abs(v[k]-initial[k])<1e-8)
    }
  }
})

test('the pond approach and return trace one continuous scale path in both directions',()=>{
  for(const [width,height] of [[390,844],[667,375],[1280,720]]) {
    const c=new Camera(),v=c.view
    c.resize(width,height)
    const origin={...v}
    c.travel('pond')
    const frames=c.flight.duration/STEP
    const path=[{...v}]
    for(let i=0;i<150;i++) {
      const before=v.scale
      c.update(STEP*frames/150,1)
      assert.ok(v.scale>=before && v.scale/before<1.026)
      const bar=fieldScale(v), length=parseFloat(bar.label)*(bar.label.endsWith('mm')?1000:1)
      const projected=toScreen(v,v.x+length,v.y)
      assert.ok(abs(projected.x-v.width*.5-bar.width)<1e-6)
      path.push({...v})
    }
    const end={...v}
    const crossing=path.filter(p=>p.zoom>=1.4 && p.zoom<=3.2).length*frames*STEP/150
    assert.ok(crossing>.48 && crossing<1)
    assert.ok(v.zoom>=6.69)
    c.travel('home')
    for(let i=149;i>=0;i--) {
      c.update(STEP*frames/150,1)
      const p=path[i]
      assert.ok(Math.abs(p.zoom-v.zoom)<1e-6 && Math.hypot(p.x-v.x,p.y-v.y)<1e-5)
    }
    c.travel('pond',true)
    c.update(STEP,1)
    assert.ok(Math.abs(v.zoom-end.zoom)<1e-6)
    c.travel('home',true)
    c.update(STEP,1)
    assert.deepEqual(v,origin)
  }
})

test('all captured algae and the mouth stay visible across portrait and wide layouts',()=>{
  const w=createWorld()
  const a=w.animals[0]
  const cameras=[[390,844],[320,568],[720,990],[1024,768],[1440,900],[1920,800]].map(([width,height])=>{
    const c=new Camera()
    c.resize(width,height)
    c.travel(a)
    settle(c)
    return c
  })
  let frames=0
  for(let i=0;i<1300;i++){
    step(w)
    for (const c of cameras) {
      c.update(STEP,1)
      withinBounds(c.view,mouth(a,a.size))
      withinBounds(c.view,point(a,-143*(1-.49*a.contraction),0))
      if(a.prey) {
        withinBounds(c.view,a.prey)
        frames++
      }
    }
  }
  assert.ok(frames>4400)
})

test('the feeding close-up tracks a real cell through swallowing, retraction and recovery',()=>{
  for(const jet of [0,182,313]) {
    const world=createWorld(),a=world.animals[0]
    const cameras=[[320,568],[390,844],[840,393],[1280,720],[1920,1080]].map(([width,height])=>{
      const c=new Camera()
      c.resize(width,height)
      c.travel(a,true,true)
      return c
    })
    for(let i=0;i<1260;i++){
      if(jet && i===jet) {
        const m=mouth(a,a.size)
        stir(world,m.x,m.y,370,-220,200)
      }
      step(world)
      for(const c of cameras) {
        const {x,y,scale,width,height}=c.view
        c.update(STEP,1)
        if(i>0) {
          const delta=scale*Math.hypot(c.view.x-x,c.view.y-y)
          assert.ok(delta<Math.min(width,height)*(a.alarm?.10:.045))
        }
        if(!jet && i===321) assert.ok(c.view.zoom>43)
        if(a.prey) {
          const p=toScreen(c.view,a.prey.x,a.prey.y)
          assert.ok(p.x>width*.10 && p.x<width*.90 && p.y>height*.10 && p.y<height*.9)
        }
      }
    }
    assert.ok(a.meals>=1)
  }
})

test('manual takeover holds the pointer even during a moving close-up',()=>{
  const world=createWorld(),a=world.animals[0], c=new Camera()
  c.resize(1280,720)
  c.travel(a,true,true)
  for(let i=0;i<353;i++) { step(world); c.update(STEP,.6) }
  const p=toWorld(c.view,464,271)
  c.zoomTo(200,464,271)
  assert.equal(c.closeup,false)
  assert.equal(c.follow,a)
  for(let i=0;i<80;i++) {
    c.update(STEP,.6)
    const pixel=toScreen(c.view,p.x,p.y)
    assert.ok(Math.hypot(pixel.x-464,pixel.y-271)<.01)
  }
})

test('holding the close-up freezes the exact frame while allowing refocus and single steps',()=>{
  const w=createWorld(),c=new Camera(),a=w.animals[0]
  c.resize(1280,720)
  c.travel(a,true,true)
  for(let i=0;i<278;i++) { step(w); c.update(STEP,.4) }
  const {x,y,zoom,focus}=c.view
  c.focusOffset=17
  for(let i=0;i<80;i++) c.update(STEP,.4,true)
  assert.deepEqual([c.view.x,c.view.y,c.view.zoom],[x,y,zoom])
  assert.ok(abs(c.view.focus-focus-17)<1e-6)
  const cell=a.prey,age=a.swallowed
  step(w)
  c.update(STEP,.4)
  assert.equal(a.prey,cell)
  assert.ok(abs(a.swallowed-age-STEP)<1e-9)
  assert.ok(c.view.zoom>zoom)
  assert.equal(w.tick,279)
})

test('a stepping tardigrade plants each claw relative to its swaying filament',()=>{
  const w=createWorld(),a=w.animals[4]
  const planted=Array(8).fill(null)
  let stance=0, steps=0
  for(let i=0;i<480;i++){
    step(w)
    const p=pose(a,1),t=w.tick*STEP
    for(let j=0;j<8;j++){
      const claw=clawTarget(a,p,j%4,j>3,t)
      const at=point(p,claw.x*a.size,claw.y*a.size)
      const dx=(at.x-a.anchor.x)/a.size, dy=(at.y-a.anchor.y)/a.size
      const x=dx*Math.cos(a.anchor.a)+dy*Math.sin(a.anchor.a)
      const y=dy*Math.cos(a.anchor.a)-dx*Math.sin(a.anchor.a)
      assert.ok(abs(y-bedY(a,x,t)-10.4-2*Math.sin(a.id)-claw.lift)<1e-6)
      if(claw.lift<1e-7) {
        if(planted[j]!=null) assert.ok(abs(x-planted[j])<1e-6)
        planted[j]=x
        stance++
      } else {
        if(planted[j]!=null) steps++
        planted[j]=null
      }
    }
  }
  assert.ok(steps>=22 && stance>2000)
})

test('zoom holds the chosen feature under the pointer throughout the transition', () => {
  const cam=new Camera(),a=createWorld().animals[1]
  cam.resize(1280,720)
  cam.travel(a)
  settle(cam)
  const feature=toWorld(cam.view,762,360)
  cam.zoomTo(174,762,360)
  for(let i=0;i<60;i++){
    cam.update(STEP,1)
    const q=toScreen(cam.view,feature.x,feature.y)
    assert.ok(Math.hypot(q.x-762,q.y-360)<.04)
  }
})

test('a close-up turns with the tracked body instead of losing the feature',()=>{
  const cam=new Camera(),a=createWorld().animals[3]
  cam.resize(1280,720)
  cam.travel(a)
  settle(cam)
  const eye=()=>point(a,184*a.size,32*a.size)
  const screen=()=>toScreen(cam.view,eye().x,eye().y)
  const initial=screen()
  cam.zoomTo(210,initial.x,initial.y)
  settle(cam)
  a.a+=Math.PI/2
  a.x+=15
  cam.update(STEP,1)
  const at=screen()
  const axis=cam.view.height*cam.view.axis
  const distance=q=>Math.hypot(q.x-640,q.y-axis)
  assert.ok(abs(distance(at)-distance(initial))<.01)
})

test('binary fission separates both daughters without an overlapping frame or a camera jump',()=>{
  const w=createWorld(), a=w.animals[1], cam=new Camera()
  cam.resize(1280,720)
  cam.travel(a)
  settle(cam)
  const lastSize=a.size
  for(let i=0;i<2600;i++){
    const {x,y,scale}=cam.view
    step(w)
    cam.update(STEP,0)
    if(a.size===lastSize)continue
    const b=w.animals.at(-1)
    const front=pose(a,0), back=pose(b,0)
    assert.ok(Math.hypot(front.x-back.x,front.y-back.y)>140*lastSize)
    assert.ok(Math.hypot(cam.view.x-x,cam.view.y-y)*scale<4)
    for(let j=0;j<60;j++){
      step(w)
      cam.update(STEP,1)
      for(const obj of [a,b]) {
        const pixel=toScreen(cam.view,obj.x,obj.y)
        assert.ok(pixel.y>100 && pixel.y<cam.view.height-145)
      }
    }
    return
  }
  assert.fail('expected tracked paramecium to divide')
})
