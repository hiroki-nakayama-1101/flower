import * as THREE from '../node_modules/three/build/three.module.js';
import {TAU,POND,REFLECTION_LAYER,pondRadius,attribute,random,mesh,shader,shared} from './world.js';

// Anchor clumps of reeds to the actual waterline and float notched leaves
// just inside it. Keep the centre clear so the reflections remain legible.
function shorePlants(scene) {
  const rand=random(4208);
  const points=[], colors=[], faces=[];
  function vertex(x,y,z,color) {
    points.push(x,POND.water+y,z);
    colors.push(...color);
    return points.length/3-1;
  }
  function reed(x,z) {
    const a=rand()*TAU, dx=Math.cos(a), dz=Math.sin(a);
    const stalk=rand()<.11;
    const height=stalk?.82+.35*rand():.32+.48*rand();
    const lean=stalk?.091:.14+.4*rand();
    const tint=.65+.35*rand();
    for(let i=0;i<=8;i++) {
      const f=i/8, l=lean*f*f;
      const w=stalk?(i<6?.005:i<8?.024:.009):.022*(1-f*f);
      const col=stalk && i>=6 ? [.34,.18,.063] : [.14+.29*f,.26+.38*f,.045+.065*f];
      const y=(height+.13)*f-.13;
      const k=vertex(x+l*dx+w*dz,y,z+l*dz-w*dx,col.map(c=>c*tint));
      vertex(x+l*dx-w*dz,y,z+l*dz+w*dx,col.map(c=>c*tint*.77));
      if(i) faces.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  function pad(x,z) {
    const r=.077+.13*rand(), a=TAU*rand(), y=.006+.006*rand();
    const center=vertex(x,y,z,[.36,.56,.14]);
    const shade=.66+rand()*.43;
    for(let i=0;i<=32;i++) {
      const t=a+(TAU-.34)*i/32;
      const k=vertex(x+r*Math.cos(t),y+.007*rand(),z+r*Math.sin(t)*.94,
                     [.084,.33,.119].map(c=>c*shade*(i%2?.76:1)));
      if(i) faces.push(center,k-1,k);
    }
  }
  for(let i=0;i<24;i++){
    const a=TAU*rand(), dx=Math.cos(a), dz=Math.sin(a);
    let r=6.2;
    while(pondRadius(POND.x+r*dx,POND.z+r*dz)>1) r-=.03;
    for(let j=0;j<42;j++){
      const x=POND.x+(r-.085)*dx+(rand()-.5)*.79;
      const z=POND.z+(r-.085)*dz+(rand()-.5)*.79;
      const d=pondRadius(x,z);
      if(d>.92 && d<1.04) reed(x,z);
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
  geometry.setIndex(faces);
  const plants=mesh(scene,geometry,shader(`
    attribute vec3 aColor;
    varying vec3 vColor;
    void main() {
      vec3 p=position;
      float h=p.y-uWater;
      p.xz+=breeze(p.xz)*h*h*.45;
      vColor=mist(aColor*lightAt(p.xz),p);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }
  `,`
    varying vec3 vColor;
    void main() { gl_FragColor=vec4(vColor,1.); }
  `,{side:THREE.DoubleSide}),1);
  plants.frustumCulled=true;
  plants.layers.enable(REFLECTION_LAYER);
}

// A small mirrored view supplies the mountains, trees, clouds and sunlight.
// Grass, flowers and the lens flare stay out of the reflection pass.
export function pond(scene) {
  shorePlants(scene);
  const surface = new THREE.PlaneGeometry(POND.rx*2.5,POND.rz*2.5);
  surface.rotateX(-Math.PI/2);
  surface.translate(POND.x,POND.water,POND.z);
  const reflection = new THREE.WebGLRenderTarget(576,384);
  const water=mesh(scene,surface,shader(`
    varying vec3 vPos;
    varying vec4 vClip;
    void main(){
      vPos=position;
      vClip=projectionMatrix*viewMatrix*vec4(position,1.);
      gl_Position=vClip;
    }
  `,`
    uniform sampler2D uMirror;
    varying vec3 vPos;
    varying vec4 vClip;
    void main(){
      vec2 p=vPos.xz;
      float edge=pondRadius(p);
      if(edge>=1.)discard;
      float depth=smoothstep(.06,.98,edge);
      vec3 eye=normalize(cameraPosition-vPos);
      float time=uTime;
      float a=value(p*vec2(3.5,16.)+vec2(-time,.61*time));
      float b=value(p*vec2(8.,24.)-vec2(time*1.4,time*2.1));
      float wave=value(p*1.7+time*.31)*8.;
      float fine=1.-smoothstep(.035,.15,length(fwidth(p)));
      vec2 slope=vec2(a-.5,b-.5)+.24*fine*vec2(sin(p.x*19.+p.y*29.-time*2.3+wave),
                           cos(p.y*39.-p.x*7.+time*3.5+wave));
      vec3 n=normalize(vec3(slope.x*.105,1.,slope.y*.155));
      vec2 uv=vClip.xy/vClip.w*vec2(.5,-.5)+.5;
      vec3 reflection=texture2D(uMirror,uv+slope*vec2(.015,.045)).rgb;
      float fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
      vec3 lake=mix(vec3(.033,.28,.37),vec3(.11,.54,.50),depth);
      vec3 sand=vec3(.50,.51,.29)*(.68+.45*field(p*28.+slope*.5));
      lake=mix(lake,sand,smoothstep(.86,1.,edge));
      lake+=vec3(.069,.092,.087)*(a+b-.86);
      vec3 color=mix(lake,reflection, .26+.57*fresnel);
      float spec=max(0.,dot(reflect(-eye,n),uSun));
      color+=vec3(1.,.87,.55)*(.25*pow(spec,75.)+1.42*pow(spec,1300.));
      gl_FragColor=vec4(mist(color,vPos),1.);
    }
  `,{uniforms:{...shared,uMirror:{value:reflection.texture}}}),0);
  water.frustumCulled=true;
  const mirror=new THREE.PerspectiveCamera();
  mirror.layers.set(REFLECTION_LAYER);
  const frustum=new THREE.Frustum(), vp=new THREE.Matrix4();
  let last=-Infinity;
  return (renderer,camera,time)=>{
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
