import {test} from 'node:test';
import assert from 'node:assert/strict';
import {birdPhrase,fillFootfall} from '../src/sound.js';
import {POND,random,shoreStep,pondRadius} from '../src/world.js';
import {waterDrops} from '../src/pond.js';

function step(rate,seed,[x,z],speed) {
  const samples=new Float32Array(Math.ceil(rate*.46));
  fillFootfall(samples,rate,random(seed),x,z,speed);
  return samples;
}

function rms(samples) {
  return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
}

test('footfalls vary, keep headroom and end in silence at common sample rates',()=>{
  for(const rate of [44100,48000,96000]) {
    let last;
    for(let i=0;i<8;i++) {
      const samples=step(rate,2052+i,[0,0],1.28);
      assert.ok(samples.every(v=>Math.abs(v)<1));
      assert.equal(samples[0],0);
      assert.equal(samples.at(-1),0);
      assert.ok(rms(samples)>.01);
      assert.ok(rms(samples.subarray(.15*rate,.26*rate))>.005,'toe follows heel');
      if(last) assert.notDeepEqual(samples,last);
      last=samples;
    }
  }
});

test('slower walking softens each step and damp grass cuts high frequencies',()=>{
  const bank=shoreStep(POND.x,POND.z+4);
  // First differences favour the upper end of the spectrum.
  const treble=s=>rms(s.map((v,i)=>i?v-s[i-1]:0));
  for(let i=0;i<8;i++) {
    const dry=step(48000,i,[0,0],1.28);
    const slow=step(48000,i,[0,0],.67);
    const damp=step(48000,i,bank,1.28);
    assert.ok(rms(slow)<.8*rms(dry));
    assert.ok(treble(damp)<.7*treble(dry));
    assert.ok(rms(damp)>.6*rms(dry),'soft ground retains the impact');
  }
});

test('both bird voices make separate, gently gated syllables',()=>{
  const rand=random(588), voices=new Set();
  for(let i=0;i<24;i++) {
    const {notes,bright}=birdPhrase(rand);
    voices.add(bright);
    assert.ok(notes.length>=1 && notes.length<=3);
    let end=0;
    for(const {frequency,envelope,duration,offset} of notes) {
      assert.ok(offset>=end);
      assert.ok(frequency.every(hz=>hz>1000 && hz<6000));
      assert.ok(envelope.every(v=>v>=0 && v<=1));
      assert.ok(Math.max(...envelope)>.5);
      assert.equal(envelope[0],0);
      assert.equal(envelope.at(-1),0);
      end=offset+duration;
    }
    assert.ok(end>0 && end<1);
  }
  assert.equal(voices.size,2);
});

test('isolated water drops leave room for ripples to spread and fade',()=>{
  const drops=waterDrops();
  let last=0, count=0;
  for(let tick=0;tick<1800;tick++){
    const time=tick/10;
    const drop=drops(time);
    if(!drop) continue;
    assert.ok(pondRadius(drop.x,drop.z)<1);
    if(count) assert.ok(time-last>4.5 && time-last<10.7);
    assert.equal(drops(time),null,'one sound per disturbance');
    last=time;
    count++;
  }
  assert.ok(count>15);
});
