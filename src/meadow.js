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
  float patchiness = .44+field(p*.31)*.67+field(p*1.8)*.42;
  float h = aPlant.z*patchiness*(1.-smoothstep(RADIUS*.65,RADIUS,d))*smoothstep(1.004,1.065,bank);
  float f = position.y;
  float wide = aPlant.w;
  #ifdef COARSE
    wide *= mix(.26,.88,smoothstep(6.,24.,d));
  #endif
  vec2 axis = aShape.xy;
  vec2 wind = breeze(p);
  float lean = aShape.z;
  // Stems part under the walker. Keep the root fixed and let the blade
  // straighten smoothly as it leaves the contact area.
  if(d<.45) {
    float press=1.-smoothstep(.095,.45,d);
    wind+=rel/max(.08,d)*press*.67;
    h*=1.-.61*press;
  }
  float t = f*f;
  vec3 pos = root;
  pos.xz += (wind*(.47+.94*h)+axis*lean)*h*(.23*f+.77*t);
  pos.y += h*f*(1.-t*(.45*lean*lean+.24*dot(wind,wind)));
  vec2 across = vec2(axis.y,-axis.x);
  #ifdef SEED
    pos.xz += (across*position.x+axis*position.z)*wide;
  #else
    across=normalize(across+axis*(aShape.w-.5)*f*2.4);
    pos.xz += across*(position.x*wide*(1.-t*.97));
  #endif
  float sun = dot(axis,uSun.xz);
  float scatter = max(0.,dot(normalize(pos-cameraPosition),uSun));
  float sparkle = scatter*scatter*pow(max(0.,1.-abs(sun+wind.x)),8.);
  float dry = meadowDryness(p);
  float shade = lightAt(p);
  if (d<9.) {
    float shadow = texture2D(uBloomShade, (pos.xz-uBloomCenter)/20.+.5).r;
    shade *= 1.-shadow*.46*(1.-smoothstep(7.,9.,d));
  }
  vec3 grass = fieldGrass(dry);
  vec3 green = grass+vec3(.16,.091,.048)*(aShape.w-.5);
  vec3 tip = green+vec3(.139,.136,.059)+max(0.,sun)*vec3(.137,.098,.044);
  // Cool skylight at the roots gives way to transmitted light near the tip.
  float exposed = smoothstep(.045,.48,h*f);
  vec3 color = mix(green*vec3(.26,.36,.43)+vec3(.016,.034,.047),tip,.52*f+.48*exposed);
  color *= (.87+.17*aShape.w+.17*sun)*shade;
  color += vec3(.51,.44,.25)*sparkle*t*shade;
  color += vec3(.161,.108,.027)*scatter*shade*t;
  color += vec3(.012,.046,.081)*(1.-min(shade,1.));
  // Blend individual blades into the field colour before they become subpixel.
  color = mix(color,grass*shade,smoothstep(5.,25.,d)*.82);
  #ifdef SEED
    vec3 straw=mix(vec3(.546,.496,.241),vec3(.942,.799,.504),aShape.w);
    straw*=shade*(.86+.3*scatter+.14*position.x);
    color=mix(color,straw,smoothstep(.6,.8,f));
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
  #ifndef SEED
    float side=abs(vLocal.x);
    float fold=smoothstep(-.06,.06,vLocal.x);
    col *= .898+.11*side+.089*fold+.093*(1.-smoothstep(0.,.11,side));
    col += vec3(.066,.058,.032)*smoothstep(.87,.99,side)*vLocal.y;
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
    for(let j=0;j<41;j++){
      const x = i*128+24+rng()*80, y = 9+rng()*86;
      const dx = (rng()-.5)*46;
      const gray = Math.round(255*(.57+rng()*.43));
      c.fillStyle = `rgb(${gray},${gray},${gray})`;
      c.beginPath();
      c.moveTo(x-1.12,128);
      c.quadraticCurveTo(x-1.12,60+y*.5,x+dx,y);
      c.quadraticCurveTo(x+1.12,60+y*.5,x+1.12,128);
      c.fill();
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  const count=42100;
  const patches=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    patches.set([rng()*93,rng()*93,.26+rng()*.218,rng()],4*i);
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
      float fade = smoothstep(5.7,11.,d)*(1.-smoothstep(26.,46.,d));
      if(fade<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float h = aClump.z*fade*(.51+.63*field(p*.31)+.32*field(p*1.8))*smoothstep(1.011,1.071,pondRadius(p));
      vec2 q = p + side*position.x*.58 + breeze(p)*position.y*h;
      vec3 pos = vec3(q.x,ground(q)-.051+h*position.y,q.y);
      vUv = vec2((position.x+.5+floor(4.*aClump.w))*.25,position.y);
      float dry = meadowDryness(q);
      float lit = lightAt(q);
      vec3 grass = fieldGrass(dry);
      vec3 tip = grass+vec3(.126,.095,.042)*(.35+aClump.w*.73);
      vec3 color = mix(grass*.74,tip,position.y)*lit;
      vCol = mist(color,pos);
      gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
    }
  `, `
    varying vec2 vUv;
    varying vec3 vCol;
    uniform sampler2D uTuft;
    void main(){
      vec4 texel = texture2D(uTuft,vUv,-.68);
      if(texel.a<.23)discard;
      gl_FragColor = vec4(vCol*(.83+.27*texel.r),1.);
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
      const w = seed ? .168-.126*f : 1;
      points.push(-w,f,0, w,f,0);
      const i = j*2;
      if(j) indices.push(i-2,i-1,i,i,i-1,i+1);
    }
    // Use alternating, tapered kernels instead of cutting slots in a flat ribbon.
    if(seed) for(let i=0;i<13;i++) {
      const a = i*2.4, x=Math.cos(a), z=Math.sin(a);
      const f = .707+.02*i, span = 1.14-.035*i;
      const k=points.length/3;
      points.push(0,f,0, span*x*.52-.31*z,f+.026,span*z*.52+.31*x,
                  span*x*.52+.31*z,f+.026,span*z*.52-.31*x,span*x,f+.069,span*z);
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
    attribute(geometry,'position',points,3);
    geometry.setIndex(indices);
    const plant = new Float32Array(count*4), shape = new Float32Array(count*4);
    for (let i=0; i<count; i++) {
      const a = rng()*TAU;
      const h = seed ? .42+rng()*.36 : .099+rng()*.332;
      const tuft = !seed && i%3!==0;
      const x = tuft ? plant[4*(i-i%3)]+(rng()-.5)*.074 : (rng()-.5)*radius*2;
      const z = tuft ? plant[4*(i-i%3)+1]+(rng()-.5)*.074 : (rng()-.5)*radius*2;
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
  layer(6.6, 115000, .0073, 4);
  layer(14, 174000, .0102, 2);
  layer(33, 89000, .0155, 2);
  layer(17, 3340, .011, 7, true);
  function quality(ratio) {
    for(const {geometry,count} of layers) geometry.instanceCount = Math.floor(count*ratio);
  }
  quality(small ? .56 : 1);
  return quality;
}
