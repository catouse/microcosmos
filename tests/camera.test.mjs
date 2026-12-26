import assert from 'node:assert/strict'
import test from 'node:test'
import { Camera, toScreen, toWorld, fieldScale } from '../src/camera.ts'
import { createWorld, step, mouth, point, pose, STEP, clawTarget, bedY } from '../src/sim.ts'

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
