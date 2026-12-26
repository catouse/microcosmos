import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, step, stir, mouth, RADIUS, STEP, point } from '../src/sim.ts'

function run(w, steps) {
  for (let i = 0; i < steps; i++) step(w)
}

test('one cell is drawn in, contacts the mouth, travels through the body, then transfers once', () => {
  const w = createWorld()
  const rotifer = w.animals[0]
  run(w, 1)
  const prey = rotifer.prey
  assert.equal(prey.id, 284)
  while (w.tick < 300 && !rotifer.swallowed) step(w)
  const m = mouth(rotifer, 1)
  assert.ok(Math.hypot(prey.x - m.x, prey.y - m.y) < prey.size)
  assert.equal(w.tick, 229)
  assert.equal(rotifer.meals, 0)
  run(w, 120)
  assert.ok(w.cells.includes(prey))
  assert.ok(Math.hypot(prey.x - m.x, prey.y - m.y) > 40)
  run(w, 90)
  assert.ok(!w.cells.includes(prey))
  assert.equal(rotifer.meals, 1)
  assert.deepEqual(w.events.filter(e => e.actor === 1).map(e => [e.kind,e.cell]),
    [['release',284],['draw',284],['contact',284],['digest',284]])
})

test('a jet breaks collection before contact, without moving the toe or consuming food', () => {
  const w = createWorld()
  run(w, 120)
  const a = w.animals[0], m = mouth(a,1), prey = a.prey
  stir(w, m.x,m.y, 90,296,171)
  run(w, 60)
  assert.ok(a.contraction > .95)
  assert.equal(a.meals, 0)
  assert.equal(prey.owner, 0)
  assert.ok(w.cells.includes(prey))
  assert.ok(w.events.some(e => e.kind === 'interrupted' && e.tick === 121 && e.cell === prey.id))
  const foot = point(a, -143 * (1 - .49 * a.contraction), 0)
  const anchor = point(a.anchor, -143, 0)
  assert.ok(Math.hypot(foot.x - anchor.x, foot.y - anchor.y) < 1e-6)
  run(w, 500)
  assert.ok(a.contraction < .1 && a.meals === 1)
})

test('after contact, the swallowed cell cannot be lost or claimed again', () => {
  const w = createWorld()
  run(w, 244)
  const a = w.animals[0], prey = a.prey
  stir(w, a.x, a.y, 50, 214, 290)
  run(w, 30)
  assert.equal(a.prey, prey)
  assert.ok(a.contraction > .8)
  run(w, 210)
  assert.equal(a.meals, 1)
  assert.ok(!w.cells.includes(prey))
})

test('local currents affect drifting colonies, swimmers and crawling animals differently', () => {
  for (const index of [1,2,3,4]) {
    const w = createWorld(), still = createWorld()
    const a = w.animals[index], b = still.animals[index]
    stir(w,a.x,a.y,390,0,98)
    run(w,5)
    if (index === 1) assert.ok(a.phase < b.phase, 'cilia reverse during the initial withdrawal')
    run(w,25); run(still,30)
    assert.ok(a.alarm > 0)
    assert.equal(w.animals[0].alarm,0)
    if (index === 1) assert.ok(Math.abs(a.a-b.a) > .2)
    if (index === 2) assert.ok(a.x - b.x > 40)
    if (index === 3) assert.ok(a.phase - b.phase > 2)
    if (index === 4) assert.ok(a.contraction > .7 && Math.abs(a.x - b.x) < 8)
  }
})

test('algae in the middle of division occupy a population slot before they separate', () => {
  const w = createWorld()
  w.supply = w.planktonSupply = Infinity
  w.nutrients = 210
  for (const cell of w.cells) cell.age = 60
  let peak = 0
  run(w, 350)
  for (let i = 0; i < 620; i++) {
    step(w)
    peak = Math.max(peak, w.cells.length + w.cells.filter(cell => cell.bud).length)
  }
  assert.equal(peak, 284)
  assert.ok(w.births > 0)
  w.feedRequested = true
  step(w)
  assert.equal(w.released, 1)
})

test('multiple seeds conserve algal cells, including pending division, through repeated disturbances', () => {
  for (const seed of [26, 52, 108]) {
    const w = createWorld(seed)
    const budget = w.nutrients + w.cells.length
    for (let tick = 1; tick <= 180 / STEP; tick++) {
      if (tick % 673 === 0) stir(w, 51, 38, -90, 277, 135)
      step(w)
      if (tick % 60) continue
      assert.equal(w.nutrients + w.cells.length + w.cells.filter(c => c.bud).length, budget + w.released)
      assert.equal(w.cells.length, 245 + w.released + w.births - w.consumed)
      const all = [...w.animals,...w.cells]
      assert.equal(new Set(all.map(a => a.id)).size, all.length)
      assert.ok(all.every(a => Math.hypot(a.x,a.y) <= RADIUS && Number.isFinite(a.z)))
      for (const c of w.cells) if (c.owner) assert.equal(w.animals.find(a => a.id === c.owner)?.prey, c)
    }
    assert.ok(w.births > 0 && w.animals.length > 38)
    assert.ok(w.animals[0].meals > 5)
  }
})
