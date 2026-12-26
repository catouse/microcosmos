import {Mesh, BEAD, VACUOLE, GLASS, FLESH, SHELL, PIGMENT, CHLOROPLAST, BLOOM, type Knot} from './mesh.ts'
import {TAU, mealAge, random, smooth, interpolate, type Animal, type Pose} from './sim.ts'
import {alga, algaAngle, pearl, gold, amber, ice, granules} from './plankton.ts'

const {sin,cos} = Math

function corona(g: Mesh, side: number, p: Pose, k: number) {
  const ext = 1 - p.contraction*.96, phase = p.phase*side
  const x = 110*k - (1-ext)*8, y = side*(12+15*ext)
  const rx = 10.8*ext, ry = 13+7.8*ext
  const density=smooth(.27,.93,g.px)
  // Both tangent and axial components vary around the disc. Phase lags produce
  // a travelling metachronal wave, without rotating the corona itself.
  for (let pass=0;pass<2;pass++) {
    if(pass===1) {
      g.ellipse(x,y,rx*1.16,ry*1.01,.16*side,0xb3dcbd,.76,BEAD)
      g.ellipse(x+1,y,rx*.89,ry*.90,.16*side,0x365959,.80,PIGMENT)
      g.ellipse(x+2,y,rx*.89,ry*.92,.16*side,0xeeffe0,.93,VACUOLE)
      for(let j=0;j<22;j++){
        const u = j*.089- .936, b = Math.sqrt(1-u*u)
        const f=cos(j*.77-phase)*ext
        g.hair(x-b*rx*.7,y+u*ry*.84,x+rx*.23+f,y+u*ry*.69+f*.91,
          x+rx*b*.84,y+u*ry*.81,.39,0xd1e4b5,.51+.18*f,.12,6)
      }
      if(g.px>.85) {
        granules(g,14+side,x,y,rx*.73,ry*.76,51,1.04,[0xbad6a1,pearl,0x5f9d85],.57)
        g.ellipse(x+rx*.25,y+2.42*side,rx*.31,ry*.59,.09*side,0xb4ebd5,.67,VACUOLE)
      }
    }
    for(let i=0;i<110;i+=density?1:2) {
      const theta=TAU*(i+.22*sin(i*4.1+side))/110, h=cos(theta), v=sin(theta)
      if ((h>0)!==!!pass) continue
      const wave=theta*8-phase+.18*sin(theta*3+side*1.1), beat=sin(wave+.4*sin(wave))
      const tx = x + rx * h - v*side*2.1, ty = y+ry*v
      const inner = smooth(.49,1,-v*side)
      const weight = (1-.5*inner)*(i%2?density:1)*ext
      const reach = (17.7+sin(theta*5.14)*2.8+1.52*sin(5.6*i)-4.5*inner)*ext
      const sweep = (side*4.3+beat*7.2)*ext
      const ex = tx+reach*(.82+.28*h)-v*sweep*.79
      const ey = ty+v*reach*.52+h*sweep-3.4*side*ext
      const bx = tx+reach*(.54+.21*h)+cos(wave)*4*ext
      const by = ty+v*reach*.41+cos(wave)*3.2*ext
      g.hair(tx,ty,bx,by,ex,ey,.43+.065*sin(i*2.43),pass?0xe5fff1:0xb3f4f6,(pass?.88:.64)*weight,.056,7)
      if (g.px>1) {
        g.ellipse(tx,ty,.74,.54,theta,0xf6ffdd,.69*weight)
        g.hair(tx,ty,bx,by,ex-.9,ey+1.2,.18,0xe7f3b6,.38*weight,.11,5)
        if(g.px>2) g.hair(tx,ty,tx-h*1.6,ty-v*1.9,x+rx*h*.53,y+ry*v*.68,.32,0xb2c58b,.66*weight,.13,4)
      }
    }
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

// Render the very same cell beneath the pharynx and cuticle. Its envelope
// pinches between the two jaws, leaving a bolus of moving chloroplasts.
function foodInGut(g: Mesh, a: Animal, p: Pose, t:number, u: number, bite: number, alpha: number) {
  const cell = a.prey
  if (!cell) return
  const q = interpolate(cell.previous,cell,alpha)
  const dx = (q.x-p.x)/a.size, dy = (q.y-p.y)/a.size
  const x = dx*cos(p.a)+dy*sin(p.a), y = dy*cos(p.a)-dx*sin(p.a)
  const crush = smooth(.79,1.33,u)
  const disperse = smooth(2.69,3.49,u)
  const fade = 1-smooth(3.06,3.5,u)
  const squeeze = .3*smooth(.1,.43,u) + .32*bite*smooth(.56,.81,u)
  const r = cell.size/a.size
  if(crush<1) {
    const angle=algaAngle(cell.id,t-u)-p.a
    const roll=Math.atan2(sin(angle),cos(angle))*(1-smooth(.08,.61,u))
    g.inset(x,y,roll,1/a.size,smooth(0,.17,u)*(1-crush),()=>{
      alga(g,cell.size,cell.id,true,true,squeeze)
    })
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
  const bolus = 111-46*smooth(0,.82,meal)-88*smooth(1.53,3.4,meal)
  const lumen=(x:number)=>meal ? Math.exp(-(((x-bolus)*.075)**2)) : 0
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
  const throat:Knot[]=[[18*k,0,7.9],[39*k,0,5.6+3.8*lumen(39)],[63*k,0,11],[80*k,-1,7.3+2*lumen(80)],[96*k,0,6.7+2.1*lumen(96)],[111*k,0,11]]
  g.loft(throat,0x819279,.79,FLESH)
  g.loft(throat,0xe2f9ec,.90,GLASS)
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
  if (a.swallowed) foodInGut(g,a,p,t,meal,pulse,alpha)
  g.ellipse(63*k,0,17*k,18+pulse,.05,0xfce0a6,.91,VACUOLE)
  const gape = 3.8*(1-smooth(.18,.52,meal))*(a.swallowed ? 1 : a.prey ? .64 : 0)
  for(const side of [-1,1]) {
    g.hair(85*k,side*6,102*k,side*(4+gape),114*k,side*(8+gape),.94,0xfcffd9,.82,.66,10)
  }
  for(const s of [-1,1]) {
    jaw(g,63*k,pulse,s)
    g.loft([[49*k,15*s,1],[61*k,18*s,3],[78*k,17*s,5],[94*k,18*s,7],[109*k,25*s,12],[113*k,26*s,7]],0xc7dfb7,.91,SHELL)
    g.ellipse(81*k,11*s,5*k,4,.42*s,0xd67836,.92,BEAD)
    g.ellipse(82*k,11*s,2.91,2.2,s*.74,0x711810,.89,PIGMENT)
    granules(g,193+s,81*k,11*s,3.15,2.89,12,.68,[0xc3411f,0x611607,0xe16c33],.86)
    g.dot(82*k-.8,11*s+.71,.60,0xffcc83,.68)
    for(let i=0;i<7;i++) g.hair(72*k,(13+i*1.37)*s,85*k,(22+i*.8)*s,103*k,(16+i*1.1)*s,.46,0xddf6d6,.58,.4,6)
  }
  for(let i=0;i<(g.px>.68 ? 360:86);i++){
    const q=body[4+Math.floor(rand()*(body.length-6))]
    const x=q[0]+(rand()-.5)*9*k, y=(rand()*2-1)*q[2]*.91
    g.dot(x,y,.24+rand()**2*1.74,[pearl,0xfddea4,0x95cfc7,0xa6ae6c][i%4],.23+.58*rand())
  }
  g.section(18)
  g.loft(body,0xe3e7c8,.93,GLASS,5)
  for(const index of [2,5,8,10,14,16,18]) {
    const [x,y,r] = body[index]
    g.hair(x,y-r,x+7*k,y,x,y+r,1.25,0xcedcc2,.86,.41,10)
    g.hair(x+2*k,y-r*.95,x+10*k,y,x+2*k,y+r*.95,.61,0x344936,.82,.45,10)
  }
  g.section(3)
  for(const s of [-1,1]) corona(g,s,p,k)
}
