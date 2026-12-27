import { Mesh, FLOATS } from './mesh.ts'
import { current, MAX_CURRENT, RADIUS, random, smooth, STEP, type World } from './sim.ts'
import { blurFragment, tissueVertex, tissueFragment, quadVertex, opticsFragment } from './shaders.ts'

export interface View {
  x: number, y: number, width: number, height: number, axis: number
  scale: number, zoom: number, focus: number, light: number
}

// The near surface comes into focus before the centre of the water column.
// A manual offset travels with the optical section, including on the way out.
export function focalPlane(v:View) {
  return v.focus+148*(1-smooth(1,3.12,v.zoom))
}

// A small, linearly filtered vector field keeps the cost of a long stroke
// independent of display resolution. As in the shader, row zero is the bottom.
export const flowSize=64
export function sampleFlow(w:World,v:View,tick:number,bytes:Uint8Array) {
  const velocity={x:0,y:0}
  const dx=v.width/(flowSize*v.scale),dy=v.height/(flowSize*v.scale)
  let i=0
  for(let row=0;row<flowSize;row++) {
    const y=v.y+(row+.5-flowSize*(1-v.axis))*dy
    for(let col=0;col<flowSize;col++) {
      const x=v.x+(col+.5-flowSize*.5)*dx
      current(w,x,y,velocity,tick)
      bytes[i++]=128+Math.round(velocity.x*127/MAX_CURRENT)
      bytes[i++]=128+Math.round(velocity.y*127/MAX_CURRENT)
    }
  }
}

// Seamless four-channel lookup: illumination noise, vesicles, relief, sensor grain.
function textureData() {
  const rand = random(3458), n = 512, bytes = new Uint8ClampedArray(n*n*4)
  for (let i=0;i<n*n;i++) {
    bytes[4*i] = rand()*255
    bytes[4*i+1] = rand()*22
    bytes[4*i+2] = 120 + rand()*16
    bytes[4*i+3] = rand()*255
  }
  for (let j=0;j<17600;j++) {
    const x = rand()*n, y = rand()*n, rx = 1.1+rand()**3*5.2, ry = rx*(.63+rand()*.71), k = rand()
    for (let u=Math.floor(x-rx);u<=x+rx;u++) for (let v=Math.floor(y-ry);v<=y+ry;v++) {
      const dx=(u-x)/rx, dy=(v-y)/ry, d=dx*dx+dy*dy
      if (d>1) continue
      const i = ((u&511)+((v&511)*n))*4
      const h = Math.sqrt(1-d)
      bytes[i+1] += k * (h*94 + Math.exp(-50*(d-.48)**2)*99)
      bytes[i+2] += k * (dy-dx) * h * 180
    }
  }
  return new Uint8Array(bytes.buffer)
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!
  for (const [kind, source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]] as const) {
    const s = gl.createShader(kind)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader error')
    gl.attachShader(p,s)
    gl.deleteShader(s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link error')
  const uniforms: Record<string,WebGLUniformLocation> = {}
  for (let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++) {
    const name = gl.getActiveUniform(p,i)!.name
    uniforms[name.replace('[0]','')] = gl.getUniformLocation(p,name)!
  }
  return {p,u:uniforms}
}

export function microscope(canvas: HTMLCanvasElement, leaf: HTMLImageElement) {
  const context = canvas.getContext('webgl2',{ alpha:false, antialias:false, depth:false, stencil:false, powerPreference:'high-performance' })
  if (!context) throw new Error('需要开启 WebGL 2 图形加速')
  const gl = context
  const tissue = program(gl,tissueVertex,tissueFragment)
  const optics = program(gl,quadVertex,opticsFragment)
  const blur = program(gl,quadVertex,blurFragment)
  const mesh = new Mesh()
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const attributes = gl.createBuffer()
  const indices = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,attributes)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices)
  for(const [i,size] of [2,2,2,2,2,4].entries()){
    gl.enableVertexAttribArray(i)
    const tint=i===5
    gl.vertexAttribPointer(i,size,tint ? gl.UNSIGNED_BYTE : gl.FLOAT,tint,FLOATS*4,i*8)
  }
  gl.bindVertexArray(null)
  function texture(unit: number, tile=false) {
    const target = gl.TEXTURE_2D
    const t=gl.createTexture()
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(target,t)
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texParameteri(target,gl.TEXTURE_WRAP_S,tile ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    gl.texParameteri(target,gl.TEXTURE_WRAP_T,tile ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    return t
  }
  texture(0,true)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,textureData())
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  texture(1)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,leaf)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  function target(back:number,front:number) {
    const fb=gl.createFramebuffer(),units=[back,front]
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    for(const [j,unit] of units.entries())
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+j,gl.TEXTURE_2D,texture(unit),0)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1])
    return {units,fb,w:0,h:0}
  }
  function bind(t:ReturnType<typeof target>,width:number,height:number) {
    if(width!==t.w || height!==t.h) {
      t.w=width; t.h=height
      for(const unit of t.units) {
        gl.activeTexture(gl.TEXTURE0+unit)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,t.fb)
    gl.viewport(0,0,width,height)
  }
  // Sharp tissue and refraction, then two pairs of out-of-focus planes.
  const targets=[target(2,5),target(9,10),target(11,12)]
  const filtered=[target(3,6),target(4,7)]
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  const flow=new Uint8Array(flowSize*flowSize*2)
  texture(8)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,flowSize,flowSize,0,gl.RG,gl.UNSIGNED_BYTE,null)
  gl.useProgram(optics.p)
  for(const [index,name] of ['grain','leaf','sharp','soft','farLayer','refraction','nearSoft','nearFar','motion'].entries()) gl.uniform1i(optics.u[name], index)
  gl.useProgram(tissue.p)
  gl.uniform1i(tissue.u.grain,0)
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  let previousBytes = 0
  function setCamera({p,u}: ReturnType<typeof program>,v:View,width:number,height:number) {
    const ratio=width/v.width
    gl.useProgram(p)
    gl.uniform2f(u.center,v.x,v.y)
    gl.uniform2f(u.screen,width,height)
    gl.uniform1f(u.magnify,v.scale*ratio)
    gl.uniform1f(u.axis,v.axis)
  }
  function planes(v:View,width:number,height:number) {
    const ratio=width/v.width
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,attributes)
    if (previousBytes !== mesh.data.byteLength) {
      gl.bufferData(gl.ARRAY_BUFFER,mesh.data.byteLength,gl.DYNAMIC_DRAW)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.layers[0].indices.byteLength*mesh.layers.length,gl.DYNAMIC_DRAW)
      previousBytes=mesh.data.byteLength
    }
    const bytes=mesh.layers[0].indices.BYTES_PER_ELEMENT
    if(mesh.vertices){
      gl.bufferSubData(gl.ARRAY_BUFFER,0,mesh.data,0,mesh.vertices*FLOATS)
      let offset=0
      for(const layer of mesh.layers) {
        if(layer.count) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,offset,layer.indices,0,layer.count)
        offset+=layer.count*bytes
      }
    }
    setCamera(tissue,v,width,height)
    gl.uniform2f(tissue.u.focal,mesh.clearRange,mesh.gain)
    gl.uniform2f(tissue.u.cap,1/(RADIUS*RADIUS),.84*(1-smooth(1.06,3.12,v.zoom))/RADIUS)
    gl.enable(gl.BLEND)
    let offset=0
    for(const [i,t] of targets.entries()){
      // Keep the aperture similar at different device pixel ratios.
      const scale=i===0?1:(i===1?.36:.107)/Math.max(1,ratio*.85)
      const tw=Math.max(1,Math.round(width*scale)), th=Math.max(1,Math.round(height*scale))
      bind(t,tw,th)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(tissue.u.layer,i)
      gl.uniform1f(tissue.u.minWidth,.77*v.width/(v.scale*tw))
      const count=mesh.layers[i].count
      if(count) gl.drawElements(gl.TRIANGLES,count,bytes===2?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT,offset)
      offset+=count*bytes
    }
    gl.bindVertexArray(null)
    gl.disable(gl.BLEND)
    // Filter on the optical planes. The final pass only samples each one
    // once per display pixel, with the original tissue-dependent ray shift.
    gl.useProgram(blur.p)
    const high=smooth(36,215,v.zoom)
    for(const [i,t] of filtered.entries()){
      const layer=targets[i+1]
      bind(t,layer.w*2,layer.h*2)
      gl.uniform1i(blur.u.back,layer.units[0])
      gl.uniform1i(blur.u.front,layer.units[1])
      gl.uniform1f(blur.u.amount,i===0?1.02+.27*high:1.14+.37*high)
      if(v.zoom>1) gl.drawArrays(gl.TRIANGLES,0,3)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  }
  function render(v: View, w: World, time: number) {
    const width=canvas.width,height=canvas.height
    // Allocate the optical planes before the first dive. The reflection
    // alone never reads them so no clears are needed at rest on the leaf.
    if(v.zoom>1 || targets[0].w!==width || targets[0].h!==height) planes(v,width,height)
    gl.viewport(0,0,width,height)
    setCamera(optics,v,width,height)
    const {u} = optics
    gl.uniform1f(u.zoom,v.zoom)
    gl.uniform1f(u.focus,v.focus)
    gl.uniform1f(u.light,v.light)
    gl.uniform1f(u.radius,RADIUS)
    gl.uniform1f(u.time,time)
    const flowing=w.eddies.length+w.wakes.length>0
    gl.uniform1i(u.flowing,flowing?1:0)
    if(flowing) {
      sampleFlow(w,v,time/STEP,flow)
      gl.activeTexture(gl.TEXTURE8)
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,flowSize,flowSize,gl.RG,gl.UNSIGNED_BYTE,flow)
    }
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  return {mesh,render}
}
