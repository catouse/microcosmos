import {Mesh, VACUOLE, GLASS, PIGMENT, FLESH, SHELL, CHLOROPLAST, BLOOM, type Knot} from './mesh.ts'
import {TAU, random, smooth, mix, clawTarget, footContacts, interpolate, mealAge, antennaStroke, daphniaGut, thoracicLimb, seta, TRANSIT,
  type Animal, type Pose} from './sim.ts'
import {pearl, gold, amber, ice, granules, alga, algaAngle} from './plankton.ts'

const {sin,cos} = Math
function antenna(g: Mesh, beat: number, front: boolean) {
  // Forward thrust peaks at sin(phase)=1 in the swimmer. Setae fan out
  // during that backward stroke and trail the branches on the return.
  const {phase,dy,a,x,y,elbowX,elbowY}=antennaStroke(beat,front)
  const fan=.69+.31*sin(phase)
  const k=front?1:.63
  g.loft([[x-14,y-3,4],[x,y,10],[x+33*cos(a),y+33*sin(a),6.8],[elbowX,elbowY,4]],0xbad8db,k,SHELL)
  g.hair(x,y,x+32*cos(a),y+32*sin(a),elbowX,elbowY,1.82,pearl,.81*k,.69)
  g.dot(elbowX,elbowY,6,0xecffe7,k,VACUOLE)
  for(const s of [-1,1]){
    let u=elbowX,v=elbowY
    for(let i=0;i<3;i++){
      const theta=a+s*.27*fan+dy*(.36-.22*cos(phase-.24*i))+.12*s*i*fan
      const length=34-i*3+s*2
      const ex=u+cos(theta)*length,ey=v+sin(theta)*length
      g.loft([[u,v,3.45-i*.57],[(u+ex)*.5,(v+ey)*.5,3-i*.56],[ex,ey,2-i*.37]],0xc8e6db,k,SHELL,2)
      g.hair(u,v,(u+ex)*.5,(v+ey)*.5,ex,ey,.98,0xfff8cf,k,.65)
      g.dot(ex,ey,3.4-i*.4,pearl,.82*k,VACUOLE)
      const n=i===2?4:1
      for(let j=0;j<n;j++){
        const theta2=theta+s*(.18+.15*j+(i<2?.66:0))*fan-dy*.21*sin(phase-.72)
        const l=69+9*sin(j*4.8+i)+12*i
        const qx=ex+cos(theta2)*l, qy=ey+sin(theta2)*l
        const bend=theta2+dy*(.23*sin(phase-.44)+.08*cos(j*2.33))
        const bx=ex+cos(bend)*l*.65, by=ey+sin(bend)*l*.65
        g.hair(ex,ey,bx,by,qx,qy,.98,pearl,.83*k,.07,9)
        if(g.px>.6 && g.inView(ex,ey,l+12)) for(let h=1;h<=12;h++){
          const f=h/14,u=1-f
          const px=ex*u*u+2*bx*f*u+qx*f*f,py=ey*u*u+2*by*f*u+qy*f*f
          const nx=cos(theta2+(h%2?1:-1)*.43),ny=sin(theta2+(h%2?1:-1)*.43)
          g.hair(px,py,px+nx*7,py+ny*7,px+nx*11,py+ny*11,.38,0xc1e2d7,.63*k,.11,2)
        }
      }
      u=ex;v=ey
    }
  }
}

function filterComb(g:Mesh,i:number,t:number,load:number) {
  const limb=thoracicLimb(i,t)
  const {x,y,phase,dx,tipX,tipY}=limb
  const fine=smooth(1.45,4.7,g.px)
  const hinge=x-7+.38*dx
  g.section(i===2?0:-4-2*Math.abs(i-2))
  g.loft([[x+2,y+3,3],[x-5,y-13,9],[hinge,y-26,11],[x-8+dx,y-41,8],
    [tipX-9,tipY+9,8],[tipX,tipY,1]],0xeec382,.87,SHELL)
  for(let k=0;k<4;k++){
    const u=k*2.9-4
    g.hair(x+u,y,hinge+u-5,y-27,tipX-9+u,tipY+7,.81,gold,.42,.21,8)
  }
  g.ellipse(hinge,y-25,6.7,10.5,.21+.06*sin(phase),amber,.72,VACUOLE)
  g.hair(tipX-15,tipY+16,tipX-4,tipY+5,tipX,tipY,1.28,pearl,.83,.28)
  const resolved=g.detail,inner=g.resolve(.22)
  for(let j=0;j<18;j+=resolved?1:inner?3:6){
    const {x:u,y:v,bx,by,ex,ey}=seta(limb,j,load)
    const sheen=(.71+.09*cos(j*1.6+phase)+.045*load)*(j%3?resolved:j%6?inner:2-inner)
    g.hair(u,v,bx,by,ex,ey,.48+.077*sin(4*j),j%3?0xffefcd:pearl,sheen,.09,8)
    if(!fine || !g.inView(u,v,4+Math.max(Math.abs(bx-u)+Math.abs(by-v),Math.abs(ex-u)+Math.abs(ey-v)))) continue
    g.dot(u,v,.72,0xfde69d,.86*fine,VACUOLE)
    // Slender setules bridge the spaces between adjacent filter hairs.
    for(let k=1;k<9;k++){
      const f=(k+.27*sin(3*j+k))/10,b=1-f
      const sx=b*b*u+2*b*f*bx+f*f*ex, sy=b*b*v+2*b*f*by+f*f*ey
      const drag=.55*sin(phase-.85*f+j*.27)+.21*load*f
      g.hair(sx,sy,sx-1.2,sy-.64+drag*.5,sx-2.87,sy-.21+drag,.124,0xffebba,.68*fine,.18,2)
    }
  }
}

// Only the two near edges of the flexing brush pass in front of the alga.
// Use the same quadratic curves as the submerged comb, including its taper.
export function filterRim(g:Mesh,t:number,load:number) {
  const strength=smooth(.05,2.7,load)*smooth(1,3.4,g.px)
  if(!strength) return
  const limb=thoracicLimb(2,t)
  g.section(1)
  for(const j of [6,11]) {
    const {x,y,bx,by,ex,ey}=seta(limb,j,load)
    const r=.48+.077*sin(4*j)
    g.hair(x+.24,y-.23,bx+.24,by-.23,ex+.24,ey-.23,r*1.32,0x4b6428,.34*strength,.09,8)
    g.hair(x,y,bx,by,ex,ey,r,pearl,.67*strength,.09,8)
  }
}

function filteredFood(g:Mesh,a:Animal,p:Pose,t:number,u:number,alpha:number) {
  const c=a.prey
  if(!c || !u) return
  const at=interpolate(c.previous,c,alpha)
  const dx=(at.x-p.x)/a.size,dy=(at.y-p.y)/a.size
  const x=dx*cos(p.a)+dy*sin(p.a),y=dy*cos(p.a)-dx*sin(p.a)
  const r=c.size/a.size, squash=smooth(.06,.35,u)*(1-smooth(.79,1.45,u))
  const disperse=smooth(1.72,TRANSIT,u), fade=1-smooth(2.61,TRANSIT,u)
  const turn=algaAngle(c.id,t)-p.a+.49*sin(3*u)
  g.section()
  g.inset(x,y,turn,1/a.size,smooth(0,.17,u)*(1-smooth(1.72,2.62,u)),()=>{
    alga(g,c.size,c.id,true,true,.29*squash)
  })
  if(!disperse) return
  const rand=random(c.id)
  g.ellipse(x,y,2.5*r,2*r,0,0xa6f627,.37*fade,BLOOM)
  for(let i=0;i<29;i++){
    const phi=rand()*TAU+u*(rand()-.5)*1.8, f=r*Math.sqrt(rand())
    const sx=x+cos(phi)*f*(.77+1.23*disperse), sy=y+sin(phi)*f*(.63+.51*disperse)
    const radius=r*(.12+.14*rand())*(1-.42*disperse)
    g.ellipse(sx,sy,radius*1.23,radius,phi,i%3?0xbdf516:0x8ad935,.97*fade*smooth(0,.46,disperse),CHLOROPLAST)
  }
}

export function daphnia(g: Mesh, a: Animal, p: Pose, t: number, alpha=1) {
  const rand=random(a.id+560)
  const resolved=g.detail,inner=g.resolve(.22)
  const u=mealAge(a,alpha)
  const shell: Knot[]=[[-187,45,2],[-164,27,32],[-143,8,60],[-117,0,84],[-83,0,105],[-36,1,121],
    [11,5,124],[55,8,118],[87,14,102],[111,19,82],[122,28,49],[117,46,3]]
  // A keeled posterior carapace with a denticulate tail spine.
  g.loft([[-294,91,.19],[-236,65,3],[-185,43,7],[-149,19,13],[-108,-7,21]],0xd3e8dd,.93,SHELL)
  for(let i=0;i<24*inner;i++){
    const x=-276+i*4.75,y=78-i*2.25
    g.hair(x,y,x-2,y+2,x-7,y+7,.77,pearl,.7)
  }
  g.section(-55)
  antenna(g,p.phase,false)
  g.loft(shell,0x9fc8d6,.72,GLASS)
  g.loft([[-162,28,2],[-124,54,11],[-63,75,15],[22,90,13],[77,83,14],[123,53,6],[160,35,1]],0xc4d4ad,.79,GLASS)
  g.section(-11)
  // Brood chamber behind the beating heart.
  for(let i=0;i<6;i++){
    const x= -111+(i%3)*43+21*Math.floor(i/3), y= i<3 ? 36+7*(i%3): 67+9*(i%3)
    const r=19+sin(i*2.9)*3
    g.ellipse(x,y,r*1.12,r,.39,0xf8d795,.53)
    g.ellipse(x,y,r*1.15,r*1.04,.39,0xe1f7de,.92,VACUOLE)
    granules(g,i+3,x,y,r*.9,r*.88,64,3.9,[0xa68250,0xd9b666,0xf8df80,0x8a6445],.84)
    g.dot(x+2,y-2,r*.41,0x997255,.74,VACUOLE)
  }
  g.section(6)
  const head:Knot[]=[[67,57,1],[91,45,34],[118,24,63],[152,15,79],[181,17,67],[207,23,45],[222,23,25],[228,19,1]]
  g.loft(head,0xc8dcbd,.84,SHELL,7)
  g.section()
  const gut: Knot[]=[[-114,-43,2],[-103,-44,9],[-84,-7,11],[-42,14,12]]
  for(const age of [2.8,2.17,1.75,1.38,1.04,.73,.41,0]) {
    const q=daphniaGut(age), wave=u>0?Math.exp(-((age-u)**2)*16):0
    const r=7.1+6.6*smooth(.66,1.84,age)+2.1*wave
    gut.push([q.x,q.y,r+.42*cos(age*8-t*5.2)])
  }
  g.loft(gut,0x57632b,.95,FLESH,7)
  for(let i=1;i<gut.length-1;i++){
    const [x,y,r]=gut[i]
    granules(g,i,x,y,r*.97,r*.62,19,2.71,[0x375a27,0x62602b,0xb7a549])
  }
  const fine=smooth(.85,3.1,g.px)
  if(fine) for(let i=0;i<37;i++){
    const age=.07+i*.067, b=daphniaGut(age), next=daphniaGut(age+.01)
    const phi=Math.atan2(next.y-b.y,next.x-b.x)
    const r=7.4+5.7*smooth(.66,1.84,age)+.54*sin(i*1.48-t*7)
    g.ellipse(b.x,b.y,r*.31,r,phi,i%3?0xffebb3:0x879444,.47*fine,VACUOLE)
  }
  g.loft(gut,0xf4ebc4,.94,GLASS,7)
  const systole=t*15.6, beat=Math.max(0,sin(systole))**2
  const pulse=beat*3.7
  g.ellipse(51,89,27-5*beat,15-pulse,-.19,0xe77b47,.73)
  for(let i=0;i<6;i++) {
    const x=35+i*6.1, y=89-(x-51)*.19
    const dy=9.6+3*sin(i*.61)-pulse
    g.hair(x,y-dy,x+7,y,x+3,y+dy,1.04,0xffe2a2,.61,.49,7)
  }
  g.ellipse(51,89,28-5*beat,16-pulse,-.19,pearl,.96,VACUOLE)
  for(let i=0;i<4;i++)
    g.hair(53,93+i*2-pulse,82,99-i*2,116,63+i*3,1.21,gold,.56,.48)
  // Corpuscles accelerate through the chamber as it contracts.
  for(let i=0;i<25*inner;i++) {
    const f=(t*.35-.014*sin(systole*2)+i*.618)%1
    const x=4+f*119
    const y=88+6*sin(i*5.7)*(1-.37*beat)+4*sin(f*4.55)-22*f**3
    const opacity=.9*smooth(0,.18,f)*(1-smooth(.83,1,f))
    g.ellipse(x,y,1.6+.49*cos(i*2),1.23,-f*.7, i%3===0?pearl:0xf0a36a,opacity)
  }
  g.section(-5)
  g.loft([[-58,-65,1],[-17,-61,5],[33,-61,6.1],[74,-58,7],[108,-51,5.6]],0xcdad67,.77,SHELL,8)
  const flex=a.comb!,load=mix(flex.previous,flex.bend,alpha)
  for(let i=4;i>=0;i--) filterComb(g,i,t,i===2?load:0)
  g.section()
  // Anteriorly directed combs move retained particles along the ventral groove.
  if(fine) for(let j=0;j<54;j++){
    const x=-5+j*2.05, y=-68+13*(x/108)**2, beat=sin(11.2*t-j*.57)
    g.hair(x,y,x+1,y+3.4,x+3.1+2.1*beat,y+5.25+.94*beat,.35,gold,.72*fine,.14)
    g.ellipse(x,y,.93,.84,0,pearl,.6*fine,VACUOLE)
  }
  const gape=smooth(3.98,4.57,mix(a.previous.filtering,a.filtering,alpha))*(1-smooth(.13,.42,u))
  for(const side of [-1,1]){
    const lip=side*(4.6+3.4*gape+1.1*cos(11.2*t))
    g.loft([[94+side*8,-25,2],[104+side*6,-36,5],[108+lip,-49,4],[105+lip,-57,1]],gold,.93,SHELL)
  }
  filteredFood(g,a,p,t,u,alpha)
  g.loft([[-119,-17,2],[-93,-32,13],[-72,-47,9],[-87,-72,4],[-111,-84,1]],0xefd7b6,.87,SHELL)
  g.section(37)
  g.loft(shell,0xb2d4da,.87,GLASS,7)
  for(let i=0;i<17;i+=inner?1:4) {
    const y=i/16
    g.hair(-171,37,14,161-297*y,102,77-137*y,.73,0xb9e2eb,.33*(i%4?inner:1),.54,18)
  }
  const grains=Math.ceil(495*Math.min(1,g.px/.5)*resolved)
  for(let i=0;i<grains;i++){
    const b=rand()*TAU, r=Math.sqrt(rand())
    g.dot(-12+cos(b)*r*132,7+sin(b)*r*109,.5+rand()*1.54, i%3 ? pearl : gold,.22+.32*rand())
  }
  g.section(6)
  granules(g,81,136,38,44,38,123,4.4,[gold,ice,amber,0x98acaf],.53)
  g.loft([[165,-30,11],[154,-48,15],[128,-61,10],[107,-59,2]],gold,.78,SHELL)
  g.hair(121,-54,108,-63,78,-66,1.6,pearl,.97)
  const look=.13*sin(t*2.83)+.08*cos(p.phase*1.07)
  const eyeX=184+1.65*sin(t*2.1), eyeY=32+look*11
  for(let j=0;j<9;j++) {
    const b=1.9+j*.29
    g.hair(123+j,26-j*.9,143,30+sin(b)*16,eyeX+cos(b)*23,eyeY+sin(b)*23,1.14,0xefcb88,.61,.51,9)
  }
  g.ellipse(182,31,32,30,.5,0xebd8aa,.96,VACUOLE)
  g.dot(eyeX,eyeY,23,0x32150e,1,PIGMENT)
  for(let j=0;j<37*resolved;j++){
    const b=j*2.39996+look,r=Math.sqrt(j/37)*19
    const x=eyeX+cos(b)*r,y=eyeY+sin(b)*r
    g.ellipse(x,y,4.15,4.54,b,j%4===0?0x592619:0x17181d,.99)
    g.ellipse(x,y,4.28,4.69,b,0xc79968,.65,VACUOLE)
    g.dot(x-.88,y+1.07,1.46,j%3?0x95816d:0xb4a694,.58)
  }
  g.dot(eyeX,eyeY,24,0xf69a61,.84,VACUOLE)
  g.ellipse(eyeX-8,eyeY+10,4.85,3.1,.72,0xfffaf2,.88)
  g.dot(eyeX-13,eyeY+4,1.32,pearl,.97)
  g.dot(149,5,6,0x662312,.93,PIGMENT)
  g.hair(111,8,163,-2,170,-52,2.2,pearl,.79,.52,11)
  g.section(24)
  antenna(g,p.phase,true)
}

function leg(g: Mesh, i: number, near: boolean, a: Animal, p: Pose, t: number, feet:ReturnType<typeof footContacts>) {
  const k=1-.18*p.contraction, side=i===0?-1:1
  const x=([-116,-52,11,83][i]+(near?0:-15))*k
  const y=near?-28:-20
  const claw=clawTarget(a,p,i,near,t,feet)
  const flex=claw.lift/19, brace=p.contraction
  const load=.17*(1-smooth(0,2.6,claw.lift))+.77*claw.load
  const toe=claw.x-side*(8.4-2.3*flex-1.6*load), bottom=claw.y+10.8-3.4*load
  const knee=x*.59+toe*.41+side*(7+flex*6+3*brace)
  const mid=y+(bottom-y)*.44
  const fill=near ? 0xe4c093 : 0xa6a687
  const low: Knot[]=[[x,y+16,6],[x,y,24+brace*2],[knee,mid,22+flex*2],[toe-3*side,bottom+12,16+brace*3],
    [toe-side,bottom+4,12+1.6*load],[toe,bottom,8+1.3*load],[toe+.5*side,bottom-2,.8]]
  g.loft(low,fill,near?.41:.33,FLESH,5)
  const resolved=g.detail
  if(resolved) for(const s of [-1,1]) {
    g.loft([[x+9*s,y+4,1],[knee+8*s,mid+5,4+brace*2+flex],[toe+4*s,bottom+6,2],[toe+2*s,bottom,1]],
      s===1?0xffda9b:0xc48a4c,.65*resolved,FLESH)
    g.hair(x+10*s,y+3,knee+s*11,mid-2,toe+s*4,bottom,.95,pearl,.65*resolved,.48,9)
  }
  granules(g,i+38,knee,mid,16,16,54,2.7,[gold,amber,0x90663d])
  const fine=near?smooth(1,3.6,g.px):0
  if(fine){
    for(let j=-4;j<=4;j++){
      const h=j*3.55, u=toe+2.33*j
      g.hair(knee+h,mid+9,knee+h+side*(5*flex-3),mid-12,u,bottom+3,
        .56,j%2?0x72482d:0xfdebc3,(.45+.21*cos(j*2.1))*fine,.19,9)
      g.ellipse(u,bottom+3.1+1.4*cos(j*1.71),1.4,2.8-.72*load,-side*.3,0xe6c499,.75*fine,VACUOLE)
    }
    granules(g,117*i+55,toe,bottom+7,10,7,49,1.55,[0xc88343,0xffcf7d,pearl],.7*fine)
  }
  g.loft(low,fill,near?.81:.61,SHELL,5)
  // Folds bunch at the ankle as the pad compresses; the rigid hooks pivot
  // at their sockets instead of stretching with the soft cuticle.
  if(resolved) for(let j=0;j<4;j++) {
    const h=bottom+5.8+j*(3.8-.64*flex-.82*load)+.42*sin(i+j*2)
    const bend=1.2*sin(i+j)+1.8*flex+2.25*load
    const cx=toe-side*(1+j*.65)+(knee-toe)*j*.07
    const reach=side*(10.6+.96*j+load)
    const tip=h+.65+1.65*side*sin(j*.81+i+flex)
    g.hair(cx-reach,h+2,cx,h-5.5+bend,cx+reach,tip,.78,0x68442b,.58*resolved,.32,11)
    g.hair(cx-reach,h+2.9,cx,h-4.6+bend,cx+reach,tip+.88,.52,0xffe7bf,.58*resolved,.29,11)
  }
  // Each double claw has a shorter secondary branch. Its contact face
  // rolls into the filament tangent and the soft foot flattens under load.
  const slope=claw.slope*(1-flex), span=5.8+1.15*flex-.77*load
  const hooks=g.resolve(.2)
  if(near && load) {
    g.ellipse(claw.x,claw.y-1,14,3.19,slope,0x17280d,.7*load,BLOOM)
  }
  for(const j of [-1,1]){
    const q=toe+j*span, tx=claw.x+j*span*cos(slope), ty=claw.y+j*span*sin(slope)+.81-.33*load
    const s=side*(1+.11*j), reach=6.8+2.8*flex-2.15*load
    const curve:Knot[]=[[q-1.6*s,bottom+4.6,1.5],[q,bottom+1,3.2],[q+3.1*s,ty+3.1,2.1],
      [tx,ty,1.39],[tx+3.67*s,ty+1.7,.96],[tx+reach*s,ty+5.9+2.5*load,.06]]
    if(near && load) {
      g.ellipse(tx,ty-1.21,4.3+load,.98,slope,0x223616,.72*load,PIGMENT)
      g.hair(tx-3,ty-1.22-3*slope,tx,ty-2.3,tx+3,ty-1.22+3*slope,.27,0xe2ffa4,.72*load,.17)
    }
    if(hooks) g.loft(curve,0xb0793b,.99*hooks,FLESH,6)
    g.loft(curve,0xfff6dd,.96,SHELL,6)
    if(!resolved) continue
    g.hair(q-1.8*s,bottom+3.8,q+2.55*s,ty-.02,tx+1.9*s,ty+.54,.52,pearl,.76,.24,8)
    g.loft([[q+.8*s,bottom-1,1.49],[tx-1.4*s,ty+4,1.08],[tx+1.4*s,ty+4.67,.63],
      [tx+(2.8+flex)*s,ty+8.7,.046]],0xf2deb2,.97*resolved,FLESH,5)
    g.ellipse(q,bottom+1,3.32,1.72,-.41*s,pearl,.86*resolved,VACUOLE)
  }
}

export function tardigrade(g: Mesh, a: Animal, p: Pose, t: number) {
  const feet=footContacts(a,p)
  const k=1-.18*p.contraction, rise=1+.09*p.contraction, wave=.9*sin(p.phase)
  g.section(-39)
  for(let i=0;i<4;i++) leg(g,i,false,a,p,t,feet)
  const body: Knot[]=[[-154,0,.2],[-146,-3,32],[-129,0,49],[-105,4,56],[-88,4,51],[-72,6,61],[-49,8,66],[-29,6,60],
    [-16,4,65],[8,4,68],[33,3,61],[46,2,64],[67,1,63],[89,2,54],[101,1,48],[118,2,51],[136,0,47],[153,-4,32],[162,-7,11],[163,-8,1]]
  for (const q of body) {
    q[1] += sin(q[0]*.038-p.phase)*2.17
    q[0]*=k; q[2]*=rise*(1+.024*cos(q[0]*.062-p.phase*1.2))
  }
  g.loft(body,0xcdac78,.84,SHELL,6)
  for (let i=0;i<8;i++) {
    const x=(-115+30*i)*k
    g.hair(x-17,36,x+6,17,x+14,-33,1.97,0xfdf2bf,.58,.55,12)
    g.hair(x+23,44,x-14,2,x-16,-38,1.57,0x936e46,.57,.49,10)
  }
  g.section()
  const gut: Knot[]=[[-131*k,-8,2],[-109*k,1,13],[-82*k,5,23],[-51*k,6,31],[-12*k,1,26],
    [9*k,-1,31],[37*k,3,25],[57*k,4,15],[84*k,1,7],[104*k,-1,3]]
  g.loft(gut,0xa77937,.94,FLESH,5)
  granules(g,a.id+55,-19*k,2,82*k,24,195,5,[0x826133,0xcea550,0xabb141,0xa4723e,0xe7bb60],.93)
  for(let i=0;i<12;i++){
    const u=(-90+i*13+3*sin(t*.34+i))*k
    g.ellipse(u,5+8*sin(i*2.7),7.8,6.4,.31*i,0x8f963e,.79,CHLOROPLAST)
  }
  g.loft(gut,0xffdfa1,.68,GLASS,5)
  const rand = random(a.id*33),resolved=g.detail
  if(resolved) for(let i=0;i<119;i++){
    const x=((rand()-.5)*229+2*sin(.73*p.phase+i))*k,y=(rand()-.5)*95+1.88*cos(p.phase-i)
    const r=rand()*4.92+2.41
    g.ellipse(x,y,r*1.31,r,rand()*5,i%3?0xd7b18a:pearl,.49*resolved,VACUOLE)
    g.dot(x-1,y+.4,r*.51,i%4?0xb98755:0xd49c67,.64*resolved)
  }
  // Sclerified buccal tube, pharyngeal bulb, paired stylets, pigment cups and lips.
  const pump=Math.max(0,cos(t*5.4+.68*sin(t*2.5)))**2*(1-p.contraction)
  g.ellipse(102*k,-6,(24+1.6*pump)*k,21-2.8*pump,.15,0xd59258,.82)
  g.ellipse(102*k,-6,(24+1.6*pump)*k,21-2.8*pump,.15,0xf6ffd4,.92,VACUOLE)
  for(let s=-1;s<=1;s+=2) {
    for(let i=0;i<4;i++) g.hair(88*k,-5+s*(i*3),110*k,-6+s*(11-pump*4),125*k,-8+s*(i+2),1.42,0xffe5b0,.83,.47)
    for(let j=0;j<3;j++) g.ellipse((94+8.4*j)*k,-6+s*(4.7-pump),3.64*k,1.65,-.14,0xf7e59c,.87)
    g.loft([[117*k,-7+s*2,3],[139*k,-8+s*3,2.36],[168*k,-9+s*4,.86]],pearl,.97,SHELL)
    g.hair(115*k,-5+s*13,144*k,-2+s*7,(160+6*pump)*k,-9+s*6,1.52,0xf6d1a4,.91,.47)
    g.ellipse((128+s*5)*k,15+s*6,5.7,3.78,.53*s,0x301c14,.91,PIGMENT)
    g.ellipse((127+s*5)*k,16+s*6,1.6,.9,.42,pearl,.93)
  }
  g.ellipse(164*k,-9,7.3*k,13+wave,.06,0xf6d7ab,.94,VACUOLE)
  g.ellipse(166*k,-8,(3.2+1.6*pump)*k,8+wave+2*pump,.06,0x6b4031,.78,PIGMENT)
  g.section(28)
  g.loft(body,0xedcf9e,.92,SHELL,7)
  for(let i=0;i<4;i++) {
    const q=body[[4,7,10,14][i]],x=q[0],r=q[2]
    for(let j=-2;j<=2;j++) {
      const d=j*(3.25-p.contraction*.79)
      const bend=14+4*cos(i*3+j*.42)-7*sin(p.phase+i)
      g.hair(x+d,r+q[1]-Math.abs(j),x+bend+d*1.23,9,x-4+d*.65,7-r,
        j===0?3.91:1.4,j%2===0?0x694328:0xffdeb0,j===0?.59:.47,.25,18)
    }
  }
  const detail=smooth(.5,.91,g.px)*resolved
  const grains=detail?937:Math.ceil(246*Math.min(1,g.px/.4)*resolved)
  for(let i=0;i<grains;i++){
    const v=1+rand()*(body.length-3), idx=Math.floor(v)
    const q=body[idx],b=body[idx+1],f=v-idx
    const x=q[0]+f*(b[0]-q[0]), r=q[2]+f*(b[2]-q[2])
    const y=q[1]+(.5-rand())*r*1.85
    const s=rand()*1.4+.37
    g.ellipse(x,y,s*(1+.28*sin(v)),s*.73,v,i%3?0xffe7b7:0x765134,(.28+.4*rand())*(i<246?resolved:detail))
  }
  g.section(6)
  for(let i=0;i<4;i++) leg(g,i,true,a,p,t,feet)
}
