import * as THREE from '../node_modules/three/build/three.module.js';
import {TAU,POND,REFLECTION_LAYER,pondRadius,ground,attribute,random,mesh,shader,shared} from './world.js';

// Sound and the expanding rings start at the same instant and point on the pond.
export function waterDrops() {
  const rand=random(708);
  let next=2.4;
  return time=>{
    if(time<next) return null;
    next=time+4.6+rand()*6;
    const angle=TAU*rand(), r=2.86*Math.sqrt(rand());
    return {x:POND.x+r*Math.cos(angle),z:POND.z+r*Math.sin(angle)};
  };
}

// Small, soft contact shadows keep floating leaves and stones attached to the surface.
function waterShade() {
  const size=512;
  const pixels=new Uint8Array(size*size);
  const texture=new THREE.DataTexture(pixels,size,size,THREE.RedFormat);
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  function mark(x,z,r) {
    const u=size*(.5+(x-POND.x)/13), v=size*(.5+(z-POND.z)/13);
    r*=size/13;
    for(let j=Math.max(0,Math.floor(v-r));j<=v+r && j<size;j++){
      for(let i=Math.max(0,Math.floor(u-r));i<=u+r && i<size;i++){
        const a=1-((i-u)**2+(j-v)**2)/(r*r);
        if(a>0) pixels[j*size+i]=Math.max(pixels[j*size+i],Math.min(255,390*a));
      }
    }
  }
  return {texture,mark};
}

function bankRadius(dx,dz) {
  let r=6.2;
  while(pondRadius(POND.x+r*dx,POND.z+r*dz)>1) r-=.025;
  return r;
}

function stones(scene,mark) {
  const rand=random(4812);
  const stone=new THREE.IcosahedronGeometry(1,1);
  const geo=new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',stone.attributes.position);
  const roots=[], shapes=[];
  for(let i=0;i<37;i++) {
    const a=TAU*rand(), dx=Math.cos(a), dz=Math.sin(a);
    const r=bankRadius(dx,dz);
    const size=.055+.21*rand()**2;
    for(let j=0;j<16;j++) {
      const along=(rand()-.5)*1.35, across=r+(rand()-.48)*.49;
      const x=POND.x+across*dx-along*dz, z=POND.z+across*dz+along*dx;
      const scale=size*(j===0?1:.13+.63*rand()**2);
      const y=ground(x,z);
      if(y>POND.water+.093 || y+scale*.6<POND.water) continue;
      roots.push(x,y,z,rand()*TAU);
      shapes.push(scale,scale*(.36+.34*rand()),scale*(.46+.52*rand()),rand());
      mark(x,z,scale*1.49);
    }
  }
  attribute(geo,'aRock',roots,4,true);
  attribute(geo,'aSize',shapes,4,true);
  geo.instanceCount=roots.length/4;
  const rocks=mesh(scene,geo,shader(`
    attribute vec4 aRock,aSize;
    varying vec3 vPos,vNormal,vColor;
    void main(){
      vec2 axis=vec2(cos(aRock.w),sin(aRock.w));
      mat2 turn=mat2(axis,vec2(-axis.y,axis.x));
      vec3 p=position*aSize.xyz*(.85+.29*field(position.xz*4.+aRock.xz*8.));
      p.xz=turn*p.xz;
      vPos=aRock.xyz+p;
      vNormal=normalize(position/aSize.xyz);
      vNormal.xz=turn*vNormal.xz;
      vColor=mix(vec3(.237,.254,.233),vec3(.524,.466,.381),aSize.w)*lightAt(aRock.xz);
      gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `,`
    varying vec3 vPos,vNormal,vColor;
    void main() {
      if(vPos.y<uWater) discard;
      vec3 n=normalize(vNormal);
      vec2 p=vPos.xz+vPos.y*vec2(.35,.69);
      float grain=.65+.48*field(p*49.)+.26*field(p*184.);
      vec3 stone=vColor*grain*(.61+.71*max(0.,dot(n,uSun))+.27*n.y);
      stone*=.61+.39*smoothstep(.002,.046,vPos.y-uWater);
      gl_FragColor=vec4(mist(stone,vPos),1.);
    }
  `),1);
  // The vertices are displaced by instancing, so use the pond's bounds.
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(POND.x,POND.water,POND.z),6.7);
  rocks.frustumCulled=true;
  rocks.layers.enable(REFLECTION_LAYER);
}

// Anchor clumps of reeds to the actual waterline and float notched leaves
// just inside it. Keep the centre clear so the reflections remain legible.
function shorePlants(scene,mark) {
  const rand=random(4208);
  const points=[], colors=[], faces=[], details=[], pads=[];
  function vertex(x,y,z,color,u,v,kind) {
    points.push(x,POND.water+y,z);
    colors.push(...color);
    details.push(u,v,kind);
    return points.length/3-1;
  }
  function reed(x,z) {
    const a=rand()*TAU, dx=Math.cos(a), dz=Math.sin(a);
    const stalk=rand()<.11;
    const height=stalk?.74+.41*rand():.32+.48*rand();
    const lean=stalk?.091:.14+.4*rand();
    const tint=.65+.35*rand();
    if(stalk) {
      const sides=8;
      const base=height-.163-.096*rand();
      const rings=[[-.13,.005],[base*.5,.005],[base,.005],[base+.009,.017],
        [height-.012,.016],[height-.005,.013],[height,.003],[height+.031,.001]];
      for(let i=0;i<rings.length;i++) {
        const [y,r]=rings[i], l=lean*(y/height)**2;
        for(let j=0;j<sides;j++) {
          const t=j/sides*TAU, u=Math.cos(t), v=Math.sin(t);
          const light=tint*(.86+.33*(-.54*u-.84*v));
          const col=i<3 ? [.29,.42,.135] : [.38,.213,.103];
          const k=vertex(x+l*dx+r*u,y,z+l*dz+r*v,col.map(c=>c*light),u,v,1);
          if(!i) continue;
          const next=j===sides-1 ? k-sides+1 : k+1;
          faces.push(k-sides,next-sides,k,k,next-sides,next);
        }
      }
      mark(x,z,.072);
      return;
    }
    for(let i=0;i<=8;i++) {
      const f=i/8, l=lean*f*f;
      const w=.018*(1-f*f);
      const col=[.093+.31*f,.224+.414*f,.08+.104*f];
      const y=(height+.13)*f-.13-.18*lean*f**4;
      const k=vertex(x+l*dx+w*dz,y,z+l*dz-w*dx,col.map(c=>c*tint),0,f,0);
      vertex(x+l*dx-w*dz,y,z+l*dz+w*dx,col.map(c=>c*tint*.73),1,f,0);
      if(i) faces.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  function pad(x,z) {
    const r=.073+.106*rand(), a=TAU*rand(), shade=.71+rand()*.48;
    if(pads.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+r))return;
    pads.push({x,z,r});
    mark(x,z,r*1.29);
    for(let j=0;j<=3;j++) for(let i=0;i<=40;i++) {
      const u=i/40,v=j/3,t=a+(TAU-.26)*u;
      const size=r*v*(1+.032*Math.sin(t*7.+a)+.057*Math.cos(t-a));
      const y=.005+v*.007+.006*v*v*Math.sin(t*4.+x);
      const col=[.293-.15*v,.507-.182*v,.19-.058*v];
      const k=vertex(x+size*Math.cos(t),y,z+size*Math.sin(t)*.94,col.map(c=>c*shade),u,v,2);
      if(i && j) faces.push(k-42,k-41,k,k-42,k,k-1);
    }
  }
  for(let i=0;i<24;i++){
    const a=TAU*rand(), dx=Math.cos(a), dz=Math.sin(a);
    const r=bankRadius(dx,dz);
    for(let j=0;j<42;j++){
      const x=POND.x+(r-.085)*dx+(rand()-.5)*.79;
      const z=POND.z+(r-.085)*dz+(rand()-.5)*.79;
      const d=pondRadius(x,z);
      if(d>.92 && d<1.033) reed(x,z);
    }
    if(i%3) continue;
    for(let j=0;j<14;j++) {
      const x=POND.x+(r-1.03)*dx+(rand()-.5)*1.63;
      const z=POND.z+(r-1.03)*dz+(rand()-.5)*1.63;
      if(pondRadius(x,z)<.94) pad(x,z);
    }
  }
  const geometry=new THREE.BufferGeometry();
  attribute(geometry,'position',points,3);
  attribute(geometry,'aColor',colors,3);
  attribute(geometry,'aDetail',details,3);
  geometry.setIndex(faces);
  const plants=mesh(scene,geometry,shader(`
    attribute vec3 aColor,aDetail;
    varying vec3 vColor,vPos,vDetail;
    void main() {
      vec3 p=position;
      float h=p.y-uWater;
      p.xz+=breeze(p.xz)*h*h*.45;
      if(aDetail.z>1.5) p.y+=.003*sin(dot(p.xz,vec2(4.,7.))-uTime*1.7);
      vColor=mist(aColor*lightAt(p.xz),p);
      vDetail=aDetail;
      vPos=p;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }
  `,`
    uniform bool uReflect;
    varying vec3 vColor,vPos,vDetail;
    void main() {
      if(vPos.y<uWater || (uReflect && vDetail.z>1.5)) discard;
      vec3 col=vColor;
      float u=vDetail.x, v=vDetail.y;
      if(vDetail.z>1.5) {
        float vein=abs(fract(u*15.+.14*sin(v*5.))-.5);
        col+=vec3(.117,.104,.033)*(1.-smoothstep(.0,.055,vein))*(1.-v*.73);
        col+=vec3(.072,.081,.09)*smoothstep(.86,1.,v);
        col+=.093*(field(vPos.xz*102.)-.5);
        vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos)));
        col+=.27*pow(max(0.,dot(reflect(-normalize(cameraPosition-vPos),n),uSun)),49.);
      } else if(vDetail.z>.5) {
        col*=.73+.54*field(vec2((u+v)*6.,vPos.y*384.));
      } else {
        col+=.058*(1.-smoothstep(.0,.049,abs(u-.5)));
        col*=.84+.175*smoothstep(.0,.17,vPos.y-uWater);
      }
      gl_FragColor=vec4(col,1.);
    }
  `,{side:THREE.DoubleSide}),1);
  plants.frustumCulled=true;
  plants.layers.enable(REFLECTION_LAYER);
}

// A small mirrored view supplies the mountains, trees, clouds and sunlight.
// Grass, flowers and the lens flare stay out of the reflection pass.
export function pond(scene) {
  const {texture,mark}=waterShade();
  shorePlants(scene,mark);
  stones(scene,mark);
  const surface = new THREE.PlaneGeometry(POND.rx*2.5,POND.rz*2.5);
  surface.rotateX(-Math.PI/2);
  surface.translate(POND.x,POND.water,POND.z);
  const reflection = new THREE.WebGLRenderTarget(576,384);
  const ripple=new THREE.Vector3(0,0,-5);
  const water=mesh(scene,surface,shader(`
    varying vec3 vPos;
    varying vec4 vClip;
    varying vec2 vScale;
    void main(){
      vPos=position;
      vClip=projectionMatrix*viewMatrix*vec4(position,1.);
      vScale=vec2(.5*projectionMatrix[0][0],-.5*projectionMatrix[1][1]);
      gl_Position=vClip;
    }
  `,`
    uniform sampler2D uMirror,uContact;
    uniform vec3 uRipple;
    varying vec3 vPos;
    varying vec4 vClip;
    varying vec2 vScale;
    // A brief disturbance spreads out, then dies away before the next one.
    vec2 rings(vec2 p,float fine) {
      float age=uTime-uRipple.z;
      if(age>=3.7) return vec2(0.);
      vec2 offset=p-uRipple.xy;
      float r=length(offset);
      float front=r-age*.42;
      float mask=exp(-abs(front)*8.)*smoothstep(0.,.35,age)*(1.-smoothstep(.37,3.7,age));
      return fine*offset/max(.005,r)*sin(74.*front)*mask;
    }
    void main(){
      vec2 p=vPos.xz;
      float edge=pondRadius(p);
      if(edge>=1.)discard;
      vec3 eye=normalize(cameraPosition-vPos);
      float depth=clamp((1.-edge)*1.25,0.,.7);
      float fine=1.-smoothstep(.021,.091,length(fwidth(p)));
      float wave=value(p*1.7-uTime*.28)*5.;
      vec2 a=p*vec2(6.,19.)+vec2(-1.21,.67)*uTime;
      vec2 b=mat2(.77,.64,-.64,.77)*p*vec2(11.,26.)-uTime*vec2(2.1,1.78);
      vec2 slope=vec2(value(a)-.5,value(b)-.5)*vec2(.066,.094);
      slope+=fine*.013*vec2(sin(dot(p,vec2(23.,38.))-uTime*3.3+wave),
                             cos(dot(p,vec2(-9.,53.))+uTime*4.25+wave));
      slope+=.041*rings(p,fine);
      slope*=.36+.64*smoothstep(.0,.12,depth);
      vec3 n=normalize(vec3(slope.x,1.,slope.y));
      vec3 ray=reflect(-eye,n);
      // Rotate the reflected ray into camera space so the ripple follows the
      // viewing angle, including when the player looks back from the far bank.
      vec2 uv=vClip.xy/vClip.w*vec2(.5,-.5)+.5;
      vec3 view=mat3(viewMatrix)*(ray*vec3(1.,-1.,1.));
      vec2 warped=.5+view.xy*vScale/max(.1,-view.z);
      vec2 border=min(uv,1.-uv);
      float amount=.56*smoothstep(0.,.053,min(border.x,border.y));
      vec3 reflection=texture2D(uMirror,mix(uv,warped,amount)).rgb;
      float fresnel=.022+.978*pow(1.-clamp(dot(eye,n),0.,1.),5.);
      vec2 bed=p+refract(-eye,n,.75).xz*depth;
      float gravel=.57+.52*field(bed*23.)+.32*field(bed*72.);
      vec3 silt=vec3(.432,.378,.218)*gravel;
      float path=depth/(.37+.63*eye.y);
      vec3 lake=mix(vec3(.029,.237,.244),silt,exp(-vec3(7.2,3.5,3.)*path));
      lake+=vec3(.042,.081,.061)*value(bed*1.82);
      vec3 color=mix(lake,reflection,.079+.854*sqrt(fresnel));
      float spec=clamp(dot(ray,uSun),0.,1.);
      color+=vec3(1.,.892,.645)*(.13*pow(spec,68.)+1.23*pow(spec,1950.));
      float shade=texture2D(uContact,(p-uPond.xy)/13.+.5).r;
      color*=1.-.61*shade;
      gl_FragColor=vec4(mist(color,vPos),1.);
    }
  `,{uniforms:{...shared,uMirror:{value:reflection.texture},uContact:{value:texture},uRipple:{value:ripple}}}),0);
  water.frustumCulled=true;
  const mirror=new THREE.PerspectiveCamera();
  mirror.layers.set(REFLECTION_LAYER);
  const frustum=new THREE.Frustum(), vp=new THREE.Matrix4();
  let last=-Infinity;
  return (renderer,camera,time,drop)=>{
    if(drop) ripple.set(drop.x,drop.z,time);
    const p=camera.position;
    water.visible=Math.hypot(p.x-POND.x,p.z-POND.z)<80;
    if(!water.visible) return;
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!frustum.setFromProjectionMatrix(vp).intersectsObject(water)) return;
    const {x,y,z,order}=camera.rotation;
    if(mirror.position.x===p.x && mirror.position.z===p.z && mirror.position.y===2*POND.water-p.y
       && mirror.rotation.x===-x && mirror.rotation.y===y && mirror.projectionMatrix.equals(camera.projectionMatrix)
       && time-last<.25) return;
    mirror.position.set(p.x,2*POND.water-p.y,p.z);
    mirror.rotation.set(-x,y,-z,order);
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    shared.uReflect.value=true;
    renderer.setRenderTarget(reflection);
    renderer.render(scene,mirror);
    renderer.setRenderTarget(null);
    shared.uReflect.value=false;
    last=time;
  };
}
