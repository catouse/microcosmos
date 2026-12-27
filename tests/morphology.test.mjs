import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld, divisionSample, step, pose, point, STEP} from '../src/sim.ts'
import {Mesh,FLOATS} from '../src/mesh.ts'
import {paramecium} from '../src/plankton.ts'
import {rotifer} from '../src/rotifer.ts'

// Inspect the cross-sections actually sent to the mesh, independently of
// antialiasing and of the magnification chosen by the automatic camera.
const probe=new Mesh()
function tissue(a,t,alpha=1) {
  const g=probe,p=pose(a,alpha)
  g.reset(5)
  const nuclei=[],grains=[],vacuoles=[],grooves=[],hairs=[],roots=[],texture=[]
  let outline
  const project=(x,y)=>point(p,x*a.size,y*a.size)
  g.loft=(points,color)=>{
    if(color===0xbeeeff) outline=points
    if(color===0x9680c0) nuclei.push(points)
    if(color===0x417d83) grooves.push(project(...points[2]))
  }
  g.ellipse=(x,y,rx,ry,angle,color,opacity)=>{
    if(!opacity) return
    if(color===0x664694) {
      grains.push(project(x,y))
      // Compare the material coordinates fed to the grain texture as well
      // as the world positions. A change of local origin must not flash.
      Mesh.prototype.ellipse.call(g,x,y,rx,ry,angle,color,opacity)
      const i=(g.vertices-4)*FLOATS
      texture.push({x:g.data[i+2],y:g.data[i+3]})
    }
    if(color===0x99dcec) roots.push(project(x,y))
    if(color===0xc9ebe8 || color===0x204353) vacuoles.push(project(x,y))
  }
  g.hair=(x,y,bx,by,tx,ty,r,color,opacity)=>{
    if(color===0xbaf7ed && opacity>.08) hairs.push([x,y,tx,ty])
  }
  paramecium(g,a,p,t,alpha)
  return {outline,nuclei,grains,vacuoles,grooves,hairs,roots,texture}
}

test('the furrow rounds inward without a crease or a sudden change in cell volume',()=>{
  const a=createWorld().animals[1]
  let initial,previous
  for(let i=0;i<=80;i++){
    a.division=i/80
    const {outline}=tissue(a,34)
    let volume=0
    for(let j=1;j<outline.length;j++){
      const [x,,r]=outline[j-1],[u,,s]=outline[j]
      assert.ok(u>x && r>=0 && s>=0)
      volume+=(u-x)*(r*r+s*s)*.5
    }
    initial??=volume
    assert.ok(volume/initial>.88 && volume/initial<1.09,String(volume/initial))
    if(previous) assert.ok(Math.abs(volume-previous)/initial<.014)
    previous=volume
    if(i>23 && i<53) {
      const mid=(outline.length-1)/2
      const [x,,r]=outline[mid], [u,,s]=outline[mid+1]
      assert.ok(Math.abs((r-s)/(x-u))<.35,'smooth normal at the equator')
    }
  }
})

test('curved membranes keep both sides of every mesh strip in order at high magnification',()=>{
  const a=createWorld().animals[1],g=new Mesh()
  const loft=g.loft.bind(g)
  let previousRadius
  g.loft=(points,color,...args)=>{
    if(color===0xbeeeff) {
      const radius=points[(points.length-1)/2][2]
      if(previousRadius!=null) assert.ok(Math.abs(radius-previousRadius)<.3,
        `seam in the equator at ${a.division}, radius ${previousRadius} to ${radius}`)
      previousRadius=radius
    }
    if(color!==0xbeeeff && color!==0xe8cfea) return
    const start=g.vertices
    loft(points,color,...args)
    for(let i=start+2;i<g.vertices;i++) {
      const delta=g.data[i*FLOATS+2]-g.data[(i-2)*FLOATS+2]
      assert.ok(delta>0,`overlapping sections in ${color.toString(16)} at ${a.division}, dx=${delta}`)
    }
  }
  g.ellipse=g.hair=()=>{}
  for(let i=0;i<=324;i++){
    g.reset(15)
    a.division=i/324
    paramecium(g,a,a,32+i*STEP)
  }
})

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function sameStructures(before,after,tolerance) {
  assert.equal(before.length,after.length)
  for(const p of before) {
    const gap=Math.min(...after.map(q=>distance(p,q)))
    assert.ok(gap<tolerance, 'unmatched structure at distance '+gap)
  }
}

test('the macronucleus pinches apart without resetting its granules or jumping between halves',()=>{
  const a=createWorld().animals[1]
  let previous
  for(let i=0;i<=50;i++){
    a.division=.532+i*.001
    const current=tissue(a,35)
    if(previous) sameStructures(previous.grains,current.grains,.25)
    if(i===0 || i===50) assert.equal(current.nuclei.length,i===0?1:2)
    previous=current
  }
})

test('the last bridge stays clear of crossing cilia and both daughters inherit their structures',()=>{
  for(const seed of [26,52,108]){
    const {world:w,subject:a}=divisionSample(seed)
    while(w.tick<2243) step(w)
    const t=w.tick*STEP
    const mother=tissue(a,t)
    assert.ok(mother.hairs.length>250)
    for(const [x,y,tx] of mother.hairs)
      if(Math.abs(y)<12) assert.ok(x*tx>=0,'cilia crossed the impending break')
    step(w)
    const front=tissue(a,t,0),rear=tissue(a.daughter,t,0)
    // Surface sites are emitted in row order: rear and then front.
    assert.equal(mother.roots.length,front.roots.length+rear.roots.length)
    for(let i=0;i<mother.roots.length;i++) {
      const row=Math.floor(i/78),j=i%78
      const child=j<39?rear:front
      assert.ok(distance(mother.roots[i],child.roots[row*39+j%39])<.16)
    }
    for(const key of ['grains','texture','vacuoles','grooves']) {
      assert.ok(front[key].length && rear[key].length)
      sameStructures(mother[key],front[key].concat(rear[key]),.16)
    }
  }
})

test('a corona has fixed roots, an extended sweep and a folded return at each site',()=>{
  const a=createWorld().animals[0],g=new Mesh()
  g.reset(6)
  const cycle=[]
  g.hair=(x,y,bx,by,ex,ey,r,color)=>{
    if(color===0xe5fff1) cycle.at(-1).push({x,y,bx,by,ex,ey})
  }
  for(let i=0;i<24;i++){
    g.reset(6)
    cycle.push([])
    rotifer(g,a,{...a,phase:i*Math.PI/12},1)
  }
  assert.ok(cycle[0].length>=90)
  const sites=cycle.map(row=>row[0])
  const reach=sites.map(h=>Math.hypot(h.ex-h.x,h.ey-h.y))
  assert.ok(Math.max(...reach)>1.4*Math.min(...reach))
  for(const h of sites) {
    assert.equal(h.x,sites[0].x)
    assert.equal(h.y,sites[0].y)
    assert.ok(Math.abs(Math.hypot(h.bx-h.x,h.by-h.y)-Math.hypot(h.ex-h.bx,h.ey-h.by))<1e-6)
  }
})

test('the inner cilia bend around the approaching alga and keep the eyespot in view',()=>{
  const w=createWorld(),a=w.animals[0],g=new Mesh()
  let cell,nearest=Infinity
  g.hair=(x,y,bx,by,ex,ey,r,color,opacity)=>{
    if(color!==0xe5fff1 || opacity<.08) return
    for(let j=1;j<=12;j++){
      const t=j/12,s=1-t
      const dx=s*s*x+2*s*t*bx+t*t*ex-cell.x,dy=s*s*y+2*s*t*by+t*t*ey-cell.y
      nearest=Math.min(nearest,Math.hypot(dx,dy)/a.prey.size)
    }
  }
  while(w.tick<235) {
    step(w)
    if(w.tick<198) continue
    const dx=a.prey.x-a.x,dy=a.prey.y-a.y,c=Math.cos(a.a),s=Math.sin(a.a)
    cell={x:dx*c+dy*s,y:dy*c-dx*s}
    g.reset(8)
    rotifer(g,a,a,w.tick*STEP)
  }
  assert.ok(nearest>.77 && nearest<1,'closest approach relative to cell radius: '+nearest)
})
