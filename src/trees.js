import * as THREE from '../node_modules/three/build/three.module.js';
import {TAU, random, noise, mesh, attribute, shader, shared, REFLECTION_LAYER} from './world.js';

function surface(width,height) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  return canvas.getContext('2d');
}

function stroke(c,x,y,u,v,width,color) {
  c.lineWidth=width;
  c.strokeStyle=color;
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(u,v);
  c.stroke();
}

// A twig carries several sprays of leaves, with open sky between the sprays.
function foliage(rand) {
  const c=surface(256,256);
  const greens=Array.from({length:32},(_,i)=>{
    const t=i/31;
    return `rgb(${21+171*t*t},${47+146*t},${34+51*t})`;
  });
  for(let j=0;j<23;j++){
    const a=j*2.4, r=84*Math.sqrt(rand());
    const x=128+r*Math.cos(a),y=128+.78*r*Math.sin(a);
    const tint=(166-y)*.13+rand()*14;
    stroke(c,128,140,x,y,1.3,'#39392a');
    for(let k=0;k<32;k++){
      const b=TAU*rand(),d=Math.sqrt(rand());
      const u=x+Math.cos(b)*d*32,v=y+Math.sin(b)*d*27;
      const t=tint+(y-v)*.27+rand()*14-6;
      c.fillStyle=greens[Math.min(31,Math.max(0,Math.floor(t)))];
      c.beginPath();
      c.ellipse(u,v,4+rand()*5,1.6+rand()*2.2,b+.65*rand(),0,TAU);
      c.fill();
    }
  }
  return c.canvas;
}

// Positions and radii are fractions of tree height. The same branching pattern
// drives the nearby geometry, its projected shadow and the distant silhouettes.
function oak(rand,spread,branch,leaves) {
  const phase=rand()*TAU;
  const bend=random(Math.floor(phase*1e6));
  const lean=(rand()-.5)*.17;
  const point=(p,a,length,rise)=>new THREE.Vector3(
    p.x+length*Math.cos(a),p.y+rise,p.z+length*Math.sin(a));
  function limb(p,q,r,s) {
    const mid=p.clone().lerp(q,.43+(.5-bend())*.23);
    const d=q.distanceTo(p)*.17;
    mid.x+=(bend()-.5)*d;
    mid.y+=(bend()-.5)*d;
    mid.z+=(bend()-.5)*d;
    branch(p,mid,r,(r+s)*.53);
    branch(mid,q,(r+s)*.53,s);
  }
  const trunk=[new THREE.Vector3(0,-.035,0)];
  for(let i=1;i<=9;i++){
    const f=i/10;
    const p=new THREE.Vector3(lean*f+.027*(Math.sin(phase+i*.84)-Math.sin(phase)),
                              f,.034*(Math.cos(phase+i*.62)-Math.cos(phase)));
    branch(trunk[i-1],p,i===1?.037:.024*(1.1-f),.024*(1-f));
    trunk.push(p);
  }
  for(let i=0;i<12;i++){
    // Stagger the junctions both around and along the trunk.
    const a=phase+i*2.4+(bend()-.5)*.51;
    const level=1.78+i*.54+bend()*.65, j0=Math.floor(level);
    const base=trunk[j0].clone().lerp(trunk[j0+1],level-j0);
    const length=spread*(.31+rand()*.14)*(1-.53*i/12);
    const rise=(.16+.21*rand())*(1-.53*i/12);
    const elbow=point(base,a+(bend()-.5)*1.12,length*(.18+.16*bend()),rise*(.17+.38*bend()));
    const fork=point(elbow,a+rand()-.5,length*.35,rise*(.59+.12*bend())+base.y-elbow.y);
    const w=.012-.0005*i;
    limb(base,elbow,w,w*.81);
    limb(elbow,fork,w*.81,w*.59);
    const side=bend()<.5 ? -1 : 1;
    for(let j=-1;j<=1;j++){
      const b=a+j*(.68+.49*rand());
      const start=j===side ? elbow.clone().lerp(fork,bend()*.62) : fork;
      const tip=point(start,b,length*(.21+.25*rand()),rise*(.12+.53*rand()));
      limb(start,tip,w*.56,.0027);
      for(let k=-1;k<=1;k++){
        const p=point(tip,b+k*1.34,.035+.067*rand(),rand()*.115-.024);
        branch(tip,p,.0027,.0006);
        const exposure=.49*p.y+.64*(p.x*shared.uSun.value.x+p.z*shared.uSun.value.z);
        leaves(p,.136+rand()*.118,.50+exposure+rand()*.33);
      }
    }
  }
}

function fir(c,rand) {
  stroke(c,256,512,256,14,6,'#40362a');
  for(let i=0;i<170;i++){
    const f=i/170, y=432-414*f, sign=rand()<.5 ? 1 : -1;
    const length=(10+168*(1-f))*(.21+rand()*.77);
    const rise=length*(.06+.43*rand());
    const light=.28+.59*rand()-.16*sign;
    for(let j=0;j<length;j+=3){
      const t=j/length, x=256+sign*j,v=y+rise*(t+.27*Math.sin(3.14*t));
      const size=(4+20*(1-f))*(1-t*.52);
      const b=light+rand()*.22;
      stroke(c,x,v,x+sign*size*rand(),v+size*(rand()*1.7-.57),2+rand()*5,
             `rgb(${12+61*b},${33+69*b},${30+36*b})`);
    }
  }
}

// Two rows in a single atlas keep the entire canopy in one draw call.
function atlas() {
  const rand=random(725), c=surface(2048,1024);
  const sprays=Array.from({length:4},()=>foliage(rand));
  for(let i=0;i<4;i++){
    c.drawImage(sprays[i],i*512,512,512,512);
    c.save();
    c.translate(i*512,0);
    c.beginPath();
    c.rect(2,2,508,508);
    c.clip();
    if(i<2){
      const tips=[];
      oak(rand,i===0?.85:1.07,(p,q,w)=>{
        stroke(c,256+p.x*405,508-p.y*451,256+q.x*405,508-q.y*451,820*w,'#392e25');
      },(p,s,t)=>tips.push({p,s,t}));
      for(const {p,s,t} of tips.sort((a,b)=>a.p.z-b.p.z)){
        const d=s*490;
        c.globalAlpha=Math.min(1,.51+.45*t);
        c.drawImage(sprays[Math.floor(rand()*4)],256+p.x*405-d/2,508-p.y*451-d/2,d,d);
      }
    } else fir(c,rand);
    c.restore();
  }
  const map=new THREE.CanvasTexture(c.canvas);
  map.premultiplyAlpha=true;
  return map;
}

// The terrain samples red, so draw soft, overlapping shadows on opaque black.
function shadows() {
  const c=surface(1536,1536), sun=shared.uSun.value;
  c.fillRect(0,0,1536,1536);
  const map=new THREE.CanvasTexture(c.canvas);
  map.flipY=false;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  shared.uShadow.value=map;
  const spot=surface(64,64);
  const g=spot.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'white');
  g.addColorStop(.56,'rgba(255,255,255,.74)');
  g.addColorStop(1,'rgba(255,255,255,0)');
  spot.fillStyle=g;
  spot.fillRect(0,0,64,64);
  const angle=Math.atan2(-sun.z,-sun.x);
  const dx=Math.cos(angle),dz=Math.sin(angle);
  return (x,z,length,width,strength)=>{
    const u=(x+192+384)%384,v=(z+192+384)%384;
    c.globalAlpha=strength;
    function draw(px,pz){
      c.setTransform(dx*length*4,dz*length*4,-dz*width*4,dx*width*4,px*4,pz*4);
      c.drawImage(spot.canvas,-1,-1,2,2);
    }
    const x2=u<length ? u+384 : u>384-length ? u-384 : u;
    const z2=v<length ? v+384 : v>384-length ? v-384 : v;
    draw(u,v);
    if(u!==x2) draw(x2,v);
    if(v!==z2) draw(u,z2);
    if(u!==x2 && v!==z2) draw(x2,z2);
  };
}

const rooted=`
  vec3 treeBase(vec2 root,out float scale) {
    vec2 rel=mod(root-cameraPosition.xz+192.,384.)-192.;
    vec2 p=rel+cameraPosition.xz;
    float d=length(rel);
    scale=1.-smoothstep(142.,182.,d);
    float h=ground(p)+smoothstep(89.,350.,d)*(9.+29.*value(p*.015)+11.*value(p*.032));
    return vec3(p.x,h,p.y);
  }
`;

export function trees(scene) {
  const rand=random(948), shade=shadows(), sun=shared.uSun.value;
  const trunks=[],normals=[],roots=[],faces=[];
  const placements=[],clusters=[],types=[];
  function plantOak(x,z,h,spread) {
    function branch(p,q,r,s) {
      const sides=r>.015 ? 10 : r>.005 ? 6 : 3;
      const axis=q.clone().sub(p).normalize();
      const u=new THREE.Vector3(-axis.y,axis.x,0).normalize();
      const v=new THREE.Vector3().crossVectors(axis,u);
      // Overlap the tapered segments to close gaps at bends in the trunk.
      const start=p.clone().addScaledVector(axis,-r*.45);
      const end=q.clone().addScaledVector(axis,s*.45);
      const first=trunks.length/3;
      for(let j=0;j<sides;j++){
        const a=j*TAU/sides;
        const n=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
        trunks.push((start.x+n.x*r)*h,(start.y+n.y*r)*h,(start.z+n.z*r)*h,
                    (end.x+n.x*s)*h,(end.y+n.y*s)*h,(end.z+n.z*s)*h);
        normals.push(n.x,n.y,n.z,n.x,n.y,n.z);
        roots.push(x,z,x,z);
        const i=first+2*j,k=first+2*((j+1)%sides);
        faces.push(i,k,i+1,i+1,k,k+1);
      }
    }
    const tint=rand();
    oak(rand,spread,branch,(p,size,light)=>{
      placements.push(x,z,h,tint);
      clusters.push(p.x,p.y,p.z,size);
      types.push(Math.floor(rand()*4),rand()<.5 ? -1 : 1,light);
      // Project each spray separately, preserving the gaps between limbs.
      shade(x+h*(p.x-p.y*sun.x/sun.y),z+h*(p.z-p.y*sun.z/sun.y),
            h*size*1.15,h*size*.64,.34);
    });
    shade(x,z,.24*h,.18*h,.81);
    shade(x-h*.14*sun.x/sun.y,z-h*.14*sun.z/sun.y,.56*h,.052*h,.57);
  }
  for(const [x,z,h,spread] of [
    [23,-33,11.8,1.1],[28,-31,7.4,.73],[19,-34,4.1,.82],[-32,-42,8.3,.88],
    [-38,-38,10,1.04],[-25,-43,4.9,1.18],[-14,-54,4,.92],[42,12,11,1.14],
    [-17,39,13,.84],[7,58,7,1.08]
  ]) plantOak(x,z,h,spread);

  // Vary species and height in groups, with a fringe of saplings at the forest edge.
  for(let i=0;i<18300;i++){
    const x=(rand()-.5)*384,z=(rand()-.5)*384,r=Math.hypot(x,z);
    if(r<51 || (r<81 && Math.abs(x)<25)) continue;
    const n=noise(x*.044+34,z*.044)+.29*noise(x*.097,z*.097);
    if(n<.66 && rand()>.019) continue;
    const pine=rand()<.51+.54*noise(x*.021,z*.021);
    const h=(3.6+rand()*6.4)*(.47+.58*n);
    const width=(.81+rand()*.42)*(pine ? .77 : 1.18);
    placements.push(x,z,h,rand());
    clusters.push(0,.49,0,1);
    types.push((pine ? 6 : 4)+Math.floor(rand()*2),rand()<.5 ? -width : width,.69+rand()*.42);
    shade(x-.39*h*sun.x/sun.y,z-.39*h*sun.z/sun.y,1.72*h,h*(pine ? .29 : .48),.36);
    shade(x,z,h*.26,h*.18,.61);
  }

  const wood=new THREE.BufferGeometry();
  attribute(wood,'position',trunks,3);
  attribute(wood,'normal',normals,3);
  attribute(wood,'aRoot',roots,2);
  wood.setIndex(faces);
  mesh(scene,wood,shader(rooted+`
    attribute vec2 aRoot;
    varying vec3 vPos,vNormal;
    void main(){
      float scale;
      vec3 base=treeBase(aRoot,scale);
      vPos=base+position*scale;
      vNormal=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `,`
    varying vec3 vPos,vNormal;
    void main(){
      vec2 uv=vPos.xz*28.+vPos.y*vec2(1.7,3.2);
      float bark=.69+.46*field(uv)+.19*field(uv*3.5);
      float sun=max(0.,dot(normalize(vNormal),uSun));
      vec3 color=vec3(.17,.143,.125)+vec3(.31,.238,.135)*sun*(.44+.56*field(vPos.xz*2.));
      gl_FragColor=vec4(mist(color*bark,vPos),1.);
    }
  `),6).layers.enable(REFLECTION_LAYER);

  const geo=new THREE.InstancedBufferGeometry();
  attribute(geo,'position',[-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3);
  geo.setIndex([0,1,2,0,2,3]);
  attribute(geo,'aTree',placements,4,true);
  attribute(geo,'aCluster',clusters,4,true);
  attribute(geo,'aType',types,3,true);
  geo.instanceCount=types.length/3;
  mesh(scene,geo,shader(rooted+`
    attribute vec4 aTree,aCluster;
    attribute vec3 aType;
    varying vec3 vPos,vTint;
    varying vec2 vUv;
    void main(){
      float scale;
      vec3 base=treeBase(aTree.xy,scale);
      float h=aTree.z*scale;
      vec3 center=base+h*aCluster.xyz;
      vec3 view=normalize(center-cameraPosition);
      vec3 side=normalize(vec3(-view.z,0.,view.x));
      bool spray=aType.x<4.;
      vec3 up=spray ? cross(side,view) : vec3(0.,1.,0.);
      vPos=center+(side*position.x*abs(aType.y)+up*position.y)*(h*aCluster.w);
      float flex=spray ? .17+.10*position.y : .17*(.5+position.y);
      vPos.xz+=breeze(center.xz)*flex*scale;
      float back=pow(max(0.,dot(view,uSun)),5.);
      vTint=mix(vec3(.79,.90,1.04),vec3(1.16,1.07,.79),aTree.w)*aType.z;
      vTint*=spray ? 1.+.14*position.y : .84+.42*position.y;
      vTint+=vec3(.34,.215,.04)*back*(spray ? 1. : .54);
      vec2 uv=vec2(sign(aType.y)*position.x,position.y)+.5;
      vUv=(uv+vec2(mod(aType.x,4.),floor(aType.x*.25)))*vec2(.25,.5);
      gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `,`
    uniform sampler2D uTree;
    varying vec3 vPos,vTint;
    varying vec2 vUv;
    void main(){
      vec4 tree=texture2D(uTree,vUv);
      if(tree.a<.37) discard;
      vec3 color=tree.rgb*vTint/tree.a;
      gl_FragColor=vec4(mist(color,vPos),1.);
    }
  `,{uniforms:{...shared,uTree:{value:atlas()}},side:THREE.DoubleSide}),6).layers.enable(REFLECTION_LAYER);
}
