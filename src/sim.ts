// Distances in micrometres, time in seconds. Simulation never reads the camera or frame rate.
export const STEP = 1 / 60
export const RADIUS = 2100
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
  let i = seed >>> 0
  return () => {
    i = (i + 0x6d2b79f5) | 0
    let j = Math.imul(i ^ (i >>> 15), 1 | i)
    j ^= j + Math.imul(j ^ (j >>> 7), 61 | j)
    return ((j ^ (j >>> 14)) >>> 0) / 4294967296
  }
}

export type XY = { x: number, y: number }
export type Position = XY & { z: number }
export type Pose = Position & { a: number, phase: number, contraction: number }
export interface Animal extends Pose {
  id: number
  species: Species
  size: number
  previous: Pose
  anchor: Pose
  vx: number
  vy: number
  alarm: number
  escape: number
  division: number
  daughter: Animal | null
  age: number
  meals: number
  prey: Cell | null
  swallowed: number
  entry: XY
  rest: number
}
export interface Cell extends Position {
  id: number
  previous: Position
  size: number
  owner: number
  arrival: number
  age: number
  bud: number
  vx: number
  vy: number
}
export type Eddy = XY & { vx: number, vy: number, radius: number, birth: number }
export type EventKind = 'draw' | 'contact' | 'interrupted' | 'digest' | 'graze' | 'split' | 'bud' | 'release'
export type SimEvent = { tick: number, kind: EventKind, actor: number, cell: number }
export type World = {
  tick: number
  seed: number
  random: () => number
  nextId: number
  animals: Animal[]
  cells: Cell[]
  eddies: Eddy[]
  events: SimEvent[]
  nutrients: number
  released: number
  consumed: number
  births: number
  supply: number
  feedRequested: boolean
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

function addAnimal(w: World, species: Species, x: number, y: number, z: number, a: number, size = 1) {
  const p = { x, y, z, a, phase: w.random() * TAU, contraction: 0 }
  const animal: Animal = { ...p, id: w.nextId++, species, size, previous: { ...p }, anchor: { ...p },
    vx: 0, vy: 0, alarm: 0, escape: 0, division: 0, daughter: null, age: 0, meals: 0, prey: null, swallowed: 0, entry: {x:0,y:0}, rest: 0 }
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
  const w: World = { tick: 0, seed, random: rand, nextId: 1, cells: [], animals: [], eddies: [], events: [],
    nutrients: 36, released: 0, consumed: 0, births: 0, supply: 0, feedRequested: false }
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
  if (w.eddies.length >= 32) w.eddies.shift()
  w.eddies.push({x, y, vx: vx * limit, vy: vy * limit, radius: clamp(radius, 48, 670), birth: w.tick})
}

export function current(w: World, x: number, y: number, out: XY) {
  let dx = 0, dy = 0
  for (const e of w.eddies) {
    const u = (x - e.x) / e.radius, v = (y - e.y) / e.radius
    const d = u*u + v*v
    if (d > 3.2) continue
    const k = Math.exp(-2.5 * d - (w.tick - e.birth) * STEP * 3.4)
    dx += k * (e.vx * (1 - 2.65 * v * v) + e.vy * (2.65 * u * v))
    dy += k * (e.vy * (1 - 2.65 * u * u) + e.vx * (2.65 * u * v))
  }
  const cap = 480 / Math.sqrt(480 * 480 + dx * dx + dy * dy)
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

// Entering the collection cone is reversible. Only contact commits the cell to the gut.
function filter(w: World, animal: Animal, t: number) {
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
    if (d > 244 * s || Math.hypot(water.x, water.y) > 82) {
      record(w, 'interrupted', a.id, prey.id)
      prey.owner = 0
      a.prey = null
      a.rest = 1.9
      return
    }
    const speed = s * (29 + 30 * (1 - smooth(0, 160, d)) + 5 * Math.cos(t * 8))
    const swirl = Math.sin(t * 2.15 + prey.id) * Math.min(25, d * .42)
    const k = STEP / Math.max(1, d)
    prey.x += (dx * speed - dy * swirl) * k + water.x * STEP
    prey.y += (dy * speed + dx * swirl) * k + water.y * STEP
    prey.z = mix(prey.z, m.z, .055)
    if (Math.sqrt(distance2(prey, m)) <= Math.max(4, prey.size * .82)) {
      // Preserve the actual surface contact point as the lips draw the whole cell in.
      const ex = (prey.x - m.x) / s, ey = (prey.y - m.y) / s
      a.entry.x = cs*ex + sn*ey
      a.entry.y = cs*ey - sn*ex
      a.swallowed = STEP
      record(w, 'contact', a.id, prey.id)
    }
  } else {
    a.swallowed += STEP
    const u = a.swallowed
    const enter = 1-smooth(0, .34, u)
    const x = 111 + a.entry.x*enter - 46 * smooth(0, .82, u) - 88 * smooth(1.53, 3.4, u)
    const y = a.entry.y*enter + (Math.sin(u * 4) * 1.8 + Math.sin(u * 22) * 1.1) * smooth(0, .5, u)
    const p = point(a, x * s * (1 - a.contraction * .49), y * s)
    prey.x = p.x; prey.y = p.y; prey.z = p.z
    if (u > 3.5) {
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
  const p = point(a, 271 * a.size, (w.random() - .5) * 96 * a.size)
  p.z += 33
  const c = addCell(w, p, 9.8 + w.random() * 1.7)
  c.arrival = w.tick
  w.released++
  w.supply = 5.5
  w.feedRequested = false
  record(w, 'release', a.id, c.id)
}

function forage(w: World, a: Animal) {
  const daphnia = a.species === 'daphnia'
  const snout = point(a, (daphnia ? 91 : 52) * a.size, (daphnia ? -64 : -11) * a.size)
  let nearest = daphnia ? 95 ** 2 : 141 ** 2
  let food: Cell | null = null
  for (const c of w.cells) {
    if (c.owner || c.bud) continue
    const d = distance2(c, snout)
    if (d < nearest) {food = c; nearest = d}
  }
  if (!food) return 0
  if (nearest < ((daphnia ? 20 : 11) * a.size + food.size) ** 2) {
    consume(w, a, food)
    a.rest = 1.7
    return 0
  }
  if (nearest < (daphnia ? 86 : 48) ** 2) {
    const k = STEP * (daphnia ? 3.2 : 2.2)
    food.x += (snout.x - food.x) * k
    food.y += (snout.y - food.y) * k
    food.z += (snout.z - food.z) * k
  }
  return angleDelta(Math.atan2(food.y - a.y, food.x - a.x) - a.a)
}

// The same curved algal filament supports both feet and body, measured in
// local coordinates relative to the substrate. A planted foot keeps its abscissa.
export function strandY(x: number, seed: number, t: number) {
  return 16*Math.sin(x*.013+seed)-16*Math.sin(seed)+x*.055*Math.cos(.65*t+seed)
}
export function bedY(a: Animal, x: number, t: number) {
  return -103 + strandY(x-332,a.id,t) - strandY(-332,a.id,0)
}
function crawlDistance(a: Animal, phase: number) {
  return 101*Math.sin((phase-a.anchor.phase)*.054)
}
export function clawTarget(a: Animal, p: Pose, i: number, near: boolean, t: number) {
  const q = (p.phase-i*1.47)/TAU + (near?0:.5)
  const f = q-Math.floor(q), swing=smooth(.62,1,f)
  const stance = p.phase+(.31-f)*TAU
  const x = mix(crawlDistance(a,stance),crawlDistance(a,stance+TAU),swing) +
    [-148,-58,19,96][i] + (near ? 0 : -16)
  const lift = Math.sin(Math.PI*swing)*19*(1-p.contraction)
  const y = bedY(a,x,t) + 10.4 + Math.sin(a.id)*2 + lift
  const w = point(a.anchor, x*a.size, y*a.size)
  const dx = (w.x-p.x)/a.size, dy = (w.y-p.y)/a.size
  return {x:dx*Math.cos(p.a)+dy*Math.sin(p.a), y:dy*Math.cos(p.a)-dx*Math.sin(p.a), lift}
}

function move(w: World, a: Animal, t: number) {
  const p = a.previous, h = a.anchor
  p.x = a.x; p.y = a.y; p.z = a.z; p.a = a.a; p.phase = a.phase; p.contraction = a.contraction
  a.age += STEP
  if (a.daughter && a.age > 3.4) a.daughter=null
  a.rest = Math.max(0, a.rest - STEP)
  a.alarm = Math.max(0, a.alarm - STEP)
  current(w, a.x, a.y, water)
  const fx = water.x, fy = water.y
  const push = Math.hypot(fx, fy)
  if (push > 54) {
    if (!a.alarm) a.escape = Math.atan2(fy, fx) + (a.id % 2 ? 1.1 : -1.1)
    a.alarm = a.species === 'rotifer' ? 1.5 : 1.18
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
    a.a = mix(a.a, h.a + .062 * wave + .041 * depth + (fy * Math.cos(h.a) - fx * Math.sin(h.a)) * .0015, .064)
    const length = 143 * (1 - .49 * a.contraction) * s
    a.x = toe.x + Math.cos(a.a) * length
    a.y = toe.y + Math.sin(a.a) * length
    a.phase += STEP * 18.4 * (1 - a.contraction)
    filter(w, a, t)
    return
  }
  if (a.species === 'tardigrade') {
    a.contraction = mix(a.contraction, panic ? .92 : 0, .073)
    a.phase += STEP * (1 - a.contraction) * 2.37
    // Slow, uneven steps along its algal substrate. Feet stop when it braces.
    const x=crawlDistance(a,a.phase)
    const left=bedY(a,x-106,t), right=bedY(a,x+106,t)
    const height=103-16*a.contraction+1.9*Math.sin(a.phase*2)
    const body=point(h,x*s,(height+left*.28+right*.28+bedY(a,x,t)*.44)*s)
    a.x=body.x+a.contraction*fx*.009
    a.y=body.y+a.contraction*fy*.009
    a.a=h.a+Math.atan2(right-left,212)+.012*Math.sin(a.phase)
    return
  }
  if (a.species === 'volvox') {
    a.phase += STEP * (.34 + push * .007)
    a.a += STEP * (.14 + (fy - fx) * .004)
    const k = .17
    a.vx = mix(a.vx, fx + 7 * wave + (h.x - a.x) * k, .094)
    a.vy = mix(a.vy, fy + 6 * depth + (h.y - a.y) * k, .094)
  } else {
    const flea = a.species === 'daphnia'
    const turn = !panic && a.rest <= 0 && w.tick % 5 === a.id % 5 ? forage(w, a) : 0
    const returnHome = smooth(flea ? 95 : 88, flea ? 245 : 198, range)
    const desired = panic ? a.escape : a.a + wave * .51 + .27 + turn * 2.7
    const delta = angleDelta(desired - a.a)
    const steering = mix(delta, angleDelta(center - a.a), panic ? 0 : returnHome)
    a.a += clamp(steering, -1.4, 1.4) * STEP * (panic ? 4.2 : flea ? .79 : 1.66)
    const retreat = !flea && a.alarm > .86
    a.phase += STEP * (flea ? (panic ? 10 : 4.25) : retreat ? -17 : 17)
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
        const daughter = addAnimal(w, 'paramecium', offset.x, offset.y, a.z, a.a + Math.PI, a.size * .78)
        // Both interpolation origins inherit the prior lobes, not the old centroid.
        const back = point(p,-71*a.size,0), front=point(p,71*a.size,0)
        daughter.previous.x=back.x; daughter.previous.y=back.y
        a.previous.x=front.x; a.previous.y=front.y
        a.x += Math.cos(a.a) * 71 * a.size; a.y += Math.sin(a.a) * 71 * a.size
        a.daughter=daughter
        a.size *= .78
        a.age = 0; a.meals = 0; a.division = 0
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
    const min = (lengths[a.species] * a.size + lengths[b.species] * b.size) * .37
    const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy
    if (d2 >= min * min || d2 === 0) continue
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
  while (w.eddies.length && (w.tick - w.eddies[0].birth) * STEP > 2) w.eddies.shift()
  w.supply -= STEP
  const main = w.animals[0]
  if (w.feedRequested || (w.supply <= 0 && main.rest <= 0 && !main.prey && main.alarm <= 0 && main.contraction < .075)) {
    release(w, main)
  }
  for (let i = w.cells.length - 1; i >= 0; i--) drift(w, w.cells[i], t)
  for (let i = w.animals.length - 1; i >= 0; i--) move(w, w.animals[i], t)
  for (const a of w.animals) separate(w, a)
}
