import * as THREE from '../node_modules/three/build/three.module.js';
import {TAU, hash, mesh, attribute, shader, shared} from './world.js';

const MAX_BUTTERFLIES=3;
const MIN_SPACING=4.5;

// Two scalloped wing lobes per side, hinged on the thorax. The radial
// coordinates follow the fan of veins all the way out to the dark border.
function butterflyGeometry() {
  const points=[], markings=[], triangles=[];
  function strip(rows,columns,point) {
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const k=points.length/3;
      const [pos,mark]=point(i/columns,j/rows);
      points.push(...pos);
      markings.push(...mark);
      if(i && j) triangles.push(k-columns-2,k-1,k,k-columns-2,k,k-columns-1);
    }
  }
  for(const sign of [-1,1]) {
    for(const front of [true,false]) {
      const outline = front
        ? [[.065,.30],[.86,1.12],[1.42,.76],[.63,-.12]]
        : [[.72,.025],[.85,-.55],[.37,-.96],[.059,-.43]];
      const edge=new THREE.CubicBezierCurve(...outline.map(p=>new THREE.Vector2(...p)));
      strip(3,36,(u,v)=>{
        const p=edge.getPoint(u);
        const r=v*(.99+.01*Math.cos(u*TAU*9));
        return [[sign*(.037+(p.x-.037)*r),front?.022:0,p.y*r+(front?.082:-.052)*(1-r)],
                [u,v,front?1:2]];
      });
    }
    strip(1,6,(u,v)=>[[sign*(.026+.17*u*u+.014*v),.17*u,.29+.32*u],[0,0,0]]);
  }
  strip(10,8,(u,v)=>{
    const r=(.046+.035*v)*Math.sin(Math.PI*v)**.42;
    return [[r*Math.sin(u*TAU),r*Math.cos(u*TAU),v-.61],[u,v,0]];
  });
  const geo=new THREE.InstancedBufferGeometry();
  attribute(geo,'position',points,3);
  attribute(geo,'aMark',markings,3);
  geo.setIndex(triangles);
  return geo;
}

const vertex = `
attribute vec3 aMark;
attribute vec4 aAnchor;
attribute vec2 aFlight;
uniform float uSeconds;
varying vec3 vMark;
varying vec3 vTint;
varying float vLight;
void main() {
  float seed=aFlight.x;
  float phase=seed*91.;
  float t=uTime*(1.33+.72*seed)+phase;
  float hover=.5+.5*sin(t*.73+phase);
  float orbit=.11+.31*hover;
  vec2 dir=vec2(cos(t),sin(t));
  vec3 p=aAnchor.xyz;
  p.xz+=breeze(p.xz)*(.51*aFlight.y)+orbit*dir;
  p.y+=.135+.25*hover+.074*sin(t*2.5)+.02*sin(9.*uTime+phase);
  float dist=distance(cameraPosition,p);
  float age=(uTime-aAnchor.w)/uSeconds;
  float scale=(.065+.017*seed)*smoothstep(0.,.36,age)
              *smoothstep(.23,.64,dist)*(1.-smoothstep(10.,13.,dist));
  vec3 local=position;
  float flap=.49+.86*sin(uTime*(34.+seed*9.)+phase+.16*position.z);
  if(aMark.z>.5) {
    local.y+=abs(local.x)*sin(flap);
    local.x*=cos(flap);
  }
  float bank=.18+.34*sin(t*1.68);
  local.xy=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*local.xy;
  local.y+=.16*local.z;
  local.xz=mat2(dir,vec2(-dir.y,dir.x))*local.xz;
  p+=local*scale;
  vMark=aMark;
  vLight=.74+.18*cos(flap)+.14*lightAt(p.xz);
  vTint=seed<.34 ? vec3(.026,.66,1.) : (seed<.68 ? vec3(1.,.455,.034) : vec3(1.,.91,.38));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`;

const fragment = `
varying vec3 vMark;
varying vec3 vTint;
varying float vLight;
void main(){
  vec3 ink=vec3(.065,.046,.084);
  vec3 col=ink;
  if(vMark.z>.5) {
    float u=vMark.x, r=vMark.y;
    float vein=abs(fract(u*8.+.15*sin(6.*r))-.5);
    float border=.81+.055*sin(19.*u);
    col=mix(ink,vTint,smoothstep(.05,.58,r));
    col+=vec3(.08,.18,.16)*smoothstep(.51,.76,r);
    col=mix(col,ink,.83*(1.-smoothstep(.008,.047,vein)));
    col=mix(col,ink,smoothstep(border-.07,border,r));
    float spot=length(vec2((fract(u*8.)-.5)*.25,r-.90));
    col=mix(col,vec3(1.,.982,.86),1.-smoothstep(.022,.042,spot));
  }
  gl_FragColor=vec4(col*vLight,1.);
}
`;

// Keep each butterfly on its flower until it has faded out in the distance.
export function butterflies(scene,seconds) {
  const geo=butterflyGeometry();
  const obj=mesh(scene,geo,shader(vertex,fragment,{
    uniforms:{...shared,uSeconds:{value:seconds}},side:THREE.DoubleSide
  }),1);
  const anchors=attribute(geo,'aAnchor',new Float32Array(4*MAX_BUTTERFLIES),4,true);
  const flights=attribute(geo,'aFlight',new Float32Array(2*MAX_BUTTERFLIES),2,true);
  let hosts=[];
  return (flowers,x,z,time)=>{
    hosts=hosts.filter(({root})=>Math.hypot(root[0]-x,root[2]-z)<=14);
    if(hosts.length<MAX_BUTTERFLIES) {
      let chosen, best=Infinity;
      for(const flower of flowers) {
        const [px,,pz]=flower.root;
        if(Math.hypot(px-x,pz-z)>2) continue;
        if(hosts.some(({root})=>Math.hypot(px-root[0],pz-root[2])<MIN_SPACING)) continue;
        const rank=hash(Math.floor(px)*7907+Math.floor(pz)+1);
        if(rank<best) {
          chosen=flower;
          best=rank;
        }
      }
      if(chosen) {
        const arrival=chosen.root[3]+seconds*.63;
        hosts.push({...chosen,arrival:time===0 ? arrival : Math.max(arrival,time)});
      }
    }
    hosts.forEach(({root,shape,arrival},i)=>{
      const [px,py,pz]=root;
      const [h,,a,tilt]=shape, lean=h*(.048+.189*tilt);
      const seed=hash(Math.floor(px)*7907+Math.floor(pz)+13);
      anchors.setXYZW(i,px+lean*Math.cos(a),py+h,pz+lean*Math.sin(a),arrival);
      flights.setXY(i,seed,h);
    });
    anchors.needsUpdate=flights.needsUpdate=true;
    geo.instanceCount=hosts.length;
    obj.visible=hosts.length>0;
  };
}
