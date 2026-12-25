import * as THREE from '../node_modules/three/build/three.module.js';
import {random, TAU, mesh, shader, attribute, shared} from './world.js';

const vertex = `
attribute vec4 aPlant;
attribute vec4 aShape;
varying vec3 vColor;
varying vec2 vLocal;
void main() {
  // Recycle the square of blades around the viewer. Roots stay fixed in world space.
  vec2 rel = mod(aPlant.xy-cameraPosition.xz+RADIUS,RADIUS*2.)-RADIUS;
  float d = length(rel);
  vec2 p = cameraPosition.xz+rel;
  float bank = pondRadius(p);
  vec3 root = vec3(p.x,groundAt(p,bank)-.018,p.y);
  vec4 clip = projectionMatrix*viewMatrix*vec4(root+vec3(0.,.25,0.),1.);
  if(bank<=1.007 || d>RADIUS || clip.w<-.6 || abs(clip.x)>clip.w+.95 || abs(clip.y)>clip.w+1.8) {
    gl_Position = vec4(2.,2.,2.,1.);
    return;
  }
  float patchiness = .55+field(p*.31)*.69+field(p*1.8)*.28;
  float h = aPlant.z*patchiness*(1.-smoothstep(RADIUS*.72,RADIUS,d))*smoothstep(1.007,1.077,bank);
  float f = position.y;
  float wide = aPlant.w;
  #ifdef COARSE
    wide *= mix(.26,.88,smoothstep(6.,24.,d));
  #endif
  vec2 axis = aShape.xy;
  vec2 wind = breeze(p);
  float lean = aShape.z;
  float t = f*f;
  vec3 pos = root;
  pos.xz += (wind*(.4+.8*h)+axis*lean)*h*t;
  pos.y += h*f*(1.-.46*t*lean*lean);
  vec2 across = vec2(axis.y,-axis.x);
  #ifdef SEED
    pos.xz += across*(position.x*wide);
  #else
    pos.xz += across*(position.x*wide*(1.-t*.91));
  #endif
  float sun = dot(axis,uSun.xz);
  float scatter = max(0.,dot(normalize(pos-cameraPosition),uSun));
  float sparkle = scatter*scatter*pow(max(0.,1.-abs(sun+wind.x)),5.);
  float dry = field(p*.13+2.)*.71+field(p*.76)*.29;
  float shade = lightAt(p);
  if (d<9.) {
    float shadow = texture2D(uBloomShade, (pos.xz-uBloomCenter)/20.+.5).r;
    shade *= 1.-shadow*.46*(1.-smoothstep(7.,9.,d));
  }
  vec3 green = mix(vec3(.084,.292,.055),vec3(.636,.711,.179),dry);
  green += vec3(.13,.093,.069)*(aShape.w-.5);
  vec3 tip = green+vec3(.128,.124,.064)+max(0.,sun)*vec3(.112,.081,.04);
  vec3 color = mix(green*vec3(.27,.36,.5),tip,pow(f,1.04));
  color *= (.86+.19*aShape.w+.15*sun)*shade;
  color += vec3(.51,.47,.25)*sparkle*t*shade;
  color += vec3(.095,.053,.012)*scatter*shade*t;
  // Blend individual blades into the field colour before they become subpixel.
  vec3 fieldColor = mix(vec3(.204,.377,.072),vec3(.655,.715,.237),dry);
  color = mix(color,fieldColor*shade,smoothstep(7.,29.,d)*.86);
  #ifdef SEED
    color = mix(color,vec3(.918,.797,.46)*(.68+.30*aShape.w)*shade,smoothstep(.66,.8,f));
  #endif
  vColor = mist(color,pos);
  vLocal = position.xy;
  gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
}
`;

const fragment = `
varying vec3 vColor;
varying vec2 vLocal;
void main() {
  vec3 col = vColor;
  #ifdef SEED
    float g = vLocal.y;
    if (g>.78 && abs(vLocal.x)>.18 && fract(g*61.+vLocal.x*.4)>.61) discard;
  #else
    col *= .95+.08*abs(vLocal.x)+.064*smoothstep(.0,.13,vLocal.x);
  #endif
  gl_FragColor = vec4(col,1.);
}
`;

// Clusters take over when the blades become smaller than a pixel.
function distantGrass(scene) {
  const rng = random(70201);
  const canvas = document.createElement('canvas');
  canvas.width=512;
  canvas.height=128;
  const c = canvas.getContext('2d');
  for(let i=0;i<4;i++){
    for(let j=0;j<60;j++){
      const x = i*128+29+rng()*70, y = 20+rng()*79;
      const dx = (rng()-.5)*46;
      const gray = Math.round(255*(.57+rng()*.43));
      c.fillStyle = `rgb(${gray},${gray},${gray})`;
      c.beginPath();
      c.moveTo(x-1.25,128);
      c.quadraticCurveTo(x-1.25,60+y*.5,x+dx,y);
      c.quadraticCurveTo(x+1.05,58+y*.5,x+dx*.17+1,128);
      c.fill();
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  const count=42100;
  const patches=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    patches.set([rng()*93,rng()*93,.32+rng()*.24,rng()],4*i);
  }
  attribute(geo,'aClump',patches,4,true);
  attribute(geo,'position',[-.5,0,0,.5,0,0,-.5,1,0,.5,1,0],3);
  geo.setIndex([0,1,2,2,1,3]);
  geo.instanceCount = count;
  mesh(scene, geo, shader(`
    attribute vec4 aClump;
    varying vec2 vUv;
    varying vec3 vCol;
    void main(){
      vec2 rel = mod(aClump.xy-cameraPosition.xz+46.5,93.)-46.5;
      float d = length(rel);
      vec2 p = rel+cameraPosition.xz;
      vec2 side = normalize(vec2(-rel.y,rel.x));
      float fade = smoothstep(4.,7.,d)*(1.-smoothstep(31.,46.,d));
      float h = aClump.z*fade*(.77+.38*field(p*.31))*smoothstep(1.04,1.13,pondRadius(p));
      vec2 q = p + side*position.x*.63 + breeze(p)*position.y*h;
      vec3 pos = vec3(q.x,ground(q)-.051+h*position.y,q.y);
      vUv = vec2((position.x+.5+floor(4.*aClump.w))*.25,position.y);
      float dry = .72*field(p*.13+2.)+.28*field(p*.76);
      float lit = lightAt(p);
      vec3 grass = mix(vec3(.20,.372,.079),vec3(.68,.728,.241),dry);
      vec3 tip = grass+vec3(.193,.157,.071)*(.47+aClump.w*.83);
      vec3 color = mix(grass*.89,tip,position.y)*lit;
      vCol = mist(color,pos);
      gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
    }
  `, `
    varying vec2 vUv;
    varying vec3 vCol;
    uniform sampler2D uTuft;
    void main(){
      vec4 texel = texture2D(uTuft,vUv);
      if(texel.a<.31)discard;
      gl_FragColor = vec4(vCol*(.7+.41*texel.r),1.);
    }
  `,{side:THREE.DoubleSide,uniforms:{...shared,uTuft:{value:new THREE.CanvasTexture(canvas)}}}),4);
}

export function meadow(scene, small) {
  distantGrass(scene);
  const rng = random(50465);
  const layers = [];
  function layer(radius, count, width, sections, seed = false) {
    const geometry = new THREE.InstancedBufferGeometry();
    const points = [], indices = [];
    for (let j=0; j<=sections; j++) {
      const f = j/sections;
      const w = seed ? [.12,.12,.11,.1,.1,.83,.71,.01][j] : 1;
      points.push(-w,f,0, w,f,0);
      const i = j*2;
      if(j) indices.push(i-2,i-1,i,i,i-1,i+1);
    }
    attribute(geometry,'position',points,3);
    geometry.setIndex(indices);
    const plant = new Float32Array(count*4), shape = new Float32Array(count*4);
    for (let i=0; i<count; i++) {
      const a = rng()*TAU;
      const h = seed ? .42+rng()*.41 : .115+rng()*.28;
      const x = (rng()-.5)*radius*2, z = (rng()-.5)*radius*2;
      plant.set([x,z,h,width*(.52+rng()*.7)],4*i);
      shape.set([Math.cos(a),Math.sin(a),seed ? rng()*.42 : .09+rng()*.78, rng()],4*i);
    }
    attribute(geometry,'aPlant',plant,4,true);
    attribute(geometry,'aShape',shape,4,true);
    geometry.instanceCount = count;
    layers.push({geometry, count});
    const defines = {RADIUS:radius.toFixed(2)};
    if(seed) defines.SEED = 1;
    if(radius>20) defines.COARSE = 1;
    mesh(scene,geometry,shader(vertex,fragment,{side:THREE.DoubleSide,defines}),seed?3:2);
  }
  layer(6, 115000, .0085, 4);
  layer(16, 174000, .012, 2);
  layer(33, 89000, .0155, 2);
  layer(17, 3950, .009, 7, true);
  function quality(ratio) {
    for(const {geometry,count} of layers) geometry.instanceCount = Math.floor(count*ratio);
  }
  quality(small ? .56 : 1);
  return quality;
}
