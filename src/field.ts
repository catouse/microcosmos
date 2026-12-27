import { Mesh, DUST, BLOOM, VACUOLE, CHLOROPLAST, SHELL, type Knot } from './mesh.ts'
import { type Animal, type Cell, type World, type Position, type Pose, type XY, current, random, interpolate, pose,
  clamp, mix, smooth, TAU, STEP, mouth, feedingFlow, mealAge, lengths, point, strandY, footContacts, BED_END } from './sim.ts'
import { focalPlane, type View } from './optics.ts'
import { volvox, paramecium, alga, algaAngle, pearl, mint } from './plankton.ts'
import { rotifer } from './rotifer.ts'
import { daphnia, filterRim, tardigrade } from './animals.ts'

const {cos, sin} = Math
export const speciesDraw = {volvox,paramecium,rotifer,daphnia,tardigrade}
type Mote = Position & { r:number, phase:number, tone:number, kind:number, vx:number, vy:number, source?:Animal }
const tints = [0x9de7db,0xffdf96,0xa2f5ff,0xc8ed8a,0xe4fff6,0x98c0a8]
const freeGrains=4650
const reach=260,flank=136

// Cancel inward motion relative to the moving cell in its own optical layer.
function divert(d:Mote,c:Cell,water:XY,strength:number) {
  if(Math.abs(c.z-d.z)>=c.size*1.6) return
  const x=d.x-c.previous.x,y=d.y-c.previous.y,r2=x*x+y*y
  if(!r2 || r2>=6.25*c.size*c.size) return
  const incoming=(water.x-(c.x-c.previous.x)/STEP)*x+(water.y-(c.y-c.previous.y)/STEP)*y
  const deflect=Math.min(0,incoming)/r2*(1-smooth(1,6.25,r2/(c.size*c.size)))*strength
  water.x-=x*deflect
  water.y-=y*deflect
}

function diatom(g: Mesh, r: number, phase:number) {
  const size=g.px*r
  const ribs=smooth(1.9,5.8,size)*g.detail, pores=smooth(9,21,size)
  const interior=g.resolve(1.28/r)
  if(phase<1.7) {
    // Radial silica valves. Rows of pores resolve only in the near field.
    const a=r*1.58,b=a*(.73+.22*cos(phase*4))
    g.ellipse(0,0,a,b,0,0xd7912d,.68,CHLOROPLAST)
    g.ellipse(0,0,a*1.06,b*1.06,0,0xffedba,.95,VACUOLE)
    if(interior) g.ellipse(0,0,a*.76,b*.76,0,0xffe58e,.78*interior,VACUOLE)
    if(!ribs) return
    for(let j=0;j<28;j++) {
      const phi=j*TAU/28,x=a*cos(phi),y=b*sin(phi)
      g.hair(x*.29,y*.29,x*.6-y*.076,y*.6+x*.076,x*.96,y*.96,r*.043,0xffedaf,.84*ribs,.64,4)
      g.ellipse(x*.83,y*.83,r*.107,r*.082,phi,0x693308,.9*ribs)
      if(pores) for(let i=3;i<=6;i++) g.dot(x*i*.116,y*i*.116,r*.048,0xfff6dd,.91*pores)
    }
    g.ellipse(0,0,a*.31,b*.31,0,0xfff7d4,.87,VACUOLE)
    return
  }
  const a=r*(2.49+.53*sin(phase*4.5))
  const b=r*(.82+.19*cos(phase*6))
  g.ellipse(0,0,a,b,0,0xd78f29,.65,CHLOROPLAST)
  if(interior) for(const sign of [-1,1]) {
    g.ellipse(0,b*.42*sign,a*.76,b*.32,.022*sign,0xa27526,.84*interior,CHLOROPLAST)
    g.ellipse(a*.58*sign,0,b*.24,b*.29,.3,0xffe69e,.92*interior)
  }
  g.ellipse(0,0,a*1.06,b*1.13,0,0xffeab3,.94,VACUOLE)
  if(!ribs) return
  for(let i=-10;i<=10;i++){
    const f=i/11,y=b*Math.sqrt(1-f*f)
    g.hair(f*a,-y,f*a*1.12,0,f*a,y,r*.042,0xffefbe,.9*ribs,.8,3)
    if(pores) for(let j=-3;j<=3;j++) {
      if(j) g.dot(f*a*1.02,y*j*.256,r*.055,0x7d501e,.89*pores)
    }
  }
  g.hair(-a*.92,0,0,b*.19,a*.92,0,r*.084,0x593b1c,.86*ribs,.72)
  g.ellipse(0,0,b*.47,b*.32,.02,0xfff6c0,.95*ribs,VACUOLE)
}

function strand(g: Mesh, t: number, n: number, seed: number,feet?:ReturnType<typeof footContacts>) {
  const f = (x:number) => strandY(x,seed,t,feet)
  const r0= 10.4+sin(seed)*2
  const fine=smooth(1.27,4.6,g.px),resolved=g.detail
  if(fine) {
    // A thin, continuous mucilage sheath joins the individual cells.
    const sheath:Knot[]=[]
    const spacing=feet?5:20
    for(let x=0;x>=-40*n;x-=spacing) sheath.push([x,f(x),r0+.63])
    g.loft(sheath,0xacde72,.57*fine,SHELL,3)
  }
  for(let i=0;i<n;i++){
    const x=-40*i, ym=f(x-20)
    if(!g.inView(x-20,ym,52)) continue
    const y=f(x), r=r0+.55*sin(seed+i*2.44)
    const x2=x-40,y2=f(x2)
    const knots:Knot[]=g.px*r<2.1*(2-resolved)?[[x,y,r*.9],[x-20,ym,r],[x2,y2,r*.9]]:
      [[x,y,r*.9],[x-4,f(x-4),r*.99],[x-10,f(x-10),r],
      [x-20,ym,r*.98],[x2+10,f(x2+10),r],[x2+4,f(x2+4),r*.99],[x2,y2,r*.9]]
    g.loft(knots,0x87c55c,.91,SHELL,2)
    g.ellipse(x-20,ym,20,r*.62,Math.atan2(y-y2,40),0x6c9a2f,.52,CHLOROPLAST)
    if(fine){
      const rand=random(seed*419+i)
      const phi=Math.atan2(y-y2,40)
      g.ellipse(x-20,ym,2.7,2.17,phi,0xb9cf4c,.78*fine,VACUOLE)
      for(let j=0;j<22;j++){
        const u=x-2-rand()*36,v=f(u)+r*(rand()-.5)*1.69
        g.ellipse(u,v,.26+.71*rand(),.35+.26*rand(),phi+rand(),
          j%3?0xc5e263:0x406719,.64*fine,j%4?CHLOROPLAST:VACUOLE)
        if(j%5===0) g.hair(x-20,ym,u,ym,u,v,.139,mint,.63*fine,.65,5)
      }
      g.ellipse(x,y,1.77,r*.92,phi,0xe7efb4,.82*fine,VACUOLE)
    }
    if(g.px*r > 3 && resolved) {
      for(let j=0;j<12;j++) {
        const q=x-2.1-j*3.2
        const phi=j*(.56+.05*cos(i*2))+i*6.72+seed
        const b=f(q)+r*.61*cos(phi)
        const tilt=.94*sin(phi)
        g.ellipse(q,b,3.25,1.59,tilt,0xc4df3d,(.6+.23*sin(phi))*resolved,CHLOROPLAST)
        if(j%3===1) {
          g.ellipse(q,b,1.31,1.15,tilt,0xa5bc32,.89*resolved)
          g.dot(q,b,1.81,mint,.84*resolved,VACUOLE)
        }
        if(j<11 && g.px*r>8) {
          const v=phi+.56+.05*cos(i*2)
          g.hair(q,b,q-1.6,b-1.7*sin(phi),q-3.2,f(q-3.2)+r*.61*cos(v),.86,
            0xa6c236,(.54+.23*sin(phi))*smooth(8,22,g.px*r),.83,4)
        }
      }
      const slope=(f(x+1)-f(x-1))*.5
      g.hair(x-1-slope*r,y+r*.84,x+1.25,y,x-1+slope*r,y-r*.84,.57,pearl,.78*resolved,.7)
    }
  }
}

export class Field {
  motes: Mote[] = []
  private phases=new Float64Array(freeGrains*4)
  private drift:ReturnType<typeof random>
  private calm?:{active:number[],rest:Float64Array}
  constructor(w: World) {
    const rand=random(w.seed*317)
    this.drift=random(w.seed*4781)
    for (let i=0;i<freeGrains;i++){
      const a=rand()*TAU,r=Math.sqrt(rand())*(i<276?301:i<1370?845:2068)
      const kind = i%29===0?1:i%31===0?2:i%8===0?3:0
      this.motes.push({ x:cos(a)*r, y:sin(a)*r, z:rand()*390-195, phase:rand()*TAU,
        r:kind===1?3.1+rand()*6.3:kind===2?7+rand()*37:.31+rand()**3*2.67,
        tone:tints[i%tints.length],kind,vx:0,vy:0 })
      const p=this.motes[i].phase
      this.phases[i*4]=sin(p); this.phases[i*4+1]=cos(p)
      this.phases[i*4+2]=sin(3*p); this.phases[i*4+3]=cos(3*p)
    }
    // Small detritus in the water column around each attached rotifer.
    for(const a of w.animals) if(a.species==='rotifer') {
      for(let i=0;i<(a===w.animals[0]?195:79);i++) {
        const p=this.inflow(a)
        this.motes.push({...p,z:p.z+(rand()-.5)*160,phase:rand()*TAU,r:.37+rand()**2*.86,
          tone:tints[i%tints.length],kind:4,vx:0,vy:0,source:a})
      }
    }
    for(const a of w.animals) if(a.species==='daphnia') {
      for(let i=0;i<(a===w.animals[3]?138:51);i++){
        const p=point(a,(rand()*206-127)*a.size,(rand()*131-173)*a.size)
        this.motes.push({...p,z:a.z+(rand()-.5)*89,phase:rand()*TAU,r:.29+rand()**2*.72,
          tone:tints[i%tints.length],kind:5,vx:0,vy:0,source:a})
      }
    }
  }
  // In the crown's frame the inlet lies between -5 and +reach from
  // the mouth. Bound all contractions by one rectangle from the toe.
  private stillWater(w:World) {
    const extended=143+111
    const near=extended*(1-.49)-5,far=extended+reach,center=(near+far)*.5
    const radius=Math.hypot(far-center,flank)
    const pumps=w.animals.filter(a=>a.species==='rotifer').map(a=>{
      // Until the next jet or wake, the heading eases from its current
      // angle towards the anchor ± (.062 + .041) radians. The centre
      // can shift by at most that arc length, even after a strong jet.
      const swing=Math.max(.062+.041,Math.abs(a.a-a.anchor.a))
      return {...point(a.anchor,(center-143)*a.size,0),range2:((radius+center*swing)*a.size)**2}
    })
    const active:number[]=[],rest=new Float64Array(this.motes.length*3)
    for(let j=0;j<this.motes.length;j++) {
      const d=this.motes[j]
      if(d.source || d.vx || d.vy || pumps.some(m=>Math.abs(d.z-m.z)<=88 &&
          (d.x-m.x)**2+(d.y-m.y)**2<=m.range2)) active.push(j)
      else {
        rest[j*3]=d.x; rest[j*3+1]=d.y; rest[j*3+2]=d.z
      }
    }
    return {active,rest}
  }
  // Adjacent rewind points share the immutable resting positions. A new
  // current invalidates the live lookup, never a previous checkpoint.
  snapshot() {
    const active=this.calm?.active
    const count=(active??this.motes).length
    const motion=new Float64Array(count*5)
    let i=0
    for(let j=0;j<count;j++) {
      const d=this.motes[active?active[j]:j]
      motion[i++]=d.x; motion[i++]=d.y; motion[i++]=d.z
      motion[i++]=d.vx; motion[i++]=d.vy
    }
    return {motion,seed:this.drift.state,calm:this.calm}
  }
  restore(w:World,{motion,seed,calm}:ReturnType<Field['snapshot']>) {
    this.drift.state=seed
    this.calm=calm
    const sources=new Map(w.animals.map(a=>[a.id,a]))
    let i=0
    for(let j=0;j<this.motes.length;j++) {
      const d=this.motes[j]
      if(calm && calm.active[i/5]!==j) {
        d.x=calm.rest[j*3]; d.y=calm.rest[j*3+1]; d.z=calm.rest[j*3+2]
        d.vx=d.vy=0
        continue
      }
      d.x=motion[i++]; d.y=motion[i++]; d.z=motion[i++]
      d.vx=motion[i++]; d.vy=motion[i++]
      if(d.source) d.source=sources.get(d.source.id)
    }
  }
  private inflow(a:Animal) {
    const theta=this.drift()*TAU, r=Math.sqrt(this.drift())
    if(r<.56) return point(a,(223+114*r*cos(theta))*a.size,69*r*sin(theta)*a.size)
    return point(a.anchor,(169+127*r*cos(theta))*a.size,111*r*sin(theta)*a.size)
  }
  // Suspended fines pass through the filter and leave behind the last limb.
  // Near the ventral opening they are entrained by the moving carapace.
  private branchialFlow(d:Mote,a:Animal,t:number,water:XY,c:number,s:number,pc:number,ps:number) {
    const p=a.previous, dx=(d.x-p.x)/a.size, dy=(d.y-p.y)/a.size
    const u=dx*pc+dy*ps,v=dy*pc-dx*ps
    if(u< -152 || u>116 || v> -15 || v< -211) {
      const q=point(a,(-74+162*this.drift())*a.size,-193*a.size)
      d.x=q.x; d.y=q.y; d.z=q.z+(this.drift()-.5)*89
      d.vx=d.vy=0
      return
    }
    const capture=smooth(-198,-83,v),back=smooth(-110,-56,v)
    const strength=(a.alarm?.16:1)*(.9+.23*sin(t*11.2-(68-u)*.038))
    const flowX=-(11+73*back+u*.16)*strength
    const flowY=(52-67*back+6*cos(u*.12+t*6.5))*strength
    const x=u*a.size,y=v*a.size
    const follow=.35+.65*capture
    water.x+=(a.x+c*x-s*y-d.x)/STEP*follow+(flowX*c-flowY*s)*a.size
    water.y+=(a.y+s*x+c*y-d.y)/STEP*follow+(flowX*s+flowY*c)*a.size
    d.z+=a.z-p.z
    if(a.prey && a.comb!.bend>0) divert(d,a.prey,water,smooth(0,1,a.comb!.bend))
    d.vx=water.x; d.vy=water.y
    d.x+=d.vx*STEP; d.y+=d.vy*STEP
  }

  // Passive tracers have no feedback into the ecology and never consume a resource.
  advect(w: World) {
    if(w.eddies.length || w.wakes.length) this.calm=undefined
    else this.calm??=this.stillWater(w)
    const active=this.calm?.active
    const water={x:0,y:0}
    const pumps=[],flow={x:0,y:0}
    for(const a of w.animals) if(a.species==='rotifer' && a.contraction<.9) {
      pumps.push({...mouth(a,a.size),s:a.size,u:cos(a.a),v:sin(a.a),a})
    }
    const count=(active??this.motes).length
    // The tracers of each carapace are contiguous. Reuse its two
    // coordinate frames for this tick, including after a rewind.
    let source:Animal|undefined,c=0,s=0,pc=0,ps=0
    for(let j=0;j<count;j++) {
      const d=this.motes[active?active[j]:j]
      if(d.source?.species==='daphnia') {
        if(source!==d.source) {
          source=d.source
          c=cos(source.a); s=sin(source.a)
          pc=cos(source.previous.a); ps=sin(source.previous.a)
        }
        if(active) water.x=water.y=0
        else current(w,d.x,d.y,water)
        this.branchialFlow(d,source,w.tick*STEP,water,c,s,pc,ps)
        continue
      }
      // Replenish the inlet from out of focus. Fines reaching the buccal
      // groove leave through the far optical surface, not a dead spot at u=0.
      if(d.source) {
        d.z+=STEP*(6+d.phase*.81)
        if(d.z-d.source.z>80) {
          const p=this.inflow(d.source)
          d.x=p.x; d.y=p.y; d.z=p.z-80
          d.vx=d.vy=0
        }
      }
      const x=d.x+d.vx*STEP*.5,y=d.y+d.vy*STEP*.5
      if(active) water.x=water.y=0
      else current(w,x,y,water)
      for(const m of pumps) {
        const dx=x-m.x,dy=y-m.y
        if(dx*dx+dy*dy>reach*reach*m.s*m.s || Math.abs(d.z-m.z)>88) continue
        const u=(dx*m.u+dy*m.v)/m.s, v=(dy*m.u-dx*m.v)/m.s
        if(u<=-5 || Math.abs(v)>flank) continue
        feedingFlow(m.a,u,v,d.z-m.z,flow)
        water.x+=(m.u*flow.x-m.v*flow.y)*m.s
        water.y+=(m.v*flow.x+m.u*flow.y)*m.s
        if(m.a.prey && !m.a.swallowed) divert(d,m.a.prey,water,1)
        if(d.source===m.a && u<13 && Math.abs(v)<19)
          d.z+=STEP*96*(1-smooth(0,13,u))*(1-smooth(9,19,Math.abs(v)))
      }
      if(!water.x && !water.y && !d.vx && !d.vy) continue
      const response=d.kind===1?.19:d.kind===2?.11:d.r>1.5?.66:1
      d.vx+=(water.x-d.vx)*response; d.vy+=(water.y-d.vy)*response
      if(Math.abs(d.vx)+Math.abs(d.vy)<.025) d.vx=d.vy=0
      d.x+=d.vx*STEP; d.y+=d.vy*STEP
    }
  }

  render(g: Mesh, w: World, v: View, t: number, alpha: number, tracking: number, relief=0) {
    g.reset(v.scale,v.zoom,v,relief)
    // Before the cap transmits even one colour step, keep the leaf alone.
    if(v.zoom<1.016) return
    const focus=focalPlane(v)
    const wide = v.width*.5/v.scale, tall = v.height*Math.max(v.axis,1-v.axis)/v.scale
    const visible = (x:number,y:number,r:number) => Math.abs(x-v.x)<wide+r && Math.abs(y-v.y)<tall+r
    const dpr = 1/v.scale
    const ct=cos(t*.3),st=sin(t*.21)
    // The phase of each free grain is fixed. Rotate the two harmonics
    // using four shared time offsets instead of four trig calls per grain.
    const phases=this.phases,ca=cos(ct),sa=sin(ct),cb=cos(st),sb=sin(st)
    const cx=cos(st+t*.3),sx=sin(st+t*.3),cy=cos(ct+t*.21),sy=sin(ct+t*.21)
    const fines=relief?(1-smooth(.24*relief,.87*relief,v.scale))*(1+.55*smooth(.5,1,relief)):0
    const inlet=relief?smooth(.16*relief,.37*relief,v.scale):1
    for (let j=0;j<this.motes.length;j++) {
      const d=this.motes[j]
      if(!visible(d.x,d.y,d.r*3+22)) continue
      // Resolve larger grains first, keeping moving streaks at every
      // scale. A continuous size cutoff avoids submitting every distant
      // speck the moment the aperture starts to open.
      const streak=d.kind===0 && (d.vx!==0 || d.vy!==0)
      const tracer=d.kind>=4
      const weight=tracer?inlet:fines && !d.kind && !streak?(1+.35*fines)*smooth(.62*fines,1.14*fines,d.r):1
      if(!weight) continue
      const i=j*4
      const b=tracer?0:phases[i]*ca+phases[i+1]*sa
      const x=d.x-d.vx*(1-alpha)*STEP+(tracer ? .43*sin(d.phase+t*2.6) : 10*b+5*(phases[i+2]*cx+phases[i+3]*sx))
      const y=d.y-d.vy*(1-alpha)*STEP+(tracer ? .39*cos(d.phase*3+t*2) :
        12*(phases[i+1]*cb-phases[i]*sb)+5*(phases[i+3]*cy-phases[i+2]*sy))
      const z=g.defocus(d.z-focus)
      let c=clamp(1-Math.abs(d.z-focus)*.0027,.17,1)*(d.source?1-smooth(48,80,Math.abs(d.z-d.source.z)):1)
      if(d.source?.species==='daphnia'){
        const a=d.source,dx=(d.x-a.x)/a.size,dy=(d.y-a.y)/a.size
        const u=dx*cos(a.a)+dy*sin(a.a),q=dy*cos(a.a)-dx*sin(a.a)
        c*=smooth(-152,-117,u)*(1-smooth(83,116,u))*smooth(-193,-148,q)*(1-smooth(-46,-15,q))
      }
      g.transform(x,y,tracer || streak?Math.atan2(d.vy,d.vx):d.kind===0?0:d.phase+t*.072+b*.2,1,d.z-focus,c*weight)
      if (d.kind===1) diatom(g,d.r,d.phase)
      else if(d.kind===2) {
        g.dot(0,0,d.r,d.tone,.20,DUST)
        g.dot(0,0,d.r*1.96,d.tone,.1,BLOOM)
      } else if(tracer) {
        const stretch=Math.min(1.75,Math.hypot(d.vx,d.vy)*.006)
        const r=Math.max(d.r,.73*dpr)
        const alpha=clamp(d.r/r)*.72
        g.ellipse(0,0,r+stretch,r,0,d.tone,alpha,DUST)
        if(d.r*v.scale>1.35) g.ellipse(0,0,r*.65,r*.49,d.phase,d.tone,.43)
      } else {
        const r=Math.max(d.r,(1.3+z*.95)*dpr)
        // Integrate a short exposure along the actual flow. Keep the
        // expected brightness as the grain elongates under shear.
        const smear=streak?Math.min(1.36*r,2.6*dpr,.006*Math.hypot(d.vx,d.vy)):0
        g.ellipse(0,0,d.kind===3?r*2.45:r+smear,r,0,d.tone,(.18+.61*clamp(d.r/r))*Math.sqrt(r/(r+smear)),DUST)
        if(d.r*v.scale>1.2) g.dot(0,0,r*2.77,d.tone,.19,BLOOM)
      }
    }
    // Resolve nearby grains first. Submit each specimen and its support
    // only once the water above that depth starts transmitting light.
    const transmission=(z:number)=>{
      if(v.zoom>=1.55) return 1
      const start=1.02+.26*clamp((130-z)/260)
      return smooth(start,start+.27,v.zoom)
    }
    // Filament ends coincide with the fixed toes. Keep the open water in front of each mouth clear.
    for(const a of w.animals) {
      const h=a.anchor,light=transmission(h.z)
      if(!light) continue
      if(a.species==='rotifer') {
        const toe=point(h,-143*a.size,0)
        if (visible(toe.x,toe.y,630*a.size)) {
          g.transform(toe.x,toe.y,h.a+.37,a.size,h.z-11-focus,.88*light)
          strand(g,t,14,a.id)
        }
      } else if(a.species==='tardigrade' && visible(h.x,h.y,476*a.size)) {
        for(let i=0;i<3;i++){
          const start=point(h,BED_END*a.size,(-103-strandY(-BED_END,a.id,0)-21*i)*a.size)
          const z=i===0?h.z+4*a.size:h.z-24-i*16
          g.transform(start.x,start.y,h.a-.037*i,a.size*(1+.2*i),z-focus,light*(i?.66-.12*i:.91))
          strand(g,t,17,a.id+i*71,i===0?footContacts(a,pose(a,alpha)):undefined)
        }
      }
    }
    // At high magnification a captured cell may still be in view when
    // its owner is outside the frame.
    const order = w.animals.filter(a=>visible(a.x,a.y,lengths[a.species]*a.size*.89) ||
      (a.prey && visible(a.prey.x,a.prey.y,a.prey.size*3)))
      .sort((a,b)=>a.id===tracking ? 1 : b.id===tracking ? -1 : a.z-b.z)
    const drawCell=(c: World['cells'][number], a?: Animal)=>{
      const pos=interpolate(c.previous,c,alpha)
      if(!visible(pos.x,pos.y,c.size*3)) return
      const k = 1-.19*c.bud
      const angle=algaAngle(c.id,t)+mix(c.previous.roll??0,c.roll??0,alpha)
      const emerging = c.arrival ? smooth(0,.67,t-c.arrival*STEP) : 1
      g.transform(pos.x,pos.y,angle,1,pos.z-focus,emerging*(a ? 1-smooth(0,.17,mealAge(a,alpha)) : .93))
      const press=a?.comb?clamp(mix(a.comb.previous,a.comb.bend,alpha)/3.4):0
      alga(g,c.size*k,c.id,!!a,!!c.arrival,.085*press)
      if(c.bud>0){
        g.transform(pos.x+c.size*1.7*c.bud,pos.y,angle*.75,1,pos.z-focus)
        alga(g,c.bud*c.size*.89,c.id)
      }
    }
    for(const c of w.cells) if(!c.owner) drawCell(c)
    for(const a of order) {
      const p: Pose = pose(a,alpha)
      const light=transmission(p.z)
      if(!light) continue
      if(a.species==='volvox'){
        // At high power only a small patch of the shell is visible. Keep
        // a margin for the longest stroke, nearby blur and water displacement.
        const c=cos(p.a)*a.size,s=sin(p.a)*a.size
        g.transform(p.x,p.y,p.a,a.size,p.z-focus,light)
        volvox(g,a,p,t,(x,y,r)=>visible(p.x+c*x-s*y,p.y+s*x+c*y,r*a.size+36*dpr+3))
        continue
      }
      const opacity=light*Math.max(.21,1-g.defocus(p.z-focus)*.29)
      g.transform(p.x,p.y,p.a,a.size,p.z-focus,opacity)
      speciesDraw[a.species](g,a,p,t,alpha)
      if(a.prey && a.species==='daphnia' && a.swallowed<.19) {
        drawCell(a.prey,a)
        if(a.comb && (a.comb.bend>0 || a.comb.previous>0)) {
          g.transform(p.x,p.y,p.a,a.size,p.z-focus,opacity)
          filterRim(g,t,mix(a.comb.previous,a.comb.bend,alpha))
        }
      }
    }
  }
}
