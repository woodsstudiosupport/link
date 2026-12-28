#!/usr/bin/env node
import { connect, delay } from './index.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const args=process.argv.slice(2);
const cmd=args.shift();
if(!cmd || cmd==='--help'||cmd==='help') {
  console.log('Link 0.1 Alpha\n  link info --virtual|--port COM3\n  link blink --virtual|--port COM3\n  link run <file.mjs> --virtual|--port COM3');
} else {
  let device;
  try {
    const app=cmd==='run'?args.shift():undefined;
    if(!['info','blink','run'].includes(cmd)||cmd==='run'&&!app) throw new Error('Use link help');
    let port, virtual=false;
    while(args.length) {
      const flag=args.shift();
      if(flag==='--virtual') virtual=true;
      else if(flag==='--port' && args.length) port=args.shift();
      else throw new Error('Unknown or incomplete option: '+flag);
    }
    if(Boolean(port)===virtual) throw new Error('Specify exactly one of --port or --virtual');
    device=await connect({port,virtual});
    if(cmd==='info') console.log(JSON.stringify(await device.info(),null,2));
    if(cmd==='blink') {
      for(let i=0;i<3;i++) { await device.led.on(); console.log('LED on'); await delay(350); await device.led.off(); console.log('LED off'); await delay(350); }
    }
    if(cmd==='run') {
      // Only run code the developer intentionally selects; hosted apps have normal OS privileges.
      const module=await import(pathToFileURL(resolve(app)).href);
      if(typeof module.default!=='function') throw new Error('Hosted app must export a default async function');
      await module.default(device);
    }
  } catch(e) { console.error('Link:',e.message); process.exitCode=1; }
  finally { if(device) try {await device.close();} catch(e) {console.error(e.message);process.exitCode=1;} }
}
