import {test} from 'node:test';
import assert from 'node:assert/strict';
import {birdPhrase} from '../src/sound.js';
import {random,pondRadius} from '../src/world.js';
import {waterDrops} from '../src/pond.js';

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
