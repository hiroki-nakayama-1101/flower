import * as THREE from '../node_modules/three/build/three.module.js';

export const TAU = 2 * Math.PI;
export const STEP_METRES = .68;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function hash(n) {
  n = Math.imul(n ^ n >>> 16, 0x7feb352d);
  n = Math.imul(n ^ n >>> 15, 0x846ca68b);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}

export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = i * 8191 + j;
  x -= i;
  y -= j;
  x *= x * (3 - x - x);
  y *= y * (3 - y - y);
  return (1-y) * (hash(a)*(1-x) + hash(a+8191)*x)
       + y * (hash(a+1)*(1-x) + hash(a+8192)*x);
}

export const POND = {x:-5.45, z:-10.4, rx:4.7, rz:4.85, water:-.13};
export const REFLECTION_LAYER = 1;

// One irregular shoreline for walking, planting and rendering. The waterline is 1.
export function pondRadius(x,z) {
  const u = (x-POND.x)/POND.rx, v = (z-POND.z)/POND.rz;
  if(Math.abs(u)>2.2 || Math.abs(v)>2.2) return 2;
  return Math.hypot(u+.12*Math.sin(v*4+.6)+.05*Math.sin(v*9+1.8),
                    v+.08*Math.sin(u*5-1.4)+.04*Math.sin(u*9));
}

// Project an attempted step back along the bank normal, preserving sideways movement.
export function shoreStep(x,z) {
  for(let i=0;i<3;i++){
    const d = pondRadius(x,z);
    if(d>=1.055) break;
    const dx = (pondRadius(x+.01,z)-pondRadius(x-.01,z))/.02;
    const dz = (pondRadius(x,z+.01)-pondRadius(x,z-.01))/.02;
    const offset = (1.055-d)/Math.max(.001,dx*dx+dz*dz);
    x += offset*dx;
    z += offset*dz;
  }
  return [x,z];
}

// The camera, flowers, grass and terrain sample exactly the same rolling surface.
export function ground(x, z) {
  const {sin, cos} = Math;
  const h = 3.6*sin(.039*x+.023*z)*sin(.031*z-.014*x)
    + 2.3*sin(.058*x-.019*z)*sin(.045*x+.032*z)
    + 1.15*sin(.086*z+.7)*cos(.068*x-.04*z)
    + .34*sin(.16*z+.09*x)*cos(.13*x-.065*z)
    + .085*sin(.41*x+.24*z)*cos(.29*z);
  const d = pondRadius(x,z);
  if(d>=1.95) return h;
  const bank = POND.water+clamp((d-1)*1.25,-.7,.145);
  const t = clamp((d-1.12)/.83,0,1);
  return bank+(h-bank)*t*t*(3-2*t);
}

export const shared = {
  uTime: {value: 0},
  uSun: {value: new THREE.Vector3(-.54, .287, -.84).normalize()},
  uPond: {value: new THREE.Vector4(POND.x,POND.z,POND.rx,POND.rz)},
  uWater: {value: POND.water},
  uReflect: {value:false},
  uNoise: {value: null},
  uShadow: {value: null},
  uBloomCenter: {value: new THREE.Vector2()},
  uBloomShade: {value: null}
};

// Repeatable value noise, with a full mip chain for the distant meadow and sky.
const rng = random(401);
const size = 256;
const bytes = Uint8Array.from({length:size*size}, () => Math.floor(rng()*256));
const map = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
map.wrapS = map.wrapT = THREE.RepeatWrapping;
map.generateMipmaps = true;
map.minFilter = THREE.LinearMipMapLinearFilter;
map.magFilter = THREE.LinearFilter;
map.needsUpdate = true;
shared.uNoise.value = map;

export const common = `
uniform float uTime;
uniform vec3 uSun;
uniform vec4 uPond;
uniform float uWater;
uniform sampler2D uNoise;
uniform sampler2D uShadow;
uniform vec2 uBloomCenter;
uniform sampler2D uBloomShade;
float pondRadius(vec2 p) {
  vec2 q = (p-uPond.xy)/uPond.zw;
  if(any(greaterThan(abs(q),vec2(2.2)))) return 2.;
  q += vec2(.12*sin(q.y*4.+.6)+.05*sin(q.y*9.+1.8),
            .08*sin(q.x*5.-1.4)+.04*sin(q.x*9.));
  return length(q);
}
float groundAt(vec2 p, float d) {
  float x = p.x, z = p.y;
  float h = 3.6*sin(.039*x+.023*z)*sin(.031*z-.014*x)
    + 2.3*sin(.058*x-.019*z)*sin(.045*x+.032*z)
    + 1.15*sin(.086*z+.7)*cos(.068*x-.04*z)
    + .34*sin(.16*z+.09*x)*cos(.13*x-.065*z)
    + .085*sin(.41*x+.24*z)*cos(.29*z);
  float bank = uWater+clamp((d-1.)*1.25,-.7,.145);
  return mix(bank,h,smoothstep(1.12,1.95,d));
}
float ground(vec2 p) {
  return groundAt(p,pondRadius(p));
}
float field(vec2 p) {
  return texture2D(uNoise, p/256.).r;
}
float value(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  return field(i+t*t*(3.-2.*t)+.5);
}
// The same patches of fresh and sun-dried grass continue through every LOD.
float meadowDryness(vec2 p) {
  return .56*field(p*.13+2.)+.27*field(p*.44)+.17*field(p*1.47);
}
vec3 fieldGrass(float dry) {
  return mix(vec3(.123,.328,.181),vec3(.688,.662,.289),smoothstep(.12,.96,dry));
}
float lightAt(vec2 p) {
  vec2 drift = p-vec2(.58,.16)*uTime;
  float c = value(drift*.044 + vec2(6.5,3.8));
  float s = texture2D(uShadow, p/384.+.5).r;
  float swath = field(drift*vec2(.12,.34));
  return (1.075-.39*smoothstep(.39,.95,c+.16*(swath-.5)))*(1.-s*.55)*(.92+.12*swath);
}
vec2 breeze(vec2 p) {
  // Broad travelling gusts modulate the faster, local flutter of the leaves.
  vec2 q = p-vec2(1.55,.43)*uTime;
  float gust = value(q*.22);
  float a = sin(dot(q,vec2(.74,.38))+gust*3.);
  float b = sin(dot(q,vec2(1.9,-.82))+a+.65*sin(uTime*1.7));
  return vec2(.039+.19*gust+.074*a+.042*b,.034*b+.056*a)*(.45+.99*gust);
}
vec3 mist(vec3 col, vec3 p) {
  vec3 ray = p - cameraPosition;
  float d = max(.001,length(ray));
  float back = clamp(dot(ray/d,uSun),0.,1.);
  float glow = pow(back,7.);
  vec3 air = mix(vec3(.606,.755,.85),vec3(1.,.899,.71),glow);
  float haze = 1.-exp(-max(d-3.,0.)*.0058+max(0.,d-132.)*.00331);
  vec3 sunlit = vec3(1.,.765,.403)*glow*glow*(.039+min(.14,d*.0027));
  return mix(col,air,haze)+sunlit;
}
`;
export function shader(vertex, fragment, options = {}) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: common + vertex,
    fragmentShader: common + fragment,
    ...options
  });
}
export function attribute(geo, name, data, n, instanced = false) {
  const Attr = instanced ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
  const attr = new Attr(data instanceof Float32Array ? data : new Float32Array(data), n);
  geo.setAttribute(name, attr);
  return attr;
}
export function mesh(scene, geo, mat, order = 0) {
  const obj = new THREE.Mesh(geo, mat);
  obj.renderOrder = order;
  obj.frustumCulled = false;
  scene.add(obj);
  return obj;
}
