import { Mesh, BEAD, VACUOLE, BLOOM, GLASS, FLESH, CHLOROPLAST, PIGMENT, CYTOPLASM, type Knot } from './mesh.ts'
import { colonyFrame, daughterColony, type Position, rearPattern, random, smooth, mix, TAU, STEP, type Animal, type Pose } from './sim.ts'

const {sin,cos,sqrt} = Math
export const pearl = 0xd8fff7, amber = 0xffc66f, gold = 0xf4d493, ice = 0x96dbea, mint = 0xcaff93
export function granules(g: Mesh, seed: number, x: number, y: number, rx: number, ry: number,
  count: number, r: number, palette: number[], opacity = .66) {
  const detail=g.detail
  if(!detail || !g.inView(x,y,rx+ry+2*r)) return
  const rand = random(seed)
  const n = Math.ceil(count * Math.min(1, g.px * r * .51)*detail)
  for(let i=0;i<n;i++){
    const t = rand() * TAU, f = sqrt(rand())
    const a = x + rx * cos(t) * f, b = y + ry * sin(t) * f
    const s = (.22 + rand()**1.6) * r
    const c = palette[Math.floor(rand()*palette.length)]
    g.ellipse(a,b,s,s*(.56+.45*rand()),rand()*TAU,c,(.45+rand()*.55)*opacity*detail,i%6===0?VACUOLE:BEAD)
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

// Each site keeps its neighbours and beat delay in the rotating frame.
// Consecutive Fibonacci offsets give the short edges of the spiral lattice.
function lattice(count:number) {
  const sites=Array.from({length:count},(_,i)=>{
    const k=(i+.5)*2/count-1,rho=sqrt(1-k*k),theta=i*2.399963
    const c=cos(theta),s=sin(theta)
    return {k,rho,c,s,y:rho*c,z:rho*s,radius:.94+.135*sin(18.3*i),delay:7.9*Math.acos(k)+.26*s,links:[] as number[]}
  })
  for(const [i,a] of sites.entries()){
    for(const gap of [1,2,3,5,8,13,21,34,55,89]){
      if(i<gap) break
      const b=sites[i-gap]
      if((a.k-b.k)**2+(a.y-b.y)**2+(a.z-b.z)**2<16/count) a.links.push(i-gap)
    }
  }
  return sites
}
const somatic=lattice(652),juvenile=lattice(64)
const greens=[0x82cd3c,0x4bcc67,0xb7ec4c,0x55bd76,0x9fdd37]
// The cup turns with the cell. Only its projection changes, not the
// spacing of the lamellae or the starch granules between them.
const lamellae=somatic.map((_,i)=>Array.from({length:7},(_,index)=>{
  const j=index-3,slot=j*.194+.027*sin(i*5+j)
  const h=i*2.39+j*.9,l=.58+.105*cos(i+j*7)
  return {j,slot,f:.76-.045*j*j+.063*cos(7*i+j),bend:.26+.16*sin(i*7)-slot*.29,
    h,u:l*cos(h),v:l*sin(h),size:.102+.052*cos(i*7-j*4)}
}))

// Sweep obliquely towards the posterior pole. The base leads the distal
// bend on recovery. The two quadratic arcs meet with a common tangent.
function flagella(g:Mesh,x:number,y:number,z:number,r:number,n:Position,m:Position,a:Position,wave:number,alpha:number) {
  const dx=.96*m.x-.28*a.x,dy=.96*m.y-.28*a.y,dz=.96*m.z-.28*a.z
  const sx=.28*m.x+.96*a.x,sy=.28*m.y+.96*a.y,sz=.28*m.z+.96*a.z
  for(const sign of [-1,1]){
    const t=wave+.23*sin(wave)+sign*.06,fold=.5-.5*cos(t)
    const base=1.09*sin(t+.42)-.28*fold
    const mid=1.14*sin(t-.26-.52*fold)
    const tip=1.17*sin(t-.84-1.35*fold)+.31*fold
    const root=.68*r,spread=sign*.23*r
    const x0=x+root*n.x+spread*sx,y0=y+root*n.y+spread*sy,z0=z+root*n.z+spread*sz
    const b=2.55*cos(base),u=2.55*sin(base),fan=sign*(.42-.18*fold)
    const bx=x0+b*n.x+u*dx+fan*sx,by=y0+b*n.y+u*dy+fan*sy,bz=z0+b*n.z+u*dz+fan*sz
    const c=5*cos(mid),v=5*sin(mid),arc=sign*(1.12-.63*fold)
    const cx=bx+c*n.x+v*dx+arc*sx,cy=by+c*n.y+v*dy+arc*sy,cz=bz+c*n.z+v*dz+arc*sz
    const d=2.55*cos(tip),w=2.55*sin(tip),curl=sign*(.55+.44*sin(t-1.4))
    const ex=cx+d*n.x+w*dx+curl*sx,ey=cy+d*n.y+w*dy+curl*sy,ez=cz+d*n.z+w*dz+curl*sz
    g.section(z0)
    g.dot(x0,y0,.25,0xf3ffb9,.94*alpha)
    const hx=(bx+cx)/2,hy=(by+cy)/2,hz=(bz+cz)/2
    g.hair(x0,y0,bx,by,hx,hy,.119,0xbcf8d2,.83*alpha,.73,3,[z0,bz,hz])
    g.hair(hx,hy,cx,cy,ex,ey,.087,0xbcf8d2,.83*alpha,.22,4,[hz,cz,ez])
  }
}

type Visible=(x:number,y:number,r:number)=>boolean
function colony(g:Mesh,x:number,y:number,z:number,r:number,phase:number,t:number,main:boolean,visible?:Visible) {
  if(visible && !visible(x,y,1.4*r)) return
  const rotate=colonyFrame(phase)
  const sites=main?somatic:juvenile
  const cr=r/sqrt(sites.length)*(main?1.23:1.33)
  const size=g.px*r
  const resolved=size*(.58+.42*g.detail)
  // Sample the same lattice more sparsely when even the whole sphere
  // is only a few pixels across. Keep its projected green area below.
  const coarse=main?Math.max(g.detail,smooth(3,6.4,size)):1
  const sparse=smooth(main?6:2,main?13:4,resolved)
  const fill=smooth(main?19:5,main?57:18,resolved)
  // The six daughter spheres retain their shells, pigment and motion.
  // When the entire daughter occupies a few pixels, resolve its surface
  // cells only as they become separable on a busy display.
  const cells=main?1:Math.max(g.detail,smooth(2.7,6.4,size))
  const normals:Position[]=[]
  // Cells overlap in projection at the rim. Keep their occlusion order
  // continuous when one crosses from the rear hemisphere to the front.
  const order:number[]=[]
  for(let i=0;cells && i<sites.length;i+=fill?1:sparse?3:coarse?9:27){
    const s=sites[i],n=normals[i]=rotate(s.k,s.y,s.z)
    if(!visible || visible(x+n.x*r,y+n.y*r,main?14:cr*3.5)) order.push(i)
  }
  order.sort((i,j)=>normals[i].z-normals[j].z)
  const detail=smooth(3.8,12.5,cr*g.px)
  const filaments=main?smooth(57,160,g.px*r):0
  // Keep the projected area of the green cells as intermediate sites resolve.
  const cellRadius=cr*(1+.56*(1-fill))*sqrt(3/(1+2*sparse))*sqrt(3/(1+2*coarse))
  const haze=g.section(z)
  const clear=1-.75*smooth(.3,2,haze)
  g.dot(x,y,r*1.38,0x6cdb69,(main?.08:.13)*clear,BLOOM)
  if(!main) g.dot(x,y,r*1.09,0x255332,.66*clear,PIGMENT)
  const wall=r*1.047
  g.ellipse(x,y,wall,wall,0,0x69cf87,main?.26:.35,CYTOPLASM,-wall)
  function surface(front:boolean) {
    for(const i of order){
      const n=normals[i]
      if((n.z>=0)!==front) continue
      const site=sites[i],px=x+n.x*r,py=y+n.y*r,pz=z+n.z*r
      const radius=cellRadius*site.radius
      g.material(17*i-px,1,31*i%139-py)
      const blur=g.section(pz)
      const alpha=cells*(i%3?fill:i%9?sparse:i%27?coarse:1)*(.84+.13*n.z)*(1-.8*smooth(.32,2,blur))
      const fine=detail*alpha*(1-smooth(.45,1.65,blur))
      if(fine>.01){
        for(const index of site.links){
          const other=normals[index]
          const dx=r*(other.x-n.x),dy=r*(other.y-n.y)
          const dz=r*(other.z-n.z)
          g.hair(px+.21*dx,py+.21*dy,px+.51*dx+.13*cr*sin(i),py+.47*dy,px+.79*dx,py+.79*dy,
            .028*cr,0xcbf9a6,.39*fine,.77,3,[pz+.21*dz,pz+.5*dz,pz+.79*dz])
        }
      }
      const beat=filaments*(1-smooth(.42,1.52,blur))*(1-.38*Math.abs(n.z))
      // A flagellum may sweep through the image while its entire cell
      // (including the tilted chloroplast and eyespot) is out of view.
      const body=g.inView(px,py,1.65*radius)
      const angle=body?Math.atan2(-n.x,n.y):0,bend=.59+.41*Math.abs(n.z)
      if(body) g.ellipse(px,py,radius,radius*bend,angle,greens[i%5],alpha,CHLOROPLAST)
      if(beat<=.01 && (!body || fine<=.01)) continue
      // Meridional and azimuthal tangents transport the eyespot, pyrenoid
      // and basal bodies with the cell, including across the optical axis.
      const {k,rho,c,s,delay}=site
      const m=rotate(-rho,k*c,k*s),a=rotate(0,-s,c)
      if(body && fine>.01){
        const mx=m.x*radius,my=m.y*radius,mz=m.z*radius
        const ax=a.x*radius,ay=a.y*radius,az=a.z*radius
        g.ellipse(px,py,radius*1.08,radius*bend*1.12,angle,0xd9ffba,.8*fine,VACUOLE)
        const high=smooth(8,23,g.px*radius)*fine*g.resolve((10+5*blur)/radius)
        if(high>.01){
          for(const {j,slot,f,bend,h,u,v,size} of lamellae[i]){
            const sx=px+ax*slot,sy=py+ay*slot,sz=pz+az*slot
            g.hair(sx-mx*f,sy-my*f,sx-ax*bend,sy-ay*bend,sx+mx*f,sy+my*f,
              radius*.03,j%2?0xb8ef5f:0x27572a,.61*high,.21,3,[sz-mz*f,sz-az*bend,sz+mz*f])
            const b=radius*size
            g.section(pz+u*mz+v*az)
            g.ellipse(px+u*mx+v*ax,py+u*my+v*ay,b*1.26,b*.8,h+angle,
              j%3?0x50852c:0xdbed69,.78*high)
          }
        }
        g.section(pz+.27*mz-.12*az)
        const u=px+.27*mx-.12*ax,v=py+.27*my-.12*ay
        g.ellipse(u,v,radius*.35,radius*.34*bend,angle,0xd1ed95,.92*fine,BEAD)
        g.ellipse(u,v,radius*.4,radius*.41*bend,angle,0xf3ffc7,.78*fine,VACUOLE)
        g.section(pz-.55*mz+.21*az)
        const ex=px-.55*mx+.21*ax,ey=py-.55*my+.21*ay
        const eye=radius*(.15+.054*k)
        g.dot(ex,ey,eye,0xff7920,.98*fine)
        g.dot(ex-.27*eye,ey+.31*eye,.51*eye,0xffdf72,.93*high)
      }
      if(beat>.01) flagella(g,px,py,pz,radius,n,m,a,t*TAU*8.25-delay,beat)
    }
    g.material()
  }
  surface(false)
  if(main) {
    const buds=Array.from({length:6},(_,i)=>({...daughterColony(phase,i),i}))
    buds.sort((a,b)=>a.z-b.z)
    for(const d of buds) colony(g,d.x,d.y,d.z,d.r,phase+d.i*2.31,t,false,visible)
  }
  surface(true)
  g.section(z)
  g.ellipse(x,y,wall,wall,0,0xafffb1,main?.42:.68,CYTOPLASM,wall)
}

export function volvox(g:Mesh,a:Animal,p:Pose,t=a.age,visible?:Visible) {
  colony(g,0,0,0,54,p.phase,t,true,visible)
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
    const stride=g.detail || split?1:4
    for(let i=0;i<=40;i+=stride) {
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
  const resolved=g.detail,canals=g.resolve(.25)
  for(let i=0;canals && i<8;i+=resolved?1:2) {
    const theta=i*TAU/8+.36*side+.097*sin(i*11.49+side),dx=cos(theta)*size,dy=sin(theta)*size
    const reach=16+1.4*sin(i*2.74)
    const fullness=(1.68-1.08*k+.09*cos(time*5+i))*size
    const canal:Knot[]=[[x+dx*2,y+dy*2,.5*size],[x+dx*8,y+dy*8,fullness],
      [x+dx*13-dy*1.8,y+dy*13+dx*1.8,.83*size],[x+dx*reach,y+dy*reach,.07*size]]
    if(fine) g.loft(canal,0x649a9c,.53*fine,FLESH,3)
    g.loft(canal,ice,.89*(i%2?resolved:canals),GLASS,3)
    g.hair(x+dx*3,y+dy*3,x+dx*9-dy*.74,y+dy*9+dx*.74,x+dx*13-dy*1.8,y+dy*13+dx*1.8,
      .22*size,pearl,.77*fine,.35)
    g.ellipse(x+dx*9,y+dy*9,2.51*size,fullness,theta,0xd5ffef,.77*fine,VACUOLE)
    g.hair(x+dx*12,y+dy*12,x+dx*15+dy*2,y+dy*15-dx*2,x+dx*reach+dy*4,y+dy*reach-dx*4,.27*size,ice,.68*fine)
  }
  g.dot(x,y,6.9*k*size,0x204353,.85,PIGMENT)
  g.dot(x,y,7.2*k*size,pearl,1,VACUOLE)
}

// Locations, lengths and wave delays stay attached to the pellicle. Only
// the body deformation and the phase of each stroke change between draws.
const cilia=Array.from({length:230},(_,i)=>{
  const u=TAU*(i+.12*sin(i*13.58))/230,c=cos(u)
  return {c,ny:sin(u),delay:u*17+.36*sin(u*4),
    length:6.4+1.3*sin(7*u+1.5)+sin(11*u)+.53*sin(i*47)+3.4*smooth(.97,1,-c)}
})

export function paramecium(g: Mesh, a: Animal, p: Pose, t: number, alpha=1) {
  g.material(a.textureX,a.size)
  const seed=a.pattern??a.id, rear=rearPattern(a)
  const split=mix(a.previous.division,a.division,alpha)
  const growth=smooth(0,1,split),length=91+51*growth,size=1-.22*growth
  const swell=smooth(.03,.79,split), waist=smooth(.21,.94,split), duplication=smooth(.11,.68,split)
  const lobe=(x:number)=>33.5*sqrt(Math.max(0,1-x*x))*(1+.14*x+.037*sin(x*7.3))
  const wave=(x:number,id:number)=>(2.4*sin(x*3.5+t*3+id)+2*sin(x*2.2+1))*(1-smooth(.73,1,Math.abs(x)))
  const ripple=(x:number)=>waist===0?wave(x,seed):mix(wave(x,seed),.78*wave(2*x-(x<0?-1:1),x<0?rear:seed),waist)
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
  const outline:Knot[]=[],resolved=g.detail
  for(let i=0;i<=64;i+=resolved || split?1:4){
    const x=(i<32?-1:1)*(.5+.5*cos(TAU*i/64))
    if(i===32 && bridge>.25) {
      for(const f of [-1,-.58,0,.58,1])
        outline.push([f*bridge,ripple(0),width(0)*(1-.38*smooth(.795,.94,split)*(1-f*f))])
    } else outline.push([axial(x),ripple(x),width(x)])
  }
  const fine=smooth(.48,1.02,g.px)*resolved,inner=g.resolve(.24)
  const density=smooth(.17,.32,g.px)*resolved
  const coat=(side:number,strength:number)=>{
    if(!strength) return
    for(let i=0;i<cilia.length;i+=fine?1:density?2:inner?4:8){
      const {c,ny,delay,length}=cilia[i],sy=ny>0?1:-1
      const x=side?(c+side)*.5:c, x0=axial(x,side || Math.sign(x)), y0=ripple(x)+sy*width(x)
      if(!g.inView(x0,y0,16)) continue
      const phi=delay-p.phase*1.38,k=length*size
      const nx=.47*mix(x,c,waist), l=sqrt(nx*nx+ny*ny)||1
      const tx=ny/l, ty=-nx/l
      const swing=(3.2*sin(phi+.44*sin(phi))-2.8*sy)*size
      const brush=size*(4+1.14*sin(phi))
      const fade=side?smooth(.035,.17,1+c*side):mix(tips,1,smooth(.035,.17,1+c*newborn))
      const coverage=i%2?fine:i%4?density:(2-density)*(i%8?inner:2-inner)
      g.hair(x0,y0,x0+nx/l*brush+tx*sin(phi+1.6)*2*size,y0+ny/l*brush+ty*sin(phi+1.6)*2*size,
        x0+nx/l*k+tx*swing,y0+ny/l*k+ty*swing,.35*size,0xbaf7ed,.74*strength*fade*coverage,.18,5)
    }
  }
  const renewal=smooth(.41,.9,split)
  coat(0,1-renewal)
  coat(-1,renewal);coat(1,renewal)
  g.section(-17*size)
  g.loft(outline,0x9fdae5,.87,GLASS,3,true)
  // Rows of kinetosomes run diagonally over the curved pellicle.
  if(.43*fine>=.003) for(let row=0;row<13;row++){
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
    for(let i=0;i<(fine?416:101*resolved);i++){
      const h=rand()*TAU, radial=sqrt(rand()), q=h+flow*(1-.72*radial)
      const u=.961*radial*cos(q),x=pack(u), y=radial*sin(q)/sqrt(1-u*u)
      const r=(.31+rand()**3*2.47)*size
      g.ellipse(axial(x),ripple(x)+width(x)*y*.88,r,.77*r,rand()*3,
        [0xd7ffff,0x9cceef,0x5e928c,0xffdb87,0x88adb0][i%5],(.32+.51*rand())*opacity*(i<101?1:fine),i%7===0?VACUOLE:BEAD)
    }
    const food=random(id*173)
    for(let i=0;i<9*inner;i++){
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
    for(let i=0;i<47;i+=resolved?1:inner?3:6) {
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
