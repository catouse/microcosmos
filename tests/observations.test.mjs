import assert from 'node:assert/strict'
import test from 'node:test'
import {Camera, toScreen, toWorld} from '../src/camera.ts'
import {createWorld, step, stir, STEP, point, pose, interpolate, clawTarget, divisionSample, rearPattern,
  sieve, seta, thoracicLimb, daphniaGut, daughterColony, mealAge, bedY, footContacts} from '../src/sim.ts'
import {Mesh} from '../src/mesh.ts'
import {daphnia} from '../src/animals.ts'
import {Field} from '../src/field.ts'

const run=(w,n)=>{for(let i=0;i<n;i++) step(w)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const local=(a,q)=>point(a,q.x*a.size,q.y*a.size)

test('one cell crosses a beating filter, food groove, mouth and gut with a single nutrient transfer',()=>{
  const w=createWorld(), a=w.animals[3]
  step(w)
  const cell=a.prey
  assert.ok(cell && cell.owner===a.id)
  const events=()=>w.events.filter(e=>e.actor===a.id && e.cell===cell.id).map(e=>[e.kind,e.tick])
  run(w,153)
  assert.deepEqual(events(),[['release',1],['draw',1],['strain',154]])
  assert.ok(distance(cell,local(a,sieve(w.tick*STEP)))<1e-6)
  run(w,57)
  const start=local(a,{x:9,y:-60}), end=local(a,{x:108,y:-51})
  assert.ok(distance(cell,start)<48 && distance(cell,end)<80)
  run(w,68)
  assert.equal(a.prey,cell)
  assert.ok(distance(cell,local(a,{x:108,y:-51}))<1e-6)
  assert.ok(a.swallowed>0)
  run(w,86)
  assert.ok(distance(cell,local(a,daphniaGut(a.swallowed)))<1e-6)
  // The subsurface drawing uses the actual interpolated cell position.
  const mesh=new Mesh(), alpha=.37, p=pose(a,alpha)
  const at=interpolate(cell.previous,cell,alpha)
  let seen=0
  mesh.inset=(x,y)=>{
    seen++
    assert.ok(distance(point(p,x*a.size,y*a.size),at)<1e-6)
  }
  daphnia(mesh,a,p,(w.tick-1+alpha)*STEP,alpha)
  assert.equal(seen,1)
  run(w,100)
  assert.ok(w.cells.includes(cell) && cell.owner===a.id && a.meals===0)
  const budget=w.nutrients
  step(w)
  assert.equal(a.prey,null)
  assert.ok(!w.cells.includes(cell))
  assert.equal(a.meals,1)
  assert.equal(w.nutrients,budget+1)
  assert.deepEqual(events(),[['release',1],['draw',1],['strain',154],['contact',279],['graze',466]])
})

test('the captured alga loads only nearby setae and follows their bend until release',()=>{
  for(const disrupt of [false,true]) {
    const w=createWorld(),a=w.animals[3]
    run(w,154)
    const cell=a.prey
    assert.equal(a.comb.bend,0)
    run(w,7)
    const t=w.tick*STEP,limb=thoracicLimb(2,t)
    const loaded=sieve(t,a.comb.bend)
    assert.ok(distance(loaded,sieve(t))>1.8)
    assert.ok(distance(cell,local(a,loaded))<1e-6)
    assert.ok(Math.abs(cell.roll)>.1)
    const tip=j=>{
      const free=seta(limb,j), bent=seta(limb,j,a.comb.bend)
      assert.equal(free.x,bent.x)
      assert.equal(free.y,bent.y)
      return Math.hypot(bent.ex-free.ex,bent.ey-free.ey)
    }
    assert.ok(tip(8)>tip(4) && tip(4)>tip(0))
    assert.equal(tip(17),0)
    if(disrupt) stir(w,cell.x,cell.y,284,191,70)
    let min=0
    for(let i=0;i<70;i++){
      const bend=a.comb.bend
      step(w)
      assert.equal(a.comb.previous,bend)
      assert.ok(Math.abs(bend-a.comb.bend)<1.3)
      min=Math.min(min,a.comb.bend)
    }
    assert.ok(min<0 && Math.abs(a.comb.bend)<.01)
    assert.equal(cell.owner,disrupt?0:a.id)
  }
})

test('a jet frees food from the comb or groove, but cannot undo swallowing',()=>{
  for(const tick of [157,234,307]){
    const w=createWorld(), a=w.animals[3]
    run(w,tick)
    const c=a.prey
    stir(w,c.x,c.y,294,-193,58)
    step(w)
    assert.ok(a.alarm>0 && !w.animals[0].alarm)
    if(tick<279){
      assert.equal(c.owner,0)
      assert.ok(w.cells.includes(c) && a.prey===null && !a.filtering)
      assert.ok(w.events.some(e=>e.actor===a.id && e.kind==='interrupted' && e.cell===c.id))
      run(w,110)
      assert.equal(a.meals,0)
      run(w,800)
      assert.ok(a.meals>0)
    }else{
      assert.equal(a.prey,c)
      assert.equal(c.owner,a.id)
      run(w,180)
      assert.equal(a.meals,1)
      assert.equal(w.events.filter(e=>e.kind==='graze' && e.cell===c.id).length,1)
    }
  }
})

test('extra food can be directed to a secondary filter feeder without resetting the main supply',()=>{
  for(const species of ['rotifer','daphnia']){
    const w=createWorld(), a=w.animals.slice(5).find(b=>b.species===species)
    w.supply=w.planktonSupply=Infinity
    w.cells=[]
    w.feedRequested=a
    step(w)
    assert.equal(w.cells.length,1)
    assert.equal(w.events[0].actor,a.id)
    assert.equal(w.supply,Infinity)
    assert.equal(w.planktonSupply,Infinity)
    run(w,560)
    assert.equal(a.meals,1)
  }
})

test('a prepared sample earns its meals, pauses fission in a jet and preserves both daughter polarities',()=>{
  for(const seed of [26,52,108]){
    const {world:w,subject:a}=divisionSample(seed)
    assert.ok(a.meals>=2 && a.division===0 && a.fissions===0)
    assert.ok(w.events.filter(e=>e.actor===a.id && e.kind==='graze').length>=2)
    assert.equal(w.tick,1740)
    run(w,272)
    const progress=a.division, pattern=rearPattern(a)
    assert.ok(progress>.25 && progress<.31)
    if(seed===52){
      stir(w,a.x,a.y,280,-176,140)
      run(w,46)
      assert.equal(a.division,progress)
      assert.ok(!a.daughter)
    }
    while(!a.daughter && w.tick<2500)step(w)
    const b=a.daughter
    assert.ok(b && b.id!==a.id && b.pattern===pattern)
    assert.equal(b.size,a.size)
    assert.equal(b.phase,a.phase)
    assert.ok(Math.cos(a.a-b.a)>.99)
    assert.equal(w.events.filter(e=>e.kind==='split'&&e.actor===a.id).length,1)
    if(seed===52)assert.ok(w.tick>2244)
    else assert.equal(w.tick,2244)
    const initial=distance(a,b)
    assert.ok(initial>180*a.size)
    run(w,120)
    assert.ok(distance(a,b)>initial)
    run(w,90)
    assert.ok(!a.daughter && w.animals.includes(b))
  }
})

test('a planted claw indents its own patch of filament, which rebounds as the foot lifts',()=>{
  const w=createWorld(),a=w.animals[4]
  // The far foot takes the weight close to this same patch. Compare the
  // surface with and without the front foot to isolate its elastic recovery.
  const sag=x=>bedY(a,x,a.age,footContacts(a,a).slice(0,7))-bedY(a,x,a.age)
  run(w,300)
  const at=local(a,clawTarget(a,a,3,true,a.age))
  const x=((at.x-a.anchor.x)*Math.cos(a.anchor.a)+(at.y-a.anchor.y)*Math.sin(a.anchor.a))/a.size
  const landing=sag(x)
  let max=0,min=0,previous=landing
  for(let tick=301;tick<=440;tick++){
    step(w)
    const claw=clawTarget(a,a,3,true,a.age)
    const d=sag(x)
    if(claw.phase<.62){
      const q=local(a,claw)
      const y=((q.y-a.anchor.y)*Math.cos(a.anchor.a)-(q.x-a.anchor.x)*Math.sin(a.anchor.a))/a.size
      assert.ok(Math.abs(y-bedY(a,x,a.age)-10.4-2*Math.sin(a.id))<1e-6)
      assert.equal(claw.lift,0)
    }
    assert.ok(Math.abs(d-previous)<.68)
    assert.equal(sag(328),0)
    max=Math.max(max,d)
    min=Math.min(min,d)
    previous=d
  }
  assert.ok(max-landing>2.2 && max<6)
  assert.ok(min<-.08 && min>-.65)
  assert.ok(bedY(a,x,a.age,[])-bedY(a,x,a.age)>2,'the opposite claw still bears weight')
})

test('a jet at the raised front foot plants the claws, arrests the stride and then releases it',()=>{
  const w=createWorld(),a=w.animals[4]
  run(w,107)
  const claw=()=>clawTarget(a,a,3,true,a.age)
  assert.ok(claw().lift>14)
  const q=local(a,claw())
  assert.ok(distance(a,q)>100)
  stir(w,q.x,q.y,252,-251,49)
  run(w,43)
  const phase=a.phase
  assert.ok(a.alarm && a.contraction>.85)
  for(let i=0;i<4;i++){
    for(const side of [true,false])assert.equal(clawTarget(a,a,i,side,a.age).lift,0)
  }
  run(w,18)
  assert.equal(a.phase,phase)
  run(w,119)
  assert.ok(!a.alarm && a.contraction<.1 && a.phase>phase+1)
})

test('suspended fines enter the filter and pass back through the chamber independently of prey',()=>{
  const w=createWorld(),a=w.animals[3],field=new Field(w)
  const probe=(x,y)=>({...local(a,{x,y}),source:a,kind:5,r:.4,vx:0,vy:0})
  const [inlet,exit]=field.motes=[probe(15,-132),probe(0,-53)]
  field.advect(w)
  assert.ok(inlet.vy*Math.cos(a.a)-inlet.vx*Math.sin(a.a)>31)
  assert.ok(exit.vx*Math.cos(a.a)+exit.vy*Math.sin(a.a)<-45)
  assert.equal(w.consumed,0)
  assert.equal(w.events.length,0)
})

test('close-up targets stay in view on small phones, landscape, desktop and wide screens',()=>{
  for(const id of [2,3,4,5]){
    const w=id===2?divisionSample(26).world:createWorld()
    const a=w.animals.find(b=>b.id===id)
    const cameras=[[320,568],[390,844],[844,390],[1280,720],[2048,1192]].map(([x,y])=>{
      const cam=new Camera()
      cam.resize(x,y)
      cam.travel(a,true,true)
      return cam
    })
    const alpha=.64
    for(let i=1;i<=1260;i++){
      step(w)
      const p=pose(a,alpha), t=(w.tick-1+alpha)*STEP
      const targets=id===2?[p,...(a.daughter && a.age<1.75?[pose(a.daughter,alpha)]:[])]:
        id===3?[point(p,daughterColony(p.phase,5).x*a.size,daughterColony(p.phase,5).y*a.size)]:
        id===4?(a.prey?[interpolate(a.prey.previous,a.prey,alpha)]:[]):[
          local({...p,size:a.size},clawTarget(a,p,3,true,t))]
      for(const c of cameras){
        const {x,y,width,height,zoom,scale}=c.view
        c.update(STEP,alpha)
        if(i>1){
          assert.ok(distance({x,y},c.view)*scale<.045*Math.min(width,height))
          assert.ok(Math.abs(c.view.zoom/zoom-1)<.045)
        }
        for(const target of targets){
          const at=toScreen(c.view,target.x,target.y)
          assert.ok(at.x>.18*width && at.x<.82*width && at.y>.13*height && at.y<.84*height,
            JSON.stringify({id,i,width,height,at}))
        }
        if(id===4 && a.prey && mealAge(a,alpha)>1 && mealAge(a,alpha)<2)assert.ok(c.view.zoom>30)
      }
    }
  }
})

test('both daughter cells clear the timeline and lower controls at separation',()=>{
  const {world:w,subject:a}=divisionSample(26)
  const views=[[320,568,154,344],[390,844,162,613],[568,320,87,242],[768,1024,177,875],[1280,720,115,603]]
    .map(([width,height,top,bottom])=>{
      const c=new Camera()
      c.resize(width,height)
      c.travel(a,true,true)
      return {c,top,bottom}
    })
  for(let i=0;i<570;i++){
    step(w)
    for(const {c,top,bottom} of views) {
      c.update(STEP,0)
      if(!a.daughter) continue
      for(const cell of [a,a.daughter]) {
        const p=pose(cell,0)
        const y=toScreen(c.view,p.x,p.y).y
        const half=(Math.hypot(92*Math.sin(p.a),34*Math.cos(p.a))+5)*cell.size*c.view.scale
        assert.ok(y-half>top && y+half<bottom)
      }
    }
  }
})

test('manual zoom takes over at the current pixel even when following both daughters',()=>{
  for(const [id,steps] of [[2,534],[3,273],[4,322],[5,276]]){
    const w=id===2?divisionSample(26).world:createWorld()
    const a=w.animals.find(b=>b.id===id), c=new Camera()
    c.resize(1280,720)
    c.travel(a,true,true)
    for(let i=0;i<steps;i++){step(w);c.update(STEP,.35)}
    const target=toWorld(c.view,705,349)
    c.zoomTo(c.view.zoom*1.35,705,349)
    assert.ok(!c.closeup && c.follow===a)
    for(let j=0;j<60;j++){
      c.update(STEP,.35,true)
      assert.ok(distance(toScreen(c.view,target.x,target.y),{x:705,y:349})<.05)
    }
  }
})

test('pausing fixes the exact optical section and resizing still fits the tracked feature',()=>{
  for(const [id,steps] of [[2,296],[3,191],[4,345],[5,277]]){
    const w=id===2?divisionSample(26).world:createWorld()
    const a=w.animals.find(b=>b.id===id), c=new Camera()
    c.resize(1280,720)
    c.travel(a,true,true)
    for(let i=0;i<steps;i++){step(w);c.update(STEP,.3)}
    const frozen={...c.view}
    for(let i=0;i<60;i++) c.update(STEP,.3,true)
    assert.deepEqual(c.view,frozen)
    c.focusOffset=17
    c.update(STEP,.3,true)
    assert.ok(Math.abs(c.view.focus-frozen.focus-17)<1e-9)
    c.resize(320,568)
    c.update(STEP,.3,true)
    assert.equal(c.view.zoom,c.target.zoom)
    assert.ok(c.view.zoom<frozen.zoom)
    assert.equal(w.tick,steps+(id===2?1740:0))
  }
})

test('panning a paused division sample retains the current magnification and applies the exact drag',()=>{
  const {world:w,subject:a}=divisionSample(26), c=new Camera()
  c.resize(1280,720)
  c.travel(a,true,true)
  for(let i=0;i<298;i++){step(w);c.update(STEP,.4)}
  const zoom=c.view.zoom, target=toWorld(c.view,640,340)
  c.pan(24,-17,true)
  for(let i=0;i<90;i++)c.update(STEP,.4,true)
  assert.ok(!c.closeup && c.follow===a)
  assert.ok(Math.abs(c.view.zoom-zoom)<1e-6)
  assert.ok(distance(toScreen(c.view,target.x,target.y),{x:664,y:323})<.01)
})

test('sisters turning back into one another after a jet keep their oriented bodies apart',()=>{
  const {world:w,subject:a}=divisionSample(108,26)
  run(w,337)
  stir(w,a.x,a.y,327,-90,107)
  let paired=0
  for(let i=0;i<500;i++){
    step(w)
    const b=a.daughter
    if(!b) continue
    paired++
    const theta=Math.atan2(a.y-b.y,a.x-b.x)
    const radius=q=>q.size/Math.hypot(Math.cos(theta-q.a)/91,Math.sin(theta-q.a)/33.5)
    assert.ok(distance(a,b)+1e-6>=radius(a)+radius(b))
  }
  assert.ok(paired>190)
})
