import { Mesh, BEAD, VACUOLE, BLOOM, GLASS, FLESH, CHLOROPLAST, PIGMENT, CYTOPLASM, type Knot } from './mesh.ts'
import { daughterColony, rearPattern, random, smooth, mix, TAU, STEP, type Animal, type Pose } from './sim.ts'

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

// A rounded constriction with zero slope at the equator while the
// original surface still spans it. Recover the curved poles as they part.
const roundTip=(d:number,spread:number)=>sqrt(d/sqrt(d*d+spread*spread))

// The nuclear envelope and its granules share a material coordinate. At
// separation only the strip topology changes; neither half is re-seeded.
function nuclei(g:Mesh,split:number,size:number,fine:number,seed:number,rear:number) {
  const stretch=smooth(.015,.50,split), pinch=smooth(.24,.56,split)
  const apart=smooth(.56,.945,split), separate=split>=.56
  const half=22*size, center=-10*size*(1-stretch*(1-apart))
  const distance=mix(half,71,apart)
  const radius=(x:number)=>sqrt(Math.max(0,1-x*x))*(8.93-1.1*x+.5*cos(5*x))
  const axis=(x:number)=>7-3.17*sin(2.25*x)
  const section=(u:number,side=0):Knot=>{
    const sign=side || (u<0?-1:1)
    const q=side?u:2*u-sign
    const tip=1+q*sign
    const y=axis(q)-(axis(-sign)-7)*(1-smooth(0,.74,tip))*(1-apart)
    const x=side?center+side*distance+half*u:center+half*(1+stretch)*u
    const r=radius(q)*mix(roundTip(tip,.046),1,smooth(.56,.72,split))
    const neck=.81*smooth(.34,.48,split)*(1-smooth(.505,.56,split))*(1-smooth(0,.19,Math.abs(u)))
    return [x,size*mix(axis(u),y,pinch),size*(mix(radius(u),r,pinch)+neck)]
  }
  const envelope=(side:number)=>{
    const shell:Knot[]=[]
    for(let i=0;i<=40;i++) {
      const u=-cos(Math.PI*i/40)
      // More sections near the constriction, without duplicating the neck.
      shell.push(section(side?u:u*Math.abs(u),side))
    }
    return shell
  }
  const shells=separate?[envelope(-1),envelope(1)]:[envelope(0)]
  for(const s of shells) g.loft(s,0x9680c0,.9,FLESH,3,true)
  const partition=smooth(.04,.43,split)
  for(const s of [1,-1]) {
    const opacity=s===1?1:partition
    if(!opacity || !fine) continue
    const rand=random((s===1?seed:rear)*31)
    for(let i=0;i<76;i++){
      const q=rand()*1.88-.94
      const u=s===1?mix(q,(q+1)*.5,partition):(q-1)*.5
      const [x,y,r]=separate?section(q,s):section(u)
      const v=y+r*(rand()-.5)*1.52, b=(.33+rand()**2*1.16)*size
      const grain=Math.min(b,.31*r)
      g.ellipse(x,v,grain,grain*.74,rand()*TAU,[0x664694,0xf3d8ff,0xc397c6,ice][i%4],
        .76*fine*opacity,i%4?BEAD:VACUOLE)
    }
  }
  for(const s of shells) g.loft(s,0xe8cfea,.84,GLASS,3,true)

  // The micronucleus elongates and partitions before the larger nucleus.
  const spindle=smooth(.045,.23,split), poles=smooth(.16,.37,split)
  const offset=mix(4.3*size*spindle,stretch*distance,poles)
  const y=-4.8*size, r=3.45*size
  if(spindle && poles<1) {
    for(let j=-2;j<=2;j++) {
      const h=j*size*(1-poles)
      g.hair(-offset,y,0,y+2.8*h,offset,y,.32*size,0xeccbf8,.8*(1-poles),.85)
    }
    g.ellipse(0,y,offset+r,r*(1-.72*poles),0,0xf2c5ec,.92*(1-poles),VACUOLE)
  }
  for(const s of [1,-1]) {
    const k=s===1?1:spindle
    if(!k) continue
    const x=offset*s
    g.dot(x,y,r,0xbb79af,.92*k)
    g.dot(x,y,r*1.13,0xf5d6fb,.84*k,VACUOLE)
    g.dot(x-.42*r,y+.2*r,r*.33,0x6e367c,.94*k)
    if(fine) granules(g,23,x,y,r*.81,r*.83,14,r*.19,[0xffd8ed,0x7e4c99],fine*k*.73)
  }
}

function contractileVacuole(g:Mesh,x:number,y:number,size:number,side:number,time:number,phase:number,fine:number){
  const fill=(time*.31+phase+(side+1)*.22+1)%1
  const k=.25+.75*smooth(0,.89,fill)*(1-smooth(.89,1,fill))
  for(let i=0;i<8;i++) {
    const theta=i*TAU/8+.36*side+.097*sin(i*11.49+side),dx=cos(theta)*size,dy=sin(theta)*size
    const reach=16+1.4*sin(i*2.74)
    const fullness=(1.68-1.08*k+.09*cos(time*5+i))*size
    const canal:Knot[]=[[x+dx*2,y+dy*2,.5*size],[x+dx*8,y+dy*8,fullness],
      [x+dx*13-dy*1.8,y+dy*13+dx*1.8,.83*size],[x+dx*reach,y+dy*reach,.07*size]]
    if(fine) g.loft(canal,0x649a9c,.53*fine,FLESH,3)
    g.loft(canal,ice,.89,GLASS,3)
    g.hair(x+dx*3,y+dy*3,x+dx*9-dy*.74,y+dy*9+dx*.74,x+dx*13-dy*1.8,y+dy*13+dx*1.8,
      .22*size,pearl,.77*fine,.35)
    g.ellipse(x+dx*9,y+dy*9,2.51*size,fullness,theta,0xd5ffef,.77*fine,VACUOLE)
    g.hair(x+dx*12,y+dy*12,x+dx*15+dy*2,y+dy*15-dx*2,x+dx*reach+dy*4,y+dy*reach-dx*4,.27*size,ice,.68*fine)
  }
  g.dot(x,y,6.9*k*size,0x204353,.85,PIGMENT)
  g.dot(x,y,7.2*k*size,pearl,1,VACUOLE)
}

export function paramecium(g: Mesh, a: Animal, p: Pose, t: number, alpha=1) {
  g.material(a.textureX,a.size)
  const seed=a.pattern??a.id, rear=rearPattern(a)
  const split=mix(a.previous.division,a.division,alpha)
  const growth=smooth(0,1,split),length=91+51*growth,size=1-.22*growth
  const swell=smooth(.03,.79,split), waist=smooth(.21,.94,split), duplication=smooth(.11,.68,split)
  const lobe=(x:number)=>33.5*sqrt(Math.max(0,1-x*x))*(1+.14*x+.037*sin(x*7.3))
  const wave=(x:number,id:number)=>(2.4*sin(x*3.5+t*3+id)+2*sin(x*2.2+1))*(1-smooth(.73,1,Math.abs(x)))
  const ripple=(x:number)=>mix(wave(x,seed),.78*wave(2*x-(x<0?-1:1),x<0?rear:seed),waist)
  // Withdraw the facing poles to leave a short bridge. After it breaks,
  // each newborn rounds off its own pole over the first fraction of a second.
  const newborn=a.fissions?1:a.pattern?-1:0
  const age=a.age-(1-alpha)*STEP
  const recovery=newborn?1-smooth(0,.36,age):0
  const tips=newborn?smooth(.26,.65,age):1
  const bridge=5.1*smooth(.74,.95,split)
  const axial=(x:number,side=Math.sign(x))=>length*x+
    side*bridge*(1-smooth(0,.32,2*Math.abs(x)))+
    newborn*recovery*(5.1/.78)*(1-smooth(0,.32,1+newborn*x))
  // Blend section areas as the cell lengthens. A smooth equator avoids a
  // sharp fold where the two nascent ellipsoids would otherwise intersect.
  const rounding=mix(.19,.024,smooth(.6,.96,split))
  const width=(x:number)=>{
    const pole=1+newborn*x
    const body=lobe(x)*(recovery?mix(1,roundTip(pole,.024),recovery):1)
    if(!split) return body
    const q=2*x-(x<0?-1:1)
    const half=.78*lobe(q)*roundTip(2*Math.abs(x),rounding)
    const neck=waist*(1-smooth(0,.072,Math.abs(x)))*(1.84-1.72*smooth(.93,1,split))
    return sqrt(mix(91*body*body,142*half*half,waist)/length+neck*neck)
  }
  const outline:Knot[]=[]
  for(let i=0;i<=64;i++){
    const x=(i<32?-1:1)*(.5+.5*cos(TAU*i/64))
    if(i===32 && bridge>.25) {
      for(const f of [-1,-.58,0,.58,1])
        outline.push([f*bridge,ripple(0),width(0)*(1-.38*smooth(.795,.94,split)*(1-f*f))])
    } else outline.push([axial(x),ripple(x),width(x)])
  }
  const fine=smooth(.32,1.02,g.px)
  const coat=(side:number,strength:number)=>{
    if(!strength) return
    for(let i=0;i<230;i+=fine?1:2){
      const u=TAU*(i+.12*sin(i*13.58))/230, c=cos(u), sy=sin(u)>0?1:-1
      const x=side?(c+side)*.5:c, x0=axial(x,side || Math.sign(x)), y0=ripple(x)+sy*width(x)
      const phi=u*17-p.phase*1.38+.36*sin(u*4)
      const k=(6.4+1.3*sin(7*u+1.5)+sin(11*u)+.53*sin(i*47)+3.4*smooth(.97,1,-c))*size
      const nx=.47*mix(x,c,waist), ny=sin(u), l=Math.hypot(nx,ny)||1
      const tx=ny/l, ty=-nx/l
      const swing=(3.2*sin(phi+.44*sin(phi))-2.8*sy)*size
      const brush=size*(4+1.14*sin(phi))
      const fade=side?smooth(.035,.17,1+c*side):mix(tips,1,smooth(.035,.17,1+c*newborn))
      g.hair(x0,y0,x0+nx/l*brush+tx*sin(phi+1.6)*2*size,y0+ny/l*brush+ty*sin(phi+1.6)*2*size,
        x0+nx/l*k+tx*swing,y0+ny/l*k+ty*swing,.35*size,0xbaf7ed,.74*strength*fade*(i%2?fine:1),.18,5)
    }
  }
  const renewal=smooth(.41,.9,split)
  coat(0,1-renewal)
  coat(-1,renewal);coat(1,renewal)
  g.section(-17*size)
  g.loft(outline,0x9fdae5,.87,GLASS,3,true)
  // Rows of kinetosomes run diagonally over the curved pellicle.
  if(fine) for(let row=0;row<13;row++){
    const h=(row-6)/6.65
    // Insert each new basal body next to its original, then spread the
    // pair into the two inherited arrays without changing their order.
    for(let i=0;i<78;i+=renewal?1:2){
      const origin=-.95+Math.floor(i/2)*.049-row*.001
      const target=-.95+(i%39)*.049-row*.001
      const x=mix(origin,(target+(i<39?-1:1))*.5,renewal)
      const q=mix(origin,target,renewal), visible=i%2?renewal:1
      const u=axial(x),v=ripple(x)+width(x)*(h+.054*sin(3.3*q+row*.3))
      g.ellipse(u,v,.92*size,.38*size,.56,0x99dcec,.43*fine*visible,BEAD)
      if(g.px>1.35) g.hair(u,v,u+.26*size,v+.6*size,u+1.75*size*sin(9*q-p.phase),v+1.76*size,
        .10*size,pearl,.55*visible*smooth(1.35,2.55,g.px))
    }
  }
  g.section(-4*size)
  if(bridge>.25){
    const r=width(0),visible=smooth(.79,.89,split)*(1-smooth(.94,.99,split))
    for(let i=-3;i<=3;i++){
      const x=(i+.21*sin(i+t*6))*.25*bridge
      g.dot(x,ripple(0)+.24*r*sin(i*4+t*5),r*(.12+.07*cos(i*5)),i%2?pearl:gold,.85*visible)
    }
  }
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
      g.ellipse(axial(x),ripple(x)+width(x)*y*.88,r,.77*r,rand()*3,
        [0xd7ffff,0x9cceef,0x5e928c,0xffdb87,0x88adb0][i%5],(.32+.51*rand())*opacity*(i<101?1:fine),i%7===0?VACUOLE:BEAD)
    }
    const food=random(id*173)
    for(let i=0;i<9;i++){
      const angle=i*TAU/9+food()*.35+flow*.64
      const u=pack((.61+.14*food())*cos(angle)),v=(.48+.26*food())*sin(angle)
      const x=axial(u),y=ripple(u)+v*width(u)
      const r=(3.1+food()*4.4)*size*Math.min(1,width(u)/(19*size))
      g.dot(x,y,r,0xc9ebe8,.75*opacity,VACUOLE)
      g.ellipse(x-.13*r,y+.13*r,r*.61,r*.53,angle*2,[0x8da152,0xb4b873,0xa7c76c,0x739272][i%4],.77*opacity,CHLOROPLAST)
      granules(g,i,x,y,.71*r,.71*r,8,.27*r,[gold,0x8ea56d,pearl],.66*opacity)
    }
  }
  const phase=seed*.18%1, delta=rear*.18%1-phase
  for(const s of [-1,1]){
    const pulse=phase+(s===1?0:swell*(delta-Math.round(delta)))
    const outside=s*mix(.65,.825,swell)
    contractileVacuole(g,axial(outside),ripple(outside)+5.5*s*size,size,s,t,pulse,fine)
    const inner=s*mix(.085,.175,smooth(.42,.91,split)), grow=smooth(.35,.82,split)
    if(grow) contractileVacuole(g,axial(inner),ripple(inner)-5.5*s*size,size*grow,-s,t,pulse,fine)
  }
  g.section()
  nuclei(g,split,size,fine,seed,rear)
  // The old groove moves with the anterior cortex. The new one extends
  // from a short primordium and its rows of oral cilia mature in sequence.
  g.section(9*size)
  for(const s of [1,-1]){
    const grow=s===1?1:smooth(.135,.62,split)
    if(!grow) continue
    const scale=size*grow
    const groove=(u:number,d:number,r:number):Knot=>{
      const q=mix(28,u,grow)/91
      const x=s===1?mix(q,(1+q)*.5,swell):(q-1)*.5
      return [axial(x),ripple(x)+d*scale,r*scale]
    }
    const lip=[groove(74,-8,0),groove(51,-10,4),groove(32,-11,6.3),groove(14,-7,5),groove(9,-3,1)]
    g.loft(lip,0x417d83,.78*grow,FLESH)
    g.loft(lip,ice,.45*grow,GLASS)
    for(let i=0;i<47;i++) {
      const mature=s===1?1:smooth(.18+i*.004,.43+i*.004,split)
      if(!mature) continue
      const [x,y]=groove(14+i*1.22,-8.1-sin(i*.076)*4.55,0)
      const phi=i*.53-p.phase*1.23, tip=sin(phi)
      const length=scale*mature, height=(4.2+1.67*sin(i*.094)+.73*cos(phi))*length
      g.hair(x,y,x-length*(1.5+cos(phi)),y+2*length,x-length*(2.4+tip*1.76),y+height,
        .38*scale,0xd6fff1,.68*mature,.19,5)
      g.ellipse(x,y,.56*scale,.34*scale,.1,0xbfe9dd,.56*mature*fine)
    }
  }
  g.section(18*size)
  g.loft(outline,0xbeeeff,.94,GLASS,3,true)
  g.material()
}
