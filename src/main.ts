import './style.css'
import {createElement, createIcons, BookOpen, Captions, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Pause, Play, Maximize, Minimize, Waves, Hand, Minus, Plus,
  ChevronsDown, CircleDot, Sun, Circle, Scan, RotateCcw, Repeat2, Link, Download, ZoomIn, ScanEye, Gauge, StepBack, StepForward, CornerUpLeft, X} from 'lucide'
import {createWorld, clamp, clawTarget, divisionSample, lengths, pose, RADIUS, step, STEP, STRAIN,
  type Animal, type Species, type World} from './sim.ts'
import {WaterStroke, dragThreshold} from './flow.ts'
import {Camera, fieldScale, MAX_ZOOM, toWorld} from './camera.ts'
import {focalPlane, microscope} from './optics.ts'
import {drawingScale, FrameQuality} from './quality.ts'
import {Field, speciesDraw} from './field.ts'
import {Playback, Recording} from './playback.ts'
import {clipLink, observations, openClip, readClip} from './clip.ts'
import {encodeSelection, supportsVideo, type Format} from './export.ts'
import {annotate, type Bounds} from './annotations.ts'
import {bindAnnotationEditor} from './annotationEditor.ts'
import {captureLayout, presetLink, readPreset} from './annotationPresets.ts'
import type {Moment} from './moments.ts'
import {bindTimeline} from './timeline.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const button = (id:string) => $<HTMLButtonElement>('#'+id)
const canvas = $<HTMLCanvasElement>('#lens')
const help = $<HTMLDialogElement>('#help')
const linkDialog = $<HTMLDialogElement>('#linkDialog')
const loading = button('loading')
const annotations = $('#annotations')
const preview = $<HTMLCanvasElement>('#annotationPreview')
const withName = $<HTMLInputElement>('#withName')
const withScale = $<HTMLInputElement>('#withScale')
const withCaptions = $<HTMLInputElement>('#withCaptions')
let previewState:{bounds:Bounds,scale:number,cue?:Moment}|undefined
let notesDirty=false
const noteInputs={name:withName,scale:withScale,captions:withCaptions}
const editor=bindAnnotationEditor(canvas,noteInputs,
  ()=>{notesDirty=true;requestFrame()},p=>copyLink(presetLink(p,camera.follow!.species,location.href),'预设'))
let exporting:AbortController|null=null
const zoom = $<HTMLInputElement>('#zoom')
const slider = $<HTMLInputElement>('#adjustValue')
const settings = $('#settings')
const detail = $('#detail')
const tooltip = $('#hoverName')
const subjects = Array.from(document.querySelectorAll<HTMLButtonElement>('#subjects button'))
const params = new URLSearchParams(location.search)
const seed=Number(params.get('seed'))
let world = createWorld(Number.isFinite(seed) && seed ? seed : 26)
let field = new Field(world)
let recording=new Recording()
let camera = new Camera(), v = camera.view
let live: {world:World,field:Field,camera:Camera,animal:Animal,alpha:number,recording:Recording} | null = null
let playback:Playback|null=null
const labels = {
  volvox:['团藻','Volvox'], paramecium:['草履虫','Paramecium'], rotifer:['轮虫','Rotifera'],
  daphnia:['水蚤','Daphnia'], tardigrade:['水熊虫','Tardigrada']
} as const
let display: ReturnType<typeof microscope>
let paused = false, panMode=false, dirty=true, alpha=0, last=0
const timeline=bindTimeline(()=>paused,jump)
const stroke=new WaterStroke()
let adjustMode: 'light'|'focus'|null = null
let noticeTimer=0
const quality=new FrameQuality()
let frameQuality=1,frameCost=0
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')

function notify(text:string) {
  const notice=$('#notice')
  notice.textContent=text
  notice.hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=window.setTimeout(()=>notice.hidden=true,1800)
}

function drawingSize() {
  const ratio=drawingScale(v.width,v.height,window.devicePixelRatio,frameQuality)
  const width=Math.round(v.width*ratio),height=Math.round(v.height*ratio)
  if(canvas.width!==width) canvas.width=width
  if(canvas.height!==height) canvas.height=height
  previewState=undefined
  invalidate()
}
function sizes() {
  if(exporting) return
  camera.resize(canvas.clientWidth,canvas.clientHeight)
  playback?.reframe()
  drawingSize()
  const radius = RADIUS*v.scale/v.zoom
  const compact=v.height<=620 && v.width>520
  const bottom = Math.min(v.height*v.axis + .976*radius+clamp(v.height*.049,16,66),v.height-$('#subjects').offsetHeight-parseFloat(getComputedStyle($('#subjects')).bottom)-(compact?48:66))
  $('#app').style.setProperty('--dive',bottom+'px')
}

function portraits() {
  const dim=168
  canvas.width=canvas.height=dim
  const factors={volvox:139,paramecium:192,rotifer:293,daphnia:510,tardigrade:362}
  const angles={volvox:0,paramecium:.86,rotifer:.85,daphnia:.68,tardigrade:.51}
  for(const item of subjects.slice(1)) {
    const key=item.dataset.key as Species, output=item.querySelector('canvas')!
    output.width=output.height=dim
    const animal=world.animals.find(a=>a.species===key)!
    const scale=dim/factors[key]
    const g=display.mesh
    g.reset(scale)
    g.transform(0,key==='tardigrade'?14:0,angles[key],1,0)
    speciesDraw[key](g,animal,{...animal,phase:1.77},.4)
    display.render({x:0,y:0,width:dim,height:dim,axis:.5,scale,zoom:26,focus:0,light:1.04},world,0)
    output.getContext('2d')!.drawImage(canvas,0,0)
  }
}

function status(a:Animal) {
  if(a.alarm>0) return {
    paramecium:a.division?'分裂暂停，避开水流':a.dart?'尾部受扰，加速前游':a.alarm>.86?'反向划动，向后退避':'改变方向，避开水流',
    daphnia:a.swallowed?'跳跃避让，继续吞咽':'加快划动触角，跳跃避让',
    tardigrade:'收拢足肢，抓紧藻丝',
    rotifer:a.swallowed?'收缩身体，继续吞咽':'受水流惊扰，缩回轮冠',
    volvox:'随水流翻滚'
  }[a.species]
  switch(a.species) {
    case 'rotifer':
      if(a.contraction>.11) return '缓慢伸展轮冠'
      if(a.swallowed>2.95) return '藻细胞进入胃部'
      if(a.swallowed>1.48) return '吞咽，沿消化道输送'
      if(a.swallowed>.69) return '咀嚼器挤压藻细胞'
      if(a.swallowed>0) return '口部捕获藻细胞'
      if(a.prey) return '纤毛将藻细胞卷向口部'
      if(a.rest>0 && a.meals) return '消化刚摄入的藻细胞'
      return '轮冠展开，滤食水中微粒'
    case 'paramecium':
      if(a.daughter) return '分裂完成，两个子体分开'
      if(a.division>=.81) return '分裂沟加深，胞质桥收窄'
      if(a.division>=.56) return '大核分开，腰部缢缩'
      if(a.division>=.31) return '大核中部收窄，新口沟形成'
      if(a.division) return '胞体伸长，大核拉长'
      if(live && a===world.animals[0] && !a.fissions) return '已摄食的样本，即将分裂'
      return a.rest?'摄入藻细胞':'纤毛摆动，游动觅食'
    case 'daphnia':
      if(a.swallowed>1.26) return '藻细胞进入中肠'
      if(a.swallowed) return '吞咽，藻细胞通过食道'
      if(a.filtering>STRAIN+.61) return '食物沿腹侧食物沟移向口部'
      if(a.filtering>=STRAIN) return '滤毛截住藻细胞'
      if(a.prey) return '胸肢扇动，水流带入绿藻'
      if(a.rest) return world.events.findLast(e=>e.actor===a.id && e.kind!=='release')?.kind==='graze'?
        '消化刚摄入的藻细胞':'藻细胞随水流脱离'
      return Math.sin(a.phase)>.36?'触角后划，向前游动':'收回触角，缓慢滑行'
    case 'tardigrade':{
      if(a.contraction>.32) return '重新伸展足肢'
      if(!playback) return '用足爪攀附藻丝'
      const {phase,stride,lift}=clawTarget(a,pose(a,alpha),3,true,a.age)
      if(phase>.82 && lift>.15) return '前足回落，靠近藻丝'
      if(phase>.82 || phase<.078) return '前爪落下，钩住藻丝'
      if(phase>.62) return stride<0?'抬起前足，向后探伸':'抬起前足，向前探伸'
      return stride<0?'爪尖抓牢，身体后移':'爪尖抓牢，身体前移'
    }
    case 'volvox':return playback?'子群体随母群体转动':'球形群体缓慢旋转'
  }
}

function travel(to:'pond'|'home'|Animal,closeup=false) {
  stroke.clear()
  closePanel()
  camera.travel(to,reducedMotion.matches,closeup)
  setPlayback(camera.closeup?new Playback(world,field,camera,alpha,recording):null)
  tooltip.hidden=true
  if(to==='home') setMode(false)
  invalidate()
}

function observeDivision(animal:Animal) {
  if(!live) {
    live={world,field,camera,animal,alpha,recording}
    camera=new Camera()
    v=Object.assign(camera.view,v)
    camera.resize(v.width,v.height)
  }
  const sample=divisionSample(world.seed,live.animal.id)
  world=sample.world
  field=new Field(world)
  recording=new Recording()
  alpha=last=0
  travel(sample.subject,true)
}
function restore() {
  if(!live) return
  const saved=live
  setPlayback(null)
  world=saved.world; field=saved.field; recording=saved.recording
  alpha=saved.alpha; last=0
  live=null
  return saved
}
function resume() {
  const saved=restore()
  if(!saved) return
  // Deep links start at the surface. An observer already at the microscope
  // returns to the original hand-picked focal plane, offset and magnification.
  if(saved.camera.follow!==saved.animal) return travel(saved.animal)
  closePanel()
  const from=v
  camera=saved.camera
  v=camera.view
  camera.resize(from.width,from.height)
  if(!paused && !reducedMotion.matches) camera.flyFrom(from)
  tooltip.hidden=true
  invalidate()
}
function needsNewSample(a:Animal) {
  return !!live && !camera.closeup && (a!==world.animals[0] || (a.fissions>0 && !a.daughter))
}
function leave() {
  if(live) choose('pond')
  else {
    camera.detach()
    setPlayback(null)
  }
  invalidate()
}
function choose(key:string) {
  restore()
  const a=world.animals.find(o=>o.species===key || observations[o.species][0]===key)
  if(a && key==='division') observeDivision(a)
  else if(a) travel(a,key!==a.species)
  else travel(key==='pond'?'pond':'home')
}

function updateText(el:HTMLElement|Text,text:string) {
  if(el.textContent!==text) el.textContent=text
}
let lastSelected: string | undefined
let lastZoom=0
function updateUI() {
  const follow=camera.follow
  const surface=v.zoom<1.7 && !camera.flight
  const key=follow?.species || (surface?'home':'')
  if(dirty || lastZoom!==v.zoom) {
    const log=Math.log(v.zoom)/Math.log(MAX_ZOOM)
    const zoomText=(Math.round(v.zoom*(v.zoom<10?10:1))/(v.zoom<10?10:1))+'×'
    const scale=fieldScale(v)
    if(!zoom.matches(':active') && Math.abs(zoom.valueAsNumber-log*1000)>=1) zoom.value=String(log*1000)
    if(zoom.getAttribute('aria-valuetext')!==zoomText) zoom.setAttribute('aria-valuetext',zoomText)
    $('#indicator').style.bottom=100*log+'%'
    updateText($('#zoomText'),zoomText)
    button('minus').toggleAttribute('disabled',camera.target.zoom<1.0001)
    button('plus').toggleAttribute('disabled',camera.target.zoom>=MAX_ZOOM-.001)
    updateText($('#distance'),scale.label)
    $('#scaleBar').style.width=scale.width+'px'
    lastZoom=v.zoom
  }
  $('#dive').toggleAttribute('hidden',!!follow || !surface || v.zoom>1.08)
  $('#modes').toggleAttribute('hidden',v.zoom<1.74 && !playback)
  if(playback) {
    button('previous').toggleAttribute('disabled',!playback.canBack)
    if(paused) updateText($('#timecode'),playback.elapsed(alpha).toFixed(3)+' s')
  }
  if (key!==lastSelected) {
    for(const b of subjects) b.setAttribute('aria-pressed',String(b.dataset.key===key))
    lastSelected=key
  }
  detail.toggleAttribute('hidden',!follow || !!camera.flight && !camera.flight.same)
  if(follow && !detail.hidden) {
    const [name,latin]=labels[follow.species]
    updateText($('#detail h2'),name)
    updateText($('#detail em'),latin)
    updateText($('.activity output'),status(follow))
    const closeup=button('closeup')
    const repeat=needsNewSample(follow)
    updateText($('#closeup span'),camera.inspecting?'恢复跟拍':repeat?'重看分裂':observations[follow.species][1])
    const active=String(camera.closeup)
    if(closeup.ariaPressed!==active) closeup.ariaPressed=active
    button('resume').toggleAttribute('hidden',!live)
    button('feed').toggleAttribute('hidden',follow.species!=='rotifer' && follow.species!=='daphnia')
    button('feed').toggleAttribute('disabled',paused || !!world.feedRequested || world.tick-(follow.lastFeed??-Infinity)<3*60)
  }
}

function togglePlay() {
  paused=!paused
  setMode(panMode)
  const b=button('play')
  const label=paused?'继续':'暂停'
  b.title=label+'（空格）'
  b.setAttribute('aria-label',label)
  b.replaceChildren(createElement(paused? Play:Pause))
  last=0
  invalidate()
}

function showSpeed() {
  if(!playback) return
  const text=playback.speed+'×'
  updateText($('#speed span'),text)
  const speed=button('speed')
  speed.title='播放速度 '+text+'，点击切换（S）'
  speed.setAttribute('aria-label','播放速度 '+text)
  speed.classList.toggle('slow',playback.speed<1)
}
function changeSpeed() {
  playback?.cycleSpeed()
  showSpeed()
}
function setPlayback(next:Playback|null) {
  if(playback===next) return
  stroke.clear()
  editor.setClip()
  if(!annotations.hidden) editor.show(false)
  const changed=!!playback!==!!next
  playback?.finish()
  playback=next
  timeline.connect(next)
  showSpeed()
  if(!changed) return
  // Keep a single play button and a single step button across both layouts.
  const play=button('play'), advance=button('advance')
  $('#playback').hidden=!next
  $('#clipActions').hidden=!next
  if(next) button('speed').before(play,advance)
  else {
    button('fullscreen').before(play)
    button('move').before(advance)
  }
  setMode(panMode)
}
function replay() {
  if(!playback || help.open) return
  playback.replay()
  jump(0,true)
}
function jump(frame:number,play=false) {
  if(!playback || help.open) return
  stroke.clear()
  playback.seek(frame)
  alpha=playback.startAlpha
  if(paused===play) togglePlay()
  showSpeed()
  tooltip.hidden=$('#notice').hidden=true
  last=0
  invalidate()
}
function toggleLoop() {
  const p=playback
  if(!p || help.open) return
  if(p.loop) {
    p.clearLoop()
    showSpeed()
    invalidate()
    return
  }
  const length=2/STEP
  const start=clamp(p.position-.8/STEP,p.start,p.end-length)
  p.select(start,start+length)
  jump(start,true)
}
function shareClip(withNotes=false) {
  const clip=playback?.clip
  if(!clip) return
  let url:string
  try {
    url=clipLink(clip,location.href,withNotes?captureLayout(noteInputs,editor.layout):undefined)
  } catch {
    notify('观察记录过长，无法生成片段链接')
    return
  }
  if(withNotes) {
    editor.show(false)
    button('annotate').focus({preventScroll:true})
  }
  copyLink(url,withNotes?'带标注的片段':'片段')
}
async function copyLink(url:string,kind:'片段'|'带标注的片段'|'预设') {
  try {
    await navigator.clipboard.writeText(url)
    notify(kind+'链接已复制')
  } catch {
    const input=$<HTMLInputElement>('#linkDialog input')
    $('#linkTitle').textContent='手动复制'+kind+'链接'
    input.ariaLabel=kind+'链接'
    input.value=url
    linkDialog.showModal()
    input.select()
  }
}

function previewAnnotations() {
  const changed=notesDirty || !previewState
  notesDirty=false
  // A local preset can switch off every note. Keep the shared clip's clean
  // view in that case so the normal specimen labels don't reappear.
  if(!playback || !(editor.shared || withName.checked || withScale.checked || withCaptions.checked)) {
    if(!preview.hidden) {
      editor.update({})
      preview.hidden=true
      preview.width=0
      previewState=undefined
    }
    return
  }
  const hidden=preview.ariaHidden==='true'
  const cue=!hidden && withCaptions.checked?playback.caption(alpha):undefined
  const scale=withScale.checked?v.scale:0
  if(!previewState) {
    preview.width=canvas.width
    preview.height=canvas.height
    preview.hidden=false
    // Reserve the scrub hint above the labels. Changing the drawing surface
    // would move the tracking camera and also remap water gestures.
    const top=$('#modes').getBoundingClientRect().bottom+40
    const bottom=Math.min($('#subjects').getBoundingClientRect().top,$('#adjust').getBoundingClientRect().top)-14
    const style=$('#app').style
    style.setProperty('--notes-top',top+'px')
    style.setProperty('--notes-bottom',bottom+'px')
    const zoom=$('#magnification').getBoundingClientRect()
    const left=zoom.left-($('#ruler').offsetWidth?65:8)
    previewState={bounds:{top,bottom,rail:{left,top:zoom.top-7,bottom:zoom.bottom+7}},scale,cue}
  }
  if(hidden) return
  const options={name:withName.checked?labels[camera.follow!.species]:undefined,
    scale:withScale.checked,captions:withCaptions.checked,layout:editor.layout,bounds:previewState.bounds}
  if(!dirty && !changed && previewState.scale===scale && previewState.cue===cue) return options
  previewState.scale=scale
  previewState.cue=cue
  const ctx=preview.getContext('2d')!
  ctx.clearRect(0,0,preview.width,preview.height)
  editor.update(annotate(ctx,v,options,cue))
  const distance=options.scale && fieldScale(v,editor.layout.scale?.size).label
  const label=['导出标注预览',options.name?.[0],distance,cue?.description].filter(Boolean).join('，')
  if(preview.ariaLabel!==label) preview.ariaLabel=label
  return options
}

async function saveClip(format:Format) {
  const p=playback
  if(!p?.loop || exporting) return
  const {start,end}=p.loop
  const name=labels[camera.follow!.species]
  const options=previewAnnotations()
  const file='微观宇宙-'+name[0]+'-'+(start*STEP).toFixed(3)+'-'+(end*STEP).toFixed(3)+'s-'+p.speed+'x.'+format
  const job=exporting=new AbortController()
  const app=$('#app')
  app.inert=true
  app.classList.add('exporting')
  loading.onclick=()=>job.abort()
  // Replacing the pressed text node between down and up drops clicks in WebKit.
  const message=document.createTextNode('')
  loading.replaceChildren(message)
  const progress=(n:number)=>updateText(message,'正在导出 '+format.toUpperCase()+' '+n+'% · 取消')
  progress(0)
  loading.hidden=false
  try {
    // A short-lived rendering budget must not lower the saved resolution.
    if(frameQuality!==1) { frameQuality=1; drawingSize() }
    const blob=await encodeSelection(format,p,canvas,draw,job.signal,progress,options)
    job.signal.throwIfAborted()
    const link=document.createElement('a')
    link.download=file
    const url=link.href=URL.createObjectURL(blob)
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
    notify('已生成 '+format.toUpperCase())
  } catch {
    notify(job.signal.aborted?'已取消导出':format==='mp4'?'视频导出失败，请尝试 GIF':'GIF 导出失败，请缩短选区后重试')
  } finally {
    exporting=null
    loading.hidden=true
    loading.onclick=null
    app.inert=false
    app.classList.remove('exporting')
    last=0
    frameQuality=paused?1:quality.scale
    sizes()
  }
}

function recordInput() {
  if(playback) playback.record()
  else recording.record(world)
}
function advance() {
  step(world)
  field.advect(world)
}
function singleFrame(direction:1|-1) {
  if(help.open || (!playback && (!paused || v.zoom<1.74))) return
  if(direction===-1 && !playback?.canBack) return
  if(!paused) togglePlay()
  if(playback) {
    camera.flight=null
    alpha=playback.move(alpha+direction)
  }
  else advance()
  tooltip.hidden=true
  invalidate()
}
function setMode(pan:boolean) {
  panMode=pan
  const moving=pan || paused
  button('stir').hidden=paused && !playback
  button('advance').hidden=!paused && !playback
  $('#timecode').hidden=!paused || !playback
  button('stir').setAttribute('aria-pressed',String(!moving))
  button('move').setAttribute('aria-pressed',String(moving))
  canvas.style.cursor=moving?'grab':'default'
}

function closePanel() {
  if(!adjustMode) return
  button(adjustMode).setAttribute('aria-expanded','false')
  settings.hidden=true
  adjustMode=null
}
function adjust() {
  const value=slider.valueAsNumber
  const lighting=adjustMode==='light'
  if(lighting) v.light=value/100
  else camera.focusOffset=value
  $('#value').textContent=lighting ? value+'%' : (value>0?'+':'')+value+' μm'
  invalidate()
}
function showPanel(mode:'light'|'focus') {
  const old=adjustMode
  closePanel()
  if(mode===old) return
  adjustMode=mode
  button(mode).setAttribute('aria-expanded','true')
  settings.hidden=false
  const lighting=mode==='light'
  $('#settings label').textContent=lighting?'光照强度':'焦面偏移'
  slider.min=lighting?'25':'-170'
  slider.max=lighting?'185':'170'
  slider.value=String(lighting?v.light*100:camera.focusOffset)
  adjust()
}

function hit(x:number,y:number,touch=false):Animal|undefined {
  const at=toWorld(v,x,y)
  const minRadius=touch?19/v.scale:0
  let score=Infinity, winner
  for(const a of world.animals) {
    const p=pose(a,alpha),dx=at.x-p.x,dy=at.y-p.y
    const u=Math.cos(p.a)*dx+Math.sin(p.a)*dy, q=-Math.sin(p.a)*dx+Math.cos(p.a)*dy
    const length=lengths[a.species]*a.size
    const rw=length*(a.species==='volvox'?.5:.54)*(1-.44*p.contraction)+51*a.division*a.size+6/v.scale
    const rh=length*({volvox:.5,paramecium:.19,daphnia:.31,tardigrade:.27,rotifer:.185}[a.species])+7/v.scale
    const d=(u/Math.max(minRadius,rw))**2+(q/Math.max(minRadius,rh))**2
    const value=d+Math.abs(p.z-focalPlane(v))*.009
    if(d<1 && value<score) {score=value;winner=a}
  }
  return winner
}
function clickField(x:number,y:number,touch:boolean) {
  const at=toWorld(v,x,y)
  if(v.zoom<2.16) {
    if(Math.hypot(at.x,at.y)<RADIUS*1.12) travel('pond')
  } else {
    const a=hit(x,y,touch)
    if(a) travel(a)
    else if(camera.follow) leave()
  }
}

function zoomBy(factor:number, x?:number,y?:number) {
  const anchor = x!==undefined && y!==undefined ? toWorld(v,x,y) : null
  const centered = anchor && v.zoom<1.74 && Math.hypot(anchor.x,anchor.y)>RADIUS*.89
  camera.zoomTo((camera.flight || camera.closeup?v.zoom:camera.target.zoom)*factor,centered?undefined:x,centered?undefined:y)
  invalidate()
  tooltip.hidden=true
}

const pointers=new Map<number,{x:number,y:number,time:number}>()
let dragged=false,multitouch=false,down={x:0,y:0,time:0}
let hoverX=0, hoverY=0, hovered:Animal|undefined
function fingerPair() {
  if(pointers.size<2) return
  const [a,b]=pointers.values()
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)}
}
let pair:ReturnType<typeof fingerPair>,pinchPending=false
// The browser reports one move per finger. Sample the pair together to
// avoid a transient zoom (and a clipped scale at 400×) on a parallel drag.
function flushPinch() {
  if(!pinchPending) return
  pinchPending=false
  const next=fingerPair()
  if(pair && next && pair.span>5 && next.span>5 &&
    (pair.x!==next.x || pair.y!==next.y || pair.span!==next.span)) {
    camera.pinch(pair,next,next.span/pair.span)
    invalidate()
  }
  pair=next
}
function cancelPointers() {
  pointers.clear()
  pair=undefined
  pinchPending=false
  stroke.clear()
}
function pointerInput() {
  let dismissingAnnotations=false
  canvas.onwheel=(e)=>{
    e.preventDefault()
    if(editor.dragging) return
    const k=e.deltaMode===1?15:e.deltaMode===2?v.height:1
    zoomBy(Math.exp(clamp(-e.deltaY*k*(e.ctrlKey?.012:.0023),-.62,.62)),e.clientX,e.clientY)
  }
  canvas.oncontextmenu=(e)=>e.preventDefault()
  canvas.onpointerdown=e=>{
    // A second finger must not turn an annotation drag into a camera pan.
    if(editor.dragging) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    tooltip.hidden=true
    canvas.setPointerCapture(e.pointerId)
    flushPinch()
    const point={x:e.clientX,y:e.clientY,time:e.timeStamp}
    pointers.set(e.pointerId,point)
    if(pointers.size===1) {
      down=point
      dismissingAnnotations=!annotations.hidden
      dragged=false
      multitouch=false
    } else {
      stroke.clear()
      dragged=true
      multitouch=true
      pair=fingerPair()
    }
  }
  canvas.onpointermove=e=>{
    const x=e.clientX,y=e.clientY, p=pointers.get(e.pointerId)
    if(!p) {
      if(e.pointerType!=='mouse') return
      const at=toWorld(v,x,y)
      hoverX=x; hoverY=y
      hovered=v.zoom>=2.16?hit(x,y):undefined
      const clickable=hovered || (v.zoom<2.16 && Math.hypot(at.x,at.y)<RADIUS*1.12)
      canvas.style.cursor=paused||panMode||e.shiftKey?'grab':clickable?'pointer':'default'
      tooltip.hidden=!hovered || hovered===camera.follow || !!camera.flight
      if(hovered && !tooltip.hidden) {
        tooltip.textContent=labels[hovered.species][0]
        tooltip.style.left=Math.min(x+15,v.width-92)+'px'
        tooltip.style.top=Math.min(y+16,v.height-52)+'px'
      }
      return
    }
    const next={x,y,time:e.timeStamp}
    pointers.set(e.pointerId,next)
    if(pointers.size>1) {
      pinchPending=true
      requestFrame()
      return
    }
    const start=dragged?p:down
    const dx=x-start.x,dy=y-start.y
    if(!dragged && Math.hypot(dx,dy)<(e.pointerType==='touch'?8:dragThreshold)) return
    if(multitouch && !dx && !dy) return
    // After lifting one finger the other still controls the lens. Stirring
    // only starts on a fresh single-finger gesture.
    if(multitouch || panMode || e.shiftKey || e.buttons===2 || paused) {
      stroke.end()
      camera.pan(dx,dy,multitouch || !!live)
      canvas.style.cursor='grabbing'
    } else {
      let from=start
      if(dragged) for(const sample of e.getCoalescedEvents?.()??[]) {
        if(sample.timeStamp<=from.time || sample.timeStamp>=next.time) continue
        const at={x:sample.clientX,y:sample.clientY,time:sample.timeStamp}
        stroke.move(from,at)
        from=at
      }
      stroke.move(from,next)
    }
    dragged=true
    invalidate()
  }
  canvas.onpointerleave=()=>{tooltip.hidden=true}
  function release(e:PointerEvent) {
    if(!pointers.has(e.pointerId)) return
    flushPinch()
    pointers.delete(e.pointerId)
    pair=fingerPair()
    if(playback?.preparing) requestFrame()
    if(e.type==='pointerup') {
      stroke.end()
      if(e.button===0 && !dragged && !dismissingAnnotations && !pointers.size)
        clickField(e.clientX,e.clientY,e.pointerType==='touch')
    } else stroke.clear()
    canvas.style.cursor=paused||panMode?'grab':'default'
  }
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release
  window.addEventListener('blur',cancelPointers)
}

function controls() {
  createIcons({icons:{BookOpen,Captions,Check,ChevronLeft,ChevronRight,Eye,EyeOff,Pause,Maximize,Waves,Hand,Minus,Plus,ChevronsDown,CircleDot,Sun,Circle,Scan,RotateCcw,Repeat2,Link,Download,ZoomIn,ScanEye,Gauge,StepBack,StepForward,CornerUpLeft,X}})
  for(let i=0;i<=35;i++){
    const tick=document.createElement('i')
    tick.style.bottom=i/35*100+'%'
    if(i%5===0) tick.className='major'
    $('#ticks').append(tick)
  }
  for(const b of subjects) b.onclick=()=>choose(b.dataset.key!)
  help.onclose=linkDialog.onclose=requestFrame
  button('guide').onclick=()=>help.showModal()
  button('close').onclick=()=>help.close()
  help.onclick=e=>{
    const b=help.getBoundingClientRect()
    if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) help.close()
  }
  button('dive').onclick=()=>travel('pond')
  button('play').onclick=togglePlay
  button('previous').onclick=()=>singleFrame(-1)
  button('advance').onclick=()=>singleFrame(1)
  button('replay').onclick=replay
  button('loop').onclick=toggleLoop
  button('share').onclick=()=>shareClip()
  button('shareAnnotated').onclick=()=>shareClip(true)
  button('gif').onclick=()=>saveClip('gif')
  button('mp4').onclick=()=>saveClip('mp4')
  supportsVideo().then(ok=>button('mp4').hidden=!ok)
  button('speed').onclick=changeSpeed
  button('stir').onclick=()=>setMode(false)
  button('move').onclick=()=>setMode(true)
  button('light').onclick=()=>showPanel('light')
  button('focus').onclick=()=>showPanel('focus')
  button('reset').onclick=()=>{slider.value=adjustMode==='light'?'100':'0';adjust()}
  slider.oninput=adjust
  button('closeup').onclick=()=>{
    const a=camera.follow
    if(!a) return
    if(camera.inspecting) {
      camera.resumeCloseup(reducedMotion.matches)
      invalidate()
    } else if(a.species==='paramecium' && (!live || needsNewSample(a))) observeDivision(a)
    else travel(a,!camera.closeup)
  }
  button('resume').onclick=resume
  button('feed').onclick=()=>{
    if(!paused && camera.follow) {
      world.feedRequested=camera.follow
      recordInput()
      notify('已放入一颗绿藻')
    }
  }
  button('plus').onclick=()=>zoomBy(1.6)
  button('minus').onclick=()=>zoomBy(1/1.6)
  let touchZoom=false
  zoom.onpointerdown=e=>{touchZoom=e.pointerType==='touch'}
  zoom.onpointerup=zoom.onpointercancel=()=>{touchZoom=false}
  zoom.oninput=()=>{
    camera.zoomTo(MAX_ZOOM**(zoom.valueAsNumber/1000),undefined,undefined,touchZoom)
    invalidate()
  }
  button('leave').onclick=leave
  const fullscreen=button('fullscreen')
  fullscreen.hidden=!document.fullscreenEnabled
  fullscreen.onclick=async()=>{
    try{
      if(document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{ notify('当前窗口无法切换全屏') }
  }
  document.onfullscreenchange=()=>{
    fullscreen.title=document.fullscreenElement?'退出全屏':'全屏'
    fullscreen.setAttribute('aria-label',fullscreen.title)
    fullscreen.replaceChildren(createElement(document.fullscreenElement?Minimize:Maximize))
  }
  function dismissAnnotations(e:Event) {
    if(!annotations.hidden && !(e.target as Element).closest('#annotate,#annotations,#annotationTargets')) editor.show(false)
  }
  document.addEventListener('pointerdown',e=>{
    if(!(e.target as HTMLElement).closest('#adjust')) closePanel()
    dismissAnnotations(e)
  })
  // A link opens the save prompt without taking focus. Tab must be able to
  // cross the preceding toolbar buttons to reach it.
  document.addEventListener('focusin',e=>{if(!editor.offering) dismissAnnotations(e)})
  // A mouse click should leave Space available for pausing. Tab retains native button activation.
  document.addEventListener('click',e=>{
    if(e.detail && document.activeElement instanceof HTMLButtonElement && !help.open) document.activeElement.blur()
  })
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||help.open||linkDialog.open) return
    if($('#app').inert) {
      if(e.key==='Escape') loading.click()
      return
    }
    if(!annotations.hidden && (!editor.offering || e.key==='Escape')) {
      if(e.key==='Escape') {
        editor.show(false)
        button('annotate').focus({preventScroll:true})
      }
      return
    }
    if(e.key==='Escape'){
      if(adjustMode) closePanel()
      else if(camera.follow) leave()
      else travel('home')
    }
    if(e.code==='Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      if(!e.repeat) togglePlay()
    }
    if(e.target instanceof HTMLInputElement &&
      !(e.target.closest('#timeline') && ['KeyL','KeyS','KeyR'].includes(e.code))) return
    if(e.key==='ArrowRight' && (paused || playback)) {e.preventDefault();singleFrame(1)}
    if(playback) {
      if(e.key==='ArrowLeft') {e.preventDefault();singleFrame(-1)}
      if(!e.repeat && e.code==='KeyS') changeSpeed()
      if(!e.repeat && e.code==='KeyR') replay()
      if(!e.repeat && e.code==='KeyL') toggleLoop()
    }
    if(e.key==='=' || e.key==='+') zoomBy(1.4)
    if(e.key==='-') zoomBy(1/1.4)
    if(e.key==='Home') choose('home')
  })
  window.addEventListener('resize',sizes)
  window.addEventListener('hashchange',e=>{
    const shared=/^#(clip|preset)=/
    if(shared.test(location.hash) || shared.test(new URL(e.oldURL).hash)) location.reload()
  })
  pointerInput()
}

function draw(w:World,f:Field,lens:Camera,phase:number,relief=0) {
  const time=Math.max(0,w.tick-1+phase)*STEP
  f.render(display.mesh,w,lens.view,time,phase,lens.follow?.id||0,relief)
  display.render(lens.view,w,time)
}

let frameId:number|undefined, surfaceTimer=0
let ready=false,lost=false,refine=false,interval=0
const touch=matchMedia('(pointer: coarse)')

// A settled pause has no animation clock. Input can also interrupt the
// slower glint on the leaf without waiting for its next scheduled paint.
function requestFrame() {
  if(surfaceTimer) {
    clearTimeout(surfaceTimer)
    surfaceTimer=0
  }
  if(frameId==null && ready && !document.hidden && !lost && !exporting)
    frameId=requestAnimationFrame(frame)
}
function invalidate() {
  dirty=true
  requestFrame()
}
function movingLens() {
  const t=camera.target
  return !!camera.flight || (!camera.closeup &&
    Math.abs(v.x-t.x)+Math.abs(v.y-t.y)+Math.abs(v.zoom-t.zoom)+(!camera.follow?Math.abs(v.focus-camera.focusGoal):0)>.0002)
}
function frame(now:number) {
  if(exporting) { frameId=undefined; return }
  const start=performance.now()
  if(live && !camera.follow) restore()
  flushPinch()
  const elapsed=last?now-last:0
  const dialog=help.open || linkDialog.open
  const freeze=paused || editor.dragging || dialog
  const speed=playback?.speed??1
  const moving=movingLens()
  // At half speed one simulation step lasts 33 ms. Preserve at least
  // one paint per step. Gestures and lens moves get the next refresh.
  if(touch.matches && !freeze && !dirty && !notesDirty && !moving && !pointers.size &&
    !stroke.active && !world.feedRequested && elapsed>0) {
    if(speed<1) interval=1000/30
    if(elapsed<(speed<1?30:10)) {
      frameId=requestAnimationFrame(frame)
      return
    }
  }
  const dt=paused && elapsed>250?STEP:clamp(elapsed/1000,0,.16)
  last=now
  if(freeze) stroke.clear()
  else {
    alpha+=dt*speed/STEP
    // A slow paint can span several simulation steps. Assign each impulse
    // to its own step before recording, rather than the next rendered frame.
    while(stroke.active && alpha>=1) {
      if(stroke.apply(world,v,now-(alpha-1)*STEP*1000/speed)) recordInput()
      if(playback) playback.move(1)
      else advance()
      alpha--
    }
    if(playback) alpha=playback.move(alpha)
    else while(alpha>=1) {
      advance()
      alpha-=1
    }
    if(stroke.active && stroke.apply(world,v,now)) recordInput()
  }
  const update=!freeze || moving || dirty
  const redraw=update || refine
  if(redraw) {
    // The final sharp pass of a paused gesture must reuse the exact lens,
    // including the subpixel remainder of a damped wheel or slider move.
    // The time between two glints belongs to the water, not to a dive
    // or wheel gesture that just began.
    if(update) camera.update(interval && v.zoom===1 && moving?Math.min(dt,STEP):dt,alpha,freeze)
    const relief=quality.sample(freeze && (!paused || camera.closeup)?0:elapsed,
      frameCost,v.zoom,freeze,interval,camera.closeup && !camera.flight)
    // Resize just before painting, without resetting the camera or timeline.
    const scale=paused?1:quality.scale
    if(scale!==frameQuality) {frameQuality=scale;drawingSize()}
    // Target subpixel filament detail on touch screens. Held frames and
    // exports use the full tessellation.
    draw(world,field,camera,alpha,touch.matches && !freeze?Math.max(.4,relief):relief)
    updateUI()
    previewAnnotations()
    if(!tooltip.hidden && hit(hoverX,hoverY)!==hovered) {
      tooltip.hidden=true
      canvas.style.cursor=paused||panMode?'grab':'default'
    }
    dirty=false
    refine=freeze && relief>0
  } else if(notesDirty) previewAnnotations()
  if(playback) {
    const count=playback.moments.length
    if(!pointers.size && !dialog && playback.preparing) {
      // Leave room for compositing, especially while the lens is moving.
      const spare=12-(performance.now()-start)
      if(spare>0) playback.prepare(Math.min(4,spare))
    }
    if(redraw || count!==playback.moments.length) timeline.draw(alpha)
  }
  frameCost=performance.now()-start
  frameId=undefined
  interval=0
  if(freeze && !refine && !movingLens() && (dialog || paused && (!playback?.preparing || pointers.size))) {
    // Retain short intervals between paused pinch samples. Resuming
    // playback or closing a modal starts from a fresh clock.
    if(dialog) last=0
    return
  }
  if(!freeze && v.zoom===1 && !camera.follow && !movingLens() && !pointers.size &&
    !stroke.active && !world.eddies.length && !world.wakes.length) {
    // Only the slow reflection changes at the surface. The next frame
    // integrates all elapsed fixed steps, including invisible animals.
    interval=1000/15
    surfaceTimer=window.setTimeout(requestFrame,56)
  } else requestFrame()
}

async function loadClip() {
  const c=readClip(new URL(location.href))
  if(!c) {
    notify('片段链接无效')
    return false
  }
  let cancelled=false
  const since=performance.now()
  $('#app').inert=true
  loading.onclick=()=>{cancelled=true}
  try {
    const scene=await openClip(c,v.width,v.height,async percent=>{
      if(performance.now()-since>300) {
        loading.hidden=false
        loading.textContent='正在还原片段 '+percent+'% · 取消'
      }
      await new Promise(resolve=>setTimeout(resolve,0))
      if(cancelled) throw Error('Cancelled')
    })
    if(c.species==='paramecium') {
      const animal=world.animals.find(a=>a.id===c.id)!
      live={world,field,camera,animal,alpha,recording}
    }
    world=scene.world
    field=scene.field
    camera=scene.camera
    v=camera.view
    recording=c.recording
    alpha=c.alpha
    setPlayback(scene.playback)
    if(c.notes) editor.setClip({...c.notes,title:labels[c.species][0]+' · 片段布局'})
    sizes()
    return true
  } catch {
    notify(cancelled?'已取消还原':'片段链接无效')
    return false
  } finally {
    loading.hidden=true
    loading.onclick=null
    $('#app').inert=false
  }
}

function loadPreset() {
  const p=readPreset(location.hash)
  if(!p || !playback) {
    notify('预设链接无效')
    return
  }
  // Start at a real cue so a captions-only preset is visible immediately.
  while(!playback.moments.length && playback.position<playback.end) playback.advance()
  const start=playback.moments[0]?.frame??0
  playback.select(start,start+2/STEP)
  jump(start,true)
  editor.receive(p)
}

async function start() {
  controls()
  const image=$<HTMLImageElement>('#lotus')
  // The standalone build embeds a large data URL. Parse it once on the
  // two surfaces, outside the thumbnail's animated border style.
  canvas.style.backgroundImage=$('.sample.bead').style.backgroundImage=`url("${image.src}")`
  await image.decode()
  display=microscope(canvas,image)
  portraits()
  sizes()
  // Interpolation starts at the previous pose. Prepare the first pair before
  // a deep link records frame zero, so the first single step visibly moves.
  advance()
  // Visibility and context events can arrive in either order. Resume a
  // single clock only when both the page and the optical planes are ready.
  function syncClock() {
    if(frameId!=null) cancelAnimationFrame(frameId)
    frameId=undefined
    cancelPointers()
    last=0
    invalidate()
  }
  document.addEventListener('visibilitychange',syncClock)
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    lost=true
    exporting?.abort()
    syncClock()
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    display=microscope(canvas,image)
    lost=false
    syncClock()
  })
  const entry=params.get('view')
  const shared=location.hash.startsWith('#clip=') && await loadClip()
  if(!shared && entry) choose(entry)
  if(location.hash.startsWith('#preset=')) loadPreset()
  ready=true
  syncClock()
}
start().catch(error=>{
  console.error(error)
  $('#notice').hidden=false
  $('#notice').textContent='显微视野加载失败，请检查浏览器图形加速并刷新。'
})
