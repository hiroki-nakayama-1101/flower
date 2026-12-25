import * as THREE from '../node_modules/three/build/three.module.js';

export const TAU = 2 * Math.PI;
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

// The camera, flowers, grass and terrain sample exactly the same rolling surface.
export function ground(x, z) {
  const {sin, cos} = Math;
  return 3.6*sin(.039*x+.023*z)*sin(.031*z-.014*x)
    + 2.3*sin(.058*x-.019*z)*sin(.045*x+.032*z)
    + 1.15*sin(.086*z+.7)*cos(.068*x-.04*z)
    + .34*sin(.16*z+.09*x)*cos(.13*x-.065*z)
    + .085*sin(.41*x+.24*z)*cos(.29*z);
}

export const shared = {
  uTime: {value: 0},
  uSun: {value: new THREE.Vector3(-.66, .366, -.775).normalize()},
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
uniform sampler2D uNoise;
uniform sampler2D uShadow;
uniform vec2 uBloomCenter;
uniform sampler2D uBloomShade;
float ground(vec2 p) {
  float x = p.x, z = p.y;
  return 3.6*sin(.039*x+.023*z)*sin(.031*z-.014*x)
    + 2.3*sin(.058*x-.019*z)*sin(.045*x+.032*z)
    + 1.15*sin(.086*z+.7)*cos(.068*x-.04*z)
    + .34*sin(.16*z+.09*x)*cos(.13*x-.065*z)
    + .085*sin(.41*x+.24*z)*cos(.29*z);
}
float field(vec2 p) {
  return texture2D(uNoise, p/256.).r;
}
float value(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  return field(i+t*t*(3.-2.*t)+.5);
}
float lightAt(vec2 p) {
  float c = field(p*.044 + vec2(7.,4.3) - uTime*.0015);
  float s = texture2D(uShadow, p/384.+.5).r;
  float swath = field(p*vec2(.16,.42)-uTime*.008);
  return (1.04-.43*smoothstep(.43,.99,c))*(1.-s*.59)*(.90+.16*swath);
}
vec2 breeze(vec2 p) {
  float a = sin(dot(p,vec2(.74,.38))-uTime*1.65);
  float b = sin(dot(p,vec2(1.9,-.82))-uTime*2.1 + a);
  float wave = sin(dot(p,vec2(.34,.47))-uTime*1.32+b*.31);
  return vec2(.12+.077*a+.045*b+.084*wave, .035*b+.062*wave);
}
vec3 mist(vec3 col, vec3 p) {
  vec3 ray = p - cameraPosition;
  float d = length(ray);
  float back = max(dot(ray/d,uSun),0.);
  vec3 air = mix(vec3(.655,.789,.865), vec3(1.,.931,.77), back*back*back);
  float haze = 1.-exp(-max(d-4.,0.)*.0051);
  vec3 sunlit = vec3(1.,.795,.47)*pow(back,9.)*(.12+min(.22,d*.002));
  return mix(col, air, haze)+sunlit;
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
