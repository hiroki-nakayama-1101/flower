import * as THREE from '../node_modules/three/build/three.module.js';
import {butterflies} from './butterflies.js';
import {random, TAU, hash, ground, pondRadius, mesh, shader, attribute, clamp, shared} from './world.js';

export const BLOOM_SECONDS = 6;
export const REACH = 1.5;
const REACH_CELLS = Math.ceil(REACH);
const VISIBLE = 17;
const varieties = [
  // number of petals, width, radius, base height, pigment in display RGB
  [6, .64, .105, .74, [1,.115,.065]],      // poppy
  [8, .395, .102, .78, [1,.235,.525]],    // cosmos
  [8, .42, .094, .63, [1,.61,.025]],      // sulphur cosmos
  [17,.17, .086, .67, [1,.985,.925]],     // oxeye daisy
  [10,.30, .077, .60, [.29,.45,1]],       // cornflower
  [8, .40, .096, .79, [1,.665,.817]],     // pale cosmos
  [9, .34, .074, .68, [.685,.346,1]],     // violet
  [6, .61, .068, .50, [1,.842,.064]],     // buttercup
  [5, .74, .164, 1.08, [1,.065,.18]],     // scarlet hibiscus
  [5, .76, .159, 1.05, [1,.49,.075]],     // sunset hibiscus
  [5, .41, .132, .99,  [1,.994,.93]],     // white plumeria
  [5, .44, .138, 1.03, [1,.295,.57]],     // rose plumeria
  [5, .47, .147, 1.06, [.73,.19,.90]]     // moth orchid
];
const palette = [0,1,2,3,4,5,6,7,8,8,8,9,9,9,10,10,10,11,11,11,12,12,12];

export function bloomAt(age) {
  return clamp(age/BLOOM_SECONDS,0,1);
}

// Recreate each square metre from its seed. A crossing only activates individual
// roots in the disk, so revisiting the other side of a cell can reveal new buds.
function seedlings(i,j,times) {
  const rand = random(Math.floor(hash(i*7907+j)*4294967296)^488);
  const flowers = [];
  for(let k=0;k<9;k++) {
    const x = i+(k%3+.1+.8*rand())/3, z = j+(Math.floor(k/3)+.1+.8*rand())/3;
    const type = palette[Math.floor(rand()*palette.length)];
    const h = varieties[type][3]*(.8+.36*rand());
    const r = varieties[type][2]*(.77+.39*rand());
    const shape = [h,r,rand()*TAU,rand()];
    if(pondRadius(x,z)>1.035) flowers.push({k,type,root:[x,ground(x,z)-.025,z,times?.[k]],shape});
  }
  return flowers;
}

export class Trail {
  patches = new Map(); // Only first-visit times persist beyond the visible radius.
  active = new Map();
  last = {x:Infinity,z:Infinity};

  update(x,z,time) {
    if(x===this.last.x && z===this.last.z) return false;
    const cx=Math.floor(x), cz=Math.floor(z);
    const opening = this.last.x===Infinity;
    let changed = false;
    // Load and retire distant cells only when crossing a cell boundary.
    if(cx!==Math.floor(this.last.x) || cz!==Math.floor(this.last.z)) {
      const next=new Map();
      for(let i=cx-VISIBLE;i<=cx+VISIBLE;i++) {
        for(let j=cz-VISIBLE;j<=cz+VISIBLE;j++) {
          const key=i+','+j;
          const times=this.patches.get(key);
          if(!times && (Math.abs(i-cx)>REACH_CELLS || Math.abs(j-cz)>REACH_CELLS)) continue;
          next.set(key,this.active.get(key) ?? seedlings(i,j,times));
        }
      }
      this.active=next;
      changed=true;
    }
    this.last={x,z};
    for(let i=cx-REACH_CELLS;i<=cx+REACH_CELLS;i++) {
      for(let j=cz-REACH_CELLS;j<=cz+REACH_CELLS;j++) {
        const key=i+','+j;
        for(const {root,k} of this.active.get(key)) {
          if(root[3]!==undefined || (root[0]-x)**2+(root[2]-z)**2>REACH**2) continue;
          if(!this.patches.has(key)) this.patches.set(key,[]);
          root[3]=opening ? time-BLOOM_SECONDS : time;
          this.patches.get(key)[k]=root[3];
          changed=true;
        }
      }
    }
    return changed;
  }

  *nearby() {
    for(const flowers of this.active.values()) {
      for(const flower of flowers) if(flower.root[3]!==undefined) yield flower;
    }
  }
}

function tropicalBloom(type,width,grid,rand) {
  const hibiscus = type<=9, orchid = type===12;
  for(let k=0;k<5;k++) {
    // Two broad upper petals and three narrower sepals on the orchid.
    const a = orchid ? [Math.PI,1.78,-1.78,.75,-.75][k] : k*TAU/5;
    const x=Math.cos(a), z=Math.sin(a);
    const shade=.92+.12*rand();
    grid(hibiscus?16:10,10,2,(u,v)=>{
      const side=u*2-1;
      if(!hibiscus) v=.5-.5*Math.cos(v*Math.PI);
      const profile=Math.sin(Math.PI*v);
      let w, l, h;
      if(hibiscus) {
        const fold = Math.sin(u*33+k*4+v*2)*.042+Math.sin(u*53+v*3)*.026;
        w = width*side*(.06+.94*Math.sin(v*2.1))+.14*v*v;
        l = .04+v*(1-.25*side*side+fold*.48);
        h = .44*v-.36*v*v+.17*w+.15*w*w+v*v*fold;
      } else if(orchid) {
        const broad = k===1 || k===2;
        w = side*width*(broad?1.28:.63)*Math.pow(profile,.62)*(.67+.7*v);
        l = .026+v*(broad?.92:1);
        h = .14*side*side*profile+.20*v+(broad?.13:-.09)*profile;
      } else {
        // Plumeria petals curl over one another like a pinwheel.
        w = width*side*Math.sqrt(profile)*(.64+.75*v);
        l = .028+.95*v;
        h = .34*Math.sin(v*2.7)+w*.44-.14*v*v;
        w += .29*v*v;
      }
      const br=.055+.17*profile;
      return [[x*l-z*w,h,z*l+x*w],[x*br-z*w*.19,v*.74,z*br+x*w*.19],shade];
    });
  }
  if(orchid) {
    grid(10,8,3,(u,v)=>{
      const side=u*2-1, w=side*(.12+.19*Math.sin(v*4)**2);
      const h=.11+.19*v+.18*side*side*Math.sin(v*3.14);
      return [[.62*v,h,w],[.1*v,.36*v,w*.3]];
    });
  }
  if(hibiscus) {
    grid(8,6,3,(u,v)=>{
      const radius=.026+.066*(1-v)**16;
      const x=radius*Math.cos(u*TAU), z=radius*Math.sin(u*TAU);
      return [[x-.17*v*v,.83*v,z],[x,.36*v,z]];
    });
  }
  // Rounded pollen tips on the projecting hibiscus column, or a recessed throat.
  const count=hibiscus?27:1;
  for(let i=0;i<count;i++){
    const a=i*2.4;
    const v=i<5 ? 1 : .60+rand()*.32;
    const r=hibiscus ? .062+rand()*.05 : 0;
    const size=hibiscus ? (i<5?.044:.030) : .125;
    if(hibiscus) {
      grid(1,1,3,(u,t)=>{
        const w=(u-.5)*.014;
        const x=r*t*Math.cos(a)-w*Math.sin(a);
        const z=r*t*Math.sin(a)+w*Math.cos(a);
        return [[x-.17*v*v,.83*v-.08*(1-t),z],[x*.42,.21*t,z*.42]];
      });
    }
    grid(6,4,4,(u,t)=>{
      const b=size*Math.sin(t*Math.PI);
      const x=b*Math.cos(u*TAU)+r*Math.cos(a);
      const y=size*Math.cos(t*Math.PI);
      const z=b*Math.sin(u*TAU)+r*Math.sin(a);
      return [[x-(hibiscus?.17*v*v:0),y+(hibiscus?.83*v:.09),z],[x*.42,y+.21,z*.42],hibiscus&&i<5?0:1];
    });
  }
}

// Position is the open shape, bud the folded shape. Surfaces share a stem-local frame.
function buildFlower(type) {
  const [petals,width] = varieties[type];
  const rand = random(type*109+7);
  const points = [], bud = [], uvs = [], faces = [];
  function grid(nx,ny,part,make) {
    for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++) {
      const k = points.length/3;
      const u = i/nx, v=j/ny;
      const [open,closed=open,shade=1] = make(u,v,i,j);
      points.push(...open);
      bud.push(...closed);
      uvs.push(u,v,part,shade);
      if(i && j)faces.push(k-nx-2,k-1,k,k-nx-2,k,k-nx-1);
    }
  }
  grid(4,6,0,(u,v)=>{
    const r = .0046*(1-.43*v);
    return [[r*Math.cos(u*TAU),v,r*Math.sin(u*TAU)]];
  });
  for(let i=0;i<5;i++){
    const a = i*2.4, x = Math.cos(a), z = Math.sin(a), base=.14+.142*i;
    const length = (type>=8?.24:.16)-.017*i;
    grid(2,4,1,(u,v)=>{
      const l = v*length, w = Math.sin(v*Math.PI)*(u-.5)*(type>=8?.117:.043);
      return [[x*l+z*w,base+v*.19+Math.abs(w)*.82-v*v*.117,z*l-x*w]];
    });
  }
  if(type>=8) tropicalBloom(type,width,grid,rand);
  else wildflowerBloom(type,petals,width,grid,rand);
  // Small pointed green sepals hold the bud before parting below the corolla.
  for(let i=0;i<5;i++) {
    const a = i*TAU/5;
    grid(2,3,5,(u,v)=>{
      const x = Math.cos(a), z = Math.sin(a);
      const w = (u-.5)*.32*Math.sin(Math.PI*v);
      const r = .075+.215*Math.sin(Math.PI*v);
      return [[x*v*.42-z*w,-.15+v*.07,z*v*.42+x*w],[x*r-z*w,v*.73-.078,z*r+x*w]];
    });
  }
  const geo = new THREE.InstancedBufferGeometry();
  attribute(geo,'position',points,3);
  attribute(geo,'aBud',bud,3);
  attribute(geo,'aUv',uvs,4);
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

function wildflowerBloom(type,petals,width,grid,rand) {
  for(let k=0;k<petals;k++){
    const a = TAU*k/petals + (rand()-.5)*.108;
    const x = Math.cos(a), z = Math.sin(a), span = .92+rand()*.16;
    const cup = type===0?.46:type===7?.67:.13;
    const rise = (rand()-.4)*.27+(k%2)*.09;
    const shade = .89+rand()*.17;
    grid(type===3?3:6,5,2,(u,v,i,j)=>{
      const side = u*2-1;
      const profile = Math.pow(Math.max(0,Math.sin(Math.PI*v*.84)),type===0?.58:.72);
      const w = width*side*(.12+.88*profile);
      const tip = (j===5 ? (.08*side*side+(i%2===0?.035:0)) : 0);
      const l = .086+span*v*.92-tip;
      const h = cup*v*v + rise*v + .09*Math.sin(v*4.3) + Math.abs(w)*.29
              + v*(rand()-.5)*(type===0?.135:.058);
      const open = [x*l-z*w,h,z*l+x*w];
      const br = .072+.159*Math.sin(v*Math.PI);
      const closed = [x*br-z*w*.26,v*.72,z*br+x*w*.26];
      return [open,closed,shade];
    });
  }
  // Domed pollen disc and an irregular ring of stamens.
  grid(12,4,3,(u,v)=>{
    const r = (.207+.007*Math.sin(u*TAU*7))*Math.cos(v*1.56);
    const p = [r*Math.cos(u*TAU),.042+.147*Math.sin(v*1.56),r*Math.sin(u*TAU)];
    return [p,p,.8+rand()*.33];
  });
  for(let i=0;i<25;i++){
    const a = i*TAU/25, t = .123+rand()*.11;
    grid(1,1,4,(u,v)=>{
      const r = .165+v*.075, w = (u-.5)*.043;
      const p = [r*Math.cos(a)+w*Math.sin(a),v*t+.048,r*Math.sin(a)-w*Math.cos(a)];
      return [p,p,.7+rand()*.45];
    });
  }
}

const vertex = `
attribute vec4 aRoot, aShape, aUv;
attribute vec3 aBud;
uniform float uSeconds;
uniform vec3 uPigment;
varying vec4 vUv;
varying vec3 vColor;
varying vec3 vPos;
varying float vOpen;
void main() {
  vec4 clip = projectionMatrix*viewMatrix*vec4(aRoot.xyz+vec3(0.,.51,0.),1.);
  if (clip.w < -1. || abs(clip.x)>clip.w+1.5+abs(projectionMatrix[0][0]) ||
      abs(clip.y)>clip.w+1.5+abs(projectionMatrix[1][1])) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float elapsed = uTime-aRoot.w;
  float age = clamp(elapsed/uSeconds,0.,1.);
  float d = distance(cameraPosition.xz,aRoot.xz);
  // Keep stems and buds visible ahead of the walker independently of petal speed.
  float growth = (.09+.91*smoothstep(0.,.405,elapsed))*(1.-smoothstep(14.,16.45,d));
  float opened = .6*smoothstep(.03,.19,age)+.4*smoothstep(.13,1.,age);
  float h = aShape.x*growth;
  float r = aShape.y*(.1+.9*smoothstep(.06,.45,elapsed))*growth;
  float theta = aShape.z;
  vec2 axis = vec2(cos(theta),sin(theta));
  mat2 spin = mat2(axis,vec2(-axis.y,axis.x));
  vec2 wind = breeze(aRoot.xz)*.51;
  vec2 lean = axis*(.048+aShape.w*.189);
  float f = aUv.z<1.5 ? position.y : 1.;
  vec3 pos = aRoot.xyz;
  pos.y += f*h;
  pos.xz += h*f*f*(wind+lean)+axis*.049*sin(f*3.14)*growth;
  vec3 n = normal;
  if (aUv.z<1.5) {
    pos.xz += spin*position.xz*growth;
    n.xz = spin*n.xz;
  } else {
    vec3 local = mix(aBud,position,opened);
    float angle = .22+.85*aShape.w+.85*(1.-opened) + dot(wind,axis);
    #if KIND >= 8 && KIND <= 11
      angle -= .34*aShape.w*opened;
    #endif
    float c = cos(angle), s = sin(angle);
    mat2 tilt = mat2(c,-s,s,c);
    local.xy = tilt*local.xy;
    local.xz = spin*local.xz;
    n.xy = tilt*n.xy;
    n.xz = spin*n.xz;
    pos += local*r;
  }
  float shade = lightAt(aRoot.xz);
  float sun = dot(n,uSun);
  vec3 color;
  if(aUv.z<1.5 || aUv.z>4.5){
    color = mix(vec3(.083,.225,.041),vec3(.454,.615,.117),.32+abs(sun)*.63);
    #if KIND >= 8
      color *= vec3(.54,.97,1.37);
    #endif
    color *= (.44+.56*f);
  } else if (aUv.z<2.5){
    vec3 pigment = uPigment;
    pigment.g *= .78+.44*aShape.w;
    pigment.b *= .82+.37*aShape.w;
    color = pigment*(.71+.32*abs(sun)+.122*max(0.,sun))*aUv.w;
    color += vec3(.13,.084,.082)*aUv.y*pow(1.-abs(sun),2.);
    color *= .69+.31*smoothstep(.0,.64,aUv.y);
  } else {
    #if KIND == 0 || KIND == 4
      color = mix(vec3(.111,.041,.106),vec3(.282,.202,.139),aUv.y)*aUv.w;
    #elif KIND == 8 || KIND == 9
      color = aUv.z<3.5 ? mix(vec3(.68,.024,.065),vec3(1.,.4,.09),aUv.y)
             : mix(vec3(.98,.083,.09),vec3(1.2,.85,.12),aUv.w)*(.72+.38*abs(sun));
    #elif KIND == 12
      color = aUv.z<3.5 ? mix(vec3(1.,.84,.84),vec3(.72,.025,.25),aUv.y)
                        : vec3(1.,.83,.21)*(.78+.37*abs(sun));
    #else
      color = vec3(1.06,.48+.26*aUv.y,.033)*aUv.w;
    #endif
  }
  vColor = color*(.39+.61*shade);
  vUv = aUv;
  vOpen = opened;
  vPos = pos;
  gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
}
`;
const fragment = `
varying vec4 vUv;
varying vec3 vColor;
varying vec3 vPos;
varying float vOpen;
void main() {
  vec3 col = vColor;
  float u = vUv.x, v = vUv.y;
  if(vUv.z>1.5 && vUv.z<2.5) {
    float edge = abs(2.*u-1.);
    float veins = u*46.+sin(v*5.+u*3.)*.38;
    col *= .973+.041*sin(veins)+.027*sin(2.34*veins);
    col *= 1.-.13*smoothstep(.62,1.,edge)*(1.-v);
    col += vec3(.092,.055,.026)*pow(v,3.)*vOpen;
    col += .085*pow(edge,5.) + .07*smoothstep(.92,1.,v);
    #if KIND == 0
      col = mix(vec3(.143,.031,.065),col,smoothstep(.0,.23,v+edge*.09));
    #elif KIND == 8 || KIND == 9
      col = mix(vec3(.46,.008,.115),col,smoothstep(.09,.47,v+.052*sin(veins)));
      col += vec3(.12,.065,.037)*smoothstep(.45,1.,v);
    #elif KIND == 10 || KIND == 11
      col = mix(vec3(1.,.66,.035),col,smoothstep(.18,.65,v+edge*.13));
      col += vec3(.066,.066,.076)*smoothstep(.24,.9,u);
    #elif KIND == 12
      col = mix(vec3(1.,.89,.94),col,smoothstep(.16,.83,v+edge*.39));
      col *= 1.-.21*smoothstep(.68,.99,sin(veins))*sin(3.14*v);
    #endif
    col = mix(vec3(.28,.433,.066),col,smoothstep(.02,.23,vOpen+v*.08));
  } else if (vUv.z>2.5 && vUv.z<3.5) {
    #if KIND == 12
    col *= 1.-.38*smoothstep(.65,.98,sin(u*29.)*cos(v*36.));
    #else
    col *= .86+.19*sin(u*123.+v*48.)*sin(v*27.-u*49.);
    #endif
  } else if(vUv.z>.5 && vUv.z<1.5) {
    col += .091*(1.-smoothstep(0.,.06,abs(u-.5)));
  }
  gl_FragColor = vec4(mist(col,vPos),1.);
}
`;

// Project soft flower shadows onto a small, world-aligned map at grass height.
function flowerShadows() {
  const size=320;
  const data=new Uint8Array(size*size);
  const tex=new THREE.DataTexture(data,size,size,THREE.RedFormat);
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  shared.uBloomShade.value=tex;
  const sun=shared.uSun.value;
  let last=-Infinity;
  return (layers,x,z,time)=>{
    if(time-last<.125) return;
    last=time;
    x=Math.round(x);
    z=Math.round(z);
    shared.uBloomCenter.value.set(x,z);
    data.fill(0);
    for(const layer of layers) {
      for(const {root,shape} of layer.items) {
        const age=bloomAt(time-root[3]);
        if(age<.27) continue;
        const dx=root[0]-x, dz=root[2]-z;
        if(dx*dx+dz*dz>127)continue;
        const [h,r,a,tilt]=shape;
        const lean=h*(.048+tilt*.189);
        const offset=Math.max(0,h-.32)/sun.y;
        const px=size*(.5+(dx+Math.cos(a)*lean-offset*sun.x)/20);
        const py=size*(.5+(dz+Math.sin(a)*lean-offset*sun.z)/20);
        const radius=size*r*2.5*age/20;
        for(let j=Math.max(0,Math.floor(py-radius));j<=py+radius && j<size;j++) {
          for(let i=Math.max(0,Math.floor(px-radius));i<=px+radius && i<size;i++){
            const falloff=1-((i-px)**2+(j-py)**2)/(radius*radius);
            if(falloff>0) data[i+j*size]=Math.max(data[i+j*size],255*falloff*falloff);
          }
        }
      }
    }
    tex.needsUpdate=true;
  };
}

export function flowers(scene) {
  const shadow = flowerShadows();
  const trail = new Trail();
  const flutter = butterflies(scene,BLOOM_SECONDS);
  const layers = varieties.map((v,type)=>{
    const geo = buildFlower(type);
    const uniforms = {...shared,uSeconds:{value:BLOOM_SECONDS},uPigment:{value:new THREE.Vector3(...v[4])}};
    const obj = mesh(scene,geo,shader(vertex,fragment,{side:THREE.DoubleSide,defines:{KIND:type},uniforms}),1);
    return {geo,obj,items:[]};
  });
  return function update(x,z,time) {
    if(!trail.update(x,z,time)) {
      shadow(layers,x,z,time);
      return;
    }
    flutter(trail.nearby(),x,z,time);
    for(const layer of layers) layer.items.length = 0;
    for(const flower of trail.nearby()) layers[flower.type].items.push(flower);
    for(const {geo,obj,items} of layers) {
      const total = items.length;
      obj.visible = total>0;
      if (!total) continue;
      if(!geo.attributes.aRoot || geo.attributes.aRoot.count<total) {
        const capacity = Math.max(256,2**Math.ceil(Math.log2(total)));
        if(geo.attributes.aRoot) geo.dispose();
        for(const key of ['aRoot','aShape']) attribute(geo,key,new Float32Array(capacity*4),4,true).setUsage(THREE.DynamicDrawUsage);
      }
      const {aRoot,aShape} = geo.attributes;
      items.forEach(({root,shape},i)=>{
        aRoot.array.set(root,i*4);
        aShape.array.set(shape,i*4);
      });
      geo.instanceCount = total;
      aRoot.needsUpdate = aShape.needsUpdate = true;
    }
    shadow(layers,x,z,time);
  };
}
