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

export function alga(g: Mesh, r: number, key: number, captured = false, green = false) {
  const mature = r * g.px > 5
  const c = captured ? 0xa5ff14 : green ? 0x94ea26 : [0xb8e74b,0x8bd353,0xffc85a,0x84e877][key%4]
  const b = r * (.8 + .14 * cos(key))
  g.dot(0,0,r*(captured?3.3:1.9),c,captured?.39:.18,BLOOM)
  g.ellipse(0,0,r,b,0,c,.96,CHLOROPLAST)
  if (!mature) return
  g.ellipse(0,0,r*1.13,b*1.13,0,pearl,.72,VACUOLE)
  g.ellipse(.22*r,.18*r,r*.27,r*.32,.31,0xe4ff99,.75,VACUOLE)
  g.dot(-.4*r,-.32*r,r*.19,0x507229,.76)
  g.dot(.59*r,.07*r,r*.115,0xff9143,.89)
  granules(g,key,0,0,r*.82,b*.8,18,r*.17,[c,mint,0x577322],.8)
  if (r*g.px > 12) {
    for(let i=0;i<7;i++){
      const t = i*TAU/7 + key, a = r*cos(t), d = b*sin(t)
      g.hair(a*.37,d*.37,a*.6+d*.3,d*.6-a*.3,a*.86,d*.86,.041*r,0xe3ff75,.58,.65)
    }
  }
}

function colony(g: Mesh, x: number, y: number, r: number, a: number, count: number, main: boolean) {
  const cr = r / sqrt(count) * 1.38
  g.dot(x,y,r*1.38,0x67d13a,main?.20:.16,BLOOM)
  g.dot(x,y,r,0x63df53,.56,VACUOLE)
  for(let i=0;i<count;i++){
    // A Fibonacci lattice projected from the spherical cell wall, with axial roll.
    const k = (i+.5)/count * 2 - 1, theta = i*2.399963+a
    const r0 = sqrt(1-k*k), h = r0*sin(theta)
    const u = r0*cos(theta)*r, v = k*r
    const px = x+u, py = y+v
    if(main) g.section(h*r*.67)
    const depth = (h+1)*.5
    const c = [0x7adb29,0x54ed38,0xc8ff44,0x62d663,0x8dee20][i%5]
    const radius = cr*(.83+.18*sin(18.3*i))
    if(main && h>-.32 && h<.43 && g.px*r>110) {
      const t = theta*4 + a*23
      for (const s of [-1,1]) g.hair(px,py,px+u*.058 + cos(t)*2,py+v*.057+sin(t)*2,
        px+u*.134+cos(t+s)*2.5,py+v*.136+sin(t+s)*2.5,.16,0xa1f693,.53)
    }
    g.ellipse(px,py,radius,radius*(.55+.45*Math.abs(h)),Math.atan2(-u,v),c,.42+.55*depth,CHLOROPLAST)
    if(main && g.px*r>94 && h>0) {
      g.dot(px-.23*radius,py+.28*radius,radius*.31,0xf0ff9e,.79)
      g.hair(px,py,px+.32*cr,py-.88*cr,px+.55*cr,py-cr*1.56,.095,0xbde77d,.44,.6,2)
    }
  }
  if(main) g.section()
  g.dot(x,y,r*1.023,0x9aff64,.62,VACUOLE)
}

export function volvox(g: Mesh, a: Animal, p: Pose) {
  const phi=p.phase*.6
  const detailed = g.px > .74
  g.dot(0,0,55,0x49973f,.45,CYTOPLASM)
  for(let i=0;i<6;i++) {
    const r = i===0 ? 14 : 6.4 + 4.1*(.5+.5*cos(i*3.68))
    const u = i===0 ? 4 : (29+3.5*sin(i*19.89)) * cos(i*1.256+phi*.18)
    const v = i===0 ? -3 : (30+5.4*cos(i*6.37)) * sin(i*1.256+phi*.18)
    g.dot(u,v,r*1.12,0x457d19,.82,PIGMENT)
    colony(g,u,v,r,phi+i*2.1,detailed?64:17,false)
  }
  colony(g,0,0,54,phi+a.id,detailed?652:222,true)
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
  const cilia = g.px>.8?230:108
  for(let i=0;i<cilia;i++){
    const u = TAU*i/cilia, x = cos(u), sy = Math.sign(sin(u))
    const x0=len*x, y0=ripple(x) + sy*width(x)
    const phi = u*17 - p.phase*1.38
    const k = 6.4+1.3*sin(7*u+1.5)+sin(11*u)
    const nx = .47*x, ny=sin(u), l = Math.hypot(nx,ny)||1
    const tx=ny/l, ty=-nx/l
    const swing = 2.9*sin(phi) - 2.8*sy
    g.hair(x0,y0,x0+nx/l*4+tx*sin(phi+1.6)*2,y0+ny/l*4+ty*sin(phi+1.6)*2,
      x0+nx/l*k+tx*swing,y0+ny/l*k+ty*swing,.33,0xbaf7ed,.72,.18,4)
  }
  g.section(-17)
  g.loft(outline,0x9fdae5,.87,GLASS,3)
  // Rows of kinetosomes run diagonally over the curved pellicle.
  if(g.px>.62) for(let row=0;row<13;row++){
    const h = (row-6)/6.65
    for(let i=0;i<39;i++){
      const x = -.95+i*.049-row*.001
      const u = len*x, v = ripple(x)+width(x)*(h+.054*sin(3.3*x+row*.3))
      g.ellipse(u,v,.92,.38, .56,0x99dcec,.43,BEAD)
      if (g.px>1.75) g.hair(u,v,u+.26,v+.6,u+1.75*sin(9*x-p.phase),v+1.76,.10,pearl,.49)
    }
  }
  g.section(-4)
  for(let i=0;i<(g.px>.61?416:101);i++){
    const x=rand()*1.95-.98, y=rand()*2-1
    const rx = .31 + rand()**3*2.47
    g.ellipse(len*x, ripple(x)+width(x)*y*.88,rx,.77*rx,rand()*3,
      [0xd7ffff,0x9cceef,0x5e928c,0xffdb87,0x88adb0][i%5],.32+.51*rand(),i%7===0?VACUOLE:BEAD)
  }
  for(let i=0;i<9;i++){
    const u = rand()*1.46-.72, v = (rand()-.5)*1.57
    const x=len*u, y=ripple(u)+v*width(u)
    const r=(2.7+rand()*4.7)*Math.min(1,width(u)/19)
    g.dot(x,y,r,0xc9ebe8,.75,VACUOLE)
    g.dot(x-.14*r,y+.09*r,r*.59,[0x8da152,0xb4b873,0xa7c76c,0x739272][i%4],.76,CHLOROPLAST)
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
    const k = .4+.6*smooth(0,.85,fill)*(1-smooth(.86,1,fill))
    for(let i=0;i<8;i++) {
      const theta = i*TAU/8+.36*side, dx=cos(theta),dy=sin(theta)
      g.loft([[x+dx*3,y+dy*3,.5],[x+dx*8,y+dy*8,1.3*k],[x+dx*13-dy*1.8,y+dy*13+dx*1.8,.94],[x+dx*16,y+dy*16,.07]],ice,.82,GLASS,3)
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
    for(let i=0;i<36;i++) {
      const x=x0(16+i*1.5),y=y0(-9.8-Math.sin(i*.106)*4)
      g.hair(x,y,x-s,y+2*s,x-3*s+1.2*sin(i*.6-p.phase),y+5*s,.43,0xe5ffed,.68*visibility,.25,3)
    }
  }
  g.section(18)
  g.loft(outline,0xbeeeff,.94,GLASS,3)
}
