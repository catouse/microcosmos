import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld, daughterColony, step, stir, STEP, TAU} from '../src/sim.ts'
import {Camera} from '../src/camera.ts'
import {Field} from '../src/field.ts'
import {Mesh,CHLOROPLAST,FLOATS} from '../src/mesh.ts'
import {volvox} from '../src/plankton.ts'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const origin={x:0,y:0,z:0}
const buds=phase=>Array.from({length:6},(_,i)=>daughterColony(phase,i))

test('daughter colonies keep their spacing and stay inside the rotating mother sphere',()=>{
  const start=buds(0)
  for(let i=0;i<=180;i++){
    const frame=buds(i*TAU/(180*.6))
    for(const [j,a] of frame.entries()){
      assert.ok(distance(a,origin)+a.r<51,'clear of the outer cell layer')
      assert.ok(Math.abs(distance(a,origin)-distance(start[j],origin))<1e-8)
      if(i===180) assert.ok(distance(a,start[j])<1e-8)
      for(let k=0;k<j;k++) {
        const gap=distance(a,frame[k])
        assert.ok(gap>a.r+frame[k].r+1,'no intersection in three dimensions')
        assert.ok(Math.abs(gap-distance(start[j],start[k]))<1e-8)
      }
    }
  }
})

test('the same daughter crosses the focal plane and remains in focus during a turn and a disturbance',()=>{
  const w=createWorld(),a=w.animals[2],c=new Camera()
  c.resize(1280,720)
  c.travel(a,true,true)
  const depth=[]
  for(let i=0;i<620;i++) {
    if(i===462) stir(w,a.x,a.y,186,-250,165)
    step(w)
    c.update(STEP,1)
    const bud=daughterColony(a.phase,5)
    depth.push(bud.z)
    const z=(c.view.focus-a.z)/a.size
    assert.ok(Math.abs(z-bud.z)<bud.r,'focus inside the daughter')
    if(i===463) assert.ok(a.alarm>0)
  }
  assert.ok(Math.min(...depth)<-15 && Math.max(...depth)>15,'traverse both sides')
})

// Inspect the actual three-dimensional curves, before rasterisation.
const probe=new Mesh()
function strokes(a,time) {
  const g=probe,cells=[]
  g.reset(7)
  let site,depth
  g.section=(z=0)=>{
    depth=z
    return Mesh.prototype.section.call(g,z)
  }
  g.ellipse=(x,y,rx,ry,angle,color,alpha,mode)=>{
    if(mode===CHLOROPLAST) cells.push(site={x,y,z:depth,arcs:[]})
  }
  g.hair=(x,y,u,v,ex,ey,r,color,alpha,end,n,heights)=>{
    if(color!==0xbcf8d2) return
    const [z,w,ez]=heights
    site.arcs.push([{x,y,z},{x:u,y:v,z:w},{x:ex,y:ey,z:ez}])
  }
  volvox(g,a,a,time)
  return cells.filter(s=>s.arcs.length)
}

const axial=p=>.8*p.x+.6*p.z

test('the same cell and both its roots rotate with the tracked daughter',()=>{
  const a=createWorld().animals[2]
  const placement=()=>{
    const bud=daughterColony(a.phase,5)
    return strokes(a,0).sort((s,t)=>axial(s)-axial(t)).map(s=>
      [s,s.arcs[0][0],s.arcs[2][0]].map(p=>distance(p,bud)))
  }
  const start=placement()
  a.phase+=TAU*.25/.6
  const end=placement()
  for(const [i,row] of start.entries())
    row.forEach((gap,j)=>assert.ok(Math.abs(gap-end[i][j])<1e-8))
})

test('two flagella per surface cell keep fixed roots and smooth bends through a stroke',()=>{
  const a=createWorld().animals[2]
  const start=strokes(a,0),later=strokes(a,.05)
  assert.equal(start.length,652)
  for(const [i,cell] of start.entries()){
    const {arcs}=cell
    assert.equal(arcs.length,4)
    assert.ok(distance(arcs[0][0],arcs[2][0])>.8)
    for(const j of [0,2]){
      const [root,b,h]=arcs[j],[join,c,tip]=arcs[j+1]
      assert.deepEqual(root,later[i].arcs[j][0])
      assert.deepEqual(h,join)
      for(const k of ['x','y','z']) assert.ok(Math.abs((h[k]-b[k])-(c[k]-h[k]))<1e-9)
      assert.ok(distance(cell,root)<2.2 && distance(root,origin)>54)
      assert.ok(distance(tip,later[i].arcs[j+1][2])>.1)
      assert.ok(distance(tip,origin)>distance(root,origin))
    }
  }
})

test('the beat propagates from the anterior towards the posterior across the rotating shell',()=>{
  const a=createWorld().animals[2]
  // Project tips on the anterior axis; compare two adjacent latitude bands.
  const motion=Array.from({length:12},(_,i)=>{
    const cells=strokes(a,i*STEP)
    return [8,-3].map(x=>{
      const band=cells.filter(s=>Math.abs(axial(s)-x)<2)
      return band.reduce((sum,s)=>sum+axial(s.arcs[1][2])-axial(s),0)/band.length
    })
  })
  const error=lag=>motion.slice(0,8).reduce((d,p,i)=>d+(p[0]-motion[i+lag][1])**2,0)
  assert.ok(error(2)<error(0)*.15 && error(2)<error(4)*.15)
})

test('focus varies along a curved shaft without changing the next cell’s section',()=>{
  const g=new Mesh()
  g.reset(4,250)
  g.transform(0,0,0,2,-10)
  g.section(7)
  g.hair(0,0,1,1,3,0,.14,0xffffff,1,.5,4,[1,3,9])
  const segments=g.vertices/2-1
  assert.ok(segments>=4)
  for(let i=0;i<=segments;i++){
    const t=i/segments
    const z=2*((1-t)**2+6*t*(1-t)+9*t*t)-10
    assert.ok(Math.abs(g.data[i*2*FLOATS+9]-z)<1e-6)
  }
  g.dot(0,0,1,0xffffff,1)
  assert.equal(g.data[(g.vertices-1)*FLOATS+9],4)
})

test('opposite sections have symmetric blur, signed distance and a shallower focus at high power',()=>{
  const g=new Mesh()
  for(const zoom of [20,130,400]) {
    g.reset(zoom/10,zoom)
    g.transform(0,0,0,1.25,-5)
    const sample=z=>{
      const blur=g.section(z)
      g.dot(0,0,1,0xffffff,1)
      return {blur,distance:g.data[(g.vertices-1)*FLOATS+9]}
    }
    const back=sample(-4),centre=sample(4),front=sample(12)
    assert.equal(centre.blur,0)
    assert.equal(back.distance,-10)
    assert.equal(front.distance,10)
    assert.equal(back.blur,front.blur)
    if(zoom===20) assert.ok(front.blur<.05)
    if(zoom===400) assert.ok(front.blur>.8)
  }
})

test('a 400× crop keeps all visible geometry, including tips that enter from outside',()=>{
  const w=createWorld(),a=w.animals[2],field=new Field(w),c=new Camera()
  w.animals=[a]
  w.cells=[]
  field.motes=[]
  const whole=new Mesh(),crop=new Mesh()
  c.resize(390,844)
  c.travel(a,true,true)
  c.update(1,1)
  const v=c.view
  const pixels=g=>{
    const visible=[]
    for(let k=0;k<g.vertices*FLOATS;k+=FLOATS){
      const x=v.width*.5+(g.data[k]-v.x)*v.scale,y=v.height*v.axis-(g.data[k+1]-v.y)*v.scale
      if(x>=0 && x<v.width && y>=0 && y<v.height) visible.push(...g.data.subarray(k,k+10))
    }
    return visible
  }
  for(const [x,y] of [[54,0],[-56,0],[0,55],[0,-58]]){
    c.applyInspection({x,y,zoom:400},1)
    c.focusOffset=a.z-c.path.current.z
    c.update(0,1)
    whole.reset(v.scale,v.zoom)
    whole.transform(a.x,a.y,a.a,a.size,a.z-v.focus)
    volvox(whole,a,a,1)
    field.render(crop,w,v,1,1,a.id)
    assert.ok(crop.vertices<whole.vertices*.5)
    const expected=pixels(whole)
    assert.ok(expected.length>1000)
    assert.deepEqual(pixels(crop),expected)
  }
})
