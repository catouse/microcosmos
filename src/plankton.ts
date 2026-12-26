import { Mesh, BEAD, VACUOLE, BLOOM, GLASS, FLESH, CHLOROPLAST, PIGMENT, CYTOPLASM, type Knot } from './mesh.ts'
import { daughterColony, rearPattern, random, smooth, mix, TAU, type Animal, type Pose } from './sim.ts'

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
function colony(g: Mesh, x: number, y: number, r: number, a: number, depth:number, layer:'back'|'front'|'daughter') {
  const main=layer!=='daughter'
  const count=main ? 652 : 64
  const cr=r/sqrt(count)*1.37
  const projected=g.px*r
  const fill=smooth(main?16:4,main?57:18,projected)
  const detail=smooth(3.8,12.5,cr*g.px)
  const filaments=smooth(62,166,projected)
  const tilt=.22*sin(a*.46)
  const ct=cos(tilt),st=sin(tilt)
  g.section(depth)
  if(layer!=='front'){
    g.dot(x,y,r*1.38,0x67d13a,main?.16:.12,BLOOM)
    g.dot(x,y,r,0x63df53,.57,VACUOLE)
  }
  for(let i=0;i<count;i+=fill?1:3){
    const k = (i+.5)/count * 2 - 1, theta = i*2.399963+a
    const r0 = sqrt(1-k*k), z=r0*sin(theta)
    const u = r0*cos(theta)*r, v=(ct*k-st*z)*r
    const h=z*ct+k*st, px=x+u,py=y+v
    if(main && (h<0)!==(layer==='back')) continue
    const alpha=(i%3?fill:1)*(.71+.24*h)
    const c=[0x80cc24,0x4de439,0xb7f740,0x50c963,0x96e827][i%5]
    const radius=cr*(.86+.18*sin(18.3*i))*(1+.59*(1-fill))
    const bend=.55+.45*Math.abs(h)
    const angle=Math.atan2(-u,v)
    if(main || detail) g.section(depth+h*r*.89)
    if(main && filaments && Math.abs(h)<.68) {
      const wave=theta*4+a*31+i*.6
      const visible=filaments*(1-smooth(.35,.68,Math.abs(h)))
      for (const s of [-1,1]) {
        const bx=px+u*.053+cos(wave)*2.4,by=py+v*.053+sin(wave)*2.4
        g.hair(px,py,bx,by,px+u*.135+cos(wave+s)*2.84,py+v*.135+sin(wave+s)*2.84,.19,0xc9fbad,visible*.69,.16)
      }
    }
    if(detail) {
      // Connect adjacent cells on each spherical lattice, including the
      // smaller daughter colonies. Reject close projections on opposite sides.
      const gap=main?(i%3?34:21):(i%3?13:8), k1=k-gap*2/count
      if(k1>-1) {
        const r1=sqrt(1-k1*k1), t1=theta-gap*2.399963
        const dx=r1*cos(t1)*r-u,dy=(ct*k1-st*r1*sin(t1))*r-v
        const dz=(ct*r1*sin(t1)+st*k1-h)*r
        if(dx*dx+dy*dy+dz*dz<11.5*cr*cr) {
          g.hair(px,py,px+dx*.51+.12*cr*sin(i),py+dy*.46,px+dx,py+dy,.038*cr,0xdffca2,.64*detail*alpha,.77,3)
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
      if(!main && g.px*radius>8){
        const clear=smooth(8,22,g.px*radius)*k
        g.ellipse(px+.08*dy,py-.08*dx,radius*.78,radius*.72*bend,angle,0x276126,.64*clear,VACUOLE)
        g.dot(px+.44*dx+.051*dy,py+.44*dy-.051*dx,radius*.067,0xffdc54,.97*clear)
        for(let j=-2;j<=2;j++){
          const sx=px+dx*j*.22,sy=py+dy*j*.22, f=bend*(.76-.07*j*j)
          g.hair(sx-dy*f,sy+dx*f,sx-dx*.26,sy-dy*.26,sx+dy*f,sy-dx*f,
            radius*.029,j%2?0xcdf85a:0x366421,.83*clear,.42,4)
        }
      }
      for(let j=0;j<5;j++) {
        const f=theta+j*2.4, l=.58+.08*cos(i*3+j)
        g.ellipse(px+l*(dx*cos(f)-dy*bend*sin(f)),py+l*(dy*cos(f)+dx*bend*sin(f)),
          radius*.21,radius*.122,angle+f, j%2?0xb2ed34:0x326922,k*.84)
      }
    }
  }
  g.section(depth)
  if(layer!=='back') g.dot(x,y,r*1.023,0x9aff64,.62,VACUOLE)
  g.section()
}

export function volvox(g: Mesh, a: Animal, p: Pose) {
  const phi=p.phase*.6
  g.dot(0,0,55,0x49973f,.38,CYTOPLASM)
  colony(g,0,0,54,phi+a.id,0,'back')
  for(let i=0;i<6;i++) {
    const {x:u,y:v,z,r}=daughterColony(p.phase,i)
    g.section(z)
    g.dot(u,v,r*1.12,0x35551d,.76,PIGMENT)
    colony(g,u,v,r,phi+i*2.1,z,'daughter')
  }
  colony(g,0,0,54,phi+a.id,0,'front')
}

// The macronucleus first lengthens as a single body. Only after its centre
// constricts do its two ends travel separately into the nascent cells.
function nuclei(g:Mesh, split:number, size:number, fine:number) {
  const stretch=smooth(.01,.55,split), pinch=smooth(.21,.55,split)
  const apart=smooth(.55,.98,split)
  const half=22*size, center=-10*size
  const distance=mix(half,71,apart)
  const radius=(x:number)=>Math.sqrt(Math.max(0,1-x*x))*(8.93-1.1*x+.5*cos(5*x))
  const axis=(x:number)=>7-3.17*sin(2.25*x)
  const separate=split>=.55
  const tiny=smooth(.039,.31,split)
  for(const side of [1,-1]) {
    if(side===1 || separate) {
      const cx=center+(separate?side*distance:0), length=separate?half:half*(1+stretch)
      const section=(u:number)=>{
        const x=separate?u:2*u-(u<0?-1:1)
        const r=separate?radius(x):mix(radius(u),radius(x),pinch)
        const cy=separate?axis(x):mix(axis(u),axis(x),pinch*smooth(0,.21,Math.abs(u)))
        return {x:cx+length*u,y:cy*size,r:r*size}
      }
      const shell:Knot[]=[]
      for(let i=0;i<=32;i++) {
        const {x,y,r}=section(-cos(Math.PI*i/32))
        shell.push([x,y,r+.12])
      }
      g.loft(shell,0x9680c0,.88,FLESH,3)
      const count=separate?76:Math.round(76*(1+stretch))
      const rand=random(31)
      for(let i=0;i<count;i++){
        const {x,y,r}=section(rand()*1.88-.94)
        const v=y+r*(rand()-.5)*1.62,s=(.33+rand()**2*1.16)*size
        g.ellipse(x,v,s,s*.74,rand()*TAU,[0x664694,0xf3d8ff,0xc397c6,ice][i%4],.69*fine,i%4?BEAD:VACUOLE)
      }
      g.loft(shell,0xe8cfea,.76,GLASS,3)
    }
    const offset=mix(0,separate?distance:half*stretch,tiny)
    const x=offset*side, y=-4*size
    const r=3.55*size*(side===1?1:tiny)
    if(!r) continue
    g.dot(x,y,r,0xbb79af,.93)
    g.dot(x,y,r*1.13,0xf5d6fb,.79,VACUOLE)
    g.dot(x-.51*r,y+.2*r,r*.32,0x6e367c,.94)
  }
}

function contractileVacuole(g:Mesh,x:number,y:number,size:number,side:number,time:number,phase:number,fine:number){
  const fill=(time*.31+phase+(side+1)*.22)%1
  const k=.25+.75*smooth(0,.89,fill)*(1-smooth(.89,1,fill))
  for(let i=0;i<8;i++) {
    const theta=i*TAU/8+.36*side+.097*sin(i*11.49+side),dx=cos(theta)*size,dy=sin(theta)*size
    const reach=16+1.4*sin(i*2.74)
    const fullness=(1.68-1.08*k+.09*cos(time*5+i))*size
    g.loft([[x+dx*2,y+dy*2,.5*size],[x+dx*8,y+dy*8,fullness],
      [x+dx*13-dy*1.8,y+dy*13+dx*1.8,.94*size],[x+dx*reach,y+dy*reach,.07]],ice,.89,GLASS,3)
    g.ellipse(x+dx*9,y+dy*9,2.51*size,fullness,theta,0xd5ffef,.77*fine,VACUOLE)
    g.hair(x+dx*12,y+dy*12,x+dx*15+dy*2,y+dy*15-dx*2,x+dx*reach+dy*4,y+dy*reach-dx*4,.27*size,ice,.68*fine)
  }
  g.dot(x,y,6.9*k*size,0x204353,.85,PIGMENT)
  g.dot(x,y,7.2*k*size,pearl,1,VACUOLE)
}

export function paramecium(g: Mesh, a: Animal, p: Pose, t: number, alpha=1) {
  const seed=a.pattern??a.id, rear=rearPattern(a)
  const split=mix(a.previous.division,a.division,alpha), length=91+51*split, size=1-.22*split
  const swell=smooth(.03,.86,split), waist=smooth(.20,1,split), duplication=smooth(.11,.68,split)
  const lobe=(x:number)=>33.5*sqrt(Math.max(0,1-x*x))*(1+.14*x+.037*sin(x*7.3))
  const wave=(x:number,id:number)=>(2.4*sin(x*3.5+t*3+id)+2*sin(x*2.2+1))*(1-smooth(.73,1,Math.abs(x)))
  const ripple=(x:number)=>mix(wave(x,seed),.78*wave(2*x-(x<0?-1:1),x<0?rear:seed),waist)
  const width=(x:number)=>{
    const body=lobe(x)
    if(!waist) return body
    const half=.78*lobe(2*x-(x<0?-1:1))
    // A round furrow leaves a thin, continuous bridge until scission.
    const neck=1-smooth(0,.13,Math.abs(x))
    return mix(body*(1-.065*swell),half,waist)+1.3*waist*neck*(1-smooth(.955,1,split))
  }
  const outline:Knot[]=[]
  const rings=split>0?64:28
  for(let i=0;i<=rings;i++){
    const q=i/rings
    const u=split?(q<.5?-1:1)*(.5+.5*cos(TAU*q)):-cos(q*Math.PI)
    outline.push([length*u,ripple(u),width(u)])
  }
  const fine=smooth(.32,1.02,g.px)
  const coat=(side:number,strength:number)=>{
    if(!strength) return
    for(let i=0;i<230;i+=fine?1:2){
      const u=TAU*(i+.12*sin(i*13.58))/230, c=cos(u), sy=sin(u)>0?1:-1
      const x=side?(c+side)*.5:c, x0=length*x, y0=ripple(x)+sy*width(x)
      const phi=u*17-p.phase*1.38+.36*sin(u*4)
      const k=(6.4+1.3*sin(7*u+1.5)+sin(11*u)+.53*sin(i*47)+3.4*smooth(.97,1,-c))*size
      const nx=.47*c, ny=sin(u), l=Math.hypot(nx,ny)||1
      const tx=ny/l, ty=-nx/l
      const swing=(3.2*sin(phi+.44*sin(phi))-2.8*sy)*size
      const brush=size*(4+1.14*sin(phi))
      const fade=side?1-smooth(.87,1,-c*side)*(1-smooth(.89,1,split)):1
      g.hair(x0,y0,x0+nx/l*brush+tx*sin(phi+1.6)*2*size,y0+ny/l*brush+ty*sin(phi+1.6)*2*size,
        x0+nx/l*k+tx*swing,y0+ny/l*k+ty*swing,.35*size,0xbaf7ed,.74*strength*fade*(i%2?fine:1),.18,5)
    }
  }
  const renewal=smooth(.41,.9,split)
  coat(0,1-renewal)
  coat(-1,renewal);coat(1,renewal)
  g.section(-17*size)
  g.loft(outline,0x9fdae5,.87,GLASS,3)
  // Rows of kinetosomes run diagonally over the curved pellicle.
  if(fine) for(let row=0;row<13;row++){
    const h=(row-6)/6.65
    for(let i=0;i<39;i++){
      const x=-.95+i*.049-row*.001
      const u=length*x,v=ripple(x)+width(x)*(h+.054*sin(3.3*x+row*.3))
      g.ellipse(u,v,.92*size,.38*size,.56,0x99dcec,.43*fine,BEAD)
      if(g.px>1.35) g.hair(u,v,u+.26,v+.6,u+1.75*sin(9*x-p.phase),v+1.76,.10,pearl,.55*smooth(1.35,2.55,g.px))
    }
  }
  g.section(-4*size)
  for(const side of [1,-1]) {
    const opacity=side===1?1:duplication
    if(!opacity) continue
    const id=side===1?seed:rear, flow=t*.27+id, rand=random(id*132)
    const pack=(x:number)=>side===1?mix(x,(1+x)*.5,swell):(x-1)*.5
    // Both lobes retain their own internal texture and circulating vacuoles
    // after separation. Flow is measured in the local coordinates of each.
    for(let i=0;i<(fine?416:101);i++){
      const h=rand()*TAU, radial=sqrt(rand()), q=h+flow*(1-.72*radial)
      const u=.961*radial*cos(q),x=pack(u), y=radial*sin(q)/sqrt(1-u*u)
      const r=(.31+rand()**3*2.47)*size
      g.ellipse(length*x,ripple(x)+width(x)*y*.88,r,.77*r,rand()*3,
        [0xd7ffff,0x9cceef,0x5e928c,0xffdb87,0x88adb0][i%5],(.32+.51*rand())*opacity*(i<101?1:fine),i%7===0?VACUOLE:BEAD)
    }
    const food=random(id*173)
    for(let i=0;i<9;i++){
      const angle=i*TAU/9+food()*.35+flow*.64
      const u=pack((.61+.14*food())*cos(angle)),v=(.48+.26*food())*sin(angle)
      const x=length*u,y=ripple(u)+v*width(u)
      const r=(3.1+food()*4.4)*size*Math.min(1,width(u)/(19*size))
      g.dot(x,y,r,0xc9ebe8,.75*opacity,VACUOLE)
      g.ellipse(x-.13*r,y+.13*r,r*.61,r*.53,angle*2,[0x8da152,0xb4b873,0xa7c76c,0x739272][i%4],.77*opacity,CHLOROPLAST)
      granules(g,i,x,y,.71*r,.71*r,8,.27*r,[gold,0x8ea56d,pearl],.66*opacity)
    }
  }
  g.section()
  nuclei(g,split,size,fine)
  for(const s of [-1,1]){
    const pulse=mix(seed*.18%1,rear*.18%1,s===1?0:swell)
    const outside=s*mix(.65,.825,swell)
    contractileVacuole(g,outside*length,ripple(outside)+5.5*s*size,size,s,t,pulse,fine)
    const inner=s*.175, grow=smooth(.22,.76,split)
    if(grow) contractileVacuole(g,inner*length,ripple(inner)-5.5*s*size,size*grow,-s,t,pulse,fine)
    // A new oral groove develops on the posterior half with the same polarity.
    if(s===-1 && !duplication) continue
    const visibility=s===-1?duplication:1
    const start=s===1?length*.5*swell:-length*.5, scale=size*(.35+.65*visibility)
    const x0=(u:number)=>start+scale*u
    const y0=(u:number)=>u*scale+ripple(x0(50)/length)
    g.loft([[x0(74),y0(-8),0],[x0(51),y0(-10),4*scale],[x0(32),y0(-11),6.3*scale],
      [x0(14),y0(-7),5*scale],[x0(9),y0(-3),scale]],0x417d83,.78*visibility,FLESH)
    for(let i=0;i<47;i++) {
      const x=x0(14+i*1.22),y=y0(-8.1-Math.sin(i*.076)*4.55)
      const phi=i*.53-p.phase*1.23, tip=sin(phi)
      const height=(4.2+1.67*sin(i*.094)+.73*cos(phi))*scale
      g.hair(x,y,x-scale*(1.5+cos(phi)),y+2*scale,x-scale*(2.4+tip*1.76),y+height,.38*scale,0xd6fff1,.68*visibility,.19,5)
      g.ellipse(x,y,.56*scale,.34*scale,.1,0xbfe9dd,.56*visibility*fine)
    }
  }
  g.section(18*size)
  g.loft(outline,0xbeeeff,.94,GLASS,3)
}
