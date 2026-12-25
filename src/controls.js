import {clamp,ground,shoreStep,TAU,STEP_METRES} from './world.js';

export function controls(camera,sound) {
  const el = id => document.getElementById(id);
  const view = el('view'), guide = el('guide'), walk = el('walk'), full = el('full');
  const stick = el('stick');
  const keys = new Set();
  const baseFov=camera.fov;
  let yaw=0, pitch=-.173, targetYaw=yaw, targetPitch=pitch;
  let x=0, z=0, step=0, speed=0, eye=1.52, targetFov=baseFov;
  let auto=false, crouch=false, drag=null, joystick=null, stickX=0, stickY=0;
  const explored = () => document.body.classList.add('exploring');

  function setAuto(on) {
    auto = on;
    walk.setAttribute('aria-pressed',String(on));
    walk.title = on ? '止まる（Space）' : '自動で歩く（Space）';
    walk.setAttribute('aria-label', on?'止まる':'自動で歩く');
  }
  function clear() {
    keys.clear();
    drag = joystick = null;
    stickX = stickY = 0;
    stick.firstElementChild.style.transform = '';
    setAuto(false);
  }
  function help() {
    if(guide.open) guide.close();
    else {
      clear();
      guide.showModal();
    }
  }
  async function fullscreen(){
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
  }
  full.hidden = !document.fullscreenEnabled;
  document.addEventListener('fullscreenchange',()=>{
    full.setAttribute('aria-pressed',String(Boolean(document.fullscreenElement)));
    full.title = document.fullscreenElement ? '全画面を終了（F）':'全画面（F）';
  });
  for(const [id,action] of [['help',help],['close',help],['full',fullscreen],['sound',sound.toggle],['walk',()=>setAuto(!auto)]]) {
    el(id).addEventListener('click',()=>{ action(); if(!guide.open)view.focus(); });
  }
  guide.addEventListener('click',e=>{
    if(e.target===guide){
      const b = guide.getBoundingClientRect();
      if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) guide.close();
    }
  });
  guide.addEventListener('close',()=>view.focus());
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);

  const movement = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'];
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.ctrlKey || e.metaKey) return;
    const code = e.code;
    if(code==='Slash' && !e.repeat) help();
    if(guide.open || (e.target instanceof HTMLButtonElement && code==='Space'))return;
    if([...movement,'KeyQ','KeyE','Space'].includes(code)) e.preventDefault();
    if(e.repeat)return;
    if(movement.includes(code))setAuto(false);
    keys.add(code);
    if(code==='Space')setAuto(!auto);
    if(code==='KeyC')crouch = !crouch;
    if(code==='KeyM')sound.toggle();
    if(code==='KeyF')fullscreen();
    if(code==='KeyH')document.body.classList.toggle('clean');
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  view.addEventListener('pointerdown',e=>{
    if(drag || e.button!==0)return;
    view.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    view.focus();
  });
  view.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const rad = 1.72/Math.min(innerWidth,innerHeight)*targetFov/baseFov;
    targetYaw -= (e.clientX-drag.x)*rad;
    targetPitch = clamp(targetPitch-(e.clientY-drag.y)*rad,-1.49,1.31);
    drag.x=e.clientX;
    drag.y=e.clientY;
    explored();
  });
  view.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag?.id)drag=null;});
  view.addEventListener('wheel',e=>{
    targetFov = clamp(targetFov+Math.sign(e.deltaY)*4,32,78);
    explored();
  },{passive:true});
  function steer(e) {
    if(e.pointerId!==joystick)return;
    const rect=stick.getBoundingClientRect();
    const dx=e.clientX-rect.left-rect.width*.5, dy=e.clientY-rect.top-rect.height*.5;
    const length=Math.max(Math.hypot(dx,dy),32);
    stickX=dx/length;
    stickY=dy/length;
    stick.firstElementChild.style.transform=`translate(${stickX*31}px,${stickY*31}px)`;
  }
  stick.addEventListener('pointerdown',e=>{
    if(joystick!==null)return;
    joystick=e.pointerId;
    setAuto(false);
    stick.setPointerCapture(joystick);
    steer(e);
  });
  stick.addEventListener('pointermove',steer);
  stick.addEventListener('lostpointercapture',()=>{
    stickX=stickY=0;
    joystick=null;
    stick.firstElementChild.style.transform='';
  });

  const held = (...codes) => Number(codes.some(k=>keys.has(k)));
  return dt=>{
    const ease = 1-Math.exp(-dt*15);
    targetYaw += (held('KeyQ')-held('KeyE'))*dt*1.42;
    yaw += (targetYaw-yaw)*ease;
    pitch += (targetPitch-pitch)*ease;
    const forward = (auto?1:held('KeyW','ArrowUp'))-held('KeyS','ArrowDown')-stickY;
    const right = held('KeyD','ArrowRight')-held('KeyA','ArrowLeft')+stickX;
    const strength = Math.hypot(forward,right);
    const stride = dt*(crouch?.67:1.28);
    const distance = stride/Math.max(1,strength);
    let walked=0;
    if(strength>.01) {
      explored();
      const [nx,nz] = shoreStep(x+distance*(right*Math.cos(yaw)-forward*Math.sin(yaw)),
                                z-distance*(forward*Math.cos(yaw)+right*Math.sin(yaw)));
      walked = Math.hypot(nx-x,nz-z);
      x=nx;
      z=nz;
      step += walked*TAU/STEP_METRES;
    }
    speed += ((stride ? Math.min(1,walked/stride) : 0)-speed)*ease;
    eye += ((crouch?.81:1.52)-eye)*(1-Math.exp(-dt*6));
    camera.position.set(x,ground(x,z)+eye+.023*speed*Math.sin(step),z);
    camera.rotation.set(pitch,yaw,.004*speed*Math.cos(step*.5),'YXZ');
    camera.fov += (targetFov-camera.fov)*ease;
    camera.updateProjectionMatrix();
    return walked;
  };
}
