import {random,TAU,STEP_METRES} from './world.js';

// A blade brushing against its neighbours produces a short, filtered noise burst.
function rustle(samples,start,length,rand,level) {
  let low=0, high=0;
  const cutoff=.15+.47*rand();
  for(let i=0;i<length;i++) {
    low+=cutoff*(rand()*2-1-low);
    high+=.12*(low-high);
    const t=i/length;
    samples[(start+i)%samples.length]+=(low-high)*level*4*t*(1-t);
  }
}

// Brief pitch sweeps with a soft attack and tail, separated by long silences.
function birdCalls(ctx) {
  const rand=random(588);
  const pan=ctx.createStereoPanner(), volume=ctx.createGain();
  volume.gain.value=.008;
  pan.connect(volume).connect(ctx.destination);
  let next=ctx.currentTime+1.6;
  return ()=>{
    const now=ctx.currentTime;
    if(now<next || ctx.state!=='running') return;
    const notes=1+Math.floor(rand()*3);
    const pitch=2450+rand()*850;
    pan.pan.value=rand()*1.2-.6;
    let at=now+.03;
    for(let i=0;i<notes;i++) {
      const tone=ctx.createOscillator(), envelope=ctx.createGain();
      const duration=.095+.075*rand();
      const base=pitch*(.93+rand()*.14);
      const sweep=rand()*.6-.3;
      const bend=.24+.17*rand();
      const curve=Float32Array.from({length:48},(_,j)=>{
        const t=j/47;
        return base*(.88+sweep*(t-.5)+bend*Math.sin(Math.PI*t)+.018*Math.sin(TAU*3.7*t));
      });
      tone.frequency.setValueCurveAtTime(curve,at,duration);
      envelope.gain.setValueCurveAtTime([0,.54,1,.87,.76,.65,.49,.27,.09,0],at,duration);
      tone.connect(envelope).connect(pan);
      tone.onended=()=>envelope.disconnect();
      tone.start(at);
      tone.stop(at+duration);
      at+=duration+.055+.095*rand();
    }
    next=now+9+rand()*8;
  };
}

// A soft heel impact followed by shorter, brighter scrapes as the foot rolls.
function footfall(ctx,rand) {
  const rate=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,Math.ceil(rate*.35),rate);
  const samples=buffer.getChannelData(0);
  let thud=0, body=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate;
    thud+=(rand()*2-1-thud)*(2000/rate);
    body+=(thud-body)*(1150/rate);
    const attack=Math.min(1,t*90);
    samples[i]=attack*(1.75*body+.19*Math.sin(TAU*(101-132*t)*t))*Math.exp(-t*23);
  }
  for(let i=0;i<48;i++) {
    const start=.018+.23*rand()**1.7;
    rustle(samples,Math.floor(start*rate),rate*(.006+.063*rand()),rand,
           (.075+.24*rand())*(1-start*3));
  }
  return buffer;
}

function synth(ctx) {
  const rand=random(2052);
  const steps=Array.from({length:6},()=>footfall(ctx,rand));
  let side=1;
  return {
    birds:birdCalls(ctx),
    step(){
      const src=ctx.createBufferSource();
      src.buffer=steps[Math.floor(rand()*steps.length)];
      src.playbackRate.value=.88+.23*rand();
      const gain=ctx.createGain();
      gain.gain.value=.52+.20*rand();
      const pan=ctx.createStereoPanner();
      side=-side;
      pan.pan.value=side*.19;
      src.connect(gain).connect(pan).connect(ctx.destination);
      src.onended=()=>pan.disconnect();
      src.start();
    }
  };
}

export function soundscape() {
  const button=document.getElementById('sound');
  const Audio=window.AudioContext || window.webkitAudioContext;
  button.hidden=!Audio;
  let ctx, audio, muted=false, remaining=0;
  function unlock(event) {
    if(!Audio || muted || document.hidden || event?.target?.closest?.('#sound') || event?.code==='KeyM') return;
    if(!ctx) {
      ctx=new Audio();
      audio=synth(ctx);
    }
    if(ctx.state!=='running') ctx.resume();
  }
  // Touch browsers can grant playback on release, desktop browsers on press.
  window.addEventListener('keydown',unlock);
  window.addEventListener('pointerdown',unlock);
  window.addEventListener('pointerup',unlock);
  document.addEventListener('visibilitychange',()=>{
    if(!ctx) return;
    if(document.hidden) ctx.suspend();
    else unlock();
  });
  return {
    toggle(){
      if(!Audio) return;
      muted=!muted;
      button.setAttribute('aria-pressed',String(muted));
      button.title=muted?'音を出す（M）':'消音（M）';
      if(muted) ctx?.suspend();
      else unlock();
    },
    update(walked) {
      if(!audio || muted || document.hidden) return;
      audio.birds();
      if(walked<=.00001) {
        remaining=0;
        return;
      }
      remaining-=walked;
      if(remaining<=0) {
        audio.step();
        remaining+=STEP_METRES;
      }
    }
  };
}
