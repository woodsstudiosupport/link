import { EventEmitter } from 'node:events';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export { delay };

export class VirtualTransport extends EventEmitter {
  #led = false;
  #closed = false;
  async write(frame) {
    if (this.#closed) throw new Error('Virtual device closed');
    const match = /^L1 (\d{1,9}) (HELLO|PING|LED\.GET|LED\.SET)(?: (.*))?\n$/.exec(frame);
    if (!match) return;
    const [, id, cmd, arg] = match;
    let result;
    if (cmd === 'HELLO' && arg === undefined) result = 'OK UNO_R3 0.1.0 LED';
    else if (cmd === 'PING' && arg === undefined) result = 'OK PONG';
    else if (cmd === 'LED.GET' && arg === undefined) result = 'OK ' + +this.#led;
    else if (cmd === 'LED.SET' && ['0','1'].includes(arg)) { this.#led = arg === '1'; result = 'OK ' + arg; }
    else result = 'ERR UNKNOWN_OR_BAD_COMMAND';
    queueMicrotask(() => { if (!this.#closed) this.emit('data', Buffer.from('L1 '+id+' '+result+'\n')); });
  }
  async close() { this.#closed = true; this.emit('close'); }
}

export class SerialTransport extends EventEmitter {
  constructor(port) {
    super();
    this.port = port;
    port.on('data', chunk => this.emit('data', chunk));
    port.on('error', e => this.emit('fault', e));
    port.on('close', () => this.emit('close'));
  }
  static async open(path) {
    if (!path) throw new Error('Choose a serial port or --virtual');
    let SerialPort;
    try { ({ SerialPort } = await import('serialport')); }
    catch { throw new Error('Install the serial driver: cd runtime; npm install --include=optional'); }
    const port = new SerialPort({ path, baudRate: 115200, autoOpen: false });
    const transport = new this(port);
    try {
      await new Promise((resolve,reject)=>port.open(e=>e?reject(e):resolve()));
      // Opening the UNO serial connection typically resets its sketch.
      await delay(2200);
      if (!port.isOpen) throw new Error('Serial port disconnected while opening');
      return transport;
    } catch (error) {
      await transport.close().catch(()=>{});
      throw error;
    }
  }
  async write(frame) { await new Promise((resolve,reject)=>this.port.write(frame,e=>e?reject(e):resolve())); }
  async close() { if(this.port.isOpen) await new Promise((resolve,reject)=>this.port.close(e=>e?reject(e):resolve())); }
}

export class LinkDevice {
  #seq = 0;
  #pending = new Map();
  #line = '';
  #discard = false;
  #closed = false;
  constructor(transport, { timeout = 2000 } = {}) {
    this.transport = transport;
    this.timeout = timeout;
    transport.on('data', c => this.#receive(c));
    transport.on('fault', e => this.#fail(e));
    transport.on('close', () => this.#fail(new Error('Device disconnected')));
    this.led = Object.freeze({
      on: () => this.command('LED.SET','1'),
      off: () => this.command('LED.SET','0'),
      get: async () => (await this.command('LED.GET')) === '1',
      set: value => {
        if (typeof value !== 'boolean') throw new TypeError('LED value must be boolean');
        return this.command('LED.SET',value?'1':'0');
      }
    });
  }
  #receive(chunk) {
    for (const char of chunk.toString('ascii')) {
      if (char === '\n') {
        if (!this.#discard) {
          const m = /^L1 (\d{1,9}) (OK|ERR) (.*)$/.exec(this.#line.replace(/\r$/, ''));
          if (m) {
            const entry = this.#pending.get(m[1]);
            if (entry) {
              clearTimeout(entry.timer); this.#pending.delete(m[1]);
              m[2] === 'OK' ? entry.resolve(m[3]) : entry.reject(new Error(m[3]));
            }
          }
        }
        this.#line=''; this.#discard=false;
      } else if (!this.#discard) {
        if (this.#line.length >= 128) { this.#line=''; this.#discard=true; }
        else this.#line += char;
      }
    }
  }
  #fail(error) {
    this.#closed = true;
    for(const entry of this.#pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.#pending.clear();
  }
  async command(cmd, arg) {
    if(this.#closed) throw new Error('Device disconnected');
    if(!/^[A-Z.]{1,20}$/.test(cmd) || (arg !== undefined && !/^[A-Za-z0-9_.-]{1,20}$/.test(arg))) throw new Error('Invalid protocol token');
    if(this.#pending.size >= 8) throw new Error('Too many in-flight commands');
    let id;
    do { this.#seq=this.#seq%999999999+1; id=String(this.#seq); } while(this.#pending.has(id));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.#pending.delete(id);reject(new Error('Link response timed out: '+cmd));},this.timeout);
      this.#pending.set(id,{resolve,reject,timer});
      Promise.resolve().then(()=>this.transport.write(`L1 ${id} ${cmd}${arg===undefined?'':' '+arg}\n`)).catch(e=>{
        if(this.#pending.delete(id)) {clearTimeout(timer);reject(e);}
      });
    });
  }
  async info() {
    const info = await this.command('HELLO');
    if (!/^UNO_R3 0\.1\.\d+ LED$/.test(info)) throw new Error('Unsupported Link firmware: '+info);
    return {board:'UNO_R3',version:info.split(' ')[1],capabilities:['led']};
  }
  ping() { return this.command('PING'); }
  async close() { this.#fail(new Error('Device closed')); await this.transport.close(); }
}
export async function connect({port, virtual=false, timeout}={}) {
  if(port && virtual) throw new Error('Select either virtual or serial transport');
  const transport=virtual?new VirtualTransport():await SerialTransport.open(port);
  const device=new LinkDevice(transport,{timeout});
  try {
    for (let attempt=0;;attempt++) {
      try { await device.info(); return device; }
      catch(e) {
        if (virtual || attempt>=2 || !String(e.message).includes('timed out')) throw e;
        await delay(250);
      }
    }
  } catch(e) { await device.close().catch(()=>{}); throw e; }
}
