import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {start} from '../server.mjs';
import {launch} from './launch.mjs';

await mkdir('test-output',{recursive:true});
const server=start(0);
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const errors=[], external=[], requests=new Set();
let browser;

async function openPage(touch=false) {
  const page=await browser.newPage({
    viewport:touch?{width:390,height:844}:{width:1440,height:900},
    hasTouch:touch, isMobile:touch,serviceWorkers:'block'
  });
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!==base) {
      external.push(origin);
      return route.abort();
    }
    requests.add(pathname);
    return route.continue();
  });
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{
    if(msg.type()==='error') errors.push(msg.text());
  });
  await page.goto(base);
  await page.locator('#status').waitFor({state:'hidden',timeout:20000});
  // Inspect the real camera on each rendered frame without adding debug hooks to the app.
  await page.evaluate(async()=>{
    const {PerspectiveCamera}=await import('/node_modules/three/build/three.module.js');
    const {shared}=await import('/world.js');
    const update=PerspectiveCamera.prototype.updateProjectionMatrix;
    PerspectiveCamera.prototype.updateProjectionMatrix=function(){
      window.frame={x:this.position.x,y:this.position.y,z:this.position.z,
        yaw:this.rotation.y,pitch:this.rotation.x,fov:this.fov,time:shared.uTime.value};
      return update.call(this);
    };
  });
  await page.waitForFunction(()=>window.frame?.time>0);
  await page.context().setOffline(true);
  return page;
}

async function capture(page,name) {
  return page.screenshot({path:'test-output/'+name+'.jpg',quality:94});
}

async function desktop() {
  const p=await openPage();
  const frame=()=>p.evaluate(()=>window.frame);
  const first = await capture(p,'start');
  assert.ok(first.length>50000,'non-empty WebGL scene');
  const t=(await frame()).time;
  await p.waitForFunction(t=>window.frame.time>t+.4,t);
  assert.notDeepEqual(first,await p.screenshot({type:'jpeg',quality:94}),'wind changes stationary scene');
  await p.keyboard.down('w');
  await p.waitForFunction(()=>window.frame.z<-8);
  await p.keyboard.up('w');
  const stopped=await frame();
  assert.ok(Math.abs(stopped.x)<.01);
  await capture(p,'walking');
  await p.waitForFunction(t=>window.frame.time>t+5.1,stopped.time);
  assert.equal((await frame()).z,stopped.z);
  await capture(p,'bloom');
  await p.mouse.move(530,360);
  await p.mouse.down();
  await p.mouse.move(1120,450,{steps:6});
  await p.mouse.up();
  await p.waitForFunction(()=>window.frame.yaw<-.9 && window.frame.pitch<-.33);
  await p.mouse.wheel(0,-120);
  await p.waitForFunction(()=>window.frame.fov<60);
  await p.keyboard.press('c');
  await p.waitForFunction(y=>window.frame.y<y-.45,stopped.y);
  await p.keyboard.press('h');
  assert.ok(await p.locator('body.clean').count());
  await p.keyboard.press('h');
  await p.keyboard.press('Space');
  await p.waitForFunction(()=>window.frame.x>.28);
  await p.locator('#help').click();
  assert.ok(await p.locator('#guide').isVisible());
  assert.equal(await p.locator('#walk').getAttribute('aria-pressed'),'false');
  await p.keyboard.press('Escape');
  await p.locator('#guide').waitFor({state:'hidden'});
  await p.locator('#walk').click();
  await p.waitForFunction(()=>window.frame.x>.8);
  await p.locator('#walk').click();
  assert.equal(await p.locator('#walk').getAttribute('aria-pressed'),'false');
  if(await p.locator('#full').isVisible()){
    await p.locator('#full').click();
    await p.waitForFunction(()=>document.fullscreenElement!==null);
    await p.locator('#full').click();
    await p.waitForFunction(()=>!document.fullscreenElement);
  }
  await p.close();
  console.log('Desktop walking, wind, camera, controls and offline rendering passed');
}

async function mobile(){
  const p=await openPage(true);
  await capture(p,'portrait');
  assert.ok(await p.locator('#stick').isVisible());
  const stick=await p.locator('#stick').boundingBox();
  const cdp=await p.context().newCDPSession(p);
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const move={id:0,x:stick.x+52,y:stick.y+17};
  await touch('touchStart',[move]);
  await p.waitForFunction(()=>window.frame.z<-.35);
  await touch('touchStart',[move,{id:1,x:298,y:375}]);
  await touch('touchMove',[move,{id:1,x:189,y:442}]);
  await p.waitForFunction(()=>window.frame.yaw>.24);
  await touch('touchEnd',[]);
  await p.waitForTimeout(250);
  const x=await p.evaluate(()=>window.frame.x);
  await p.waitForTimeout(250);
  assert.equal(await p.evaluate(()=>window.frame.x),x);
  await p.locator('#help').tap();
  assert.ok(await p.locator('#guide').isVisible());
  await p.locator('#close').tap();
  await p.close();
  console.log('Touch joystick, simultaneous swipe and help passed');
}

try {
  browser=await launch();
  await desktop();
  await mobile();
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('Only loopback requests ('+requests.size+' paths), zero browser errors');
} finally {
  console.log({errors,external});
  await browser?.close();
  server.close();
}
