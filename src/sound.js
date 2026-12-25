import {random,noise,clamp,pondRadius,TAU,STEP_METRES} from './world.js';

// A short, bright trill or a lower, fluted call. The last syllable drops away.
export function birdPhrase(rand) {
  const count=1+Math.floor(rand()*3);
  const bright=rand()<.5;
  const pitch=(bright?3200:2050)*(1+rand()*.23);
  const notes=[];
  let offset=0;
  for(let i=0;i<count;i++) {
    const last=i===count-1;
    const duration=(bright?.082:.14)+rand()*.055+(last?.022:0);
    const base=pitch*(.95+.1*rand())*(last?.93:1);
    const sweep=(last?-.26:.16)+rand()*.11;
    const bend=(bright?.14:.25)+rand()*.09;
    const cycles=duration*(bright?48:28);
    const frequency=new Float32Array(96), envelope=new Float32Array(96);
    for(let j=0;j<frequency.length;j++) {
      const t=j/(frequency.length-1);
      const trill=Math.sin(TAU*cycles*(t*.8+.2*t*t));
      const arch=Math.sin(Math.PI*t);
      frequency[j]=base*(.88+sweep*(t-.5)+bend*arch+.03*trill*t+.009*(rand()-.5));
      const attack=Math.min(1,t*(bright?16:9));
      const release=Math.min(1,(1-t)*2.7);
      envelope[j]=attack*release*(.77+.15*arch+.08*trill)*(last?.89:1);
    }
    notes.push({offset,duration,frequency,envelope});
    offset+=duration+.045+rand()*.066;
  }
  return {notes,bright,azimuth:TAU*rand(),distance:rand()};
}

function birdCalls(ctx) {
  const rand=random(588);
  const flute=ctx.createPeriodicWave([0,0,0,0],[0,1,.085,.022]);
  const trill=ctx.createPeriodicWave([0,0,0,0],[0,1,.21,.064]);
  const voice=ctx.createBiquadFilter();
  voice.Q.value=-4;
  const pan=ctx.createStereoPanner(), volume=ctx.createGain();
  voice.connect(pan).connect(volume).connect(ctx.destination);
  // A quiet, diffuse return from the treeline, with no feedback or noise floor.
  const delay=ctx.createDelay(.1), reflection=ctx.createGain();
  delay.delayTime.value=.052;
  reflection.gain.value=.12;
  voice.connect(delay).connect(reflection).connect(volume);
  let next=ctx.currentTime+1.6, end=0, phrase;
  return yaw=>{
    const now=ctx.currentTime;
    if(ctx.state!=='running') return;
    if(now>=next) {
      phrase=birdPhrase(rand);
      volume.gain.value=.0068-.002*phrase.distance;
      for(const note of phrase.notes) {
        const at=now+.03+note.offset;
        const tone=ctx.createOscillator(), gain=ctx.createGain();
        tone.setPeriodicWave(phrase.bright?trill:flute);
        tone.frequency.setValueCurveAtTime(note.frequency,at,note.duration);
        gain.gain.setValueCurveAtTime(note.envelope,at,note.duration);
        tone.connect(gain).connect(voice);
        tone.onended=()=>gain.disconnect();
        tone.start(at);
        end=at+note.duration;
        tone.stop(end);
      }
      next=now+9+rand()*8;
    }
    // Keep each bird at its bearing as the listener turns.
    if(now<end) {
      const angle=phrase.azimuth+yaw;
      pan.pan.setTargetAtTime(.81*Math.sin(angle),now,.018);
      voice.frequency.setTargetAtTime(8000-2550*phrase.distance+1400*Math.cos(angle),now,.018);
    }
  };
}

// Filter small bursts of noise in Hz so impacts keep their weight at different sample rates.
export function fillFootfall(samples,rate,rand,x,z,speed) {
  const wet=clamp((1.3-pondRadius(x,z))/.25,0,1);
  const pace=clamp(speed/1.28,0,1);
  const force=(.16+.84*pace)*(.9+.19*rand())*Math.sqrt(rate/48000);
  const grass=(.59+.63*noise(x*.58,z*.58))*(1-.76*wet);
  function burst(start,duration,lowHz,highHz,gain,peak=.066) {
    const i0=Math.floor(start*rate);
    const length=Math.min(Math.ceil(duration*rate),samples.length-i0);
    if(length<2) return;
    const low=1-Math.exp(-TAU*lowHz/rate), high=1-Math.exp(-TAU*highHz/rate);
    let fast=0, mid=0, slow=0;
    for(let i=0;i<length;i++) {
      fast+=high*(rand()*2-1-fast);
      mid+=high*(fast-mid);
      slow+=low*(mid-slow);
      const t=i/(length-1);
      const envelope=t<peak ? t/peak : ((1-t)/(1-peak))**2.7;
      samples[i0+i]+=(mid-slow)*gain*force*envelope;
    }
  }
  // Approach, heel strike and transfer of weight to the ball of the foot.
  const heel=.031+.023*rand(), toe=heel+.042+.046*rand()+.06*(1-pace);
  burst(0,.17+.08*rand(),460,2600,.104*grass,.27);
  burst(heel,.18+.06*rand(),42,136+rand()*58,2.55);
  burst(heel,.077+.052*rand(),149,840-296*wet,.37);
  burst(toe,.18+.04*rand(),58,253,.77+.6*rand(),.13);
  burst(toe+.026,.147,231,1060,.083+.24*wet,.19);
  burst(toe,.24+.086*rand(),900,4100,.056*grass,.25+.21*rand());
  // Individual blades bend, scrape and spring back. Damp banks muffle the dry crackle.
  const density=23+Math.floor(17*rand());
  for(let i=0;i<density;i++) {
    const start=(i<density*.54?heel-.023:toe)+rand()**1.6*.211;
    const snap=rand()<.46;
    const gain=grass*(.032+.113*rand()**2)*(1-.83*start);
    burst(start,snap?.003+.018*rand():.05+.112*rand(),
          snap?980:490,snap?3900+rand()*2800:1600+rand()*2700,
          gain*(snap?1.73:1),snap?.04:.12+.36*rand());
  }
}

// A short impact and a few decaying air bubbles. For this brief sound, bake
// both the level and the arrival time at each ear into the stereo buffer.
function waterSound(ctx,rand,camera,drop) {
  const {x,z}=camera.position, yaw=camera.rotation.y;
  const dx=drop.x-x, dz=drop.z-z;
  const distance=Math.hypot(dx,dz);
  const near=clamp((1.66-pondRadius(x,z))/.55,0,1);
  if(!near) return;
  const pan=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(1,distance);
  const level=near*.047/(1+distance*.54);
  const rate=ctx.sampleRate;
  const buffer=ctx.createBuffer(2,Math.ceil(.32*rate),rate);
  const left=buffer.getChannelData(0), right=buffer.getChannelData(1);
  const delay=Math.round(rate*.00056*pan);
  const pitch=369+rand()*373;
  const cutoff=1-Math.exp(-TAU*1930/rate);
  let spray=0;
  for(let j=0;j<7;j++) {
    const start=Math.floor(rate*(.001+j*(.01+.018*rand())));
    const frequency=j===0?pitch:pitch*(1.19+rand()*2.61);
    const gain=level*(.8+rand()*.27)/(1+j*.85);
    const rise=1.6+rand()*2.2;
    const decay=68+rand()*63;
    for(let i=0;i<rate*.13;i++) {
      const t=i/rate;
      const ring=Math.sin(TAU*frequency*t*(1+rise*t))*Math.exp(-t*decay);
      spray+=(rand()*2-1-spray)*cutoff;
      const splash=spray*(1-t/.13)**5;
      const s=(.87*ring+.44*splash)*gain*Math.min(1,t*530);
      left[start+i+Math.max(delay,0)]+=s*(.78-.39*pan);
      right[start+i-Math.min(delay,0)]+=s*(.78+.39*pan);
    }
  }
  const src=ctx.createBufferSource();
  src.buffer=buffer;
  src.connect(ctx.destination);
  src.start();
}

function synth(ctx) {
  const rand=random(2052);
  const splash=random(655);
  let side=1;
  return {
    birds:birdCalls(ctx),
    water(camera,drop){ waterSound(ctx,splash,camera,drop); },
    step(x,z,speed){
      const rate=ctx.sampleRate;
      const buffer=ctx.createBuffer(1,Math.ceil(rate*.46),rate);
      fillFootfall(buffer.getChannelData(0),rate,rand,x,z,speed);
      const src=ctx.createBufferSource();
      src.buffer=buffer;
      const pan=ctx.createStereoPanner();
      side=-side;
      pan.pan.value=side*(.15+.07*rand());
      src.connect(pan).connect(ctx.destination);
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
    update(walked,camera,dt,drop) {
      if(!audio || muted || document.hidden) return;
      audio.birds(camera.rotation.y);
      if(drop) audio.water(camera,drop);
      if(walked<=.00001) {
        remaining=0;
        return;
      }
      remaining-=walked;
      if(remaining<=0) {
        audio.step(camera.position.x,camera.position.z,walked/dt);
        remaining+=STEP_METRES;
      }
    }
  };
}
