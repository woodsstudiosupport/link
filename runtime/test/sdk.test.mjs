import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { connect, LinkDevice } from '../src/index.mjs';
test('virtual handshake, ping and pin-free LED control',async()=>{
  const device=await connect({virtual:true});
  assert.equal((await device.info()).board,'UNO_R3');
  assert.equal(await device.ping(),'PONG');
  assert.equal(await device.led.get(),false);
  await device.led.on(); assert.equal(await device.led.get(),true);
  await device.led.off(); assert.equal(await device.led.get(),false);
  await device.close(); await assert.rejects(device.ping(),/disconnected/);
});
test('invalid command and conflicting options',async()=>{
  await assert.rejects(connect({port:'COM1',virtual:true}),/either/);
  const d=await connect({virtual:true});
  await assert.rejects(d.command('PING\nLED.SET'),/Invalid/);
  await d.close();
});
test('timeout and fragmented CRLF frames',async()=>{
  const t=new EventEmitter();
  t.write=async frame=>{
    if(frame.endsWith('PING\n')) {
      const id=frame.split(' ')[1];
      t.emit('data',Buffer.from('L1 '+id+' OK '));
      t.emit('data',Buffer.from('PONG\r\n'));
    }
  };
  t.close=async()=>t.emit('close');
  const d=new LinkDevice(t,{timeout:40});
  assert.equal(await d.ping(),'PONG');
  await assert.rejects(d.info(),/timed out/);
  await d.close();
});
test('disconnect rejects pending requests',async()=>{
  const t=new EventEmitter();t.write=async()=>{};t.close=async()=>{};
  const d=new LinkDevice(t);
  const ping=d.ping();t.emit('close');
  await assert.rejects(ping,/disconnected/);
});
