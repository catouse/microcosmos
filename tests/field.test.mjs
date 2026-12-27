import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, step, mouth, point, pose, stir, STEP } from '../src/sim.ts'
import { Field } from '../src/field.ts'
import { Mesh, CHLOROPLAST } from '../src/mesh.ts'
import { focalPlane } from '../src/optics.ts'
import { scaleAtOne } from '../src/camera.ts'
import { volvox } from '../src/plankton.ts'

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
