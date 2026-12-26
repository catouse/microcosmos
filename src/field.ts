import { Mesh, DUST, BLOOM, VACUOLE, CHLOROPLAST, SHELL, type Knot } from './mesh.ts'
import { type Animal, type World, type Position, type Pose, current, random, interpolate, pose,
  clamp, smooth, TAU, STEP, mouth, lengths, point, strandY } from './sim.ts'
import { type View } from './optics.ts'
import { volvox, paramecium, alga, pearl, mint } from './plankton.ts'
import { rotifer } from './rotifer.ts'
import { daphnia, tardigrade } from './animals.ts'

const {cos, sin} = Math
export const speciesDraw = {volvox,paramecium,rotifer,daphnia,tardigrade}
type Mote = Position & { r:number, phase:number, tone:number, kind:number, vx:number, vy:number }
const tints = [0x9de7db,0xffdf96,0xa2f5ff,0xc8ed8a,0xe4fff6,0x98c0a8]

function diatom(g: Mesh, r: number) {
  g.ellipse(0,0,r*2.3,r,0,0xdb9e3c,.64,CHLOROPLAST)
  g.ellipse(0,0,r*2.51,r*1.12,0,0xffdc91,.89,VACUOLE)
  if (g.px * r > 2.5) {
    for (let i=-10;i<=10;i++){
      const f=i/11,y=r*Math.sqrt(1-f*f)
      g.hair(f*r*2.34,-y,f*r*2.59,0,f*r*2.34,y,r*.042,0xffefbe,.89,.8,3)
    }
    g.hair(-r*2.23,0,0,r*.25,r*2.23,0,r*.087,0x593b1c,.79,.7)
    g.dot(0,0,r*.4,0xfff6c0,.92,VACUOLE)
  }
}

function strand(g: Mesh, t: number, n: number, seed: number) {
  const f = (x:number) => strandY(x,seed,t)
  const r0= 10.4+sin(seed)*2
  for(let i=0;i<n;i++){
    const x=-40*i, y=f(x), r=r0+1.1*sin(seed+i*2.44)
    const x2=x-40,y2=f(x2),ym=f(x-20)
    const knots:Knot[]=[[x,y,.35],[x-1.3,y,r*.85],[x-6,f(x-6),r],[x-20,ym,r*.98],[x2+4,y2,r],[x2+1,y2,r*.87],[x2,y2,.24]]
    g.loft(knots,0x87c55c,.91,SHELL,2)
    g.ellipse(x-20,ym,20,r*.62,Math.atan2(y-y2,40),0x6c9a2f,.52,CHLOROPLAST)
    if(g.px*r > 3) {
      for(let j=0;j<12;j++) {
        const q=x-2.1-j*3.2
        const phi=j*.56+i*6.72+seed
        const b=f(q)+r*.61*cos(phi)
        g.ellipse(q,b,2.35,1.65,.91*sin(phi),0xbdda42,.58+.28*sin(phi),CHLOROPLAST)
        if(j%3===1) g.dot(q,b,1.8,mint,.73,VACUOLE)
      }
      g.hair(x-1,y+r*.8,x+2,y,x-1,y-r*.8,.65,pearl,.78,.7)
    }
  }
}

export class Field {
  motes: Mote[] = []
  constructor(seed: number) {
    const rand=random(seed*317)
    for (let i=0;i<4650;i++){
      const a=rand()*TAU,r=Math.sqrt(rand())*(i<276?301:i<1370?845:2068)
      const kind = i%29===0?1:i%31===0?2:i%8===0?3:0
      this.motes.push({ x:cos(a)*r, y:sin(a)*r, z:rand()*390-195, phase:rand()*TAU,
        r:kind===1?3.1+rand()*6.3:kind===2?7+rand()*37:.31+rand()**3*2.67,
        tone:tints[i%tints.length],kind,vx:0,vy:0 })
    }
  }

  // Passive tracers have no feedback into the ecology and never consume a resource.
  advect(w: World) {
    const a=w.animals[0],m=mouth(a,a.size)
    const u=cos(a.a), v=sin(a.a), water={x:0,y:0}
    const feeding=a.contraction<.17
    for(const d of this.motes) {
      const x=d.x-m.x,y=d.y-m.y
      const active=feeding && x*x+y*y<187*187 && Math.abs(d.z)<75
      if(!active && !w.eddies.length && Math.abs(d.vx)+Math.abs(d.vy)<.13) continue
      current(w,d.x,d.y,water)
      if(active) {
        const along=x*u+y*v,cross=y*u-x*v
        if(along>-10) {
          const side=Math.sign(cross)
          const f=Math.exp(-Math.abs(cross)*.014-Math.abs(along)*.008)
          const spin=side*inward(along)*f*137
          const pull=(along>31 ? -86 : 43)*f
          water.x+=u*pull-v*spin
          water.y+=v*pull+u*spin
        }
      }
      d.vx+=(water.x-d.vx)*.21; d.vy+=(water.y-d.vy)*.21
      d.x+=d.vx*STEP; d.y+=d.vy*STEP
    }
  }

  render(g: Mesh, w: World, v: View, t: number, alpha: number, tracking: number) {
    g.reset(v.scale,v.zoom)
    const wide = v.width*.5/v.scale, tall = v.height*Math.max(v.axis,1-v.axis)/v.scale
    const visible = (x:number,y:number,r:number) => Math.abs(x-v.x)<wide+r && Math.abs(y-v.y)<tall+r
    const overview = v.zoom < 1.27
    const dpr = 1/v.scale
    const ct=cos(t*.3),st=sin(t*.21)
    for (const d of this.motes) {
      if(!visible(d.x,d.y,d.r*3+22)) continue
      const b=sin(d.phase+ct)
      const x=d.x+10*b+5*sin(d.phase*3+st+t*.3)
      const y=d.y+12*cos(d.phase+st)+5*cos(d.phase*3+ct+t*.21)
      const z=g.defocus(d.z-v.focus)
      if(overview && (d.r<2.1 || Math.abs(d.z)>105)) continue
      const c=clamp(1-Math.abs(d.z-v.focus)*.0027,.17,1)
      g.transform(x,y,d.phase+t*.072+b*.2,1,d.z-v.focus,c)
      if (d.kind===1) diatom(g,d.r)
      else if(d.kind===2) {
        g.dot(0,0,d.r,d.tone,.20,DUST)
        g.dot(0,0,d.r*1.96,d.tone,.1,BLOOM)
      } else {
        const r=Math.max(d.r,(1.3+z*.95)*dpr)
        g.ellipse(0,0,d.kind===3?r*2.45:r,r,0,d.tone,.18+.61*clamp(d.r/r),DUST)
        if(d.r*v.scale>1.2) g.dot(0,0,r*2.77,d.tone,.19,BLOOM)
      }
    }
    if(overview) return
    // Filament ends coincide with the fixed toes. Keep the open water in front of each mouth clear.
    for(const a of w.animals) {
      const h=a.anchor
      if(a.species==='rotifer') {
        const toe=point(h,-143*a.size,0)
        if (visible(toe.x,toe.y,630*a.size)) {
          g.transform(toe.x,toe.y,h.a+.37,a.size,h.z-11-v.focus,.88)
          strand(g,t,14,a.id)
        }
      } else if(a.species==='tardigrade' && visible(h.x,h.y,476*a.size)) {
        for(let i=0;i<3;i++){
          const start=point(h,332*a.size,(-103-strandY(-332,a.id,0)-21*i)*a.size)
          g.transform(start.x,start.y,h.a-.037*i,a.size*(1+.2*i),h.z-22-i*21-v.focus,.74-.11*i)
          strand(g,t,17,a.id+i*71)
        }
      }
    }
    const order = w.animals.filter(a=>visible(a.x,a.y,lengths[a.species]*a.size*.89))
      .sort((a,b)=>a.id===tracking ? 1 : b.id===tracking ? -1 : a.z-b.z)
    const drawCell=(c: World['cells'][number], a?: Animal)=>{
      const pos=interpolate(c.previous,c,alpha)
      if(!visible(pos.x,pos.y,c.size*3)) return
      const k = 1-.19*c.bud
      const angle=t*.83+c.id*.86
      const emerging = c.arrival ? smooth(0,.67,(w.tick-c.arrival)*STEP) : 1
      g.transform(pos.x,pos.y,angle,1,pos.z-v.focus,emerging*(a ? 1 : .93))
      alga(g,c.size*k,c.id,!!a,!!c.arrival)
      if(c.bud>0){
        g.transform(pos.x+c.size*1.7*c.bud,pos.y,angle*.75,1,pos.z-v.focus)
        alga(g,c.bud*c.size*.89,c.id)
      }
    }
    for(const c of w.cells) if(!c.owner) drawCell(c)
    for(const a of order) {
      const p: Pose = pose(a,alpha)
      const z=g.defocus(p.z-v.focus)
      const opacity = Math.max(.21,1-z*.29)
      g.transform(p.x,p.y,p.a,a.size,p.z-v.focus,opacity)
      speciesDraw[a.species](g,a,p,t,alpha)
      if(a.prey && !a.swallowed) drawCell(a.prey,a)
    }
  }
}
function inward(a: number){return 1-2*smooth(15,70,a)}
