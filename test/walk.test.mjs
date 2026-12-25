import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Trail, bloomAt, BLOOM_SECONDS} from '../src/flowers.js';
import {ground} from '../src/world.js';
import {start} from '../server.mjs';

test('the first meadow is open, growth takes five seconds and never rewinds',()=>{
  const trail = new Trail();
  assert.ok(trail.update(0,0,0));
  const start = [...trail.nearby()];
  assert.ok(start.length>100);
  assert.equal(new Set(start.map(f=>f.type)).size,8);
  assert.ok(start.every(f=>bloomAt(-f.root[3])===1));
  assert.equal(trail.update(0,0,1),false);
  trail.update(0,-1,2);
  const fresh = [...trail.nearby()].filter(f=>f.root[3]===2);
  assert.ok(fresh.length>0);
  assert.equal(BLOOM_SECONDS,5);
  assert.deepEqual([-1,0,2.5,5,10].map(bloomAt),[0,0,.5,1,1]);
  assert.ok(fresh.some(f=>f.root[2]<-6.6));
  assert.ok(fresh.some(f=>Math.hypot(f.root[0],f.root[2]+1)<3.65));
  trail.update(0,0,9);
  assert.deepEqual([...trail.nearby()].filter(f=>f.root[3]===2),fresh);
});

test('distant patches are unloaded and reconstructed with the original positions and times',()=>{
  const trail = new Trail();
  trail.update(0,0,0);
  const original = [...trail.nearby()];
  for(let j=1;j<=260;j++) trail.update(0,-j,j);
  assert.ok(trail.patches.size>3000);
  assert.ok(trail.active.size<1000);
  for(const f of trail.nearby()) {
    const [x,y,z,t] = f.root;
    assert.ok(t>0);
    assert.equal(y,ground(x,z)-.025);
    assert.ok(Math.hypot(x,z+260)<19);
  }
  trail.update(0,0,520);
  assert.deepEqual([...trail.nearby()].filter(f=>f.root[3]<0), original);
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
  for(const path of ['/main.js','/node_modules/three/build/three.module.js','/node_modules/three/build/three.core.js']){
    assert.equal((await fetch(base+path,{method:'HEAD'})).status,200);
  }
  for(const path of ['/test/browser.mjs','/package.json','/node_modules/playwright-core/index.js','/server.mjs','/%2e%2e%2fpackage.json']){
    assert.equal((await fetch(base+path)).status,404);
  }
});
