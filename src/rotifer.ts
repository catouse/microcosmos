import {Mesh, BEAD, VACUOLE, GLASS, FLESH, SHELL, PIGMENT, CHLOROPLAST, BLOOM, type Knot} from './mesh.ts'
import {TAU, STEP, mealAge, clamp, mix, random, smooth, interpolate, type Animal, type Pose} from './sim.ts'
import {alga, algaAngle, pearl, gold, amber, ice, granules} from './plankton.ts'

const {sin,cos} = Math

// The two rows share the same roots from one stroke to the next. Keep the
// angular spacing and beat delay even when a distant row is sampled sparsely.
const roots=[-1,1].map(side=>Array.from({length:110},(_,i)=>{
  const theta=TAU*(i+.22*sin(i*4.1+side))/110,h=cos(theta),v=sin(theta)
  const inner=smooth(.49,1,-v*side)
  return {theta,h,v,inner,delay:-side*theta*7+.19*sin(theta*3+side*1.1),
    length:10.25+sin(theta*5)*1.14+.58*sin(5.6*i)-2.7*inner,radius:.38+.056*sin(i*2.43)}
}))

function corona(g: Mesh, side: number, p: Pose, k: number, food:ReturnType<typeof foodPosition>|null) {
  const pressure=food?.press??0
  const ext = 1 - p.contraction*.96, phase = p.phase
  const x = 110*k - (1-ext)*8, y = side*(12+15*ext+pressure*3.4)
  const rx = 10.8*ext, ry = 13+7.8*ext
  const resolved=g.detail,bands=g.resolve(.24),density=smooth(.27,.93,g.px)*resolved
  const ring=roots[side>0?1:0]
  // The two metachronal waves travel in opposite directions on fixed roots.
  // The far row passes behind the translucent disc.
  for (let pass=0;pass<2;pass++) {
    g.section(pass?3:-7)
    if(pass===1) {
      g.ellipse(x,y,rx*1.16,ry*1.01,.16*side,0xb3dcbd,.76,BEAD)
      g.ellipse(x+1,y,rx*.89,ry*.90,.16*side,0x365959,.80,PIGMENT)
      g.ellipse(x+2,y,rx*.89,ry*.92,.16*side,0xeeffe0,.93,VACUOLE)
      for(let j=0;j<22;j+=resolved?1:bands?2:4){
        const u = j*.089- .936, b = Math.sqrt(1-u*u)
        const f=cos(j*.77-phase*side)*ext
        g.hair(x-b*rx*.7,y+u*ry*.84,x+rx*.23+f,y+u*ry*.69+f*.91,
          x+rx*b*.84,y+u*ry*.81,.39,0xd1e4b5,.51+.18*f,.12,6)
      }
      if(g.px>.85) {
        granules(g,14+side,x,y,rx*.73,ry*.76,51,1.04,[0xbad6a1,pearl,0x5f9d85],.57)
        g.ellipse(x+rx*.25,y+2.42*side,rx*.31,ry*.59,.09*side,0xb4ebd5,.67,VACUOLE)
      }
    }
    for(let i=0;i<ring.length;i+=density?1:resolved?2:bands?4:8) {
      const {theta,h,v,inner,delay,length,radius}=ring[i]
      if ((h>0)!==!!pass) continue
      const wave=phase+delay
      const beat=sin(wave+.31*sin(wave)), fold=.5-.5*cos(wave)
      const tx = x + rx * h - v*side*2.1, ty = y+ry*v
      const weight = (1-.54*inner)*(i%2?density:i%4?resolved:(2-resolved)*(i%8?bands:2-bands))*ext
      // A relatively straight effective stroke, followed by a bent recovery
      // with tip lag. Keep both half-shafts the same length in projection.
      const half=length*ext*(.84+.16*h)
      const tangent=side*(.29+.71*h)
      const rest=.48*v-.16*side+inner*side*(.21+.37*pressure)
      let root=rest+tangent*(.49*beat+.74*fold)
      let tip=rest+tangent*(.49*beat-1.14*fold-.32*sin(wave)*fold)
      // A nearby cell obstructs just the inward stroke. Rotate the two
      // segments toward its tangent, letting the free tip trail the bend.
      if(food && food.x>tx-.35*food.r && food.x<tx+2.1*half+food.r) {
        const dx=food.x-tx, dy=side*(food.y-ty), r=food.r*(.95-.12*pressure)
        const distance=Math.hypot(dx,dy,food.z)
        const load=smooth(-.35*r,.38*r,dx)*(1-smooth(r+1.62*half,r+2.1*half,distance))
        if(load) {
          const limit=Math.atan2(dy,Math.max(.01,dx))+Math.asin(Math.min(.98,r/distance))
          const bend=side*load*clamp(limit-side*(root+tip)*.5,0,1.16)
          root+=bend*1.12
          tip+=bend*.78
        }
      }
      const bx=tx+half*cos(root),by=ty+half*sin(root)
      const ex=bx+half*cos(tip),ey=by+half*sin(tip)
      g.hair(tx,ty,bx,by,ex,ey,radius,pass?0xe5fff1:0xb3f4f6,
        (pass?.88:.56)*weight*(1-.25*fold),.13,7)
      if (g.px>1) {
        g.ellipse(tx,ty,.74,.54,theta,0xf6ffdd,.69*weight)
        g.hair(tx,ty,bx,by+.37,ex-.43,ey+.63,.15,0xe7f3b6,.39*weight,.11,5)
        if(g.px>2) g.hair(tx,ty,tx-h*1.6,ty-v*1.9,x+rx*h*.53,y+ry*v*.68,.32,0xb2c58b,.66*weight,.13,4)
      }
    }
  }
  // Shorter oral cilia guide particles down the groove. They part locally
  // at the cell envelope while the rest of the band continues beating.
  g.section(1)
  const lip=(f:number):Knot=>[(91+25*f)*k,side*(6.4+3.3*f*f+pressure*(1+2.9*f)),.9+.44*sin(f*Math.PI)]
  const strip=[lip(0),lip(.25),lip(.5),lip(.75),lip(1)]
  g.loft(strip,0xc2ebbb,.65*ext,FLESH)
  g.loft(strip,0xecffe2,.85*ext,GLASS)
  for(let i=0;i<30;i+=resolved?1:bands?3:6) {
    const f=i/29,wave=phase-f*10.4+.13*side
    const [tx,ty]=lip(f),bend=sin(wave)
    const reach=(3.7+1.1*cos(wave))*(1-.37*pressure)*ext
    g.hair(tx,ty,tx-1.98*ext,ty-side*reach*.43,tx-(3.7+1.95*bend)*ext,ty-side*reach,
      .26,0xf5ffd6,.71*ext*(i%3?resolved:i%6?bands:1),.16,5)
    if(g.px>1) g.dot(tx,ty,.4,0xf2eac4,.73*ext)
  }
}

function jaw(g: Mesh, x: number, beat: number, side: number) {
  const k = side, c = 3.6*beat
  g.loft([[x-14,15*k,.6],[x-6,(11-c)*k,3.8],[x+3,(8-c)*k,4.8],[x+12,(5.8-c*.5)*k,2.6],[x+14,4*k,.4]],0xf8deaa,.91,FLESH)
  g.hair(x-13,15*k,x+1,(8-c)*k,x+14,4*k,1.08,0xffffed,.91,.27)
  for(let j=0;j<6;j++){
    const dx=-5+j*2.74
    g.hair(x+dx,k*(10-c),x+dx-1,k*(5-c),x+dx+2,k*(2.9-c*.59+sin(j*1.66)*.64),.85,0xfff2c3,.94,.026,7)
  }
}

function foodPosition(a:Animal,p:Pose,alpha:number) {
  const cell=a.prey!
  const q = interpolate(cell.previous,cell,alpha)
  const dx = (q.x-p.x)/a.size, dy = (q.y-p.y)/a.size
  const x = dx*cos(p.a)+dy*sin(p.a), y = dy*cos(p.a)-dx*sin(p.a)
  const r=cell.size/a.size
  const press=(1-smooth(2,10+r,Math.abs(x-111*(1-.49*p.contraction))))*(1-smooth(r,2*r,Math.abs(y)))
  return {x,y,z:(q.z-p.z)/a.size,r,press}
}

// Draw a single cell from open water to the jaws, behind the near rim.
// Its own coordinates, eyespot and focal depth survive the change of owner.
function foodInGut(g:Mesh,a:Animal,p:Pose,t:number,u:number,bite:number,alpha:number,food:ReturnType<typeof foodPosition>) {
  const cell=a.prey!,{x,y,z,r,press}=food
  const crush = smooth(.79,1.33,u)
  const disperse = smooth(2.69,3.49,u)
  const fade = 1-smooth(3.06,3.5,u)
  const squeeze = .14*press + .3*smooth(.1,.43,u) + .32*bite*smooth(.56,.81,u)
  if(crush<1) {
    const angle=algaAngle(cell.id,t)+mix(cell.previous.roll??0,cell.roll??0,alpha)-p.a
    // Choose the nearer long-axis orientation once at capture. Re-wrapping
    // the angle every frame would flip the eyespot at the ±π boundary.
    const entry=algaAngle(cell.id,t-u+STEP)+(cell.roll??0)-(a.entry.angle??p.a)
    const roll=mix(angle,Math.round(entry/Math.PI)*Math.PI,smooth(0,.44,u))
    const emerging=cell.arrival?smooth(0,.67,t-cell.arrival*STEP):1
    g.section(z)
    g.inset(x,y,roll,1/a.size,emerging*(1-crush),()=>{
      alga(g,cell.size,cell.id,true,true,squeeze)
    })
    g.section()
  }
  const split = smooth(.67,1.27,u)
  if(!split) return
  const rx = r*(1+.39*squeeze)*(1-.27*crush)
  const ry = r*(1-squeeze)*(1+.72*disperse)
  g.ellipse(x,y,rx*2.74,ry*3,0,0xb2f63c,.43*split*fade,BLOOM)
  const rand=random(cell.id)
  for(let j=0;j<32;j++){
    const h = rand()*TAU + u*(rand()-.5)*2.37
    const f = Math.sqrt(rand())*(.76+crush*.26)
    const sx = x + (rx+disperse*12)*f*cos(h) + sin(j+u*4)*1.75*crush
    const sy = y + (ry+disperse*7)*f*sin(h)
    const r0 = r*(.066+rand()*.195)*(1-.62*disperse)
    const green=[0xb8fa15,0xe9f76b,0xa6ed15,0x77b703,0xa7df21][j%5]
    const alpha=split*fade*(.75+.24*crush)
    g.ellipse(sx,sy,r0*1.28,r0*(.83-.31*squeeze),h,green,alpha,j%2===0?BEAD:CHLOROPLAST)
    if(j%3===0) g.ellipse(sx,sy,r0*1.36,r0*.89,h,0xf4fbc9,.56*alpha,VACUOLE)
  }
}

export function rotifer(g: Mesh, a: Animal, p: Pose, t: number, alpha=1) {
  const k=1-.49*p.contraction, swell=1+.14*p.contraction, breath=sin(t*3.3+a.id)
  const rand=random(a.id*914)
  const meal = mealAge(a,alpha)
  const food=a.prey?foodPosition(a,p,alpha):null
  const chew = smooth(.37,.61,meal)*(1-smooth(1.54,2,meal))
  const pulse = (.22+.14*sin(t*6.4))*(1-chew)+chew*(.5+.5*sin((meal-.48)*24))
  const body: Knot[]=[
    [-144*k,0,.7],[-136*k,0,5],[-122*k,0,7],[-120*k,0,6.2],[-112*k,0,10.7],
    [-96*k,.5,12],[-94*k,1,10.2],[-87*k,1,17],[-74*k,.4,24.5],[-70*k,0,22],
    [-56*k,0,34],[-31*k,-1,42+breath],[1*k,.4,45+breath],[21*k,.6,42],[38*k,0,35],
    [44*k,-.5,30],[48*k,-.5,31],[57*k,-1,25.1],[70*k,0,26.2],[87*k,-1,29.2],[103*k,0,23],[110*k,0,8]
  ]
  for(const q of body) q[2]*=swell
  for(const s of [-1,1]) {
    g.loft([[-141*k,0,3.4],[-146*k,2*s,2.5],[-151*k,6*s,.92],[-156*k,8*s,.1]],0xc8fff2,.94,FLESH)
    g.loft([[-106*k,7*s,2.6],[-114*k,11*s,1.92],[-122*k,14*s,.16]],ice,.87,GLASS)
  }
  g.section(-18)
  g.loft(body,0x96c8b7,.83,GLASS)
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const y = s*(i+1.5)
      g.hair(-137*k,y*.69,-82*k,y*2.9,-55*k,y*4.2,.72,0xf3e8bd,.63,.71,10)
      g.hair(-49*k,y*5.2,15*k,y*8.56,72*k,y*4.3,.82,0xf0fad9,.48,.46,14)
    }
    g.ellipse(-31*k,23*s,21*k,8,.11*s,0xeac783,.39)
    granules(g,53+s,-30*k,21*s,26*k,9,40,3.2,[0xf0c285,0xbfb493,pearl],.68)
    g.loft([[-93*k,5*s,.16],[-75*k,10*s,2.7],[-62*k,16*s,3],[-32*k,31*s,1],[8*k,32*s,1.92],[42*k,23*s,2.3],[73*k,18*s,.22]],0xfff1b8,.75,GLASS)
  }
  g.section(-5)
  g.ellipse(-64*k,-4,12*k,11,0,0xd2f7d5,.92,VACUOLE)
  g.ellipse(-64*k,-4,9*k,8,0,0xbffcea,.59,VACUOLE)
  // Flexible digestive tract, broad stomach and paired gastric glands.
  const transit=smooth(1.39,1.96,meal)*(1-smooth(2.48,3.34,meal))
  const lumen=(x:number)=>food ? Math.exp(-(((x*k-food.x)*.075)**2)) : 0
  g.loft([[-67*k,-1,.5],[-54*k,-3,7],[-31*k,-1,17],[-9*k,-2,23+breath],[7*k,-1,20],[25*k,1,15],[41*k,0,7+3*transit],[58*k,-1,4]],0x839141,.95,FLESH)
  granules(g,a.id+31,-4*k,-2,29*k,18,170,3.94,[0xb69a3f,0x98b039,0x564f24,0xd5ce65,0xd59e40],.88)
  for(let i=0;i<7;i++){
    const theta = i*2.399+t*.17
    g.ellipse((-8+15*cos(theta))*k,12*sin(theta),4.8*k,3.4,theta,0xa0cf51,.66,i%2===1?BEAD:VACUOLE)
  }
  for(const s of [-1,1]){
    const x=(21+breath)*k, y=19*s
    g.ellipse(x,y,18*k,12,.47*s,0xe7a555,.53)
    granules(g,170+s,x,y,14*k,10,62,2.75,[amber,gold,0x995b22,0xb47e32],.94)
    g.ellipse(x,y,17*k,12,.5*s,0xffdfab,.92,VACUOLE)
    g.hair(9*k,13*s,34*k,13*s,52*k,4*s,.71,gold,.69,.5)
  }
  g.section()
  const opening=8.6+3.5*(food?.press??0)+.19*sin(p.phase)
  const throat:Knot[]=[[18*k,0,7.9],[39*k,0,5.6+3.8*lumen(39)],[63*k,0,11],
    [80*k,-1,7.3+2*lumen(80)],[96*k,0,6.7+2.1*lumen(96)],[111*k,0,opening]]
  g.loft(throat,0x819279,.79,FLESH)
  g.loft(throat,0xe2f9ec,.90,GLASS)
  g.ellipse(111*k,0,4.2*k,opening,0,0x29473b,.82,PIGMENT)
  g.ellipse(111*k,0,4.4*k,opening,0,0xe0efc8,.81,VACUOLE)
  // Muscle rings dilate around the cell, then constrict just behind it.
  if(g.px>.85) for(let j=0;j<19;j++) {
    const x=26+j*4.36
    if(x>50 && x<78) continue
    const diameter=6.35+2.9*lumen(x)-2.3*lumen(x-12)+.34*sin(t*4+j*.8)
    const r=diameter+.87*cos(j*2.39)
    const opacity=(.28+.23*lumen(x))*smooth(.85,2.3,g.px)
    g.hair(x*k,-r,(x-5)*k,.7,(x+.8)*k,r,.63,0xf6e4b7,opacity,.62,6)
    g.hair((x+.83)*k,-r,(x-4)*k,.7,(x+1.8)*k,r,.39,0x526d49,opacity,.62,6)
  }
  if(food) foodInGut(g,a,p,t,meal,pulse,alpha,food)
  g.ellipse(63*k,0,17*k,18+pulse,.05,0xfce0a6,.91,VACUOLE)
  for(const s of [-1,1]) {
    jaw(g,63*k,pulse,s)
    g.loft([[49*k,15*s,1],[61*k,18*s,3],[78*k,17*s,5],[94*k,18*s,7],[109*k,25*s,12],[113*k,26*s,7]],0xc7dfb7,.91,SHELL)
    g.ellipse(81*k,11*s,5*k,4,.42*s,0xd67836,.92,BEAD)
    g.ellipse(82*k,11*s,2.91,2.2,s*.74,0x711810,.89,PIGMENT)
    granules(g,193+s,81*k,11*s,3.15,2.89,12,.68,[0xc3411f,0x611607,0xe16c33],.86)
    g.dot(82*k-.8,11*s+.71,.60,0xffcc83,.68)
    for(let i=0;i<7;i++) g.hair(72*k,(13+i*1.37)*s,85*k,(22+i*.8)*s,103*k,(16+i*1.1)*s,.46,0xddf6d6,.58,.4,6)
  }
  const grains=(g.px>.68?360:86)*g.detail
  for(let i=0;i<grains;i++){
    const q=body[4+Math.floor(rand()*(body.length-6))]
    const x=q[0]+(rand()-.5)*9*k, y=(rand()*2-1)*q[2]*.91
    g.dot(x,y,.24+rand()**2*1.74,[pearl,0xfddea4,0x95cfc7,0xa6ae6c][i%4],.23+.58*rand())
  }
  g.section(18)
  g.loft(body,0xe3e7c8,.93,GLASS,5)
  const rings=g.resolve(.23)
  if(rings) for(const index of [2,5,8,10,14,16,18]) {
    const [x,y,r] = body[index]
    g.hair(x,y-r,x+7*k,y,x,y+r,1.25,0xcedcc2,.86*rings,.41,10)
    g.hair(x+2*k,y-r*.95,x+10*k,y,x+2*k,y+r*.95,.61,0x344936,.82*rings,.45,10)
  }
  g.section(3)
  for(const s of [-1,1]) corona(g,s,p,k,food)
}
