// Both passes use the same aperture. Flat elements can be rejected at
// the vertex, curved surfaces need the local height of each fragment.
const focalWeight = `
uniform float layer;
uniform vec2 focal;
float weight(float distance) {
  float blur = clamp((abs(distance) - focal.x)*focal.y,0.,2.);
  return 1. - smoothstep(0.,1.,abs(layer - blur));
}`

export const tissueVertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 position;
layout(location=1) in vec2 local;
layout(location=2) in vec2 param;
layout(location=3) in vec2 tangent;
layout(location=4) in vec2 riseDepth;
layout(location=5) in vec4 tint;
uniform vec2 center, screen;
uniform float magnify, axis, minWidth;
uniform vec2 cap;
${focalWeight}
out vec2 uv, xy, dir;
out vec4 dye;
flat out int kind;
out vec2 axial;
void main(){
  kind = int(abs(param.y))-1;
  axial = riseDepth.yx;
  uv = vec2(param.x,sign(param.y));
  dir = tangent;
  xy = local;
  dye = tint;
  vec2 p = position - center;
  // Apparent depth under the curved surface. Maintain the calibrated scale
  // at the plane of focus and keep the projected contact line fixed.
  if(cap.y>0.) p += position * (axial.x * cap.y * max(0.,1.-dot(position,position)*cap.x));
  if(kind==2) {
    // A crossing filament can be thinner than a pixel in the defocused
    // sections. Widen it only there and preserve integrated opacity.
    float r = max(axial.y,minWidth);
    p += uv.y * vec2(-dir.y,dir.x) * (r-axial.y);
    dye.a *= axial.y/r;
    axial.y = 0.;
  } else if(axial.y==0. && weight(axial.x)<.002) {
    gl_Position = vec4(3.,3.,0.,1.);
    return;
  }
  gl_Position = vec4(p * magnify / screen * 2. + vec2(0., 1.-axis*2.), 0., 1.);
}`

export const tissueFragment = `#version 300 es
precision highp float;
uniform sampler2D grain;
in vec2 uv, xy, dir;
in vec4 dye;
flat in int kind;
in vec2 axial;
${focalWeight}
layout(location=0) out vec4 color;
layout(location=1) out vec4 auxiliary;
float sq(float x){return x*x;}
void shade(out float section) {
  bool tube = kind <= 2 || kind == 9;
  // A second, submicron texture band only resolves in the close field.
  float detail = 1.-smoothstep(.088,.52,length(fwidth(xy)));
  vec4 nano = vec4(.5);
  if(detail>.005 && kind!=7 && kind!=5) nano = texture(grain,xy/22.67);
  float granularity = detail * (.40*(nano.r-.5) + .87*(nano.b-.5) + .24*(nano.a-.5));
  float r2 = tube ? uv.y * uv.y : dot(uv,uv);
  if(kind==3 || kind==4 || kind==6)
    r2 *= 1. + detail * (.029+.025*sin(uv.x*15.+uv.y*7.)+.024*(nano.r-.5));
  if(kind==10) r2 *= 1. + detail * (.0013+.0021*(nano.b-.5));
  if(tube && kind!=2) {
    float undulation=texture(grain,xy/164.).b-.5;
    r2 *= 1. + detail * (.004+.005*undulation+.005*(nano.b-.5));
  }
  float aa = max(.0005,fwidth(r2));
  float coverage = 1.-smoothstep(1.-min(.9,aa*.75),1.,r2);
  if(r2>=1.) discard;
  vec3 base = dye.rgb;
  float h = sqrt(1. - r2);
  section = axial.x + axial.y * (kind==10 ? h : h-.67);
  float opacity = dye.a * coverage * weight(section);
  if(opacity<.001) discard;
  if(kind==2) {
    color = vec4(base * (1.12-.51*r2+.27*granularity),opacity*h);
    return;
  }
  if(kind==7) {
    color = vec4(base,opacity*sq(1.-sqrt(r2)));
    return;
  }
  if(kind==5) {
    float bokeh = .32 + .24*h + .44*exp(-70.*sq(r2-.72));
    color = vec4(base, opacity * bokeh * smoothstep(0.,.52,1.-r2));
    return;
  }
  if(kind==8) {
    color = vec4(base * (.61+.47*h+granularity*.3),opacity*(1.-.53*smoothstep(.7,1.,r2)));
    return;
  }
  vec3 N = normalize(vec3(uv, h));
  N.xy = mat2(dir.x,dir.y,-dir.y,dir.x) * N.xy;
  if(layer==0. && (kind==0 || kind==4 || kind==9 || kind==10)) {
    // Store the projected surface slope and optical thickness, weighted
    // by coverage. Thin edges taper to zero instead of tearing the image.
    float path = h * (kind==4 ? .63 : 1.);
    vec2 tilt = N.xy * (1. - .42*h) * (axial.y<0. ? -.74 : 1.);
    auxiliary = vec4(.5+.5*tilt,path,opacity*smoothstep(0.,.32,h));
  }
  vec3 key = vec3(-.52,.68,.52);
  float phase = dot(N,key);
  float rim = pow(1.-h,.62);
  float edge = pow(1.-abs(h-.265),11.);
  vec3 icy = vec3(.80,.98,1.);
  vec3 warm = vec3(1.,.89,.57);
  vec3 glint = mix(icy,warm,clamp(.47+N.y*.62-N.x*.24,0.,1.));
  float highlight = pow(max(0.,dot(N,vec3(-.437,.566,.699))),28.);
  if(kind==3 || kind==4) {
    float vac = kind==4 ? 1. : 0.;
    vec3 c = base*(.36+.34*h+.32*phase)+glint*(.47*edge+.59*highlight+.18*rim);
    c *= 1.+granularity*.51;
    c -= glint * (.12+.08*vac)*exp(-180.*sq(h-.405));
    c += glint * .11*detail * pow(.5+.5*cos((1.-h)*36.),8.)*rim;
    color = vec4(c,opacity * mix(.87+.13*rim, .036+.62*rim+.46*edge+.25*highlight, vac));
    return;
  }
  // Surface texture is attached to the moving tissue, never to the viewport.
  vec2 st = xy / 102.4;
  vec4 fine = texture(grain,st);
  vec4 middle = texture(grain,mat2(.315,.12,-.12,.315)*st);
  vec4 low = texture(grain,mat2(.058,-.057,.057,.058)*st);
  float mottling = .21*fine.r+.41*middle.r+.38*low.r-.5;
  float dust = fine.g*.53 + middle.g*.37 + low.g*.10;
  float relief = (fine.b-.5)*.58 + (middle.b-.5)*.55 + (low.b-.5)*.27 + granularity*.53;
  if(kind==6) {
    float chlor = smoothstep(.16,.94,middle.r+.22*low.r+relief*.55);
    vec3 plastid = mix(base*.31,base*.97,chlor);
    plastid += vec3(.12,.073,.009) * (low.g+.5*middle.g);
    color = vec4(plastid*(.69+.19*phase+relief*.73+.17*dust)+glint*(.28*edge+.38*highlight+.17*rim), opacity);
    return;
  }
  if(kind==10) {
    // A thin, water-rich matrix. Two narrow interfaces surround a
    // dimmer interval; the thick tissue contour below would hide the roots.
    float line = exp(-1410.*sq(h-.126)) + .48*exp(-880.*sq(h-.288));
    float dip = exp(-630.*sq(h-.216));
    float coat = .18*rim + .23*edge + line*(.63+.37*phase);
    vec3 c = base * (.26+.25*phase+.38*relief+.31*dust) + glint*(coat+.17*highlight);
    color = vec4(c*(1.-.68*dip), opacity*(.061+.135*dust+.12*abs(relief)+.35*dip+.76*coat));
    return;
  }
  // Differential phase contrast: a dark inner band, a light membrane, then its outer contour.
  float dip = exp(-420.*sq(h-.385));
  float line = exp(-810.*sq(h-.185));
  float side = .5+.5*dot(N.xy,vec2(-.71,.71));
  float bands = line*(.59+.51*side) + .26*edge + .39*pow(r2,12.);
  float glossy = highlight*.16 + max(0.,phase)*(.063 + .25*rim);
  float spec = bands + glossy;
  float shell = kind==9 ? 1. : 0.;
  float body = kind==1 ? 1. : 0.;
  float textureWeight = .67 + .15*body + .28*shell;
  float soft = .24+.23*phase + .073*h + (mottling*.55 + relief*.77 + dust*.35) * textureWeight + .116*body;
  vec3 film = mix(vec3(.68,.93,1.),vec3(1.,.80,.49),smoothstep(-.18,.9,N.y-.48*N.x));
  vec3 c = base * soft + film * spec * (1.-.44*body-.15*shell);
  // The two sides of a transparent membrane respond differently to oblique light.
  float shear = (side-.5)*detail;
  c += vec3(.21,.24,.18)*shear*(rim+.5*edge);
  c += film * .12*detail * exp(-245.*sq(h-.48))*(.45+side);
  c += glint * (dust*.13 + .09*rim)*textureWeight;
  c *= 1.-dip*.71;
  float density = .056 + .25*rim + .89*bands + .46*dip + glossy*.37;
  density += (dust*.17 + abs(relief)*.23)*textureWeight + .09*shell;
  color = vec4(c,opacity * clamp(mix(density, .92, body),0.,1.));
}
void main() {
  auxiliary = vec4(0.);
  float section;
  shade(section);
  if(layer>0. && section>0.) {
    auxiliary = color;
    color = vec4(0.);
  }
}`

export const quadVertex = `#version 300 es
out vec2 vUv;
void main(){
  vUv = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position = vec4(vUv*2.-1.,0.,1.);
}`

const aperture = `
vec4 aperture(sampler2D tex, vec2 u, float amt) {
  vec2 b = amt / vec2(textureSize(tex,0));
  vec2 x=b*vec2(.966,.259), y=b*vec2(.259,.966), z=b*vec2(-.707,.707);
  return texture(tex,u)*.22 + .13*(texture(tex,u+x)+texture(tex,u-x)+texture(tex,u+y)+
    texture(tex,u-y)+texture(tex,u+z)+texture(tex,u-z));
}`

export const blurFragment = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D back, front;
uniform float amount;
layout(location=0) out vec4 blurredBack;
layout(location=1) out vec4 blurredFront;
${aperture}
void main(){
  blurredBack=aperture(back,vUv,amount);
  blurredFront=aperture(front,vUv,amount);
}`

export const opticsFragment = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform sampler2D leaf, grain, sharp, soft, farLayer, refraction, nearSoft, nearFar;
uniform vec2 center, screen;
uniform float axis, magnify, zoom, time, focus, light, radius;
uniform sampler2D motion;
uniform bool flowing;
float sq(float x){return x*x;}
${aperture}
float noise(vec2 p) {return texture(grain,p/512.).r;}
void main() {
  vec2 screenPoint = vUv - vec2(.5,1.-axis);
  vec2 world = screenPoint * screen / magnify + center;
  vec2 bead = world / radius;
  float dist = length(bead * vec2(1.,1.034));
  // A ray through the pole enters the water before a grazing ray.
  float depth = sqrt(max(0.,1.-dist*dist));
  float grazing = 1.-depth;
  float inside = smoothstep(1.03+.72*grazing,3.24+1.46*grazing,zoom);
  float glass = 1. - smoothstep(.89,1.,dist);
  float rim = mix(dist,length(bead),smoothstep(2.,4.4,zoom));
  float fade = mix(glass,1.-smoothstep(.97,1.015,rim),smoothstep(2.,4.4,zoom));
  vec2 flow = vec2(0.);
  float crest = 0.;
  if(flowing) {
    flow = (texture(motion,vUv).rg*255.-128.)/127.;
    // The condenser picks up the change in slope across each jet. Limit
    // image displacement at high power so a claw still meets its filament.
    vec2 lightDir = vec2(-.71,.705);
    float width = clamp(24.*magnify,.021*min(screen.x,screen.y),.048*min(screen.x,screen.y));
    vec2 span = vec2(1.,-.71)*width/screen;
    vec2 change = texture(motion,vUv+span).rg-texture(motion,vUv-span).rg;
    float energy = dot(.45*flow + 4.1*change,lightDir);
    crest = energy*inversesqrt(1.+energy*energy);
  }
  vec2 optical = bead - flow * (63./radius) * glass;
  vec3 base = vec3(.0);
  if(inside<.999) {
    // The photograph already includes the refraction at rest. As the lens
    // advances, sample farther along the inward normal, following the veins
    // below the drop while its specular rim stays at the original radius.
    float travel = smoothstep(1.,3.32,zoom);
    float tilt = travel*depth*glass;
    vec2 refracted = optical * (1.-.24*tilt);
    vec2 extent = vec2(1672.,941.);
    vec2 tc = (vec2(834.,426.) + refracted * vec2(186.2,-186.2)) / extent;
    float blur = abs(focus)*.062 + travel*(6.+14.*depth);
    float lod = max(log2(186.2/(radius*magnify)),log2(1.+blur*.66));
    vec3 photo = textureLod(leaf,tc,lod).rgb;
    if(blur>.01) {
      vec2 axis = vec2(.91,.42)*blur/extent;
      vec2 crossAxis = vec2(-.42,.91)*blur/extent;
      vec3 broad = (textureLod(leaf,tc+axis,lod).rgb+textureLod(leaf,tc-axis,lod).rgb+
        textureLod(leaf,tc+crossAxis,lod).rgb+textureLod(leaf,tc-crossAxis,lod).rgb)*.25;
      photo = mix(photo,broad,.72*smoothstep(0.,1.65,blur));
    }
    float falloff = 1.-.84*smoothstep(.36,.59,abs(tc.y-.5));
    vec2 gleam = optical+vec2(.435,.85);
    float sun = .68+.26*sin(time*1.38)+.08*cos(time*3.15);
    float glint = exp(-dot(gleam,gleam)*70.)*.22 + exp(-dot(gleam,gleam)*730.)*.29;
    float corona = exp(-sq((dist-.984)*66.)) * .043 * (1.+sin(time*1.71+bead.y*6.));
    base = (photo * vec3(.985,1.018,1.037) + vec3(1.,.95,.73)*(glint*sun+corona)) * falloff;
    base *= 1.+.13*crest*glass;
    base += .077*max(crest,0.)*glass;
  }
  if(inside>.0) {
    // Dark-field condenser lighting. Three depth scales remain registered to the slide.
    vec2 st = world + vec2(672.,346.) - flow*42.;
    float co = noise(st*.0021+time*.013);
    float mid = noise(st*.0056+vec2(19.,time*.028));
    float blots = noise(st*.013+vec2(0.,12.));
    float vol = co*.52 + mid*.33 + blots*.15;
    float rays = noise(vec2(st.x*.016+st.y*.009,st.y*.0008)+19.);
    float pool = .76-.64*dot(screenPoint,screenPoint)+screenPoint.y*.24-screenPoint.x*.13;
    vec3 water = mix(vec3(.003,.025,.042),vec3(.022,.205,.232),vol*pool);
    water += vec3(.007,.037,.034)*rays*pool;
    water += vec3(.022,.046,.013)*mid*mid*pool;
    // In a lateral scan the meniscus is the physical boundary of the slide.
    float rimDistance = (1.-rim)*radius;
    float meniscus = exp(-sq((rimDistance-26.)/23.))*.51 + exp(-sq(rimDistance/115.))*.23;
    water += meniscus * vec3(.16,.62,.52) * (.46+.54*mid);
    water *= .36 + .64*smoothstep(-115.,8.,rimDistance);
    base = mix(base,water,inside);
  }
  vec3 cells = base;
  // Outside the drop no tissue can contribute, even while the leaf fades.
  if(zoom>1. && fade>0.) {
    vec2 uv = vUv - flow * min(3.2*magnify,.0028*min(screen.x,screen.y)) / screen;
    float z = smoothstep(1.,2.98+.82*grazing,zoom);
    vec4 film = texture(refraction,uv);
    // Decode the signed, premultiplied normal. Rays from deeper tissue
    // travel farther in the transparent medium than near-focus rays.
    vec2 slope = 2.*film.rg-film.a;
    float path = min(.78*magnify,min(screen.x,screen.y)*.016) * (.56+film.b);
    vec2 ray = path*slope/screen;
    vec2 focalUV = uv - .18*ray;
    vec4 f = texture(sharp,focalUV);
    vec4 b = texture(farLayer,uv-ray);
    vec4 m = texture(soft,uv-.62*ray);
    vec4 front = texture(nearSoft,uv);
    vec4 veil = texture(nearFar,uv);
    vec3 scatter = vec3(0.);
    if(inside>.0){
      vec2 dispersion = vec2(.32,-.20)*inside/screen + .051*ray;
      f.r = mix(f.r,texture(sharp,focalUV-dispersion).r,.58);
      f.b = mix(f.b,texture(sharp,focalUV+dispersion).b,.58);
      scatter = max(vec3(0.),aperture(sharp,focalUV,3.77).rgb-f.rgb)*.125;
    }
    vec4 field = m+b*(1.-m.a);
    field = f+field*(1.-f.a);
    // Defocused foreground contributes scattered light but transmits
    // detail from the section below. It is never bent by that section.
    front *= 1.-.22*f.a;
    veil *= 1.-.52*f.a;
    field = front+field*(1.-front.a);
    field = veil+field*(1.-veil.a);
    vec3 halo = f.rgb*.032 + (m.rgb+front.rgb)*.104 + (b.rgb+veil.rgb)*.113;
    vec3 lit = field.rgb * (.94 + light*.04) + halo + scatter;
    vec3 through = base*(1.-field.a)+lit;
    // The reflection stays over the specimens. Grains near the first
    // optical section catch light before the deeper silhouettes resolve.
    float glare = smoothstep(.32,.83,dot(base,vec3(.22,.7,.08)));
    float transmission = fade*(1.-.91*glare*(1.-inside));
    cells = mix(base,through,transmission*z);
    cells += (.32*f.rgb+.24*front.rgb)*transmission*smoothstep(1.,1.84,zoom)*(1.-smoothstep(1.84,2.7,zoom));
  }
  if(flowing && zoom>1.) {
    cells *= 1.+crest*.12*inside;
    cells += max(crest,0.) * vec3(.014,.039,.042) * inside;
  }
  vec2 q = (vUv-.5)*2.;
  float vignette = 1.-.31*smoothstep(.33,1.61,dot(q,q));
  float grainy = texture(grain,gl_FragCoord.xy/512.).a-.5;
  vec3 c = cells * vignette * light;
  c = c / (1.+max(c-1.,vec3(0.))*.45);
  color = vec4(c + grainy*(.012+.013*inside),1.);
}`
