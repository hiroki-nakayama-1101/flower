import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Scene} from '../node_modules/three/build/three.module.js';
import {butterflies} from '../src/butterflies.js';
import {Trail, bloomAt, BLOOM_SECONDS, REACH} from '../src/flowers.js';
import {ground, POND, pondRadius, shoreStep} from '../src/world.js';
import {start} from '../server.mjs';

test('only roots within 3 metres bloom, reaching full size in 15 seconds',()=>{
  const trail = new Trail();
  assert.ok(trail.update(0,0,0));
  const start = [...trail.nearby()];
  assert.ok(start.length>15);
  assert.equal(REACH,3);
  assert.ok(start.some(({root:[,,z]})=>z < -REACH+.5));
  assert.ok(start.every(({root:[x,,z,t]})=>Math.hypot(x,z)<=REACH && bloomAt(-t)===1));
  assert.equal(trail.update(0,0,1),false);
  assert.equal(BLOOM_SECONDS,15);
  assert.deepEqual([-1,0,3.75,7.5,11.25,15,16].map(bloomAt),[0,0,.25,.5,.75,1,1]);

  const fresh=[];
  for(let j=1;j<=100;j++){
    const x=j*.097, z=-j*.073, time=1+j*.1;
    trail.update(x,z,time);
    for(const f of trail.nearby()) {
      const [px,,pz,born]=f.root;
      if(born!==time) continue;
      assert.ok(Math.hypot(px-x,pz-z)<=REACH);
      fresh.push(f);
    }
  }
  assert.ok(fresh.length>150);
  assert.equal(new Set(fresh.map(f=>f.type)).size,13);
  assert.ok(fresh.filter(f=>f.type>=8).length>fresh.length*.55);
  const before=[...trail.nearby()];
  trail.update(0,0,18);
  assert.deepEqual([...trail.nearby()],before);
});

test('even a small step across the boundary can activate a single root in an existing cell',()=>{
  const scout=new Trail();
  scout.update(0,0,0);
  const [x,,z]=[...scout.nearby()][0].root;
  const trail=new Trail();
  const target=()=>[...trail.nearby()].find(f=>f.root[0]===x && f.root[2]===z);
  trail.update(x-REACH-.001,z,0);
  assert.equal(target(),undefined);
  trail.update(x-REACH+.001,z,1);
  assert.equal(target().root[3],1);
  trail.update(x,z,5);
  assert.equal(target().root[3],1);
});

test('distant flowers are unloaded and reconstructed with their first opening times',()=>{
  const trail = new Trail();
  trail.update(0,0,0);
  trail.update(0,-.5,1);
  const original = [...trail.nearby()];
  for(let j=1;j<=260;j++) trail.update(0,-j,j+1);
  assert.ok(trail.patches.size>450);
  // The straight trail widens with REACH, but old cells must still drop out.
  const radius=Math.ceil(REACH);
  for(const key of trail.active.keys()) {
    const [x,z]=key.split(',').map(Number);
    const behind=z+260;
    assert.ok(Math.abs(x)<=radius && behind>=-radius && behind<=17);
    if(behind>radius) assert.ok(trail.patches.has(key));
  }
  for(const f of trail.nearby()) {
    const [x,y,z,t] = f.root;
    assert.ok(t>0);
    assert.equal(y,ground(x,z)-.025);
    assert.ok(Math.hypot(x,z+260)<19);
  }
  trail.update(0,0,520);
  assert.deepEqual([...trail.nearby()].filter(f=>f.root[3]<=1), original);
});

test('butterflies start alone, stay spaced apart and never exceed three on a long walk',()=>{
  const scene=new Scene();
  const flutter=butterflies(scene,BLOOM_SECONDS);
  const geo=scene.children[0].geometry;
  const anchors=geo.attributes.aAnchor;
  const trail=new Trail();
  let peak=0;
  for(let i=0;i<=240;i++){
    const z=-Math.min(i,240-i)*.25;
    if(trail.update(0,z,i*.2)) flutter(trail.nearby(),0,z,i*.2);
    if(i===0) assert.equal(geo.instanceCount,1);
    assert.ok(geo.instanceCount>=1 && geo.instanceCount<=3);
    peak=Math.max(peak,geo.instanceCount);
    for(let j=0;j<geo.instanceCount;j++){
      assert.ok(Math.hypot(anchors.getX(j),anchors.getZ(j)-z)<15);
      for(let k=0;k<j;k++){
        // Each flower head can lean up to 30 cm away from its root.
        assert.ok(Math.hypot(anchors.getX(j)-anchors.getX(k),anchors.getZ(j)-anchors.getZ(k))>=3.9);
      }
    }
  }
  assert.equal(peak,3);
});

test('pond bed stays below water, with dry roots and walkable banks all around it',()=>{
  const trail=new Trail();
  assert.ok(ground(POND.x,POND.z)<POND.water);
  const [bx,bz]=shoreStep(POND.x,POND.z+POND.rz);
  trail.update(bx,bz,0);
  const bank=[...trail.nearby()];
  assert.ok(bank.length>0);
  assert.ok(bank.every(({root:[x,y,z]})=>Math.hypot(x-bx,z-bz)<=REACH
    && pondRadius(x,z)>1.035 && y>POND.water));
  for(let j=0;j<64;j++){
    const a=j*Math.PI/32;
    const dx=Math.cos(a)*.32, dz=Math.sin(a)*.32;
    let x=POND.x+dx*23, z=POND.z+dz*23;
    for(let k=0;k<20;k++) {
      [x,z]=shoreStep(x-dx,z-dz);
      assert.ok(pondRadius(x,z)>1.04);
    }
    assert.ok(ground(x,z)>POND.water);
    trail.update(x,z,j+1);
  }
  const flowers=[...trail.nearby()];
  assert.ok(flowers.length>100);
  assert.ok(flowers.every(({root:[x,,z]})=>pondRadius(x,z)>1.035));
});

test('loopback server returns only intended files and prohibits fetch connections', async t=>{
  const s=start(0);
  await once(s,'listening');
  t.after(()=>s.close());
  const {address,port}=s.address();
  assert.equal(address,'127.0.0.1');
  const base='http://127.0.0.1:'+port;
  const root=await fetch(base);
  assert.match(root.headers.get('content-security-policy'),/connect-src 'none'/);
  assert.match(await root.text(),/花の原/);
  for(const path of ['/main.js','/butterflies.js','/pond.js','/sound.js',
                     '/node_modules/three/build/three.module.js','/node_modules/three/build/three.core.js']){
    assert.equal((await fetch(base+path,{method:'HEAD'})).status,200);
  }
  for(const path of ['/test/browser.mjs','/package.json','/node_modules/playwright-core/index.js','/server.mjs','/%2e%2e%2fpackage.json']){
    assert.equal((await fetch(base+path)).status,404);
  }
});
