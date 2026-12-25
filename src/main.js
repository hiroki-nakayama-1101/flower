import * as THREE from '../node_modules/three/build/three.module.js';
import {shared} from './world.js';
import {landscape} from './landscape.js';
import {pond,waterDrops} from './pond.js';
import {trees} from './trees.js';
import {meadow} from './meadow.js';
import {flowers} from './flowers.js';
import {controls} from './controls.js';
import {soundscape} from './sound.js';

const canvas = document.getElementById('view');
const status = document.getElementById('status');

function start(){
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance',alpha:false});
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68,1,.035,2300);
  const sound = soundscape();
  const move = controls(camera,sound);
  const small = matchMedia('(pointer: coarse)').matches;
  landscape(scene);
  trees(scene);
  const reflect = pond(scene);
  const drops = waterDrops();
  const density = meadow(scene,small);
  const bloom = flowers(scene);
  let ratio=1;
  function resize(){
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    const maxPixels = small?1250000:2600000;
    const dpr = Math.min(devicePixelRatio,1.65,Math.sqrt(maxPixels/(innerWidth*innerHeight)));
    renderer.setPixelRatio(dpr*ratio);
    renderer.setSize(innerWidth,innerHeight,false);
  }
  resize();
  window.addEventListener('resize',resize);
  let last=null, time=0, frames=0, sampleTime=0;
  document.addEventListener('visibilitychange',()=>{last=null;});
  canvas.addEventListener('webglcontextlost',()=>{
    status.hidden=false;
    status.textContent='描画を中断中。復旧しない場合はページを再読み込み。';
  });
  canvas.addEventListener('webglcontextrestored',()=>{status.hidden=true;});
  function tick(now){
    const dt=last===null?0:(now-last)/1000;
    last=now;
    time+=dt;
    shared.uTime.value=time;
    const stepTime=Math.min(dt,.25);
    const walked=move(stepTime);
    const drop=drops(time);
    sound.update(walked,camera,stepTime,drop);
    bloom(camera.position.x,camera.position.z,time);
    reflect(renderer,camera,time,drop);
    renderer.render(scene,camera);
    if(!frames) status.hidden=true;
    if(frames===8)sampleTime=now;
    if(++frames===60 && now-sampleTime>2450 && ratio===1){
      ratio=.82;
      density(small?.41:.68);
      resize();
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

try {
  start();
} catch(err) {
  status.hidden=false;
  status.textContent='草原を描画できなかった。WebGL 2 が有効なブラウザで開いてみよう。';
  console.error(err);
}
