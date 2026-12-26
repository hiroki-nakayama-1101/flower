import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {start} from '../server.mjs';
import {BLOOM_SECONDS} from '../src/flowers.js';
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
  page.on('requestfailed',req=>errors.push(req.url()+' '+req.failure()?.errorText));
  page.on('console',msg=>{
    if(msg.type()==='error') errors.push(msg.location().url+' '+msg.text());
  });
  // Only pond splashes should play from buffers, with a separate channel per ear.
  await page.addInitScript(()=>{
    const probe=window.probe={loops:0,steps:0,drops:[],chirps:[],peak:0};
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.loop) probe.loops++;
      else if(this.buffer?.numberOfChannels===2) {
        const energy=ch=>this.buffer.getChannelData(ch).reduce((sum,v)=>sum+v*v,0);
        probe.drops.push([energy(0),energy(1)]);
      }
      else probe.steps++;
      return start.apply(this,args);
    };
    const chirp=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(at){
      probe.chirps.push(at);
      return chirp.call(this,at);
    };
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dest,...args){
      if(dest===this.context.destination){
        if(!probe.ctx){
          probe.ctx=this.context;
          probe.meter=this.context.createAnalyser();
          probe.meter.fftSize=32768;
        }
        connect.call(this,probe.meter);
      }
      return connect.call(this,dest,...args);
    };
    probe.level=()=>{
      const samples=new Float32Array(probe.meter.fftSize);
      probe.meter.getFloatTimeDomainData(samples);
      let level=0;
      for(const sample of samples) level=Math.max(level,Math.abs(sample));
      probe.peak=Math.max(probe.peak,level);
      return level;
    };
  });
  await page.goto(base);
  await page.locator('#status').waitFor({state:'hidden',timeout:20000});
  assert.equal(await page.locator('header h1, header img, .brand').count(),0,'no title or logo over the meadow');
  const nav=await page.locator('nav').boundingBox();
  assert.ok(nav.y<60 && page.viewportSize().width-nav.x-nav.width<60,'controls stay at the top right');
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
  assert.equal(await p.evaluate(()=>Boolean(probe.ctx)),false,'wait for interaction before sound');
  async function drag(dx,dy) {
    const x=720-dx/2, y=450-dy/2;
    await p.mouse.move(x,y);
    await p.mouse.down();
    await p.mouse.move(x+dx,y+dy,{steps:4});
    await p.mouse.up();
  }
  await drag(-205,-200);
  await p.waitForFunction(()=>frame.yaw>.38 && frame.pitch>.19);
  await capture(p,'sun');
  await p.waitForFunction(()=>{
    if(probe.ctx?.state!=='running' || !probe.chirps.length) return false;
    const level=probe.level();
    return probe.peak>.001 && probe.ctx.currentTime>probe.chirps.at(-1)+1 && level===0;
  });
  // Slow rendering can let another phrase start while capturing the sun.
  const {loops,chirps,peak}=await p.evaluate(()=>({
    loops:probe.loops,chirps:probe.chirps.filter(at=>at-probe.chirps[0]<1),peak:probe.peak
  }));
  assert.equal(loops,0,'no continuous wind or grass noise');
  assert.ok(chirps.length>=1 && chirps.length<=3);
  assert.ok(peak<=.0081,'bird calls stay quiet');
  console.log('Bird calls', {chirps:chirps.length,peak,loops});
  assert.equal(await p.evaluate(()=>probe.steps),0,'looking around must be silent underfoot');
  assert.equal(await p.evaluate(()=>probe.drops.length),0,'pond is out of earshot at the start');
  await drag(-48,285);
  await p.waitForFunction(()=>frame.pitch<-.32);
  await capture(p,'pond');
  await drag(253,-85);
  await p.waitForFunction(()=>Math.abs(frame.yaw)<.0001);
  await p.keyboard.down('w');
  await p.waitForFunction(()=>window.frame.z<-5);
  await capture(p,'walking');
  await p.waitForFunction(()=>window.frame.z<-8);
  await p.keyboard.up('w');
  const stopped=await frame();
  assert.ok(Math.abs(stopped.x)<.01);
  assert.equal(await p.evaluate(()=>probe.steps),0,'walking produces no footsteps');
  await p.waitForFunction(t=>window.frame.time>=t,stopped.time+BLOOM_SECONDS);
  await p.waitForFunction(()=>probe.drops.length>0);
  const drops=await p.evaluate(()=>probe.drops);
  assert.ok(drops.every(([left,right])=>left>right && right>0),'pond is audible to the left of the path');
  console.log('Pond splashes',drops.length);
  assert.equal((await frame()).z,stopped.z);
  await p.keyboard.press('m');
  await p.waitForFunction(()=>probe.ctx.state==='suspended');
  assert.equal(await p.locator('#sound').getAttribute('aria-pressed'),'true');
  await p.locator('#sound').click();
  await p.waitForFunction(()=>probe.ctx.state==='running');
  await drag(822,145);
  await drag(822,0);
  await p.waitForFunction(()=>frame.yaw<-3.12);
  await capture(p,'bloom');
  await drag(-822,-145);
  await drag(-822,0);
  await p.waitForFunction(()=>Math.abs(frame.yaw)<.01);
  await drag(-612,119);
  await p.waitForFunction(()=>frame.yaw>1.16 && frame.pitch<-.39);
  await capture(p,'shore');
  await drag(612,-119);
  await p.waitForFunction(()=>Math.abs(frame.yaw)<.01);
  await p.mouse.move(530,360);
  await p.mouse.down();
  await p.mouse.move(1120,450,{steps:6});
  await p.mouse.up();
  await p.waitForFunction(()=>window.frame.yaw<-.9 && window.frame.pitch<-.33);
  await p.mouse.wheel(0,-120);
  await p.waitForFunction(()=>window.frame.fov<66);
  await p.keyboard.press('c');
  await p.waitForFunction(y=>window.frame.y<y-.65,stopped.y);
  await capture(p,'crouch');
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
  assert.equal(await p.evaluate(()=>probe.steps),0,'automatic walking produces no footsteps');
  assert.equal(await p.locator('#walk').getAttribute('aria-pressed'),'false');
  if(await p.locator('#full').isVisible()){
    await p.locator('#full').click();
    await p.waitForFunction(()=>document.fullscreenElement!==null);
    await p.locator('#full').click();
    await p.waitForFunction(()=>!document.fullscreenElement);
  }
  await p.waitForFunction(n=>probe.chirps.length>n,chirps.length);
  const gap=await p.evaluate(n=>probe.chirps[n]-probe.chirps[0],chirps.length);
  assert.ok(gap>=9 && gap<18,'allow one frame of scheduling delay between bird calls');
  await p.close();
  console.log('Silent walking, birds, mute, camera, controls and offline rendering passed');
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
  await p.waitForFunction(()=>probe.ctx?.state==='running');
  assert.equal(await p.evaluate(()=>probe.steps),0,'joystick walking produces no footsteps');
  await p.waitForTimeout(250);
  const x=await p.evaluate(()=>window.frame.x);
  await p.waitForTimeout(250);
  assert.equal(await p.evaluate(()=>window.frame.x),x);
  await p.locator('#sound').tap();
  await p.waitForFunction(()=>probe.ctx.state==='suspended');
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
