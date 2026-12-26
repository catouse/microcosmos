import { Mesh, BEAD, VACUOLE, BLOOM, GLASS, FLESH, CHLOROPLAST, PIGMENT, CYTOPLASM, type Knot } from './mesh.ts'
import { random, smooth, mix, TAU, type Animal, type Pose } from './sim.ts'

const {sin,cos,sqrt} = Math
export const pearl = 0xd8fff7, amber = 0xffc66f, gold = 0xf4d493, ice = 0x96dbea, mint = 0xcaff93
export function granules(g: Mesh, seed: number, x: number, y: number, rx: number, ry: number,
  count: number, r: number, palette: number[], opacity = .66) {
  const rand = random(seed)
  const n = Math.ceil(count * Math.min(1, g.px * r * .51))
  for(let i=0;i<n;i++){
    const t = rand() * TAU, f = sqrt(rand())
    const a = x + rx * cos(t) * f, b = y + ry * sin(t) * f
    const s = (.22 + rand()**1.6) * r
    const c = palette[Math.floor(rand()*palette.length)]
    g.ellipse(a,b,s,s*(.56+.45*rand()),rand()*TAU,c,(.45+rand()*.55)*opacity,i%6===0?VACUOLE:BEAD)
  }
}

export const algaAngle = (key:number,t:number) => t*.83+key*.86

export function alga(g: Mesh, r: number, key: number, captured = false, green = false, squeeze = 0) {
  const px=r*g.px
  const c = captured ? 0xa6f31d : green ? 0x94ea26 : [0xb8e74b,0x8bd353,0xffc85a,0x84e877][key%4]
  const a = r * (1+.48*squeeze)
  const b = r * (.8 + .14 * cos(key)) * (1-squeeze)
  g.ellipse(0,0,a*(captured?3.25:1.9),b*(captured?3.4:2.1),0,c,captured?.38:.18,BLOOM)
  g.ellipse(0,0,a,b,0,c,.96,CHLOROPLAST)
  const detail=smooth(2.8,7,px)
  if(!detail) return
  g.ellipse(0,0,a*1.11,b*1.13,0,pearl,.78*detail,VACUOLE)
  g.ellipse(.2*a,.11*b,a*.3,b*.39,.14,0x365f27,.68*detail,PIGMENT)
  g.ellipse(.18*a,.13*b,a*.286,b*.36,.09,0xe8ff9f,.91*detail,VACUOLE)
  g.ellipse(.26*a,.12*b,a*.092,b*.13,0,0xffeba1,.77*detail)
  g.ellipse(-.43*a,-.23*b,a*.185,b*.23,.12,0xd5df67,.91*detail)
  g.ellipse(-.43*a,-.23*b,a*.265,b*.29,.12,0xfaffc5,.83*detail,VACUOLE)
  const high=smooth(8,22,px)
  if(high) {
    // Curved chloroplast lamellae, interrupted by the nucleus and pyrenoid.
    for(let i=0;i<12;i++){
      const h=key+i*.49, f=.66+.19*cos(i*2.7)
      const x=cos(h),y=sin(h)
      g.hair(a*x*.90,b*y*.9,a*(x*f+y*.22),b*(y*f-x*.22),a*(x*.42+y*.12),b*(y*.42-x*.12),
        .066*r,i%3===0?0xeaff7c:0x376526,high*.77,.12,5)
    }
    granules(g,key+317,0,0,a*.86,b*.8,34,r*.072,[0xeaff88,0x4c961b,0xc8ee27],.72*high)
  }
  granules(g,key,0,0,a*.83,b*.82,18,r*.145,[c,mint,0x476b23],.85*detail)
  g.ellipse(.66*a,-.22*b,.095*a,.157*b,.27,0xf47825,.95*detail)
  g.ellipse(.64*a,-.19*b,.048*a,.082*b,.31,0xffc93f,.97*detail)
}

// The same points remain on the shell at every magnification. At low resolution
// every third cell carries the colour of its immediate neighbours.
function colony(g: Mesh, x: number, y: number, r: number, a: number, depth=0, main=false) {
  const count=main ? 652 : 64
  const cr=r/sqrt(count)*1.37
  const projected=g.px*r
  const fill=smooth(main?16:4,main?57:18,projected)
  const detail=smooth(3.8,12.5,cr*g.px)
  const filaments=smooth(62,166,projected)
  const tilt=.22*sin(a*.46)
  const ct=cos(tilt),st=sin(tilt)
  g.section(depth)
  g.dot(x,y,r*1.38,0x67d13a,main?.16:.12,BLOOM)
  g.dot(x,y,r,0x63df53,.57,VACUOLE)
  for(let i=0;i<count;i+=fill?1:3){
    const k = (i+.5)/count * 2 - 1, theta = i*2.399963+a
    const r0 = sqrt(1-k*k), z=r0*sin(theta)
    const u = r0*cos(theta)*r, v=(ct*k-st*z)*r
    const h=z*ct+k*st, px=x+u,py=y+v
    const alpha=(i%3?fill:1)*(.71+.24*h)
    const c=[0x80cc24,0x4de439,0xb7f740,0x50c963,0x96e827][i%5]
    const radius=cr*(.86+.18*sin(18.3*i))*(1+.59*(1-fill))
    const bend=.55+.45*Math.abs(h)
    const angle=Math.atan2(-u,v)
    if(main || detail) g.section(depth+h*r*.68)
    if(main && filaments && Math.abs(h)<.68) {
      const wave=theta*4+a*31+i*.6
      const visible=filaments*(1-smooth(.35,.68,Math.abs(h)))
      for (const s of [-1,1]) {
        const bx=px+u*.053+cos(wave)*2.4,by=py+v*.053+sin(wave)*2.4
        g.hair(px,py,bx,by,px+u*.135+cos(wave+s)*2.84,py+v*.135+sin(wave+s)*2.84,.19,0xc9fbad,visible*.69,.16)
      }
    }
    if(main && detail) {
      // Neighbours on this Fibonacci lattice are typically 21 or 34 sites away.
      const gap=i%3 ? 34:21, k1=k-gap*2/count
      if(k1>-1) {
        const r1=sqrt(1-k1*k1), t1=theta-gap*2.399963
        const dx=r1*cos(t1)*r-u,dy=(ct*k1-st*r1*sin(t1))*r-v
        const dz=(ct*r1*sin(t1)+st*k1-h)*r
        if(dx*dx+dy*dy+dz*dz<96) {
          g.hair(px,py,px+dx*.51+.39*sin(i),py+dy*.46,px+dx,py+dy,.108,0xdffca2,.56*detail*alpha,.77,3)
        }
      }
    }
    g.ellipse(px,py,radius,radius*bend,angle,c,alpha,CHLOROPLAST)
    if(detail) {
      const k=detail*alpha
      const dx=radius*cos(angle),dy=radius*sin(angle)
      g.ellipse(px,py,radius*1.06,radius*bend*1.09,angle,0xc9ff8d,.86*k,VACUOLE)
      g.ellipse(px-.26*dx,py-.26*dy,radius*.37,radius*.34*bend,angle,0xddf292,.82*k,BEAD)
      g.ellipse(px-.26*dx,py-.26*dy,radius*.41,radius*.4*bend,angle,0xf3ffc7,.73*k,VACUOLE)
      g.dot(px+.44*dx,py+.44*dy,radius*.139,0xf78127,.98*k)
      for(let j=0;j<5;j++) {
        const f=theta+j*2.4, l=.58+.08*cos(i*3+j)
        g.ellipse(px+l*(dx*cos(f)-dy*bend*sin(f)),py+l*(dy*cos(f)+dx*bend*sin(f)),
          radius*.21,radius*.122,angle+f, j%2?0xb2ed34:0x326922,k*.84)
      }
    }
  }
  g.section(depth)
  g.dot(x,y,r*1.023,0x9aff64,.62,VACUOLE)
  g.section()
}

export function volvox(g: Mesh, a: Animal, p: Pose) {
  const phi=p.phase*.6
  const tilt=.55+.21*cos(phi*.63)
  g.dot(0,0,55,0x49973f,.38,CYTOPLASM)
  for(let i=0;i<6;i++) {
    const r=i===0 ? 13.5 : 6.5+4.1*(.5+.5*cos(i*3.68))
    const phase=i*TAU/5+phi*.32, span=31+2.6*sin(i*19.89)
    const u=i===0 ? 3 : span*cos(phase)
    const v=i===0 ? -2 : span*sin(phase)*cos(tilt)
    const z=i===0 ? -3 : span*sin(phase)*sin(tilt)
    g.section(z)
    g.dot(u,v,r*1.12,0x35551d,.76,PIGMENT)
    colony(g,u,v,r,phi+i*2.1,z)
  }
  colony(g,0,0,54,phi+a.id,0,true)
}

export function paramecium(g: Mesh, a: Animal, p: Pose, t: number) {
  const rand = random(a.id*132)
  const split = a.division
  const len = 91 + 50*split
  const ripple = (x:number) => 2.4*sin(x*3.5+t*3+a.id) + 2*sin(x*2.2+1)
  const lobe = (x:number) => 33.5*sqrt(Math.max(0,1-x*x))*(1+.14*x+.037*sin(x*7.3))
  const width = (x:number) => mix(lobe(x),.78*lobe(2*Math.abs(x)-1),split**2)
  const outline: Knot[]=[]
  const rings=split>0 ? 56:28
  for(let i=0;i<=rings;i++){
    const u=-cos(i*Math.PI/rings)
    outline.push([len*u,ripple(u),width(u)])
  }
  const fine = smooth(.32,1.02,g.px)
  for(let i=0;i<230;i+=fine?1:2){
    const u = TAU*(i+.12*sin(i*13.58))/230, x = cos(u), sy = sin(u)>0 ? 1:-1
    const x0=len*x, y0=ripple(x) + sy*width(x)
    const phi = u*17 - p.phase*1.38+.36*sin(u*4)
    const k = 6.4+1.3*sin(7*u+1.5)+sin(11*u)+.53*sin(i*47)+3.4*smooth(.97,1,-x)
    const nx = .47*x, ny=sin(u), l = Math.hypot(nx,ny)||1
    const tx=ny/l, ty=-nx/l
    const swing = 3.2*sin(phi+.44*sin(phi)) - 2.8*sy
    g.hair(x0,y0,x0+nx/l*4+tx*sin(phi+1.6)*2,y0+ny/l*4+ty*sin(phi+1.6)*2,
      x0+nx/l*k+tx*swing,y0+ny/l*k+ty*swing,.35,0xbaf7ed,.74*(i%2?fine:1),.18,5)
  }
  g.section(-17)
  g.loft(outline,0x9fdae5,.87,GLASS,3)
  // Rows of kinetosomes run diagonally over the curved pellicle.
  if(fine) for(let row=0;row<13;row++){
    const h = (row-6)/6.65
    for(let i=0;i<39;i++){
      const x = -.95+i*.049-row*.001
      const u = len*x, v = ripple(x)+width(x)*(h+.054*sin(3.3*x+row*.3))
      g.ellipse(u,v,.92,.38, .56,0x99dcec,.43*fine,BEAD)
      if (g.px>1.35) g.hair(u,v,u+.26,v+.6,u+1.75*sin(9*x-p.phase),v+1.76,.10,pearl,.55*smooth(1.35,2.55,g.px))
    }
  }
  g.section(-4)
  const flow=t*.27+a.id
  for(let i=0;i<(fine?416:101);i++){
    const h=rand()*TAU, radial=sqrt(rand())
    // Endoplasm circulates under a relatively fixed cortex, slowing at the waist.
    const q=h+flow*(1-.72*radial)*(1-split*.52)
    const x=.961*radial*cos(q), y=radial*sin(q)/sqrt(1-x*x)
    const rx = .31 + rand()**3*2.47
    g.ellipse(len*x, ripple(x)+width(x)*y*.88,rx,.77*rx,rand()*3,
      [0xd7ffff,0x9cceef,0x5e928c,0xffdb87,0x88adb0][i%5],(.32+.51*rand())*(i<101?1:fine),i%7===0?VACUOLE:BEAD)
  }
  const food=random(a.id*173)
  for(let i=0;i<9;i++){
    const angle=i*TAU/9+food()*.35+flow*.64
    const u=(.61+.14*food())*cos(angle), v=(.48+.26*food())*sin(angle)
    const x=len*u, y=ripple(u)+v*width(u)
    const r=(3.1+food()*4.4)*Math.min(1,width(u)/19)
    g.dot(x,y,r,0xc9ebe8,.75,VACUOLE)
    g.ellipse(x-.13*r,y+.13*r,r*.61,r*.53,angle*2,[0x8da152,0xb4b873,0xa7c76c,0x739272][i%4],.77,CHLOROPLAST)
    granules(g,i,x,y,.71*r,.71*r,8,.27*r,[gold,0x8ea56d,pearl])
  }
  g.section()
  // Bean-shaped macronucleus, and a much smaller companion nucleus.
  const duplication=smooth(.04,.55,split)
  for(let i=0;i<(duplication>0 ? 2:1);i++){
    const k=mix(-10,i===0 ? -len*.46 : len*.46,smooth(.04,.94,split))
    const r=(1-.24*split)*(i===0?1:duplication)
    g.loft([[k-23*r,7,.8],[k-17*r,10,8*r],[k-7*r,9,9*r],[k+5*r,6,8.2*r],[k+18*r,4,6.9*r],[k+21*r,5,.35]],0xa399cf,.72,FLESH)
    granules(g,31,k,7,18*r,6*r,74,1.42*r,[0x736098,0xdcd6ff,ice])
    g.dot(k+10,-4,3.5*r,0xc394c0,.81)
  }
  for(const side of [-1,1]){
    const x = side*len*.65, y = ripple(side*.65)+5.5*side
    const fill = (t*.31+a.id*.18+(side+1)*.22)%1
    const k = .25+.75*smooth(0,.89,fill)*(1-smooth(.89,1,fill))
    for(let i=0;i<8;i++) {
      const theta = i*TAU/8+.36*side+.097*sin(i*11.49+side), dx=cos(theta),dy=sin(theta)
      const reach=16+1.4*sin(i*2.74)
      const fullness=1.68-1.08*k+.09*cos(t*5+i)
      g.loft([[x+dx*2,y+dy*2,.5],[x+dx*8,y+dy*8,fullness],[x+dx*13-dy*1.8,y+dy*13+dx*1.8,.94],[x+dx*reach,y+dy*reach,.07]],ice,.89,GLASS,3)
      g.ellipse(x+dx*9,y+dy*9,2.51,fullness,theta,0xd5ffef,.77*fine,VACUOLE)
      g.hair(x+dx*12,y+dy*12,x+dx*15+dy*2,y+dy*15-dx*2,x+dx*reach+dy*4,y+dy*reach-dx*4,.27,ice,.68*fine)
    }
    g.dot(x,y,6.9*k,0x204353,.85,PIGMENT)
    g.dot(x,y,7.2*k,pearl,1,VACUOLE)
  }
  for(const s of [-1,1]){
    if (s===-1 && !duplication) continue
    const visibility = s===-1 ? duplication : 1
    const start=71*split, size=1-.22*split
    const x0=(u:number)=>s*(start+size*u)
    const y0=(u:number)=>s*u*size+ripple(s*.55)
    g.loft([[x0(74),y0(-8),0],[x0(51),y0(-10),4],[x0(32),y0(-11),6.3*size],
      [x0(14),y0(-7),5],[x0(9),y0(-3),1]],0x417d83,.78*visibility,FLESH)
    for(let i=0;i<47;i++) {
      const x=x0(14+i*1.22),y=y0(-8.1-Math.sin(i*.076)*4.55)
      const phi=i*.53-p.phase*1.23,tip=sin(phi)
      const height=4.2+1.67*sin(i*.094)+.73*cos(phi)
      g.hair(x,y,x-s*(1.5+cos(phi)),y+2*s,x-s*(2.4+tip*1.76),y+height*s,.38,0xd6fff1,.68*visibility,.19,5)
      g.ellipse(x,y,.56,.34,.1,0xbfe9dd,.56*visibility*fine)
    }
  }
  g.section(18)
  g.loft(outline,0xbeeeff,.94,GLASS,3)
}
