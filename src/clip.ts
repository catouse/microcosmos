import {readLayout, writeLayout, type AnnotationLayout} from './annotationLayout.ts'
import {Camera, MAX_ZOOM} from './camera.ts'
import {Field} from './field.ts'
import {initialSpan, Playback, railStart, rates, Recording, validRail} from './playback.ts'
import {createWorld, divisionSample, MAX_EDDIES, RADIUS, STEP, step, type Eddy, type Species} from './sim.ts'

export const observations = {
  rotifer:['feeding','取食特写'], paramecium:['division','分裂特写'], daphnia:['filtering','滤食特写'],
  tardigrade:['climbing','攀爬特写'], volvox:['colony','子群体特写']
}
type Clip=NonNullable<Playback['clip']>
const site='https://catouse.github.io/microcosmos/'
// Bound the cost of opening an untrusted link before doing any simulation.
const maxTicks=3600/STEP, maxHash=256*1024

// A drag often deposits several identical impulses at different points.
// Reuse the force and radius without rounding any coordinates. Store the
// tick only after a gap. The low six header bits hold the jet count.
const withTick=128, withFeed=64, sameForce=1, sameRadius=2
function pack(recording:Recording,until:number) {
  let raw='',lastTick=-1,previous:Eddy|undefined
  const data=new DataView(new ArrayBuffer(7+41*MAX_EDDIES))
  for(const [tick,{feed,jets}] of recording.actions) {
    if(tick>=until) break
    let pos=0
    const gap=tick!==lastTick+1
    data.setUint8(pos++,jets.length | (gap?withTick:0) | (feed?withFeed:0))
    if(gap) { data.setUint32(pos,tick);pos+=4 }
    if(feed) { data.setUint16(pos,feed);pos+=2 }
    lastTick=tick
    const write=(n:number)=>{data.setFloat64(pos,n);pos+=8}
    for(const e of jets) {
      const repeat=previous?.vx===e.vx && previous.vy===e.vy
      const radius=previous?.radius===e.radius
      data.setUint8(pos++,(repeat?sameForce:0) | (radius?sameRadius:0))
      write(e.x);write(e.y)
      if(!repeat) { write(e.vx);write(e.vy) }
      if(!radius) write(e.radius)
      previous=e
    }
    raw+=String.fromCharCode(...new Uint8Array(data.buffer,0,pos))
    if(raw.length*4/3>maxHash) throw Error('Too many actions')
  }
  return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

function unpack(text:string|null,until:number) {
  const recording=new Recording()
  if(text===null) return recording
  if(!/^[\w-]+$/.test(text)) throw Error('Invalid actions')
  const raw=atob(text.replaceAll('-','+').replaceAll('_','/'))
  const data=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer)
  let pos=0,lastTick=-1,previous:Eddy|undefined
  function read() {
    const n=data.getFloat64(pos)
    pos+=8
    if(!Number.isFinite(n)) throw Error('Invalid current')
    return n
  }
  while(pos<data.byteLength) {
    const header=data.getUint8(pos++),count=header&63
    let tick=lastTick+1,feed=0
    if(header&withTick) { tick=data.getUint32(pos);pos+=4 }
    if(header&withFeed) { feed=data.getUint16(pos);pos+=2 }
    if(tick<=lastTick || tick>=until || count>MAX_EDDIES || (!count && !feed)) throw Error('Invalid action')
    lastTick=tick
    const jets:Eddy[]=[]
    for(let i=0;i<count;i++) {
      const flags=data.getUint8(pos++)
      if(flags>3 || (flags && !previous)) throw Error('Invalid jet')
      const x=read(),y=read()
      const vx:number=flags&sameForce?previous!.vx:read()
      const vy:number=flags&sameForce?previous!.vy:read()
      const radius:number=flags&sameRadius?previous!.radius:read()
      if(Math.hypot(x,y)>RADIUS || Math.hypot(vx,vy)>520.000001 || radius<48 || radius>670)
        throw Error('Invalid current')
      previous={x,y,vx,vy,radius,birth:tick}
      jets.push(previous)
    }
    recording.set(tick,feed,jets)
  }
  return recording
}

export function observationUrl(base:string,species:Species,seed:number) {
  let url=new URL(base)
  if(!/^https?:$/.test(url.protocol)) url=new URL(site)
  url.username=url.password=''
  url.search=new URLSearchParams({seed:String(seed),view:observations[species][0]}).toString()
  url.hash=''
  return url
}

export function clipLink(c:Clip,base:string,notes?:AnnotationLayout) {
  if(c.tick+c.end>maxTicks) throw Error('Observation too long')
  const url=observationUrl(base,c.species,c.seed)
  const data=new URLSearchParams({clip:c.start+'-'+c.end,speed:String(c.speed)})
  if(c.alpha) data.set('alpha',String(c.alpha))
  if(c.rail!==initialSpan(c.species)) data.set('rail',String(c.rail))
  if(c.light!==100) data.set('light',String(c.light))
  if(c.focus) data.set('focus',String(c.focus))
  if(c.lens) data.set('lens',[c.lens.zoom,c.lens.x,c.lens.y].join('_'))
  if(c.automatic) data.set('auto','1')
  const actions=pack(c.recording,c.tick+c.end)
  if(actions) data.set('actions',actions)
  if(notes) writeLayout(data,notes)
  // Keep required fields after the variable-length data. A message that
  // cuts the action list short cannot silently turn into another clip.
  data.set('tick',String(c.tick))
  data.set('id',String(c.id))
  url.hash=data.toString()
  if(url.hash.length>maxHash) throw Error('Clip too large')
  return url.href
}

export function readClip(url:URL):(Clip & {notes?:AnnotationLayout})|null {
  if(!url.hash.startsWith('#clip=') || url.hash.length>maxHash) return null
  const data=new URLSearchParams(url.hash.slice(1))
  const species=(Object.keys(observations) as Species[]).find(key=>observations[key][0]===url.searchParams.get('view'))
  const range=data.get('clip')?.match(/^(\d+)-(\d+)$/)
  if(!species || !range) return null
  const seed=Number(url.searchParams.get('seed'))
  const start=Number(range[1]),end=Number(range[2]),speed=Number(data.get('speed'))
  const tick=Number(data.get('tick')),id=Number(data.get('id')),alpha=Number(data.get('alpha'))
  const light=Number(data.get('light')??100),focus=Number(data.get('focus'))
  const rail=Number(data.get('rail')??initialSpan(species)),automatic=data.get('auto')==='1'
  if(!Number.isFinite(seed) || !seed || !rates.includes(speed) || (automatic && speed!==.5) ||
    ![start,end,rail,id,tick,light,focus].every(Number.isSafeInteger) ||
    !validRail(species,rail) || start<railStart(rail) || start>=end || end>rail ||
    tick<1 || tick+end>maxTicks || id<1 || !(alpha>=0 && alpha<1) ||
    light<25 || light>185 || Math.abs(focus)>170) return null
  const notes=readLayout(data)
  if(notes===null) return null
  let lens:Clip['lens']
  if(data.has('lens')) {
    const parts=data.get('lens')!.split('_')
    const [zoom,x,y]=parts.map(Number)
    if(parts.length!==3 || parts.some(n=>!n.trim()) || !(zoom>=1 && zoom<=MAX_ZOOM) ||
      !(Math.hypot(x,y)<=8*RADIUS)) return null
    lens={zoom,x,y}
  }
  try {
    const recording=unpack(data.get('actions'),tick+end)
    return {seed,species,id,tick,alpha,light,focus,lens,start,end,rail,speed,automatic,recording,notes}
  } catch { return null }
}

// Rebuild in short batches. Render the first visible frame at the in-point,
// with the lens damped along the same path at the recipient's aspect ratio.
export async function openClip(c:Clip,width:number,height:number,progress?:(percent:number)=>Promise<void>) {
  const {seed,id,species,recording}=c
  const world=species==='paramecium'?divisionSample(seed,id).world:createWorld(seed)
  const origin=world.tick, length=c.tick+c.start-origin
  const subject=world.animals.find(a=>a.id===id && a.species===species)
  if(c.tick<origin || !subject) throw Error('Unknown specimen')
  const feeds=new Map<number,number>()
  for(const [tick,{feed}] of recording.actions) {
    if(tick<origin) throw Error('Invalid action time')
    if(!feed) continue
    const animal=world.animals.find(a=>a.id===feed)
    if(!animal || (animal.species!=='rotifer' && animal.species!=='daphnia') ||
      tick-(feeds.get(feed)??-Infinity)<3/STEP) throw Error('Invalid feeding')
    feeds.set(feed,tick)
  }
  const field=new Field(world), camera=new Camera()
  let deadline=performance.now()+12
  async function until(tick:number,advance:()=>void) {
    while(world.tick<tick) {
      advance()
      if(progress && performance.now()>deadline) {
        await progress(Math.floor((world.tick-origin)*100/length))
        deadline=performance.now()+12
      }
    }
  }
  await until(c.tick,()=>{
    recording.apply(world)
    step(world)
    field.advect(world)
  })
  camera.resize(width,height)
  camera.travel(subject,true,true)
  camera.view.light=c.light/100
  camera.focusOffset=c.focus
  const playback=new Playback(world,field,camera,c.alpha,recording)
  await until(c.tick+c.start,()=>playback.advance())
  playback.openLoop(c)
  if(c.lens) camera.applyInspection(c.lens,c.alpha)
  else camera.update(0,c.alpha)
  return {world,field,camera,playback}
}
