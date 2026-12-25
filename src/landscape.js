import * as THREE from '../node_modules/three/build/three.module.js';
import { TAU, attribute, noise, mesh, shader, REFLECTION_LAYER } from './world.js';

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
    vec3 rainbow(vec3 sky,vec3 ray,float cloud) {
      // An angular band stays circular as the camera turns and zooms.
      float d=acos(clamp(dot(ray,normalize(vec3(.25,-.215,-1.))),-1.,1.));
      float band=(d-.54)/.019;
      float strength=(.21-.119*cloud)*smoothstep(.084,.24,ray.y);
      vec3 delta=(band-vec3(.51,.04,-.52))*vec3(1.69,1.85,1.79);
      vec3 spectrum=exp(-delta*delta)*vec3(1.38,.95,.64);
      spectrum.r+=.35*exp(-4.*(band+.69)*(band+.69));
      // A little extra scattered light inside the bow, fading into the cloud.
      sky+=vec3(.026,.033,.04)*(1.-smoothstep(-.75,.53,band));
      return sky+strength*(spectrum-.36*sky*max(spectrum.r,max(spectrum.g,spectrum.b)));
    }
    void main() {
      vec3 ray = normalize(vDir);
      float y = max(ray.y,0.);
      float sun = max(dot(ray,uSun),0.);
      float glow = pow(sun,7.);
      float r=length(ray-uSun);
      vec3 col=mix(vec3(.908,.948,.951),vec3(.106,.377,.694),1.-exp(-y*3.44));
      col+=vec3(.23,.132,.045)*glow;
      // High streaks travel more slowly than the lower banks of cumulus.
      vec2 drift=vec2(.003,.00086)*uTime;
      vec2 p=ray.xz/(y+.055);
      float high=vapour((p-.45*drift)*vec2(.92,3.6)+8.+value(p*1.6)*.3);
      col=mix(col,vec3(1.,.987,.944),.48*smoothstep(.47,.83,high));
      vec2 q=ray.xz/(y+.22)*2.31-drift+vec2(7.1,11.2);
      q+=.16*vec2(value(3.*q),value(q*4.7));
      float h=vapour(q)+.043*value(q*31.)+.018*value(q*69.);
      float alpha=smoothstep(.52,.643,h)*smoothstep(.013,.12,y)*smoothstep(.049,.26,r);
      // Samples towards the light reveal the thin sunlit rim and dense interior.
      float nearSun=vapour(q+uSun.xz*.087);
      float farSun=vapour(q+uSun.xz*.35);
      float transmission=exp(-7.*max(0.,nearSun*.62+farSun*.38-.49));
      float light=clamp(.17+.79*transmission+.95*(h-.03-nearSun)-1.6*(h-.61),0.,1.);
      vec3 cloud=mix(vec3(.585,.679,.793),vec3(1.,.996,.977),light);
      cloud+=vec3(.171,.122,.043)*glow;
      col=mix(col,cloud,alpha);
      col=rainbow(col,ray,alpha);
      // Soft atmospheric aureole with a small, much brighter solar disc.
      col=mix(col,vec3(1.,.846,.602),.72*exp(-r*4.9));
      col+=vec3(1.,.799,.45)*(.44*exp(-r*12.)+.62*exp(-r*44.));
      col+=vec3(1.,.975,.86)*(1.-smoothstep(.007,.011,r));
      gl_FragColor = vec4(col,1.);
    }
  `, {depthWrite:false, side: THREE.BackSide}), 12).layers.enable(REFLECTION_LAYER);
}

// Optical ghosts lie along the line from the sun to the centre of the lens.
function flare(scene) {
  mesh(scene,new THREE.PlaneGeometry(2,2),shader(`
    varying vec2 vPoint,vSun;
    varying float vGain;
    void main() {
      vec3 dir=mat3(viewMatrix)*uSun;
      vec4 clip=projectionMatrix*vec4(dir,0.);
      vec2 sun=clip.xy/max(.01,clip.w);
      float edge=max(abs(sun.x),abs(sun.y));
      vGain=smoothstep(.76,.99,-dir.z)*(1.-smoothstep(.78,1.02,edge));
      vec2 scale=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.);
      vPoint=position.xy*scale;
      vSun=sun*scale;
      gl_Position=vGain>0. ? vec4(position.xy,0.,1.) : vec4(2.,2.,2.,1.);
    }
  `,`
    varying vec2 vPoint,vSun;
    varying float vGain;
    float ghost(float offset,float size) {
      vec2 p=abs(vPoint-offset*vSun);
      float r=max(p.x,dot(p,vec2(.5,.866)))/size;
      return (.40+.60*r*r)*(1.-smoothstep(.82,1.,r));
    }
    void main(){
      vec2 p=vPoint-vSun;
      float r=length(p);
      vec3 glow=vec3(1.,.78,.42)*(.019+.11*exp(-3.3*r));
      glow+=vec3(1.,.83,.58)*.09*exp(-abs(p.y)*90.-abs(p.x)*4.1);
      vec3 ghosts=vec3(.19,.31,.42)*ghost(.59,.058)+vec3(.46,.19,.05)*ghost(.39,.17)
                 +vec3(.15,.40,.28)*ghost(-.18,.043)+vec3(.12,.19,.38)*ghost(-.46,.098)
                 +vec3(.28,.16,.08)*ghost(-1.07,.31);
      float ring=length(vPoint+.78*vSun);
      ghosts+=vec3(.16,.095,.055)*exp(-48.*abs(ring-.38));
      gl_FragColor=vec4((glow+.23*ghosts*smoothstep(.01,.27,length(vSun)))*vGain,1.);
    }
  `,{depthWrite:false,depthTest:false,transparent:true,blending:THREE.AdditiveBlending}),20);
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
      const bulk = noise(u*.0022, w*.0022);
      const warp = noise(x*.007, z*.007)*66;
      u += warp;
      w += .42*warp;
      let ridges = 0;
      for (let k=0, amp=1, freq=.0034; k<6; k++,amp*=.52,freq*=2.06) {
        ridges += amp*(.5-Math.abs(noise(u*freq,w*freq)*2-1));
      }
      const envelope = Math.sin(Math.PI*v);
      const y = -64+envelope*(61+bulk*214+ridges*88);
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
      vec3 face = normalize(cross(dFdx(vPos),dFdy(vPos)));
      n = normalize(mix(n,face,.27));
      vec2 rock=vPos.xz+vPos.y*vec2(.32,.53);
      float detail = field(rock*.29)*.45+value(rock*.057)*.36+field(rock*.76)*.19;
      float ridge = value(rock*.021);
      float lit = clamp(.05+dot(uSun,n)+(detail-.5)*.79,0.,1.);
      float top = smoothstep(95.,163.,vPos.y+detail*35.);
      // Snow follows shelves and gullies. Exposed, steep faces stay partly bare.
      float snowLine = vPos.y + (n.y-.5)*78. + (detail-.5)*126. + (ridge-.5)*36.;
      float snow = smoothstep(157.,193.,snowLine)*smoothstep(.0,.57,n.y+detail-.31);
      vec3 base = mix(vec3(.11,.253,.267),vec3(.237,.294,.387),top);
      base += vec3(.364,.33,.282)*lit+detail*.066;
      base = mix(base,vec3(.591,.702,.815)+lit*vec3(.65,.48,.32),snow);
      vec3 ray = normalize(vPos);
      float back=pow(max(dot(ray,uSun),0.),6.);
      float valley=1.-smoothstep(.045,.191,ray.y+.018*(ridge-.5));
      float haze=clamp(.246+length(vPos)*.00037-.76*ray.y+.31*valley,0.,.92);
      vec3 air=mix(vec3(.71,.831,.927),vec3(1.,.91,.767),back);
      gl_FragColor=vec4(mix(base,air,haze)+vec3(.237,.174,.09)*back*back,1.);
    }
  `,{side: THREE.DoubleSide}), 9).layers.enable(REFLECTION_LAYER);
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
      raise+=smoothstep(166.,310.,r)*(8.*value(p*.041)+4.*value(p*.093)-10.);
      float h = ground(p)+raise-45.*smoothstep(365.,418.,r);
      vPos = vec3(p.x,h,p.y);
      vDistance = r;
      gl_Position = projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
  `, `
    varying vec3 vPos;
    varying float vDistance;
    uniform bool uReflect;
    void main() {
      if(uReflect && vPos.y<uWater) discard;
      vec2 p = vPos.xz;
      float d = vDistance;
      vec3 n = normalize(cross(dFdx(vPos),dFdy(vPos)));
      float direct = dot(n,uSun);
      float clump=meadowDryness(p);
      float streak=field(p*vec2(1.3,4.7));
      vec3 color=fieldGrass(clump);
      color+=(streak-.5)*.088 + (field(p*14.)-.5)*.115;
      color*= (.82 + .48*direct)*lightAt(p);
      color*=mix(.49,1.04,smoothstep(1.5,11.5,d));
      float bank=pondRadius(p);
      if(bank<1.12) {
        float wet=bank+.035*(field(p*3.)-.5)+.018*(field(p*17.)-.5);
        vec3 soil=mix(vec3(.135,.118,.084),vec3(.475,.406,.256),smoothstep(.994,1.047,wet));
        soil*=.58+.5*field(p*32.)+.29*field(p*108.);
        color=mix(soil,color,smoothstep(1.01,1.061,wet));
      }
      float wild = smoothstep(48.,183.,d) * (.71+.29*smoothstep(.23,.61,value(p*.016)));
      vec3 forest = vec3(.055,.183,.164)*(.73+.72*direct)+field(p*.53)*.096;
      color = mix(color,forest,wild);
      gl_FragColor = vec4(mist(color,vPos),1.);
    }
  `, {side: THREE.DoubleSide}), 5).layers.enable(REFLECTION_LAYER);
}

export function landscape(scene) {
  sky(scene);
  flare(scene);
  mountains(scene);
  hills(scene);
}
