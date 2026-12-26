import * as THREE from '../node_modules/three/build/three.module.js';
import {butterflies} from './butterflies.js';
import {random, TAU, hash, ground, pondRadius, mesh, shader, attribute, clamp, shared} from './world.js';

export const BLOOM_SECONDS = 15;
export const REACH = 3;
const REACH_CELLS = Math.ceil(REACH);
const VISIBLE = 17;
const varieties = [
  // number of petals, width, radius, base height, pigment in display RGB
  [6, .64, .086, .74, [.98,.216,.133]],   // poppy
  [8, .395,.080, .78, [.96,.325,.58]],    // cosmos
  [8, .42, .072, .63, [1,.66,.108]],      // sulphur cosmos
  [17,.17, .063, .67, [.99,.972,.912]],   // oxeye daisy
  [10,.30, .060, .60, [.34,.49,.91]],     // cornflower
  [8, .40, .075, .79, [.99,.715,.827]],   // pale cosmos
  [9, .34, .059, .68, [.665,.422,.875]],  // violet
  [6, .61, .052, .50, [1,.842,.154]],     // buttercup
  [5, .74, .130, 1.08,[1,.134,.217]],     // scarlet hibiscus
  [5, .76, .126, 1.05,[1,.563,.206]],     // sunset hibiscus
  [5, .41, .102, .99, [.99,.971,.89]],    // white plumeria
  [5, .44, .106, 1.03,[1,.392,.592]],     // rose plumeria
  [5, .47, .115, 1.06,[.788,.326,.766]]   // moth orchid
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
    const a = (orchid ? [Math.PI,1.88,-1.88,.78,-.78][k] : k*TAU/5)+(rand()-.5)*.085;
    const x=Math.cos(a), z=Math.sin(a);
    const shade=.935+.093*rand(), rise=(rand()-.5)*.096, span=.962+.077*rand();
    const phase=rand()*TAU;
    // Spend the plumeria's subdivisions along its rounded outline, not across it.
    const nx=hibiscus?20:orchid?10:8, ny=hibiscus?9:orchid?14:22;
    grid(nx,ny,2,(u,v)=>{
      let side=u*2-1;
      if(hibiscus) {
        // Round off both outer corners without flattening the folds along the rim.
        const tip=v*Math.sqrt(1-.23*side**6);
        side*=Math.sqrt(1-.355*v**4);
        v=tip;
      } else v=.5-.5*Math.cos(v*Math.PI);
      const profile=Math.sin(Math.PI*v);
      let w, l, h, occlusion=1;
      if(hibiscus) {
        // Undulations grow towards the frilled rim. One edge lies under the next petal.
        const fold=.068*Math.sin(side*11+phase+v)+.034*Math.sin(side*24-phase-v*2);
        w = width*side*(.06+.94*Math.sin(v*2.22))+.136*v*v;
        l = .034+v*(1-.19*side*side-.094*side**4+.26*fold);
        h = .52*v-.43*v*v+.185*w+.094*w*w+v*v*fold;
        occlusion = 1-.27*(1-v**3)*(1-u)**5;
      } else if(orchid) {
        const broad = k===1 || k===2;
        w = side*width*(broad?1.29:.69)*Math.pow(profile,broad?.56:.74)*(.77+.53*v);
        l = .02+v*(broad?.93:1);
        h = .17*v+profile*((broad?.16:-.115)+.116*side*side+.024*Math.sin(side*7+phase));
        if(!broad) occlusion=.8+.2*v;
      } else {
        // Plumeria petals curl over one another like a pinwheel.
        w = width*side*Math.sqrt(profile)*(.84+.54*v);
        l = .028+.95*v;
        h = .27*Math.sin(v*2.7)+w*.34-.117*v*v+.055*side*side*profile;
        w += .29*v*v+.036*profile;
        occlusion=1-.31*(1-u)**3*(1-v*v);
      }
      h+=rise*v;
      l*=span;
      const br=.055+.17*profile;
      return [[x*l-z*w,h,z*l+x*w],[x*br-z*w*.19,v*.74,z*br+x*w*.19],shade*occlusion];
    });
  }
  if(orchid) {
    // Cupped side lobes and a smaller, split, upturned lip.
    grid(12,12,3,(u,v)=>{
      const side=u*2-1, lobes=Math.sin(Math.PI*clamp(v/.69,0,1))**2;
      const tip=Math.sin(Math.PI*clamp((v-.65)/.35,0,1));
      const w=side*(.075+.165*lobes+.09*tip);
      const h=.11+.18*Math.sin(v*3.1)+.2*side*side*lobes+.22*v**5;
      return [[.54*v+.11*Math.abs(side)*v**4,h,w],[.1*v,.36*v,w*.3]];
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
    const v=i<5 ? 1-rand()*.024 : .58+rand()*.32;
    const r=hibiscus ? .062+rand()*.05 : 0;
    const size=hibiscus ? (i<5?.036:.022+rand()*.007) : orchid?.11:.076;
    if(hibiscus) {
      grid(1,1,3,(u,t)=>{
        const w=(u-.5)*.009;
        const x=r*t*Math.cos(a)-w*Math.sin(a);
        const z=r*t*Math.sin(a)+w*Math.cos(a);
        return [[x-.17*v*v,.83*v-.08*(1-t),z],[x*.42,.21*t,z*.42]];
      });
    }
    grid(i<5?8:5,i<5?5:3,4,(u,t)=>{
      const b=size*Math.sin(t*Math.PI);
      const x=b*Math.cos(u*TAU)+r*Math.cos(a);
      const y=size*Math.cos(t*Math.PI);
      const z=b*Math.sin(u*TAU)+r*Math.sin(a);
      if(orchid) return [[x-.04,.15+y*1.65,z*.72],[x*.42,y+.21,z*.42]];
      return [[x-(hibiscus?.17*v*v:0),y+(hibiscus?.83*v:.028),z],[x*.42,y+.21,z*.42],hibiscus&&i<5?0:1];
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
  grid(6,8,0,(u,v)=>{
    const r = (type>=8?.0052:.0031)*(1-.45*v);
    return [[r*Math.cos(u*TAU),v,r*Math.sin(u*TAU)]];
  });
  for(let i=0;i<5;i++){
    const a = i*2.4+rand()*.51, x = Math.cos(a), z = Math.sin(a);
    const base=.13+(type===12?.089:.146)*i+rand()*.04;
    const length = (type>=8?.226:.158)-.015*i+rand()*.025;
    const breadth = length*(type>=8?.49:.32), twist=rand()-.5;
    const rise=.15+rand()*.09, droop=.094+rand()*.103;
    grid(4,8,1,(u,v)=>{
      const profile = Math.sin(v*Math.PI);
      const w = (u-.5)*breadth*(type===12?Math.sqrt(profile):profile*(1.24-.55*v));
      const l = v*length;
      const curl=.53*Math.abs(w)+twist*w*(2*v-.5);
      const offset=w+.036*twist*profile;
      return [[x*l+z*offset,base+v*(rise-v*droop)+curl,z*l-x*offset]];
    });
  }
  if(type>=8) tropicalBloom(type,width,grid,rand);
  else wildflowerBloom(type,petals,width,grid,rand);
  // Small pointed green sepals hold the bud before parting below the corolla.
  for(let i=0;i<5;i++) {
    const a = i*TAU/5;
    grid(4,7,5,(u,v)=>{
      const x = Math.cos(a), z = Math.sin(a);
      const arc = Math.sin(Math.PI*v);
      const w = (u-.5)*.29*arc*(1.23-.6*v);
      const r = .055+.177*arc-w*w*1.65;
      const l = .026+.387*v;
      return [[x*l-z*w,-.125+.093*arc-.03*v+w*w*2.,z*l+x*w],
              [x*r-z*w,v*.66-.073,z*r+x*w]];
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
    const phase = rand()*TAU;
    grid(type===3?4:8,6,2,(u,v,i,j)=>{
      const side = u*2-1;
      const profile = Math.pow(Math.max(0,Math.sin(Math.PI*v*.84)),type===0?.58:.72);
      const w = width*side*(.12+.88*profile);
      const tip = (j===6 ? (.106*side*side+(i%2===0?.031:0)) : 0);
      const l = .086+span*v*.92-tip;
      const h = cup*v*v + rise*v + .09*Math.sin(v*4.3) + Math.abs(w)*.29
              + v*v*Math.sin(13*u+phase+v)*(type===0?.073:.034);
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
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vPos;
varying vec4 vPlant;
void main() {
  vec4 clip = projectionMatrix*viewMatrix*vec4(aRoot.xyz+vec3(0.,.51,0.),1.);
  if (clip.w < -1. || abs(clip.x)>clip.w+1.5+abs(projectionMatrix[0][0]) ||
      abs(clip.y)>clip.w+1.5+abs(projectionMatrix[1][1])) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float age = clamp((uTime-aRoot.w)/uSeconds,0.,1.);
  float d = distance(cameraPosition.xz,aRoot.xz);
  // The stem and bud grow early in the same cycle as the opening petals.
  float growth = (.09+.91*smoothstep(0.,.0675,age))*(1.-smoothstep(14.,16.45,d));
  float opened = .6*smoothstep(.03,.19,age)+.4*smoothstep(.13,1.,age);
  float h = aShape.x*growth;
  float r = aShape.y*(.1+.9*smoothstep(.01,.075,age))*growth;
  float theta = aShape.z;
  vec2 axis = vec2(cos(theta),sin(theta));
  mat2 spin = mat2(axis,vec2(-axis.y,axis.x));
  vec2 wind = breeze(aRoot.xz)*.51;
  vec2 lean = axis*(.048+aShape.w*.189);
  // At flower height, part nearby stems so the eye cannot pass through a
  // corolla. Bend the whole stem from its original root without shrinking it.
  if(d<.93) {
    vec2 head=aRoot.xz+h*(wind+lean)-cameraPosition.xz;
    float reach=length(head);
    float contact=1.-smoothstep(.18,.55,cameraPosition.y-aRoot.y-h);
    vec2 bend=head/max(.064,reach)*(.43*contact*(1.-smoothstep(.0,.49,reach)));
    lean+=bend;
    h*=inversesqrt(1.+dot(bend,bend));
  }
  float f = aUv.z<1.5 ? position.y : 1.;
  vec3 pos = aRoot.xyz;
  pos.y += f*h;
  pos.xz += h*f*f*(wind+lean)+axis*.049*sin(f*3.14)*growth;
  vec3 n = normal;
  if (aUv.z<1.5) {
    pos.xz += spin*position.xz*growth;
    n.xz = spin*n.xz;
    // Correct the stem and leaf normals for the bend and vertical scale.
    n.y = n.y/aShape.x-dot(n.xz,2.*f*(wind+lean)+axis*.154*cos(f*3.14)/aShape.x);
  } else {
    vec3 local = mix(aBud,position,opened);
    if (aUv.z<2.5) {
      float cup = .26*(fract(aShape.z*1.27)-.5)*opened;
      local.y += cup*dot(local.xz,local.xz);
      n.xz -= 2.*cup*local.xz*n.y;
    }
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
  float light=lightAt(aRoot.xz);
  if(aUv.z<1.5 && d<7.) {
    // Look up the same projected head shadow on each leaf as on the grass below.
    vec2 castPoint=pos.xz-uSun.xz*(h*f-.32)/uSun.y;
    float shadow=texture2D(uBloomShade,(castPoint-uBloomCenter)/20.+.5).r;
    light*=1.-.57*shadow*(1.-smoothstep(5.,7.,d));
  }
  vPlant = vec4(light,opened,fract(aShape.z*1.91),f);
  vNormal = n;
  vUv = aUv;
  vPos = pos;
  gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
}
`;
const fragment = `
uniform vec3 uPigment;
varying vec4 vUv;
varying vec3 vNormal;
varying vec3 vPos;
varying vec4 vPlant;

// Pigment and fine ridges follow the fan of each petal. The noise mipmaps
// smooth out the narrowest fibres as the flowers recede.
vec3 petal(float u, float v) {
  float edge=abs(2.*u-1.);
  float fan=u+.025*sin(6.*v+4.*u+vPlant.z)-.021*sin(10.*u-v*4.);
  float ribs=field(vec2(fan*36.+vPlant.z*13.,v*2.8));
  float fibres=field(vec2(fan*104.+ribs*.65,v*6.));
  float grain=field(vec2(u,v)*123.);
  float streak=.7*(ribs-.5)+.3*(fibres-.5);
  vec3 pigment=uPigment;
  #if KIND != 3 && KIND != 10
    pigment.gb*=vec2(.88,.91)+vPlant.z*vec2(.23,.2);
  #endif
  #if KIND == 0
    pigment=mix(vec3(.164,.051,.081),pigment,smoothstep(.08,.27,v+edge*.09+.07*streak));
  #elif KIND == 8 || KIND == 9
    pigment=mix(vec3(.49,.04,.105),pigment,smoothstep(.07,.5,v+.22*streak));
    pigment+=vec3(.052,.082,.052)*v*v;
  #elif KIND == 10 || KIND == 11
    pigment=mix(vec3(1.09,.651,.066),pigment,smoothstep(.07,.68,v+edge*.095+.06*streak));
  #elif KIND == 12
    pigment=mix(vec3(1.,.858,.87),pigment,smoothstep(.11,.85,v+edge*.32+.16*streak));
    pigment*=1.-.27*smoothstep(.63,.93,ribs)*sin(3.14*v);
  #endif
  pigment*=1.+.16*streak+.066*(fibres-.5)+.065*(grain-.5);
  pigment*=vUv.w*(.68+.32*smoothstep(0.,.56,v));
  pigment=mix(pigment,vec3(1.,.924,.829),.14*smoothstep(.91,1.,max(v,edge)));
  return mix(vec3(.28,.433,.066),pigment,smoothstep(.02,.23,vPlant.y+v*.08));
}

vec3 foliage(float u, float v) {
  float axis=abs(u*2.-1.);
  vec3 leaf=mix(vec3(.161,.389,.113),vec3(.368,.531,.155),.63*v+.37*vPlant.z);
  if(vUv.z>.5) {
    float vein=v*9.-axis*(1.11+.47*axis)+.19*(u-.5);
    float detail=1.-smoothstep(.18,.7,fwidth(vein));
    float branch=(1.-smoothstep(.014,.076,abs(fract(vein)-.5)))*detail;
    float midrib=1.-smoothstep(.008,.09-.057*v,axis);
    leaf+=vec3(.26,.245,.071)*(midrib+.49*branch*(1.-axis));
    leaf*=.865+.27*field(vec2(u*23.,v*54.));
    leaf*=.79+.21*smoothstep(.0,.46,v);
  }
  return leaf*(.43+.57*vPlant.w);
}

vec3 pollen(float u, float v) {
  float dust=field(vUv.xy*vec2(76.,27.));
  vec3 col;
  #if KIND == 0 || KIND == 4
    col=mix(vec3(.111,.041,.106),vec3(.31,.193,.136),v)*vUv.w;
  #elif KIND == 8 || KIND == 9
    col=vUv.z<3.5 ? mix(vec3(.61,.065,.087),vec3(1.,.46,.14),v)
                  : mix(vec3(.94,.104,.153),vec3(1.16,.826,.187),vUv.w);
  #elif KIND == 12
    float lip=abs(2.*u-1.);
    if(vUv.z<3.5) {
      col=mix(vec3(1.,.823,.79),vec3(.69,.037,.267),smoothstep(.1,.95,v+.28*lip));
      col*=1.-.59*smoothstep(.67,.91,field(vUv.xy*24.));
      col=mix(col,vec3(.99,.661,.083),1.-smoothstep(.0,.39,lip+.43*v));
    } else {
      col=mix(vec3(1.1,.967,.858),vec3(1.09,.696,.134),smoothstep(.4,.75,v));
    }
  #else
    col=vec3(1.06,.49+.26*v,.096)*vUv.w;
  #endif
  return col*(.83+.34*dust);
}

void main() {
  vec3 eye=normalize(cameraPosition-vPos);
  vec3 n=normalize(vNormal);
  if(dot(n,eye)<0.) n=-n;
  float light=dot(n,uSun);
  float sun=max(light,0.);
  float transmitted=max(-light,0.);
  float rim=pow(1.-clamp(dot(n,eye),0.,1.),3.);
  float shine=pow(max(dot(n,normalize(eye+uSun)),0.),28.);
  float u=vUv.x, v=vUv.y;
  vec3 col;
  // Skylight stays cool while the thinner, backlit parts take on the sun's colour.
  vec3 sky=vec3(.595,.618,.661)+.092*n.y;
  vec3 beam=vec3(1.,.897,.749)*vPlant.x;
  if(vUv.z<1.5 || vUv.z>4.5) {
    col=foliage(u,v)*(sky+beam*(.49*sun+.64*transmitted));
    col+=beam*(.096*shine+.038*rim);
  } else if(vUv.z<2.5) {
    col=petal(u,v)*(sky+beam*(.51*sun+.43*transmitted+.073));
    col+=beam*(.069*shine+.053*rim+.038*v*transmitted);
  } else {
    col=pollen(u,v)*(sky+beam*(.48*sun+.28*transmitted+.074));
    col+=beam*.089*shine;
  }
  col*=.68+.32*vPlant.x;
  vec3 bright=max(col-.835,0.);
  col=col-bright+bright/(1.+6.*bright);
  gl_FragColor=vec4(mist(col,vPos),1.);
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
  const length=Math.hypot(sun.x,sun.z), sx=sun.x/length, sz=sun.z/length;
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
        if(age<.08) continue;
        const dx=root[0]-x, dz=root[2]-z;
        if(dx*dx+dz*dz>127)continue;
        const [h,r,a,tilt]=shape;
        const lean=h*(.048+tilt*.189), ax=Math.cos(a), az=Math.sin(a);
        const offset=Math.max(0,h-.32)/sun.y;
        const px=size*(.5+(dx+ax*lean-offset*sun.x)/20);
        const py=size*(.5+(dz+az*lean-offset*sun.z)/20);
        // A bloom facing the low sun casts a longer shadow along the beam.
        const angle=.22+.85*tilt;
        const incidence=Math.cos(angle)*sun.y+Math.sin(angle)*(ax*sun.x+az*sun.z);
        const stretch=clamp(Math.abs(incidence)/sun.y,.87,2.1);
        const aperture=.6*clamp((age-.07)/.12,0,1)+.4*age;
        const radius=size*r*2.1*aperture/20;
        const extent=radius*Math.max(1,stretch);
        for(let j=Math.max(0,Math.floor(py-extent));j<=py+extent && j<size;j++) {
          for(let i=Math.max(0,Math.floor(px-extent));i<=px+extent && i<size;i++){
            const along=((i-px)*sx+(j-py)*sz)/stretch;
            const across=(j-py)*sx-(i-px)*sz;
            const falloff=1-(along*along+across*across)/(radius*radius);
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
