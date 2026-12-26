import './style.css'
import {createElement, createIcons, BookOpen, Pause, Play, Maximize, Minimize, Waves, Hand, Minus, Plus,
  ChevronsDown, CircleDot, Sun, Circle, Scan, RotateCcw, ZoomIn, ScanEye, Focus, StepForward, X} from 'lucide'
import {createWorld, clamp, lengths, pose, RADIUS, step, STEP, stir, type Animal, type Species} from './sim.ts'
import {Camera, fieldScale, MAX_ZOOM, toWorld} from './camera.ts'
import {microscope} from './optics.ts'
import {Field, speciesDraw} from './field.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const button = (id:string) => $<HTMLButtonElement>('#'+id)
const canvas = $<HTMLCanvasElement>('#lens')
const help = $<HTMLDialogElement>('#help')
const zoom = $<HTMLInputElement>('#zoom')
const slider = $<HTMLInputElement>('#adjustValue')
const settings = $('#settings')
const detail = $('#detail')
const tooltip = $('#hoverName')
const subjects = Array.from(document.querySelectorAll<HTMLButtonElement>('#subjects button'))
const params = new URLSearchParams(location.search)
const world = createWorld(Number(params.get('seed') || 26) || 26)
const field = new Field(world)
const camera = new Camera(), v = camera.view
const labels = {
  volvox:['团藻','Volvox'], paramecium:['草履虫','Paramecium'], rotifer:['轮虫','Rotifera'],
  daphnia:['水蚤','Daphnia'], tardigrade:['水熊虫','Tardigrada']
}
let display: ReturnType<typeof microscope>
let paused = false, panMode=false, dirty=true, alpha=0, last=0, fraction=0
let adjustMode: 'light'|'focus'|null = null
let noticeTimer=0
let lastMeal=-Infinity
let frameQuality=1
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')

function notify(text:string) {
  const notice=$('#notice')
  notice.textContent=text
  notice.hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=window.setTimeout(()=>notice.hidden=true,1800)
}

function sizes() {
  camera.resize(canvas.clientWidth,canvas.clientHeight)
  const ratio=Math.min(window.devicePixelRatio || 1,2.25,Math.sqrt(2640000/v.width/v.height))*frameQuality
  canvas.width=Math.round(v.width*ratio)
  canvas.height=Math.round(v.height*ratio)
  const radius = RADIUS*v.scale/v.zoom
  const compact=v.height<=620 && v.width>520
  const bottom = Math.min(v.height*v.axis + .976*radius+clamp(v.height*.049,16,66),v.height-$('#subjects').offsetHeight-parseFloat(getComputedStyle($('#subjects')).bottom)-(compact?48:66))
  $('#app').style.setProperty('--dive',bottom+'px')
  dirty=true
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
    paramecium:a.alarm>.86?'反向划动，向后退避':'改变方向，避开水流',
    daphnia:'加快划动触角，跳跃避让',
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
    case 'paramecium':return a.daughter?'分裂完成，两个子体分开':a.division?'胞体收窄，正在分裂':a.rest?'摄入藻细胞':'纤毛摆动，游动觅食'
    case 'daphnia':return a.rest?'胸肢滤入藻细胞':Math.sin(a.phase)>.36?'触角后划，向前游动':'收回触角，缓慢滑行'
    case 'tardigrade':return a.contraction>.32?'重新伸展足肢':'用足爪攀附藻丝'
    case 'volvox':return '球形群体缓慢旋转'
  }
}

function travel(to:'pond'|'home'|Animal,feeding=false) {
  closePanel()
  camera.travel(to,reducedMotion.matches,feeding)
  tooltip.hidden=true
  if(to==='home') setMode(false)
  dirty=true
}

function choose(key:string) {
  if(key==='feeding') return travel(world.animals[0],true)
  const a=world.animals.find(o=>o.species===key)
  if(a) travel(a)
  else travel(key==='pond'?'pond':'home')
}

function updateText(el:HTMLElement,text:string) {
  if(el.textContent!==text) el.textContent=text
}
let lastSelected: string | undefined
function updateUI() {
  const follow=camera.follow
  const surface=v.zoom<1.7 && !camera.flight
  const key=follow?.species || (surface?'home':'')
  const log=Math.log(v.zoom)/Math.log(MAX_ZOOM)
  const zoomText=(Math.round(v.zoom*(v.zoom<10?10:1))/(v.zoom<10?10:1))+'×'
  const scale=fieldScale(v)
  if(!zoom.matches(':active') && Math.abs(zoom.valueAsNumber-log*1000)>=1) zoom.value=String(log*1000)
  if(zoom.getAttribute('aria-valuetext')!==zoomText) zoom.setAttribute('aria-valuetext',zoomText)
  $('#indicator').style.bottom=100*log+'%'
  updateText($('#zoomText'),zoomText)
  button('minus').disabled=camera.target.zoom<1.0001
  button('plus').disabled=camera.target.zoom>=MAX_ZOOM-.001
  updateText($('#distance'),scale.label)
  $('#scaleBar').style.width=scale.width+'px'
  $('#dive').hidden=!surface || v.zoom>1.08
  $('#modes').hidden=v.zoom<1.74
  if (key!==lastSelected) {
    for(const b of subjects) b.setAttribute('aria-pressed',String(b.dataset.key===key))
    lastSelected=key
  }
  detail.hidden=!follow || !!camera.flight && !camera.flight.same
  if(follow && !detail.hidden) {
    const [name,latin]=labels[follow.species]
    updateText($('#detail h2'),name)
    updateText($('#detail em'),latin)
    updateText($('.activity output'),status(follow))
    $('#feeding').hidden=follow.id!==world.animals[0].id
    const closeup=button('closeup')
    if(closeup.ariaPressed!==String(camera.feeding)) closeup.ariaPressed=String(camera.feeding)
    button('feed').disabled=paused || world.tick-lastMeal<3*60
  }
}

function togglePlay() {
  paused=!paused
  setMode(panMode)
  const b=button('play')
  b.title=paused?'继续':'暂停'
  b.setAttribute('aria-label',b.title)
  b.replaceChildren(createElement(paused? Play:Pause))
  last=0
  dirty=true
}
function advance() {
  step(world)
  field.advect(world)
}
function nextFrame() {
  if(!paused || help.open || v.zoom<1.74) return
  advance()
  if(camera.feeding && !camera.flight) camera.update(STEP,alpha)
  dirty=true
}
function setMode(pan:boolean) {
  panMode=pan
  const moving=pan || paused
  button('stir').hidden=paused
  button('advance').hidden=!paused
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
  dirty=true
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

function hit(x:number,y:number):Animal|undefined {
  const at=toWorld(v,x,y)
  let score=Infinity, winner
  for(const a of world.animals) {
    const p=pose(a,alpha),dx=at.x-p.x,dy=at.y-p.y
    const u=Math.cos(p.a)*dx+Math.sin(p.a)*dy, q=-Math.sin(p.a)*dx+Math.cos(p.a)*dy
    const length=lengths[a.species]*a.size
    const rw=length*(a.species==='volvox'?.5:.54)*(1-.44*p.contraction)+6/v.scale
    const rh=length*({volvox:.5,paramecium:.19,daphnia:.31,tardigrade:.27,rotifer:.185}[a.species])+7/v.scale
    const d=(u/rw)**2+(q/rh)**2
    const value=d+Math.abs(p.z-v.focus)*.009
    if(d<1 && value<score) {score=value;winner=a}
  }
  return winner
}
function clickField(x:number,y:number) {
  const at=toWorld(v,x,y)
  if(v.zoom<2.16) {
    if(Math.hypot(at.x,at.y)<RADIUS*1.12) travel('pond')
  } else {
    const a=hit(x,y)
    if(a) travel(a)
    else if(camera.follow) {camera.detach();dirty=true}
  }
}

function zoomBy(factor:number, x?:number,y?:number) {
  const anchor = x!==undefined && y!==undefined ? toWorld(v,x,y) : null
  const centered = anchor && v.zoom<1.74 && Math.hypot(anchor.x,anchor.y)>RADIUS*.89
  camera.zoomTo((camera.flight || camera.feeding?v.zoom:camera.target.zoom)*factor,centered?undefined:x,centered?undefined:y)
  dirty=true
  tooltip.hidden=true
}

const pointers=new Map<number,{x:number,y:number}>()
let dragged=false,multitouch=false,pinch=0,downX=0,downY=0
let hoverX=0, hoverY=0, hovered:Animal|undefined
function pointerInput() {
  canvas.onwheel=(e)=>{
    e.preventDefault()
    const k=e.deltaMode===1?15:e.deltaMode===2?v.height:1
    zoomBy(Math.exp(clamp(-e.deltaY*k*(e.ctrlKey?.012:.0023),-.62,.62)),e.clientX,e.clientY)
  }
  canvas.oncontextmenu=(e)=>e.preventDefault()
  canvas.onpointerdown=e=>{
    tooltip.hidden=true
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(pointers.size===1) {
      downX=e.clientX; downY=e.clientY
      dragged=false
      multitouch=false
    } else {
      dragged=true
      multitouch=true
      const [a,b]=[...pointers.values()]
      pinch=Math.hypot(a.x-b.x,a.y-b.y)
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
    const dx=x-p.x,dy=y-p.y
    if(pointers.size>1) {
      p.x=x; p.y=y
      const [a,b]=[...pointers.values()],d=Math.hypot(a.x-b.x,a.y-b.y)
      if(d>5 && pinch>5) {
        zoomBy(d/pinch,(a.x+b.x)/2,(a.y+b.y)/2)
        camera.pan(dx*.5,dy*.5,true)
      }
      pinch=d
      return
    }
    if(multitouch) return
    if(!dragged && Math.hypot(downX-x,downY-y)<4) return
    dragged=true
    if(panMode || e.shiftKey || e.buttons===2 || paused) {
      camera.pan(dx,dy)
      canvas.style.cursor='grabbing'
    } else {
      const count=Math.min(10,Math.ceil(Math.hypot(dx,dy)/19))
      for(let i=0;i<count;i++) {
        const q=(i+.55)/count
        const at=toWorld(v,p.x+q*dx,p.y+q*dy)
        const force=clamp(21/v.scale,8,37)
        stir(world,at.x,at.y,dx*force,-dy*force,clamp(153/v.scale,88,590))
      }
    }
    p.x=x;p.y=y
    dirty=true
  }
  canvas.onpointerleave=()=>{tooltip.hidden=true}
  canvas.onpointerup=e=>{
    pointers.delete(e.pointerId)
    if(e.button===0 && !dragged && !pointers.size) clickField(e.clientX,e.clientY)
    canvas.style.cursor=paused||panMode?'grab':'default'
  }
  canvas.onpointercancel=e=>{pointers.delete(e.pointerId);dragged=true}
}

function controls() {
  createIcons({icons:{BookOpen,Pause,Maximize,Waves,Hand,Minus,Plus,ChevronsDown,CircleDot,Sun,Circle,Scan,RotateCcw,ZoomIn,ScanEye,Focus,StepForward,X}})
  for(let i=0;i<=35;i++){
    const tick=document.createElement('i')
    tick.style.bottom=i/35*100+'%'
    if(i%5===0) tick.className='major'
    $('#ticks').append(tick)
  }
  for(const b of subjects) b.onclick=()=>choose(b.dataset.key!)
  button('guide').onclick=()=>help.showModal()
  button('close').onclick=()=>help.close()
  help.onclick=e=>{
    const b=help.getBoundingClientRect()
    if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) help.close()
  }
  button('dive').onclick=()=>travel('pond')
  button('play').onclick=togglePlay
  button('advance').onclick=nextFrame
  button('stir').onclick=()=>setMode(false)
  button('move').onclick=()=>setMode(true)
  button('light').onclick=()=>showPanel('light')
  button('focus').onclick=()=>showPanel('focus')
  button('reset').onclick=()=>{slider.value=adjustMode==='light'?'100':'0';adjust()}
  slider.oninput=adjust
  button('closeup').onclick=()=>travel(world.animals[0],!camera.feeding)
  button('feed').onclick=()=>{
    if(!paused) {
      lastMeal=world.tick
      world.feedRequested=true
      notify('已放入一颗绿藻')
    }
  }
  button('plus').onclick=()=>zoomBy(1.6)
  button('minus').onclick=()=>zoomBy(1/1.6)
  zoom.oninput=()=>{camera.zoomTo(MAX_ZOOM**(zoom.valueAsNumber/1000));dirty=true}
  button('leave').onclick=()=>{camera.detach();dirty=true}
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
  document.addEventListener('pointerdown',e=>{
    if(!(e.target as HTMLElement).closest('#adjust')) closePanel()
  })
  // A mouse click should leave Space available for pausing. Tab retains native button activation.
  document.addEventListener('click',e=>{
    if(e.detail && document.activeElement instanceof HTMLButtonElement && !help.open) document.activeElement.blur()
  })
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||help.open) return
    if(e.key==='Escape'){
      if(adjustMode) closePanel()
      else if(camera.follow) {camera.detach();dirty=true}
      else travel('home')
    }
    if(e.code==='Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      if(!e.repeat) togglePlay()
    }
    if(e.target instanceof HTMLInputElement) return
    if(e.key==='ArrowRight' && paused) {e.preventDefault();nextFrame()}
    if(e.key==='=' || e.key==='+') zoomBy(1.4)
    if(e.key==='-') zoomBy(1/1.4)
    if(e.key==='Home') travel('home')
  })
  window.addEventListener('resize',sizes)
  document.addEventListener('visibilitychange',()=>{last=0;dirty=true})
  pointerInput()
}

let frames=0, windowStart=0
function frame(now:number) {
  const dt=last ? clamp((now-last)/1000,0,.16) : STEP
  last=now
  const freeze=paused || help.open
  if(!freeze) {
    fraction+=dt
    while(fraction>=STEP) {
      advance()
      fraction-=STEP
    }
    alpha=fraction/STEP
  }
  const t=camera.target
  const moving=camera.flight || (!camera.feeding && Math.abs(v.x-t.x)+Math.abs(v.y-t.y)+Math.abs(v.zoom-t.zoom)>.0002) ||
    Math.abs(v.focus-camera.focusOffset-(camera.follow?pose(camera.follow,alpha).z:0))>.0002
  if(!freeze || moving || dirty) {
    camera.update(dt,alpha,freeze)
    const time=Math.max(0,world.tick-1+alpha)*STEP
    field.render(display.mesh,world,v,time,alpha,camera.follow?.id||0)
    display.render(v,world,time)
    updateUI()
    if(!tooltip.hidden && hit(hoverX,hoverY)!==hovered) {
      tooltip.hidden=true
      canvas.style.cursor=paused||panMode?'grab':'default'
    }
    dirty=false
    if(!freeze) {
      if(!frames) windowStart=now
      if(++frames>=110) {
        const mean=(now-windowStart)/(frames-1)
        const nq=mean>27?Math.max(.71,frameQuality-.12):mean<18?Math.min(1,frameQuality+.08):frameQuality
        if(nq!==frameQuality){frameQuality=nq;sizes()}
        frames=0
      }
    } else frames=0
  }
  requestAnimationFrame(frame)
}

async function start() {
  controls()
  const image=$<HTMLImageElement>('#lotus')
  $('#app').style.setProperty('--leaf',`url("${image.src}")`)
  await image.decode()
  display=microscope(canvas,image)
  portraits()
  sizes()
  canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault() })
  canvas.addEventListener('webglcontextrestored',()=>{display=microscope(canvas,image);dirty=true})
  const entry=params.get('view')
  if(entry) choose(entry)
  requestAnimationFrame(frame)
}
start().catch(error=>{
  console.error(error)
  $('#notice').hidden=false
  $('#notice').textContent='显微视野加载失败，请检查浏览器图形加速并刷新。'
})
