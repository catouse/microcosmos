import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, divisionSample, step, mouth, point, pose, stir, STEP } from '../src/sim.ts'
import { Field, speciesDraw } from '../src/field.ts'
import { Mesh, FLOATS, CHLOROPLAST } from '../src/mesh.ts'
import { focalPlane } from '../src/optics.ts'
import { Camera, scaleAtOne } from '../src/camera.ts'
import { volvox } from '../src/plankton.ts'

test('calm checkpoints share only immobile grains and wake every grain on a disturbance',()=>{
  const w=createWorld(26),f=new Field(w)
  const tick=()=>{step(w);f.advect(w)}
  tick()
  const anchor=f.snapshot(),at=f.motes.map(({x,y,z,vx,vy})=>[x,y,z,vx,vy])
  assert.ok(anchor.motion.length<f.motes.length*5*.4)
  for(let i=0;i<20;i++) tick()
  assert.equal(f.snapshot().calm,anchor.calm)
  const i=f.motes.findIndex((d,i)=>!d.source && !anchor.calm.active.includes(i))
  const d=f.motes[i]
  stir(w,d.x,d.y,210,0,100)
  tick()
  assert.equal(f.snapshot().calm,undefined)
  assert.ok(d.x>at[i][0])
  for(let j=0;j<150;j++) tick()
  assert.notEqual(f.snapshot().calm,anchor.calm)
  f.restore(w,anchor)
  assert.deepEqual(f.motes.map(({x,y,z,vx,vy})=>[x,y,z,vx,vy]),at)
  assert.deepEqual(f.snapshot(),anchor)
})

test('skipping resting grains matches scanning the full field as rotifers retract and recover',()=>{
  const w=createWorld(52),fast=new Field(w),full=new Field(w)
  const jets=[34,92,246]
  for(let i=0;i<440;i++) {
    if(jets.includes(i)) {
      const p=mouth(w.animals[0],1)
      stir(w,p.x,p.y,-255,211,210)
    }
    step(w)
    fast.advect(w)
    // A zero-strength wake forces the reference to visit every grain.
    w.wakes.push({x:0,y:0,vx:0,vy:0,radius:52,birth:w.tick})
    full.advect(w)
    w.wakes.pop()
    if(i%73===0 || i===439) assert.deepEqual(fast.motes,full.motes)
  }
})

test('adaptive sampling preserves the simulation and can return to a pixel-identical mesh',()=>{
  const w=createWorld(26),f=new Field(w),c=new Camera(),full=new Mesh(),adaptive=new Mesh()
  for(let i=0;i<90;i++){step(w);f.advect(w)}
  const before=f.snapshot(),state=JSON.stringify(w)
  c.resize(360,780)
  const draw=(g,load)=>f.render(g,w,c.view,89.5*STEP,.5,0,load)
  for(const zoom of [1.3,2.5,4,6.7,11,30,77,400]) {
    c.zoomTo(zoom,undefined,undefined,true)
    draw(full,0)
    draw(adaptive,1)
    if(zoom<=4) assert.ok(adaptive.vertices<full.vertices*.61)
    assert.ok(adaptive.vertices>0)
    draw(adaptive,0)
    assert.equal(full.vertices,adaptive.vertices)
    assert.deepEqual(full.colors.subarray(0,full.vertices*FLOATS),adaptive.colors.subarray(0,adaptive.vertices*FLOATS))
    assert.deepEqual(full.indices.subarray(0,full.count),adaptive.indices.subarray(0,adaptive.count))
  }
  assert.deepEqual(f.snapshot(),before)
  assert.equal(JSON.stringify(w),state)
})

test('a dive scans from the near layer without replacing the specimen at low power',()=>{
  const w=createWorld(),f=new Field(w),g=new Mesh()
  const v={width:1024,height:680,axis:.459,x:0,y:0,zoom:1,focus:-17}
  const before=f.snapshot()
  let plane=focalPlane(v)
  const counts=[]
  assert.ok(plane>100)
  for(const zoom of [1,1.02,1.26,1.27,1.28,1.65,2.12,2.8,3.12,6.7]) {
    v.zoom=zoom
    v.scale=zoom*scaleAtOne(v.width,v.height)
    const z=focalPlane(v)
    assert.ok(z<=plane && z>=v.focus)
    plane=z
    f.render(g,w,v,0,1,0)
    assert.equal(g.count>0,zoom>1)
    counts.push(g.vertices)
  }
  assert.ok(counts[1]<counts[2] && counts[2]<counts[5])
  assert.equal(plane,v.focus)
  assert.deepEqual(f.snapshot(),before)
  assert.equal(w.tick,0)
})

test('a tight rendering budget preserves close-up strokes, contact curves and body sections',()=>{
  const w=createWorld(26),g=new Mesh()
  const curves=(a,budget,tick)=>{
    const out=[]
    g.reset(4,70,undefined,budget)
    g.loft=points=>out.push(points)
    g.ellipse=()=>{}
    g.hair=(x,y,u,v,tx,ty,r,color,opacity,end,segments,depth)=>{
      // Exclude the chloroplast lamellae inside the rotating cells.
      if(a.species!=='volvox' || color===0xbcf8d2) out.push([x,y,u,v,tx,ty,r,depth])
    }
    const p=pose(a,.6),t=(tick-.4)*STEP
    if(a.species==='volvox') volvox(g,a,p,t)
    else speciesDraw[a.species](g,a,p,t,.6)
    return out
  }
  for(const tick of [156,225,300]) {
    while(w.tick<tick) step(w)
    for(const a of w.animals.slice(0,5)) {
      const full=curves(a,0,tick)
      assert.ok(full.length>40,a.species)
      assert.deepEqual(curves(a,1,tick),full,a.species)
    }
  }
  const {world,subject}=divisionSample(26)
  for(let i=0;i<420;i++) step(world)
  assert.ok(subject.division>.5)
  assert.deepEqual(curves(subject,1,world.tick),curves(subject,0,world.tick))
})

for(const relief of [0,1]) test('a filament retains its endpoints and depth curve at load '+relief,()=>{
  const g=new Mesh()
  let previous=0
  for(const scale of [.08,.25,.45,1,3,8,26]) {
    g.reset(scale,1,undefined,relief)
    g.hair(0,0,5,4,12,0,.35,0xffffff,1,.2,16,[0,6,2])
    const n=g.vertices/2-1
    assert.ok(n>previous)
    previous=n
    const sample=i=>{
      const k=2*i*FLOATS
      return [0,1,9].map(j=>(g.data[k+j]+g.data[k+j+FLOATS])*.5)
    }
    const expected=t=>[10*t+2*t*t,8*(1-t)*t,12*t-10*t*t]
    for(let i=0;i<=n;i++) {
      const p=sample(i),at=expected(i/n)
      p.forEach((x,j)=>assert.ok(Math.abs(x-at[j])<1e-5))
      if(!i) continue
      const last=sample(i-1),mid=expected((i-.5)/n)
      p.forEach((x,j)=>assert.ok(Math.abs((x+last[j])*.5-mid[j])*scale<(relief?.221:.091)))
    }
  }
})

test('cropping preserves every intersecting strip and its depth, including the defocused fringe',()=>{
  const w=createWorld(26),f=new Field(w),c=new Camera(),v=c.view
  const full=new Mesh(),crop=new Mesh()
  full.inView=()=>true
  // Compare whole quads, including spans whose vertices are all off screen.
  function intersecting(g) {
    const output=[]
    for(let i=0;i<g.count;i+=6) {
      const first=g.indices[i]*FLOATS
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
      for(let j=first;j<first+4*FLOATS;j+=FLOATS) {
        const x=(g.data[j]-v.x)*v.scale+v.width*.5,y=(v.y-g.data[j+1])*v.scale+v.height*v.axis
        left=Math.min(left,x); right=Math.max(right,x)
        top=Math.min(top,y); bottom=Math.max(bottom,y)
      }
      if(right>=-9 && left<=v.width+9 && bottom>=-9 && top<=v.height+9)
        output.push(...g.colors.subarray(first,first+4*FLOATS))
    }
    return new Uint32Array(output)
  }
  for(let i=0;i<85;i++){step(w);f.advect(w)}
  let saved=0,total=0
  for(const [width,height] of [[390,844],[844,390]]) {
    c.resize(width,height)
    for(const a of w.animals.slice(0,5)) {
      c.travel(a,true,true)
      c.update(STEP,.48)
      for(const zoom of [v.zoom,400]) {
        c.zoomTo(zoom)
        c.update(1,.48)
        for(const g of [crop,full]) f.render(g,w,v,84.48*STEP,.48,a.id)
        const visible=intersecting(full)
        assert.ok(visible.length)
        assert.deepEqual(intersecting(crop),visible,a.species+' '+width+' '+zoom)
        saved+=full.vertices-crop.vertices
        total+=full.vertices
      }
    }
  }
  assert.ok(saved>total*.25)
})

test('zoom resolves additional Volvox cells without replacing the visible ones',()=>{
  const a=createWorld().animals.find(a=>a.species==='volvox')
  const cells=scale=>{
    const g=new Mesh(), sites=new Set()
    g.reset(scale)
    g.ellipse=(x,y,rx,ry,angle,color,opacity,kind)=>{
      if(kind===CHLOROPLAST && opacity>0) sites.add(x+','+y)
    }
    volvox(g,a,a)
    return sites
  }
  const low=cells(.2), mid=cells(.73), high=cells(.75), close=cells(8)
  assert.ok(low.size>200 && high.size>low.size)
  assert.deepEqual(mid,high)
  for(const site of low) assert.ok(high.has(site))
  for(const site of high) assert.ok(close.has(site))
})

test('tracers enter along the axis, turn at the lips and return on both flanks',()=>{
  const world=createWorld(), a=world.animals[0], field=new Field(world)
  const c=Math.cos(a.a),s=Math.sin(a.a)
  const probe=(x,y,kind=4)=>({...point(a,111+x,y),r:.6,vx:0,vy:0,kind})
  const [inlet,left,right,outer,diatom]=field.motes=[probe(62,0),probe(16,25),probe(16,-25),probe(60,60),probe(62,0,1)]
  field.advect(world)
  const along=d=>d.vx*c+d.vy*s, cross=d=>d.vy*c-d.vx*s
  assert.ok(along(inlet)<-45 && Math.abs(cross(inlet))<1e-6)
  assert.ok(cross(left)>20 && cross(right)<-20)
  assert.ok(along(outer)>10)
  assert.ok(Math.abs(along(diatom))<Math.abs(along(inlet))*.5)
  const m=mouth(a,1)
  stir(world,m.x,m.y,230,130,140)
  field.advect(world)
  assert.ok(along(inlet)>0)
})

test('the feeding wave drives both the entrained cell and nearby water, and stops on retraction',()=>{
  const w=createWorld(),a=w.animals[0],field=new Field(w)
  step(w)
  const cell=a.prey
  const velocities=[]
  // Probe the inflow just ahead of the two lobes, outside the oral groove.
  for(let i=0;i<18;i++) {
    const m=mouth(a,1), cs=Math.cos(a.a),sn=Math.sin(a.a)
    const px=m.x+64*cs,py=m.y+64*sn
    Object.assign(cell,{x:px,y:py,z:m.z,vx:0,vy:0})
    const [dust]=field.motes=[{x:px,y:py,z:m.z,r:.5,kind:4,vx:0,vy:0}]
    step(w)
    field.advect(w)
    const incoming=-(dust.vx*cs+dust.vy*sn)
    const cellSpeed=-((cell.x-px)*cs+(cell.y-py)*sn)*60
    assert.ok(incoming>40 && Math.abs(incoming-cellSpeed)<9,[i,incoming,cellSpeed].join(' '))
    velocities.push(incoming)
  }
  assert.ok(Math.max(...velocities)-Math.min(...velocities)>5)
  stir(w,a.x,a.y,265,180,190)
  for(let i=0;i<28;i++) step(w)
  w.eddies.length=0
  const [probe]=field.motes=[{...point(a,111*(1-.49*a.contraction)+64,0),r:.5,kind:4,vx:0,vy:0}]
  field.advect(w)
  assert.ok(Math.hypot(probe.vx,probe.vy)<.1)
})

test('the same alga stays visible once from a tightly cropped inlet through the mouth',()=>{
  const w=createWorld(),a=w.animals[0],g=new Mesh()
  step(w)
  const cell=a.prey
  w.animals=[a]; w.cells=[cell]
  const f=new Field(w)
  f.motes=[]
  let drawn=0,lastAngle
  const inset=g.inset.bind(g)
  g.inset=(x,y,angle,...args)=>{
    const at=point(pose(a,1),x*a.size,y*a.size)
    assert.ok(Math.hypot(at.x-cell.x,at.y-cell.y)<1e-6)
    if(lastAngle!=null) assert.ok(Math.abs(angle-lastAngle)<.2,'eyespot flipped')
    lastAngle=angle
    inset(x,y,angle,...args)
  }
  g.ellipse=(x,y,rx,ry,angle,color,opacity,kind)=>{
    if(kind===CHLOROPLAST && color===0xa6f31d && opacity>0) drawn++
  }
  for(let tick=2;tick<=264;tick++) {
    step(w)
    if(tick>9 && tick<195) {lastAngle=undefined;continue}
    // Aim at the leading edge of the cell. Its owner is initially
    // outside even the generously padded body bounds.
    const v={x:cell.x+.65*cell.size,y:cell.y,axis:.45,width:390,height:844,scale:26.74,zoom:400,focus:cell.z}
    drawn=0
    f.render(g,w,v,w.tick*STEP,1,a.id)
    assert.equal(drawn,1,'cell count at step '+tick)
  }
})

test('the feeding current remains populated for a minute without altering the food supply',()=>{
  const w=createWorld(), control=createWorld(), f=new Field(w), a=w.animals[0], start=f.motes.length
  for(let i=0;i<3600;i++) { step(w); f.advect(w); step(control) }
  assert.equal(f.motes.length,start)
  const m=mouth(a,a.size)
  const active=f.motes.filter(d=>Math.hypot(d.x-m.x,d.y-m.y)<105 && Math.hypot(d.vx,d.vy)>12)
  assert.ok(active.length>=15)
  assert.deepEqual(w.events,control.events)
  assert.deepEqual(w.cells,control.cells)
})
