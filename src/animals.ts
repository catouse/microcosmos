import {Mesh, VACUOLE, GLASS, PIGMENT, FLESH, SHELL, CHLOROPLAST, type Knot} from './mesh.ts'
import {TAU, random, clawTarget, type Animal, type Pose} from './sim.ts'
import {pearl, gold, amber, ice, granules} from './plankton.ts'

const {sin,cos} = Math
function antenna(g: Mesh, phase: number, front: boolean) {
  const dy=front?1:-1, a = (front ? 1.02 : -.8) + dy*(.59*cos(phase)+.08*sin(phase*2))
  const x=121, y=dy*18+19
  const elbowX=x+57*cos(a), elbowY=y+57*sin(a)
  const k=front?1:.63
  g.loft([[x-14,y-3,4],[x,y,10],[x+33*cos(a),y+33*sin(a),6.8],[elbowX,elbowY,4]],0xbad8db,k,SHELL)
  g.hair(x,y,x+32*cos(a),y+32*sin(a),elbowX,elbowY,1.82,pearl,.81*k,.69)
  g.dot(elbowX,elbowY,6,0xecffe7,k,VACUOLE)
  for(const s of [-1,1]){
    let u=elbowX,v=elbowY
    for(let i=0;i<3;i++){
      const theta=a+s*.26+dy*(.29+.38*sin(phase-.24*i))+.12*s*i
      const length=34-i*3+s*2
      const ex=u+cos(theta)*length,ey=v+sin(theta)*length
      g.loft([[u,v,3.45-i*.57],[(u+ex)*.5,(v+ey)*.5,3-i*.56],[ex,ey,2-i*.37]],0xc8e6db,k,SHELL,2)
      g.hair(u,v,(u+ex)*.5,(v+ey)*.5,ex,ey,.98,0xfff8cf,k,.65)
      g.dot(ex,ey,3.4-i*.4,pearl,.82*k,VACUOLE)
      const n=i===2?4:1
      for(let j=0;j<n;j++){
        const theta2=theta+s*(.18+.13*j+(i<2?.66:0))
        const l=69+9*sin(j*4.8+i)+12*i
        const qx=ex+cos(theta2)*l, qy=ey+sin(theta2)*l
        const bx=ex+cos(theta2+dy*.23)*l*.65, by=ey+sin(theta2+dy*.23)*l*.65
        g.hair(ex,ey,bx,by,qx,qy,.98,pearl,.83*k,.07,9)
        if(g.px>.6) for(let h=1;h<=12;h++){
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

export function daphnia(g: Mesh, a: Animal, p: Pose, t: number) {
  const rand=random(a.id+560)
  const shell: Knot[]=[[-187,45,2],[-164,27,32],[-143,8,60],[-117,0,84],[-83,0,105],[-36,1,121],
    [11,5,124],[55,8,118],[87,14,102],[111,19,82],[122,28,49],[117,46,3]]
  // A keeled posterior carapace with a denticulate tail spine.
  g.loft([[-294,91,.19],[-236,65,3],[-185,43,7],[-149,19,13],[-108,-7,21]],0xd3e8dd,.93,SHELL)
  for(let i=0;i<24;i++){
    const x=-276+i*4.75,y=78-i*2.25
    g.hair(x,y,x-2,y+2,x-7,y+7,.77,pearl,.7)
  }
  g.section(-55)
  antenna(g,p.phase+.38,false)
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
  g.section()
  const gut: Knot[]=[[-114,-43,2],[-103,-44,9],[-84,-7,11],[-42,14,12],[6,27,13],[43,25,16],[81,8,12],[98,-19,9],[113,-44,4]]
  g.loft(gut,0x879840,.97,FLESH,7)
  g.loft(gut,0xf4ebc4,.94,GLASS,7)
  for(let i=1;i<gut.length-1;i++){
    const [x,y,r]=gut[i]
    granules(g,i,x,y,r*.97,r*.62,19,3.8,[0x375a27,0x62602b,0xb7a549])
  }
  const beat=Math.max(0,sin(t*15.6))**2
  g.ellipse(51,89,27-5*beat,15-4*beat,-.19,0xf6a367,.70)
  g.ellipse(51,89,28-5*beat,16-4*beat,-.19,pearl,.96,VACUOLE)
  for(let i=0;i<4;i++)
    g.hair(53,94+i*2,82,99-i*2,116,63+i*3,1.42,gold,.59,.48)
  for(let i=0;i<5;i++) {
    const x=68-i*26, y=3-i*5
    const theta=t*12-i*.99, dx=sin(theta)*14
    g.loft([[x,y,5],[x-9,y-22,12],[x-10+dx,y-42,9],[x+dx+4,y-56,3]],0xf4d999,.86,SHELL)
    for(let j=0;j<18;j++){
      const u=x+dx+4-j*.84,v=y-56+j*.95
      g.hair(u,v,u-19+8*cos(theta),v-21,u-29+dx*1.4-j*.7,v-30+11*sin(j*.11),.72,0xffefcd,.74,.09,5)
    }
    g.ellipse(x-6+dx*.6,y-33,7.1,15.4,.4,amber,.6,VACUOLE)
  }
  g.loft([[-119,-17,2],[-93,-32,13],[-72,-47,9],[-87,-72,4],[-111,-84,1]],0xefd7b6,.87,SHELL)
  g.section(37)
  g.loft(shell,0xb2d4da,.87,GLASS,7)
  for(let i=0;i<17;i++) {
    const y=i/16
    g.hair(-171,37,14,161-297*y,102,77-137*y,.73,0xb9e2eb,.33,.54,18)
  }
  for(let i=0;i<495;i++){
    const b=rand()*TAU, r=Math.sqrt(rand())
    g.dot(-12+cos(b)*r*132,7+sin(b)*r*109,.5+rand()*1.54, i%3 ? pearl : gold,.22+.32*rand())
  }
  g.section(6)
  const head:Knot[]=[[67,57,1],[91,45,34],[118,24,63],[152,15,79],[181,17,67],[207,23,45],[222,23,25],[228,19,1]]
  g.loft(head,0xc8dcbd,.84,SHELL,7)
  granules(g,81,136,38,44,38,123,4.4,[gold,ice,amber,0x98acaf],.53)
  g.loft([[165,-30,11],[154,-48,15],[128,-61,10],[107,-59,2]],gold,.78,SHELL)
  g.hair(121,-54,108,-63,78,-66,1.6,pearl,.97)
  g.ellipse(182,31,32,30,.5,0xebd8aa,.96,VACUOLE)
  g.dot(184,32,23,0x39180f,1,PIGMENT)
  for(let j=0;j<37;j++){
    const b=j*2.39996,r=Math.sqrt(j/37)*19
    g.dot(184+cos(b)*r,32+sin(b)*r,4.63,j%4===0?0x64291c:0x1f161a,.98)
  }
  g.dot(184,32,24,0xf69a61,.72,VACUOLE)
  g.dot(177,41,4.9,0xfffaf2,.92)
  g.dot(149,5,6,0x662312,.93,PIGMENT)
  g.hair(111,8,163,-2,170,-52,2.2,pearl,.79,.52,11)
  g.section(24)
  antenna(g,p.phase,true)
}

function leg(g: Mesh, i: number, near: boolean, a: Animal, p: Pose, t: number) {
  const k=1-.18*p.contraction, side=i===0?-1:1
  const x=([-116,-52,11,83][i]+(near?0:-15))*k
  const y=near?-28:-20
  const claw=clawTarget(a,p,i,near,t)
  const toe=claw.x-side*8, bottom=claw.y+9
  const knee=x*.59+toe*.41+(i===0?-11:8)+claw.lift*.14
  const mid=y+(bottom-y)*.44
  const fill=near ? 0xe4c093 : 0xa6a687
  const low: Knot[]=[[x,y+17,12],[x,y,24],[knee,mid,22],[toe-3*side,bottom+10,15],[toe,bottom,9],[toe+3*side,bottom-2,1]]
  g.loft(low,fill,near?.82:.6,SHELL,5)
  g.hair(x-8,y+2,knee-5,mid-3,toe-6,bottom,2.6,0xf4bc7a,.68,.47,9)
  g.hair(x+13,y-1,knee+11,mid+1,toe+4,bottom,1.29,pearl,.62,.61,9)
  granules(g,i+38,knee,mid,14,16,31,2.4,[gold,amber,0x90663d])
  for(let j=0;j<3;j++) {
    g.hair(toe-15*side,bottom+8+j*4,toe,bottom+2+j*3,toe+13*side,bottom+8+j*3,1.04,0xffe7bf,.79,.54,8)
    const q=toe+(j-1)*6
    g.loft([[q,bottom+4,2.75],[q+side*4,bottom-6,2.17],[q+side*9,bottom-9,1.25],[q+side*13,bottom-5,.05]],0xf4e4b8,.96,FLESH)
    g.hair(q+side*4,bottom-5,q+side*11,bottom-6,q+side*9,bottom-1,1.21,pearl,.92)
  }
}

export function tardigrade(g: Mesh, a: Animal, p: Pose, t: number) {
  const k=1-.18*p.contraction, rise=1+.09*p.contraction, wave=.9*sin(p.phase)
  g.section(-39)
  for(let i=0;i<4;i++) leg(g,i,false,a,p,t)
  const body: Knot[]=[[-154,0,.2],[-146,-3,32],[-129,0,49],[-105,4,56],[-88,4,51],[-72,6,61],[-49,8,66],[-29,6,60],
    [-16,4,65],[8,4,68],[33,3,61],[46,2,64],[67,1,63],[89,2,54],[101,1,48],[118,2,51],[136,0,47],[153,-4,32],[162,-7,11],[163,-8,1]]
  for (const q of body) {
    q[1] += sin(q[0]*.038-p.phase)*2.17
    q[0]*=k; q[2]*=rise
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
  const rand = random(a.id*33)
  for(let i=0;i<119;i++){
    const x=(rand()-.5)*229*k,y=(rand()-.5)*95
    const r=rand()*4.92+2.41
    g.ellipse(x,y,r*1.31,r,rand()*5,i%3?0xd7b18a:pearl,.49,VACUOLE)
    g.dot(x-1,y+.4,r*.51,i%4?0xb98755:0xd49c67,.64)
  }
  // Sclerified buccal tube, pharyngeal bulb, paired stylets, pigment cups and lips.
  g.ellipse(102*k,-6,24*k,21,.15,0xe2ae7d,.74)
  g.ellipse(102*k,-6,24*k,21,.15,0xf6ffd4,.92,VACUOLE)
  for(let s=-1;s<=1;s+=2) {
    for(let i=0;i<4;i++) g.hair(88*k,-5+s*(i*3),110*k,-6+s*11,125*k,-8+s*(i+2),1.42,0xffe5b0,.83,.47)
    g.loft([[117*k,-7+s*2,3],[139*k,-8+s*3,2.36],[168*k,-9+s*4,.86]],pearl,.97,SHELL)
    g.hair(115*k,-5+s*13,144*k,-2+s*7,160*k,-9+s*6,1.52,0xf6d1a4,.91,.47)
    g.ellipse((128+s*5)*k,15+s*6,5.7,3.78,.53*s,0x301c14,.91,PIGMENT)
    g.ellipse((127+s*5)*k,16+s*6,1.6,.9,.42,pearl,.93)
  }
  g.ellipse(164*k,-9,7.3*k,13+wave,.06,0xf6d7ab,.94,VACUOLE)
  g.ellipse(166*k,-8,3.9*k,9+wave,.06,0x6b4031,.78,PIGMENT)
  g.section(28)
  g.loft(body,0xedcf9e,.92,SHELL,7)
  for(let i=0;i<4;i++) {
    const q=body[[4,7,10,14][i]],x=q[0],r=q[2]
    for(let j=-1;j<2;j++) {
      g.hair(x+j*4,r+q[1],x+23+j*6-6*sin(p.phase+i),9,x-2+j*3,8-r,2.51,j===0?0x4a3626:0xffe6c7,.58,.34,18)
    }
  }
  for(let i=0;i<(g.px>.55?937:246);i++){
    const v=1+rand()*(body.length-3), idx=Math.floor(v)
    const q=body[idx],b=body[idx+1],f=v-idx
    const x=q[0]+f*(b[0]-q[0]), r=q[2]+f*(b[2]-q[2])
    const y=q[1]+(.5-rand())*r*1.85
    const s=rand()*1.4+.37
    g.dot(x,y,s,i%3?0xffe7b7:0x765134,.28+.4*rand())
  }
  g.section(18)
  for(let i=0;i<4;i++) leg(g,i,true,a,p,t)
}
