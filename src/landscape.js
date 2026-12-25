import * as THREE from '../node_modules/three/build/three.module.js';
import { TAU, attribute, noise, mesh, shader } from './world.js';

function sky(scene) {
  mesh(scene, new THREE.SphereGeometry(1,48,28), shader(`
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position, 1.)).xyww;
    }
  `, `
    varying vec3 vDir;
    float vapour(vec2 p) {
      mat2 r = mat2(1.64,1.26,-1.26,1.64);
      float n = .5*value(p);
      p = r*p; n += .25*value(p);
      p = r*p; n += .14*value(p);
      p = r*p; n += .075*value(p);
      p = r*p; n += .038*value(p);
      return n;
    }
    void main() {
      vec3 ray = normalize(vDir);
      float y = max(ray.y,0.);
      float sun = max(dot(ray,uSun),0.);
      float glow = pow(sun,7.);
      vec3 col = mix(vec3(.901,.944,.955),vec3(.126,.459,.783), 1.-exp(-y*4.1));
      col += vec3(.3,.182,.058)*glow + vec3(.21,.2,.17)*pow(sun,75.);
      vec2 p = ray.xz/(y+.055) - vec2(uTime*.002,0.);
      float high = vapour(p*vec2(.92,3.6)+8.);
      col = mix(col, vec3(1.,.987,.944), .39*smoothstep(.48,.81,high));
      vec2 q = p*1.43 + vec2(7.1,11.2);
      float n = vapour(q);
      float h = n + .051*value(q*19.)+.034*value(q*38.)+.016*value(q*79.);
      float alpha = smoothstep(.544,.633,h) * smoothstep(0.,.08,y);
      float shade = smoothstep(.49,.78, vapour(q+uSun.xz*.19));
      float light = clamp(1.-shade*.72+(.64-h)*2.,0.,1.);
      vec3 cloud = mix(vec3(.695,.761,.855),vec3(1.,.992,.955),light);
      cloud += .13*glow;
      col = mix(col,cloud,alpha*.97);
      col += vec3(1.,.94,.74)*(.63*pow(sun,390.)+smoothstep(.99986,.99996,sun));
      gl_FragColor = vec4(col,1.);
    }
  `, {depthWrite:false, side: THREE.BackSide}), 12);
}

// Distant relief wraps the view. Several ridged noise bands erode the crest into spurs.
function mountains(scene) {
  const seg = 1536, rows = 116;
  const points = [], indices = [];
  for (let j=0; j<=rows; j++) {
    const v = j/rows, r = 440+v*1120;
    for (let i=0; i<=seg; i++) {
      const a = i*TAU/seg;
      const x = r*Math.sin(a), z = -r*Math.cos(a);
      let u = x+.21*z, w = z-.21*x;
      const bulk = noise(u*.0025, w*.0025);
      const warp = noise(x*.009, z*.009)*55;
      u += warp;
      w += .42*warp;
      let ridges = 0;
      for (let k=0, amp=1, freq=.0042; k<6; k++,amp*=.53,freq*=2.06) {
        ridges += amp*(.5-Math.abs(noise(u*freq,w*freq)*2-1));
      }
      const envelope = Math.sin(Math.PI*v);
      const y = -75+envelope*(57+bulk*162+ridges*117);
      points.push(x,y,z);
      const k = j*(seg+1)+i;
      if(i && j) indices.push(k,k-1,k-seg-2,k,k-seg-2,k-seg-1);
    }
  }
  const geo = new THREE.BufferGeometry();
  attribute(geo,'position',points,3);
  geo.setIndex(indices);
  geo.computeVertexNormals();
  mesh(scene,geo,shader(`
    varying vec3 vPos, vNormal;
    void main() {
      vPos = position;
      vNormal = normal;
      gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    }
  `, `
    varying vec3 vPos, vNormal;
    void main() {
      vec3 n = normalize(vNormal);
      if (n.y<0.) n = -n;
      vec2 p = vPos.xz + vec2(vPos.y*.41,0.);
      vec2 rock = p + vec2(-.2,.56)*vPos.y;
      float detail = field(rock*.28)*.43+field(rock*.066)*.39+field(rock*.72)*.18;
      vec3 face = normalize(cross(dFdx(vPos),dFdy(vPos)));
      n = normalize(mix(n,face,.41));
      float lit = max(dot(uSun,n)+detail*.61-.33,0.);
      float top = smoothstep(88.,162.,vPos.y+detail*45.);
      float snow = smoothstep(204.,218.,vPos.y+detail*72.+n.y*65.);
      vec3 base = mix(vec3(.107,.273,.315),vec3(.28,.34,.451),top);
      base += vec3(.433,.371,.29)*lit+detail*.072;
      base = mix(base,vec3(.65,.759,.863)+lit*vec3(.62,.48,.35),snow);
      vec3 ray = normalize(vPos);
      float haze = clamp(.27+length(vPos)*.00031-.65*ray.y,0.,.89);
      vec3 air = vec3(.768,.859,.94) + vec3(.18,.093,0.)*pow(max(0.,dot(ray,uSun)),4.);
      gl_FragColor=vec4(mix(base,air,haze)+vec3(.394,.28,.11)*pow(max(dot(ray,uSun),0.),9.),1.);
    }
  `,{side: THREE.DoubleSide}), 9);
}

function hills(scene) {
  // A polar grid keeps the ground detailed at the viewer's feet.
  const points = [], indices = [];
  const rings = 162, seg = 384;
  for(let j=0;j<=rings;j++){
    const r = .1*j + 401*Math.pow(j/rings,3.45);
    for(let i=0;i<=seg;i++){
      points.push(r*Math.sin(TAU*i/seg),0,r*Math.cos(TAU*i/seg));
      const k = j*(seg+1)+i;
      if(i && j) indices.push(k,k-seg-1,k-1,k-1,k-seg-1,k-seg-2);
    }
  }
  const geo = new THREE.BufferGeometry();
  attribute(geo,'position',points,3);
  geo.setIndex(indices);
  mesh(scene,geo,shader(`
    varying vec3 vPos;
    varying float vDistance;
    void main() {
      vec2 p = position.xz + cameraPosition.xz;
      float r = length(position.xz);
      float raise = smoothstep(89.,350.,r)*(9.+29.*value(p*.015)+11.*value(p*.032));
      float h = ground(p)+raise-45.*smoothstep(365.,418.,r);
      vPos = vec3(p.x,h,p.y);
      vDistance = r;
      gl_Position = projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `, `
    varying vec3 vPos;
    varying float vDistance;
    void main() {
      vec2 p = vPos.xz;
      float d = vDistance;
      vec3 n = normalize(cross(dFdx(vPos),dFdy(vPos)));
      float direct = dot(n,uSun);
      float clump = field(p*.38)*.21+field(p*.13+2.)*.64+field(p*.8)*.15;
      float streak = field(p*vec2(1.3,4.7));
      vec3 color = mix(vec3(.233,.355,.098),vec3(.683,.724,.268), clump);
      color += (streak-.5)*.085 + (field(p*14.)-.5)*.115;
      color *= (.72 + .48*direct)*lightAt(p);
      color *= mix(.43,1.16,smoothstep(2.,15.,d));
      float wild = smoothstep(52.,230.,d) * (.3+.7*smoothstep(.28,.60,field(p*.02)));
      vec3 forest = vec3(.083,.245,.184)*(.67+.62*direct)+field(p*.9)*.075;
      color = mix(color,forest,wild);
      gl_FragColor = vec4(mist(color,vPos),1.);
    }
  `, {side: THREE.DoubleSide}), 5);
}

export function landscape(scene) {
  sky(scene);
  mountains(scene);
  hills(scene);
}
