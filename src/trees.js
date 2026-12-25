import * as THREE from '../node_modules/three/build/three.module.js';
import { TAU, random, noise, mesh, attribute, shader, shared, REFLECTION_LAYER } from './world.js';

// Draw the tree crowns once, using branched silhouettes and lit clusters of leaves.
function crownAtlas() {
  const canvas = document.createElement('canvas');
  const s = 1024;
  canvas.width = canvas.height = 2*s;
  const c = canvas.getContext('2d');
  const rand = random(725);
  function stroke(x, y, u, v, w, color) {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.beginPath();
    c.moveTo(x,y);
    c.lineTo(u,v);
    c.stroke();
  }
  // A small bank of twig stamps keeps canopy generation cheap at startup.
  const stamps = new Map();
  function leaves(x,y,size,tint,conifer) {
    const level = Math.round(tint*12);
    const key = (conifer?'fir':'oak') + level;
    if(!stamps.has(key)) stamps.set(key,leafStamp(level/12,conifer));
    c.drawImage(stamps.get(key),x-size*1.45,y-size*1.45,size*2.9,size*2.9);
  }
  function leafStamp(tint,conifer) {
    const stamp = document.createElement('canvas');
    stamp.width=stamp.height=128;
    const c=stamp.getContext('2d');
    const x=64,y=64,size=43;
    const count = conifer ? 50 : 163;
    const color = (level) => {
      const t = Math.max(0,level);
      return conifer
        ? `rgb(${14+60*t},${35+69*t},${28+33*t})`
        : `rgb(${21+125*t},${39+121*t},${19+35*t})`;
    };
    for(let k=0;k<count;k++){
      const r = Math.sqrt(rand()), a = rand()*TAU;
      const u = r*Math.cos(a), v = r*Math.sin(a);
      const px = x+u*size, py = y+v*size*.8;
      const light = tint - .24*u - .4*v + .3*rand() - .21;
      const d = (conifer ? .17 : .095)*size*(.28+rand());
      c.fillStyle = color(light);
      c.beginPath();
      c.arc(px,py,d,0,TAU);
      c.fill();
      c.fillStyle = color(light+.32);
      for(let j=0;j<6;j++){
        c.fillRect(px+(rand()-.55)*d*2.7,py+(rand()-.7)*d*2.7,1+rand()*3,1+rand()*4);
      }
    }
    return stamp;
  }
  function deciduous() {
    const tips = [];
    function limb(x,y,len,a,width,k) {
      const u = x + Math.sin(a)*len, v = y - Math.cos(a)*len;
      if (v>798 && k<4) return;
      const bend = (rand()-.5)*len*.28;
      c.beginPath();
      c.moveTo(x,y);
      c.quadraticCurveTo(.5*(x+u)+bend,(y+v)/2+bend*.62,u,v);
      c.lineWidth = width;
      c.strokeStyle = '#342e21';
      c.stroke();
      if(k<=2)tips.push([u,v,18+rand()*42,rand()*.45+.17]);
      if(k===0){
        tips.push([u,v,17+rand()*39,rand()*.42+.26]);
        return;
      }
      for(let i=-1;i<=1;i++){
        const dir = a*.84 + i*(.49+rand()*.66) + (rand()-.5)*.7;
        limb(u,v,len*(.56+.25*rand()),dir,width*.51,k-1);
      }
    }
    const trunk = 492+rand()*22;
    stroke(512,1022,trunk,752,34,'#372e21');
    stroke(500,1020,trunk-12,752,6,'#72614a');
    for(let i=-3;i<=3;i++){
      limb(trunk,685+rand()*132,171+rand()*63,i*.43,18,4);
    }
    for(let i=0;i<5;i++)limb(trunk,755+rand()*75,136+rand()*41,(rand()-.5)*2.8,12,3);
    for(const [x,y,r,t] of tips) {
      const tint = t+(.38-y/980)*.61;
      leaves(x,y,r,tint,false);
    }
  }
  function fir() {
    stroke(512,1022,512,51,14,'#392f24');
    const branches = 136;
    for(let j=0;j<branches;j++){
      const f = j/branches;
      const y = 845-788*f+rand()*19;
      const sign = rand()>.5 ? 1 : -1;
      const length = (16+251*(1-f))*(.13+.86*rand());
      const rise = length*(.1+.42*rand());
      const t = .31+rand()*.42-.17*sign;
      const count = 5+Math.floor(length/6);
      const slope = rand()*.67;
      let prevX=512, prevY=y;
      for(let k=0;k<count;k++){
        const u = k/count;
        const x = 512+length*sign*u;
        const z = y+rise*(u+slope*Math.sin(Math.PI*u))+(rand()-.5)*5;
        stroke(prevX,prevY,x,z,1+4*(1-u),'#26321f');
        const size = (9+24*(1-f))*(.5+rand()*.6)*(1-u*.47);
        const side = rand()>.37 ? 1 : -1;
        const a = x+sign*size*(rand()+.1);
        const b = z+size*side*(.4+rand()*.91);
        stroke(x,z,a,b,1.6,'#192f23');
        leaves((x+a)*.5,(z+b)*.5,size*.73,t+rand()*.22-.1,true);
        leaves(a,b,size*.49,t+.05,true);
        prevX=x;
        prevY=z;
      }
    }
  }
  for(let i=0;i<4;i++){
    c.save();
    c.translate(i%2*s,Math.floor(i/2)*s);
    c.beginPath();
    c.rect(3,3,s-6,s-6);
    c.clip();
    c.lineCap='round';
    if(i<2) {
      // Leave air around spreading limbs so the atlas never clips a crown.
      c.translate(512,1024);
      c.scale(.71,.96);
      c.translate(-512,-1024);
      deciduous();
    } else fir();
    c.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

export function trees(scene) {
  const rand = random(948);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext('2d');
  const placements = [], types = [];
  const tile = new THREE.CanvasTexture(canvas);
  tile.flipY = false;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  shared.uShadow.value = tile;
  const shadow = c.createRadialGradient(0,0,0,0,0,1);
  shadow.addColorStop(0,'rgba(255,255,255,.95)');
  shadow.addColorStop(.62,'rgba(255,255,255,.75)');
  shadow.addColorStop(1,'rgba(255,255,255,0)');
  function plant(x,z,h,pine) {
    const width = (.85+rand()*.34)*(pine ? .83 : 1.29);
    placements.push(x,z,h,width);
    types.push((pine?2:0)+Math.floor(rand()*2),.76+rand()*.39,rand());
    c.save();
    c.translate((x+192+h*.47)*4,(z+192+h*.39)*4);
    c.rotate(.71);
    c.scale(h*3.5,h*(pine?.91:1.71));
    c.fillStyle = shadow;
    c.fillRect(-1,-1,2,2);
    c.restore();
    c.save();
    c.translate((x+192)*4,(z+192)*4);
    c.scale(h*.73,h*.73);
    c.fillStyle=shadow;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  for (let i=0;i<13100;i++) {
    const x = (rand()-.5)*384, z = (rand()-.5)*384, r = Math.hypot(x,z);
    if(r < 56 || (r<90 && Math.abs(x)<28))continue;
    const n = noise(x*.044+34,z*.044)+.29*noise(x*.097,z*.097);
    if(n < .73 && rand()>.017) continue;
    plant(x,z,3.8+rand()*5.4,rand()<.95);
  }
  for (const [x,z,h] of [[23,-33,11.8],[28,-31,7.4],[19,-34,4.1],[-32,-42,8.3],
    [-38,-38,10],[-25,-43,4.9],[-14,-54,4],[42,12,11],[-17,39,13],[7,58,7]]) plant(x,z,h,false);
  const geo = new THREE.InstancedBufferGeometry();
  attribute(geo,'position',[-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3);
  geo.setIndex([0,1,2,0,2,3]);
  attribute(geo,'aTree',placements,4,true);
  attribute(geo,'aType',types,3,true);
  geo.instanceCount = types.length/3;
  mesh(scene,geo,shader(`
    attribute vec4 aTree;
    attribute vec3 aType;
    varying vec3 vPos;
    varying vec2 vUv;
    varying float vLight;
    void main(){
      vec2 rel = mod(aTree.xy-cameraPosition.xz+192.,384.)-192.;
      vec2 p = rel+cameraPosition.xz;
      float d = length(rel);
      float h = aTree.z*(1.-smoothstep(142.,182.,d));
      float base = ground(p)+smoothstep(89.,350.,d)*(9.+29.*value(p*.015)+11.*value(p*.032));
      vec2 side = normalize(vec2(-rel.y,rel.x));
      vec2 q = p + side*h*aTree.w*position.x + breeze(p)*.26*position.y;
      vPos = vec3(q.x,base-.15+h*position.y,q.y);
      vLight = aType.y*(.73+.27*position.y);
      float u = aType.z<.5 ? .5-position.x : .5+position.x;
      vUv = (vec2(u,position.y)+vec2(mod(aType.x,2.),1.-floor(aType.x/2.)))*.5;
      gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `, `
    uniform sampler2D uTree;
    varying vec3 vPos;
    varying vec2 vUv;
    varying float vLight;
    void main(){
      vec4 tree = texture2D(uTree,vUv);
      if(tree.a<.38) discard;
      vec3 color = tree.rgb*vLight/max(.65,tree.a);
      float detail = field(vUv*1513.)-.5;
      color *= 1.+.23*detail*(1.-smoothstep(7.,25.,distance(cameraPosition,vPos)));
      gl_FragColor = vec4(mist(color,vPos),1.);
    }
  `,{uniforms:{...shared,uTree:{value:crownAtlas()}},side:THREE.DoubleSide}), 6).layers.enable(REFLECTION_LAYER);
}
