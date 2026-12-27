// Distances in micrometres, time in seconds. Simulation never reads the camera or frame rate.
export const STEP = 1 / 60
export const RADIUS = 2100
export const MAX_EDDIES = 32
export const MAX_CURRENT = 480
export const TAU = Math.PI * 2
export const lengths = { volvox: 112, paramecium: 184, rotifer: 280, daphnia: 490, tardigrade: 346 }
export type Species = keyof typeof lengths
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const mix = (v: number, w: number, t: number) => v + (w - v) * t
export function smooth(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export function random(seed: number) {
  const next = () => {
    const i = next.state = (next.state + 0x6d2b79f5) | 0
    let j = Math.imul(i ^ (i >>> 15), 1 | i)
    j ^= j + Math.imul(j ^ (j >>> 7), 61 | j)
    return ((j ^ (j >>> 14)) >>> 0) / 4294967296
  }
  next.state = seed >>> 0
  return next
}

export type XY = { x: number, y: number }
export type Position = XY & { z: number }
export type Pose = Position & { a: number, phase: number, contraction: number }
export interface Animal extends Pose {
  id: number
  species: Species
  size: number
  previous: Pose & {division:number,filtering:number}
  anchor: Pose
  vx: number
  vy: number
  alarm: number
  escape: number
  dart?: boolean
  division: number
  fissions: number
  pattern?: number
  textureX?: number
  daughter: Animal | null
  age: number
  meals: number
  lastFeed?: number
  prey: Cell | null
  filtering: number
  comb?: {previous:number,bend:number,speed:number}
  swallowed: number
  entry: XY & {angle?:number}
  rest: number
}
export interface Cell extends Position {
  id: number
  previous: Position & {roll?:number}
  roll?: number
  spin?: number
  size: number
  owner: number
  arrival: number
  age: number
  bud: number
  vx: number
  vy: number
}
export type Eddy = XY & { vx: number, vy: number, radius: number, birth: number }
export type EventKind = 'draw' | 'strain' | 'contact' | 'interrupted' | 'digest' | 'graze' | 'split' | 'bud' | 'release'
export type SimEvent = { tick: number, kind: EventKind, actor: number, cell: number }
export type World = {
  tick: number
  seed: number
  random: ReturnType<typeof random>
  nextId: number
  animals: Animal[]
  cells: Cell[]
  eddies: Eddy[]
  wakes: Eddy[]
  events: SimEvent[]
  nutrients: number
  released: number
  consumed: number
  births: number
  supply: number
  planktonSupply: number
  feedRequested: boolean | Animal
}

export function interpolate(p: Position, q: Position, t: number): Position {
  return { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), z: mix(p.z, q.z, t) }
}
export function pose(a: Animal, t: number) {
  const p = a.previous
  return { ...interpolate(p, a, t), a: mix(p.a, a.a, t), phase: mix(p.phase, a.phase, t),
    contraction: mix(p.contraction, a.contraction, t) }
}
export function point(p: Pose, u: number, v: number) {
  return { x: p.x + Math.cos(p.a) * u - Math.sin(p.a) * v,
    y: p.y + Math.sin(p.a) * u + Math.cos(p.a) * v, z: p.z }
}
export const mouth = (p: Pose, size: number) => point(p, 111 * (1 - p.contraction * .49) * size, 0)
export const mealAge = (a: Animal, alpha:number) => Math.max(0,a.swallowed-(1-alpha)*STEP)
// The posterior lobe is visible before its daughter receives a simulation ID.
export const rearPattern = (a:Animal) => 13+53*a.id+191*a.fissions

// Body coordinates: +x is the anterior pole. Roll the whole spheroid,
// then incline its axis towards the objective. The same transform applies
// to cells, their tangent frames, daughter centres and the tracking lens.
export function colonyFrame(phase:number) {
  const c=Math.cos(phase*.6),s=Math.sin(phase*.6)
  return (x:number,y:number,z:number)=>{
    const h=y*s+z*c
    return {x:.8*x-.6*h,y:y*c-z*s,z:.6*x+.8*h}
  }
}

// Fixed embedding in the posterior half of the gelatinous matrix. The
// tracked daughter is number 5, on a wide orbit through the focal plane.
const daughters=[
  [-32,3,.2,12.6],[-12,32,-1.54,8.3],[-16,31,-.19,10.5],
  [-5,36,1.02,7.3],[-18,32,2.32,9.4],[-11,35,-2.72,11.6]
].map(([x,r,theta,radius])=>({x,y:r*Math.cos(theta),z:r*Math.sin(theta),r:radius}))

export function daughterColony(phase:number,i:number) {
  const d=daughters[i]
  return {...colonyFrame(phase)(d.x,d.y,d.z),r:d.r}
}

function addAnimal(w: World, species: Species, x: number, y: number, z: number, a: number, size = 1) {
  const p = { x, y, z, a, phase: w.random() * TAU, contraction: 0 }
  const animal: Animal = { ...p, id: w.nextId++, species, size, previous: { ...p,division:0,filtering:0 }, anchor: { ...p },
    vx: 0, vy: 0, alarm: 0, escape: 0, division: 0, fissions:0, daughter: null, age: 0, meals: 0, prey: null, filtering:0, swallowed: 0, entry: {x:0,y:0}, rest: 0 }
  if(species==='daphnia') animal.comb={previous:0,bend:0,speed:0}
  w.animals.push(animal)
  return animal
}

function addCell(w: World, at: Position, size: number, age = 0) {
  const p = {x: at.x, y: at.y, z: at.z}
  const c = { ...p, id: w.nextId++, age, size, previous: {...p}, owner: 0, arrival: 0, bud: 0, vx: 0, vy: 0 }
  w.cells.push(c)
  return c
}

function record(w: World, kind: EventKind, actor: number, cell: number) {
  if (w.events.length >= 64) w.events.shift()
  w.events.push({ tick: w.tick, kind, actor, cell })
}

export function createWorld(seed = 26): World {
  const rand = random(seed)
  const w: World = { tick: 0, seed, random: rand, nextId: 1, cells: [], animals: [], eddies: [], wakes: [], events: [],
    nutrients: 36, released: 0, consumed: 0, births: 0, supply: 0, planktonSupply:0, feedRequested: false }
  // The toe of the first rotifer is anchored to the end of a filament.
  addAnimal(w, 'rotifer', -38, -14, 0, .38)
  addAnimal(w, 'paramecium', 302, -188, 22, 2.88, 1.13)
  addAnimal(w, 'volvox', -266, 193, 13, .3, 1.18)
  addAnimal(w, 'daphnia', -644, 118, -64, -.21, .96)
  addAnimal(w, 'tardigrade', 490, 333, -39, .28, .97)
  addAnimal(w, 'paramecium', -185, -268, 45, .46, .91)
  addAnimal(w, 'paramecium', 82, 302, -30, -.64, .87)
  addAnimal(w, 'volvox', 405, -75, -70, 0, .76)
  addAnimal(w, 'volvox', -435, -193, 29, 0, .56)
  addAnimal(w, 'volvox', -67, 392, -120, 0, .93)
  for (let i = 0; i < 28; i++) {
    const a = i * 2.39996, r = 675 + rand() * 1050
    const type = (['volvox','paramecium','rotifer','volvox','paramecium','tardigrade','daphnia'] as const)[i % 7]
    addAnimal(w, type, Math.cos(a) * r, Math.sin(a) * r, rand() * 230 - 115, rand() * TAU, .54 + .52 * rand())
  }
  for (let i = 0; i < 245; i++) {
    const a = rand() * TAU, r = 105 + (i < 78 ? 565 : 1900) * Math.sqrt(rand())
    addCell(w, {x: Math.cos(a) * r, y: Math.sin(a) * r, z: rand() * 230 - 115}, 3 + rand() ** 2 * 7, rand() * 42)
  }
  return w
}

// A stroke creates a compact, decaying jet with two counter-rotating return lobes.
export function stir(w: World, x: number, y: number, vx: number, vy: number, radius: number) {
  if (!Number.isFinite(x + y + vx + vy + radius) || Math.hypot(x,y) > RADIUS) return
  const limit = Math.min(1, 520 / Math.max(1, Math.hypot(vx, vy)))
  if (w.eddies.length >= MAX_EDDIES) w.eddies.shift()
  w.eddies.push({x, y, vx: vx * limit, vy: vy * limit, radius: clamp(radius, 48, 670), birth: w.tick})
}

export function current(w: World, x: number, y: number, out: XY, tick=w.tick) {
  let dx = 0, dy = 0
  const n=w.eddies.length
  for(let i=0;i<n+w.wakes.length;i++) {
    const e=i<n?w.eddies[i]:w.wakes[i-n]
    const rx=x-e.x,ry=y-e.y
    if(rx*rx+ry*ry>9*e.radius*e.radius) continue
    // Entrain nearby water first. The core translates downstream as the
    // return lobes spread. Both motion and optics sample this same velocity.
    const age=(tick-e.birth)*STEP
    if(age< -1e-9) continue
    const drift=.56*age/(1+2.8*age)
    const width=e.radius*(1+.34*age)
    const u=(rx-e.vx*drift)/width, v=(ry-e.vy*drift)/width
    const d=u*u+v*v
    const front=Math.min(1.51,.19+age*5.4)
    if(d>=(front+.39)**2) continue
    const k=(1-smooth(front*front,(front+.39)**2,d))*Math.exp(-2.5*d-3.4*age)
    dx += k * (e.vx * (1 - 2.65 * v * v) + e.vy * (2.65 * u * v))
    dy += k * (e.vy * (1 - 2.65 * u * u) + e.vx * (2.65 * u * v))
  }
  const cap = MAX_CURRENT / Math.sqrt(MAX_CURRENT * MAX_CURRENT + dx * dx + dy * dy)
  out.x = dx * cap
  out.y = dy * cap
  return out
}

function confine(p: Position, extent: number) {
  const max = RADIUS - extent, r = Math.sqrt(p.x * p.x + p.y * p.y)
  if (r > max) { p.x *= max / r; p.y *= max / r }
}

const water = {x: 0, y: 0}
const angleDelta = (d: number) => Math.atan2(Math.sin(d), Math.cos(d))
const distance2 = (a: Position, b: Position) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2
function consume(w: World, animal: Animal, c: Cell) {
  const idx = w.cells.indexOf(c)
  if (idx < 0) return
  w.cells.splice(idx, 1)
  animal.meals++
  w.consumed++
  w.nutrients++
  record(w, animal.species === 'rotifer' ? 'digest' : 'graze', animal.id, c.id)
}

// One flow field in mouth coordinates. The two return currents are the
// derivatives of a stream function whose inlet widens upstream. Only the
// narrow band between them continues into the ciliated buccal groove.
export function feedingFlow(p:Pose,u:number,v:number,z:number,out:XY) {
  const q=clamp((u+5)/41), gate=q*q*(3-2*q), slope=6*q*(1-q)/41
  const width=42+.27*u, side=(v/width)**2, axial=(u-35)/(145*145)
  const stroke=Math.cos(p.phase-.024*u)
  const gain=(59+5.8*stroke)*(1-p.contraction)**2*Math.exp(-(u-35)*axial-side-(z/61)**2)
  const inlet=(1-smooth(16,43,u))*smooth(-5,1,u)*Math.exp(-((v/15)**2))
  out.x=-gain*(gate*(1-2*side)+.56*(1-gate)*inlet)
  const converge=.024*smooth(.10,.31,side)*smooth(27,73,u)
  out.y=gain*v*(slope+2*gate*(.27*side/width-axial)-.066*inlet-converge)
  return out
}

// Entering the collection cone is reversible. Only contact commits the cell to the gut.
function filter(w: World, animal: Animal) {
  const a = animal, s = a.size, m = mouth(a, s)
  const cs = Math.cos(a.a), sn = Math.sin(a.a)
  current(w, m.x, m.y, water)
  if (Math.hypot(water.x, water.y) > 58) a.alarm = 1.45
  if (a.alarm > 0 && !a.swallowed && a.prey) {
    record(w, 'interrupted', a.id, a.prey.id)
    a.prey.owner = 0
    a.prey = null
    a.rest = 1.9
  }
  if (!a.prey && a.rest <= 0 && a.alarm <= 0 && a.contraction < .08) {
    let candidate: Cell | null = null
    let nearest = 235 * s
    for (const c of w.cells) {
      if (c.owner || Math.abs(c.z - m.z) > 38 || c.bud > 0) continue
      const x = c.x - m.x, y = c.y - m.y, along = (x * cs + y * sn) / s
      if (along < 8 || along > 202 || Math.abs(y * cs - x * sn) > (along * .49 + 13) * s) continue
      const d = Math.hypot(x, y)
      if (d < nearest) { nearest = d; candidate = c }
    }
    if (candidate) {
      candidate.owner = a.id
      a.prey = candidate
      record(w, 'draw', a.id, candidate.id)
    }
  }
  const prey = a.prey
  if (!prey) return
  if (!a.swallowed) {
    current(w, prey.x, prey.y, water)
    const dx = m.x - prey.x, dy = m.y - prey.y, d = Math.hypot(dx, dy)
    const u=-(cs*dx+sn*dy)/s,v=(sn*dx-cs*dy)/s
    if (d > 244 * s || u<=-5 || Math.abs(v)>136 || Math.hypot(water.x, water.y) > 82) {
      record(w, 'interrupted', a.id, prey.id)
      prey.owner = 0
      a.prey = null
      a.rest = 1.9
      return
    }
    const flow=feedingFlow(a,u,v,prey.z-m.z,{x:0,y:0})
    // A retained cell rolls in the shear and follows the moving lips. The
    // shorter oral cilia sweep it inward while fines escape on either side.
    const guide=1-smooth(13,57,u)
    const before=mouth(a.previous,s)
    const draw=flow.x
    const sweep=mix(flow.y,-v*4.9+4.8*Math.sin(a.phase),guide)
    prey.vx=water.x+(cs*draw-sn*sweep)*s+(m.x-before.x)*guide/STEP
    prey.vy=water.y+(sn*draw+cs*sweep)*s+(m.y-before.y)*guide/STEP
    prey.x+=prey.vx*STEP
    prey.y+=prey.vy*STEP
    prey.spin=v*flow.x*.0011+guide*(-2.6+.68*Math.sin(a.phase))
    prey.roll=(prey.roll??0)+STEP*prey.spin
    prey.z = mix(prey.z, m.z, .055)
    if (Math.sqrt(distance2(prey, m)) <= Math.max(4, prey.size * .82)) {
      // Preserve the actual surface contact point as the lips draw the whole cell in.
      const ex = (prey.x - m.x) / s, ey = (prey.y - m.y) / s
      a.entry.x = cs*ex + sn*ey
      a.entry.y = cs*ey - sn*ex
      a.entry.angle = a.a
      a.swallowed = STEP
      record(w, 'contact', a.id, prey.id)
    }
  } else {
    a.swallowed += STEP
    const u = a.swallowed-STEP
    const enter = 1-smooth(0, .34, u)
    const x = 111 + a.entry.x*enter - 46 * smooth(0, .82, u) - 88 * smooth(1.53, 3.4, u)
      - 36*u*enter
    const y = a.entry.y*enter + (Math.sin(u * 4) * 1.8 + Math.sin(u * 22) * 1.1) * smooth(0, .5, u)
    const p = point(a, x * s * (1 - a.contraction * .49), y * s)
    prey.x = p.x; prey.y = p.y; prey.z = p.z
    if (a.swallowed > 3.5) {
      consume(w, a, prey)
      a.prey = null
      a.swallowed = 0
      a.rest = 2.4
    }
  }
}

// A slow incoming supply of green cells keeps the central filter feeder observable.
// The feeding button is an explicit extra input, subject to the same currents and contact rule.
function release(w: World, a: Animal) {
  const flea=a.species==='daphnia'
  const p=flea ? point(a,(-48+21*Math.sin(w.tick*.041))*a.size,-163*a.size)
    : point(a,271*a.size,(w.random()-.5)*96*a.size)
  p.z+=flea?21:33
  const c=addCell(w,p,flea?7.42*a.size:9.8+w.random()*1.7)
  c.arrival = w.tick
  w.released++
  if(a===w.animals[3]) w.planktonSupply=5.6
  if(a===w.animals[0]) w.supply=5.5
  record(w, 'release', a.id, c.id)
}

// Both the animal and the renderer use the same moving middle filter comb.
// The mouth sits ahead of it, at the front end of the ventral food groove.
export const STRAIN = 2.55, INGEST = 4.64, TRANSIT = 3.12
export const FILTER_REST = 2.18, FILTER_RETRY = 1.54
export function thoracicLimb(i:number,t:number) {
  const x=68-i*26, y=3-i*5
  const phase=t*11.2-i*.99, dx=Math.sin(phase)*8.8
  return {x,y,phase,dx,tipX:x+dx+4,tipY:y-56+2.1*Math.cos(phase)}
}
export function seta(q:ReturnType<typeof thoracicLimb>,j:number,load=0) {
  const bend=(j-8)**2*.061
  const x=q.tipX-j*.84+.63*bend, y=q.tipY+j*.95+.3*bend
  const lag=Math.cos(q.phase+j*.037)
  // Bend into the collection chamber, spreading the free ends around the
  // cell. The attachment stays on the limb and unloaded neighbours keep beating.
  const pressure=load*(1-smooth(0,7,Math.abs(j-8)))
  const spread=pressure*(j-8)*.19
  return {x,y,bx:x-15+6*lag-.46*pressure,by:y-21+.85*pressure,
    ex:x-26+q.dx*.57-j*.86+2.3*lag+bend+.74*Math.sin(j*2.34)-.74*pressure-spread,
    ey:y-32+11*Math.sin(j*.11)-3*lag+1.15*bend+.95*Math.cos(j*1.65)+1.12*pressure+.7*spread}
}
// The two second antennae are slightly out of phase. The centre of the
// spreading branches is both the sensing site and the source of the wake.
export function antennaStroke(beat:number,front:boolean) {
  const phase=beat+(front?0:.38),dy=front?1:-1
  const a=(front?1.18:-.97)+dy*(-.67*Math.cos(phase)+.07*Math.sin(phase*2))
  const x=121,y=dy*18+19
  const elbowX=x+57*Math.cos(a),elbowY=y+57*Math.sin(a)
  const theta=a+dy*(.36-.22*Math.cos(phase-.24))
  return {phase,dy,a,x,y,elbowX,elbowY,tipX:elbowX+103*Math.cos(theta),tipY:elbowY+103*Math.sin(theta)}
}

export function sieve(t:number,load=0) {
  const q=seta(thoracicLimb(2,t),8,load)
  const b=.71, a=1-b
  return {x:a*a*q.x+2*a*b*q.bx+b*b*q.ex,y:a*a*q.y+2*a*b*q.by+b*b*q.ey}
}
export function daphniaGut(u:number) {
  // Foregut bends around the anterior limb, then joins the midgut.
  const lift=smooth(0,1.24,u), push=smooth(.84,TRANSIT,u)
  return {x:108-18*lift-86*push+4*Math.sin(lift*Math.PI),
    y:-51+50*lift+27*(1-(1-push)**3)+1.36*Math.sin(u*8)}
}
function strain(w:World,a:Animal,t:number) {
  const s=a.size, flex=a.comb!
  // The cell presses on the comb during retention. The damped spring keeps
  // relaxing after transfer or a dislodging jet, even without a new meal.
  const age=a.filtering-STRAIN
  const load=a.prey && !a.alarm && age>=0 && age<.52 ?
    clamp(a.prey.size/s*.36,1,3.2)*(1-smooth(.18,.52,age))*(1-.14*Math.cos(t*11.2-1.98)) : 0
  flex.previous=flex.bend
  flex.speed+=STEP*(576*(load-flex.bend)-21*flex.speed)
  flex.bend+=STEP*flex.speed
  if(!load && Math.abs(flex.speed)+Math.abs(flex.bend)<.0001) flex.bend=flex.speed=0
  const comb=sieve(t,flex.bend)
  if(!a.prey && !a.alarm && !a.rest) {
    const cs=Math.cos(a.a),sn=Math.sin(a.a)
    let distance=136
    for(const c of w.cells) {
      if(c.owner || c.bud || Math.abs(c.z-a.z)>35) continue
      const dx=(c.x-a.x)/s,dy=(c.y-a.y)/s
      const x=cs*dx+sn*dy,y=cs*dy-sn*dx
      if(y>comb.y-7 || y< -200 || x< -106 || x>61) continue
      const d=Math.hypot(x-comb.x,y-comb.y)
      if(d<distance) {
        distance=d; a.prey=c
        a.entry.x=x; a.entry.y=y
      }
    }
    if(a.prey) {
      a.prey.owner=a.id
      record(w,'draw',a.id,a.prey.id)
    }
  }
  const cell=a.prey
  if(!cell) return
  if(a.swallowed) {
    a.swallowed+=STEP
    const gut=daphniaGut(a.swallowed)
    const q=point(a,gut.x*s,gut.y*s)
    cell.x=q.x;cell.y=q.y;cell.z=q.z
    if(a.swallowed>TRANSIT) {
      consume(w,a,cell)
      a.prey=null
      a.filtering=a.swallowed=0
      a.rest=FILTER_REST
    }
    return
  }
  current(w,cell.x,cell.y,water)
  if(a.alarm || Math.hypot(water.x,water.y)>76) {
    cell.owner=0
    cell.vx=water.x; cell.vy=water.y
    record(w,'interrupted',a.id,cell.id)
    a.prey=null; a.filtering=0; a.rest=FILTER_RETRY
    return
  }
  const u=a.filtering+=STEP
  const draw=smooth(0,STRAIN,u), follow=smooth(STRAIN-.41,STRAIN,u)
  const lift=smooth(STRAIN+.21,STRAIN+.83,u)
  const carry=smooth(STRAIN+.38,INGEST,u)
  const fan=Math.sin(Math.PI*draw)
  // Approach in the entrained water, pause on the beating setae, then
  // transfer forward. A weak jet advects the cell before the bristles catch it.
  const x=mix(a.entry.x,mix(-6,comb.x,follow),draw)+fan*(11+4*Math.sin(t*4.7))
  const y=mix(a.entry.y,mix(-82,comb.y,follow),draw)+fan*Math.cos(t*4.7)*4
  const q=point(a, s*mix(mix(x,9,lift),108,carry),
    s*(mix(mix(y,-60,lift),-51,carry)-3.4*Math.sin(Math.PI*carry)))
  const grip=.067+.933*smooth(STRAIN-.84,STRAIN,u)
  if(age>=0 && age<1.36) {
    // As the cell rolls off the loaded setae the orange eyespot rotates
    // with it. The freed cell keeps its orientation on interruption.
    cell.spin=undefined
    cell.roll=(-.17*flex.bend+.59*lift)*(1-smooth(.71,1.32,age))
  }
  cell.x=mix(cell.x+water.x*STEP,q.x,grip)
  cell.y=mix(cell.y+water.y*STEP,q.y,grip)
  cell.z=mix(cell.z,a.z,.06+.94*draw)
  if(u>=STRAIN && u-STEP<STRAIN) record(w,'strain',a.id,cell.id)
  if(u>=INGEST) {
    a.swallowed=STEP
    record(w,'contact',a.id,cell.id)
  }
}

function forage(w: World, a: Animal) {
  const snout = point(a, 52*a.size,-11*a.size)
  let nearest = 141 ** 2
  let food: Cell | null = null
  for (const c of w.cells) {
    if (c.owner || c.bud) continue
    const d = distance2(c, snout)
    if (d < nearest) {food = c; nearest = d}
  }
  if (!food) return 0
  if (nearest < (11 * a.size + food.size) ** 2) {
    consume(w, a, food)
    a.rest = 1.7
    return 0
  }
  if (nearest < 48 ** 2) {
    const k = STEP * 2.2
    food.x += (snout.x - food.x) * k
    food.y += (snout.y - food.y) * k
    food.z += (snout.z - food.z) * k
  }
  return angleDelta(Math.atan2(food.y - a.y, food.x - a.x) - a.a)
}

function crawlDistance(a: Animal, phase: number) {
  return 101*Math.sin((phase-a.anchor.phase)*.054)
}
// Solve the eight supports in substrate coordinates before sampling any
// heights. A claw grips a fixed patch while the body passes over it.
export function footContacts(a:Animal,p:Pose) {
  const feet=[]
  const brace=smooth(.16,.85,p.contraction)
  for(let j=0;j<8;j++) {
    const i=j%4,near=j>=4
    const q=(p.phase-i*1.47)/TAU+(near?0:.5)
    const phase=q-Math.floor(q), swing=smooth(.62,1,phase)
    const stance=p.phase+(.31-phase)*TAU
    const start=crawlDistance(a,stance)
    const stride=crawlDistance(a,stance+TAU)-start
    const patch=start+[-148,-58,19,96][i]+(near?0:-16)
    const x=patch+stride*swing
    const reach=12+7*smooth(0,31,Math.abs(stride))
    const lift=Math.sin(Math.PI*swing)*reach*(1-smooth(0,.85,p.contraction))
    const weight=smooth(0,.078,phase)*(1-smooth(.49,.62,phase))
    const load=mix(weight*(.78+.22*Math.sin(phase*5)),1.24,brace*(1-smooth(0,4,lift)))
    // The patch rebounds in place, independently of the advancing foot.
    const recoil=.29*Math.sin(Math.PI*smooth(.62,.79,phase))*(1-brace)
    feet.push({x,phase,lift,stride,patch,load,recoil})
  }
  return feet
}
type Feet=ReturnType<typeof footContacts>
export const BED_END=332
export function strandY(x:number,seed:number,t:number,feet?:Feet) {
  let y=16*Math.sin(x*.013+seed)-16*Math.sin(seed)+x*.055*Math.cos(.65*t+seed)
  if(feet) {
    // Compact, smooth bending profile. Only the loaded filament yields.
    for(const foot of feet) {
      const d=(x+BED_END-foot.x)/35
      if(Math.abs(d)<1) y-=3.28*foot.load*(1-d*d)**3
      if(foot.recoil>0) {
        const r=(x+BED_END-foot.patch)/35
        if(Math.abs(r)<1) y+=foot.recoil*(1-r*r)**3
      }
    }
  }
  return y
}
export function bedY(a:Animal,x:number,t:number,feet=footContacts(a,a)) {
  return -103+strandY(x-BED_END,a.id,t,feet)-strandY(-BED_END,a.id,0)
}
export function clawTarget(a:Animal,p:Pose,i:number,near:boolean,t:number,feet=footContacts(a,p)) {
  const {x,phase,lift,stride,load}=feet[i+(near?4:0)]
  const y=bedY(a,x,t,feet)+10.4+Math.sin(a.id)*2+lift
  const w = point(a.anchor, x*a.size, y*a.size)
  const dx = (w.x-p.x)/a.size, dy = (w.y-p.y)/a.size
  const slope=a.anchor.a+Math.atan2(bedY(a,x+4,t,feet)-bedY(a,x-4,t,feet),8)-p.a
  return {x:dx*Math.cos(p.a)+dy*Math.sin(p.a), y:dy*Math.cos(p.a)-dx*Math.sin(p.a), lift,phase,stride,slope,load}
}

// Half the local curl rotates the colony. A uniform translation exerts
// no torque, and passing on opposite sides reverses the sign of the turn.
function rotation(w:World,a:Animal) {
  const r=43*a.size
  const across=current(w,a.x+r,a.y,water).y-current(w,a.x-r,a.y,water).y
  const along=current(w,a.x,a.y+r,water).x-current(w,a.x,a.y-r,water).x
  return clamp((across-along)/(4*r),-2.8,2.8)
}

function move(w: World, a: Animal, t: number) {
  const p = a.previous, h = a.anchor
  p.x = a.x; p.y = a.y; p.z = a.z; p.a = a.a; p.phase = a.phase; p.contraction = a.contraction
  p.division=a.division; p.filtering=a.filtering
  a.age += STEP
  if (a.daughter && a.age > 3.4) a.daughter=null
  a.rest = Math.max(0, a.rest - STEP)
  a.alarm = Math.max(0, a.alarm - STEP)
  current(w, a.x, a.y, water)
  const fx = water.x, fy = water.y
  const moving=w.eddies.length || w.wakes.length
  // Keep translation tied to the centre. A narrow stroke on an appendage
  // can still turn a swimmer or load a planted foot.
  let loadX=fx,loadY=fy,side=0,rear=false
  if(moving) {
    const sense=(at:XY,flank=0,tail=false)=>{
      current(w,at.x,at.y,water)
      if(water.x*water.x+water.y*water.y<=loadX*loadX+loadY*loadY) return
      loadX=water.x; loadY=water.y; side=flank; rear=tail
    }
    if(a.species==='daphnia') {
      for(const front of [true,false]) {
        const tip=antennaStroke(a.phase,front)
        sense(point(a,tip.tipX*a.size,tip.tipY*a.size),tip.dy)
      }
      const comb=sieve(t)
      sense(a.prey && a.filtering>=STRAIN?a.prey:point(a,comb.x*a.size,comb.y*a.size),-1)
    } else if(a.species==='tardigrade') {
      const feet=footContacts(a,a)
      for(const i of [0,3]) {
        const tip=clawTarget(a,a,i,true,t,feet)
        sense(point(a,tip.x*a.size,tip.y*a.size))
      }
    } else if(a.species==='paramecium') {
      sense(point(a,76*a.size,0))
      sense(point(a,-76*a.size,0),0,true)
    }
    if(Math.hypot(loadX,loadY)>54) {
      if(!a.alarm) {
        if(a.species==='paramecium') a.dart=rear
        const cross=loadY*Math.cos(a.a)-loadX*Math.sin(a.a)
        // Turn away from a struck antenna, or leave a broad current on
        // the oblique course closest to the swimmer's original heading.
        a.escape=a.dart?a.a:side?a.a-side*1.32:Math.atan2(loadY,loadX)+(cross<0?1.1:-1.1)
        a.alarm=1.18
      }
      // A sustained current delays recovery without restarting the reversal.
      a.alarm=a.species==='rotifer'?1.5:Math.max(a.alarm,.55)
    }
  }
  const panic = a.alarm > 0
  const wave = Math.sin(t * .84 + h.phase)
  const center = Math.atan2(h.y - a.y, h.x - a.x)
  const range = Math.hypot(h.x - a.x, h.y - a.y)
  const depth = Math.sin(t * .41 + h.a + h.phase)
  const s = a.size

  if (a.species === 'rotifer') {
    const toe = point(h, -143 * s, 0)
    a.contraction = mix(a.contraction, panic ? 1 : .022 * (1 + wave), panic ? .23 : .041)
    // Flow at the crown has a longer lever arm about the fixed toe.
    if(moving) {
      const m=mouth(p,s)
      current(w,m.x,m.y,water)
      const lever=.64*smooth(30,122,Math.hypot(water.x,water.y))
      loadX=mix(fx,water.x,lever); loadY=mix(fy,water.y,lever)
    }
    a.a = mix(a.a, h.a + .062 * wave + .041 * depth + (loadY * Math.cos(h.a) - loadX * Math.sin(h.a)) * .0015, .064)
    const length = 143 * (1 - .49 * a.contraction) * s
    a.x = toe.x + Math.cos(a.a) * length
    a.y = toe.y + Math.sin(a.a) * length
    a.phase += STEP * (44.5+1.5*wave) * (1 - a.contraction)
    filter(w, a)
    return
  }
  if (a.species === 'tardigrade') {
    a.contraction = mix(a.contraction, panic ? .92 : 0, .073)
    a.phase += STEP * (1 - smooth(0,.82,a.contraction)) * 2.37
    // Slow, uneven steps along its algal substrate. Feet stop when it braces.
    const x=crawlDistance(a,a.phase),feet=footContacts(a,a)
    const left=bedY(a,x-106,t,feet), right=bedY(a,x+106,t,feet)
    const height=103-16*a.contraction+1.9*Math.sin(a.phase*2)
    const body=point(h,x*s,(height+left*.28+right*.28+bedY(a,x,t,feet)*.44)*s)
    // The feet stay on the bed as load shifts from one end to the other.
    a.vx=mix(a.vx,loadX,.21)
    a.vy=mix(a.vy,loadY,.21)
    a.x=body.x+a.contraction*a.vx*.009
    a.y=body.y+a.contraction*a.vy*.009
    a.a=h.a+Math.atan2(right-left,212)+.012*Math.sin(a.phase)
    return
  }
  if (a.species === 'volvox') {
    const spin=moving?rotation(w,a):0
    a.phase += STEP * (.34 + Math.abs(spin)*.61)
    a.a += STEP * (.14 + spin)
    const k = .17
    a.vx = mix(a.vx, fx + 7 * wave + (h.x - a.x) * k, .094)
    a.vy = mix(a.vy, fy + 6 * depth + (h.y - a.y) * k, .094)
  } else {
    const flea = a.species === 'daphnia'
    const turn = !flea && !panic && a.rest <= 0 && w.tick % 5 === a.id % 5 ? forage(w, a) : 0
    const returnHome = smooth(flea ? 95 : 88, flea ? 245 : 198, range)
    const desired = panic ? a.escape : a.a + wave * .51 + .27 + turn * 2.7
    const delta = angleDelta(desired - a.a)
    const steering = mix(delta, angleDelta(center - a.a), panic ? 0 : returnHome)
    const retreat = !flea && !a.dart && a.alarm > .86
    a.a += clamp(steering, -1.4, 1.4) * STEP * (retreat ? .87 : panic ? 4.2 : flea ? .79 : 1.66)
    a.phase += STEP * (flea ? (panic ? 10 : 4.25) : retreat ? -17 : panic && a.dart ? 29 : 17)
    const thrust = flea ? Math.max(0, Math.sin(a.phase)) ** 5 : 1
    const swim = flea ? (panic ? 440 : 154) * thrust + 4 : (panic ? (retreat ? -112 : 125) : 61 + 18 * depth)
    const speed = swim * s * (1 - a.division * .85)
    const slip = flea ? .3 : .68
    a.vx = mix(a.vx, Math.cos(a.a) * speed + fx * slip, flea ? .083 : .16)
    a.vy = mix(a.vy, Math.sin(a.a) * speed + fy * slip - (flea ? 11 : 0), flea ? .083 : .16)
    if (!flea && a.meals >= 2 && a.age > 32 && !panic && (a.division || w.animals.length < 46)) {
      if (a.division || w.animals.length + w.animals.filter(b=>b.division>0).length < 46) a.division += STEP / 5.4
      if (a.division >= 1) {
        const offset = point(a, -71 * a.size, 0)
        // Transverse fission preserves anterior/posterior polarity. The rear
        // daughter initially coasts while the front one swims clear.
        const daughter = addAnimal(w, 'paramecium', offset.x, offset.y, a.z, a.a, a.size * .78)
        daughter.pattern=rearPattern(a)
        const origin=a.textureX??0
        daughter.textureX=origin-71*a.size
        a.textureX=origin+71*a.size
        daughter.phase=a.phase
        daughter.previous.phase=p.phase
        daughter.previous.a=p.a
        daughter.vx=-Math.cos(a.a)*49*a.size
        daughter.vy=-Math.sin(a.a)*49*a.size
        // Both interpolation origins inherit the prior lobes, not the old centroid.
        const back = point(p,-71*a.size,0), front=point(p,71*a.size,0)
        daughter.previous.x=back.x; daughter.previous.y=back.y
        a.previous.x=front.x; a.previous.y=front.y
        a.x += Math.cos(a.a) * 71 * a.size; a.y += Math.sin(a.a) * 71 * a.size
        a.daughter=daughter; a.fissions++
        a.size *= .78
        a.age = 0; a.meals = 0; a.division = p.division = 0
        record(w, 'split', a.id, daughter.id)
      }
    }
  }
  a.x += a.vx * STEP; a.y += a.vy * STEP
  a.z = h.z + 8 * depth
  confine(a, lengths[a.species] * a.size * .72)
}

// Short-range deflection between swimmers in the same focal layer.
function separate(w: World, a: Animal) {
  if (a.species !== 'paramecium' && a.species !== 'daphnia' && a.species !== 'volvox') return
  for (const b of w.animals) {
    if (a === b || Math.abs(a.z - b.z) > 54) continue
    const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy
    if(!d2 || b.daughter===a) continue
    if(a.daughter===b){
      // Newly separated cells can turn into one another. Resolve contact
      // once for the pair along the centre line, allowing side-by-side travel.
      const d=Math.sqrt(d2), nx=dx/d, ny=dy/d
      const extent=(cell:Animal)=>{
        const c=Math.cos(cell.a),s=Math.sin(cell.a)
        return cell.size*Math.hypot(91*(c*nx+s*ny),34*(c*ny-s*nx))
      }
      const overlap=extent(a)+extent(b)-d
      if(overlap>0){
        a.x+=nx*overlap*.5; a.y+=ny*overlap*.5
        b.x-=nx*overlap*.5; b.y-=ny*overlap*.5
      }
      continue
    }
    const min = (lengths[a.species] * a.size + lengths[b.species] * b.size) * .37
    if (d2 >= min * min) continue
    const d = Math.sqrt(d2)
    const k = Math.min(1.9, (min - d) * .095) / d
    a.x += dx * k; a.y += dy * k
    if (a.species !== 'volvox') a.a += clamp(angleDelta(Math.atan2(dy, dx) - a.a), -1, 1) * STEP * 2
  }
  confine(a, lengths[a.species] * a.size * .72)
}

function drift(w: World, c: Cell, t: number) {
  const p = c.previous
  p.x = c.x; p.y = c.y; p.z = c.z
  if(c.roll!==undefined) {
    p.roll=c.roll
    if(!c.owner) {
      // A released cell loses angular velocity, not the angle it has turned.
      if(c.spin!==undefined) {
        c.spin*=.74
        c.roll+=c.spin*STEP
      } else c.roll*=.89
    }
  }
  c.age += STEP
  if (c.owner) return
  current(w, c.x, c.y, water)
  const a = c.id * 4.24 + t * .66
  c.vx = mix(c.vx, water.x + 4.6 * Math.sin(a) + 2.3 * Math.cos(c.y * .01 + t * .23), .125)
  c.vy = mix(c.vy, water.y + 4.6 * Math.cos(a * .83) + 2.3 * Math.sin(c.x * .01 + t * .27), .125)
  c.x += c.vx * STEP
  c.y += c.vy * STEP
  confine(c, 18)
  // A dividing cell reserves both a nutrient and space for its daughter.
  if (!c.bud) {
    if (c.age <= 45 || w.nutrients <= 0 || (w.tick + c.id) % 727 !== 0) return
    const population = w.cells.reduce((n, cell) => n + Number(cell.bud > 0), w.cells.length)
    if (population >= 284) return
    w.nutrients--
  }
  c.bud += STEP / 4
  if (c.bud >= 1) {
    const daughter = addCell(w, {x: c.x + c.size * 1.7, y: c.y, z: c.z}, c.size)
    confine(daughter, 18)
    daughter.vx = 19
    c.vx = -19
    c.bud = c.age = 0
    w.births++
    record(w, 'bud', c.id, daughter.id)
  }
}

export function step(w: World) {
  const t = ++w.tick * STEP
  while(w.wakes.length && (w.tick-w.wakes[0].birth)*STEP>1.2) w.wakes.shift()
  while (w.eddies.length && (w.tick - w.eddies[0].birth) * STEP > 2) w.eddies.shift()
  w.supply -= STEP
  w.planktonSupply-=STEP
  const main=w.animals[0], flea=w.animals[3]
  const request=w.feedRequested===true?main:w.feedRequested
  if(request) request.lastFeed=w.tick-1
  if(main.species==='rotifer' && (request===main ||
    (w.supply<=0 && !main.rest && !main.prey && !main.alarm && main.contraction<.075))) release(w,main)
  if(flea?.species==='daphnia' && (request===flea ||
    (w.planktonSupply<=0 && !flea.rest && !flea.prey && !flea.alarm))) release(w,flea)
  if(request && request!==main && request!==flea) release(w,request)
  w.feedRequested=false
  for (let i = w.cells.length - 1; i >= 0; i--) drift(w, w.cells[i], t)
  for (let i = w.animals.length - 1; i >= 0; i--) move(w, w.animals[i], t)
  for (const a of w.animals) separate(w, a)
  // Emit at the power stroke, after every animal has sampled the same
  // field. Wakes are regenerated by replay and never recorded as gestures.
  for (const a of w.animals) if(a.species==='daphnia') {
    strain(w,a,t)
    if(!a.alarm) continue
    for(const front of [true,false]) {
      const tip=antennaStroke(a.phase,front)
      if(Math.cos(tip.phase)>0 || Math.cos(tip.phase-a.phase+a.previous.phase)<=0) continue
      const at=point(a,tip.tipX*a.size,tip.tipY*a.size)
      const angle=a.a-.16*tip.dy
      w.wakes.push({x:at.x,y:at.y,vx:-47*Math.cos(angle),vy:-47*Math.sin(angle),radius:164*a.size,birth:w.tick})
    }
  }
}

// A reproducible, interactive observation of a well-fed specimen. Warm up
// through ordinary meals, not by changing its age or setting a division flag.
export function divisionSample(seed:number,id=2) {
  const w=createWorld(seed)
  const subject=w.animals.find(a=>a.species==='paramecium' && a.id===id) || w.animals[1]
  // Isolate one ciliate with the plankton in its immediate surroundings.
  // The live population stays untouched, including any other pending births.
  w.animals=[subject]
  w.cells=w.cells.filter(c=>distance2(c,subject)<470**2)
  while(w.tick<29/STEP) {
    if(w.tick>=19/STEP && w.tick%120===0 && !subject.rest && subject.meals<2) {
      const p=point(subject,52*subject.size,-11*subject.size)
      const c=addCell(w,p,4.5*subject.size)
      w.released++
      record(w,'release',subject.id,c.id)
    }
    step(w)
  }
  return {world:w,subject}
}
