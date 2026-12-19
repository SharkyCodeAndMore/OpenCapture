// Estado en Discord ("Jugando a OpenCapture") por el canal local de Discord (Rich Presence).
// No usa internet ni librerías: habla con la app de Discord abierta en la misma PC.
const net = require('net');
const path = require('path');

// ID de la aplicación "OpenCapture" en el Discord Developer Portal (es público, no es una clave).
const CLIENT_ID = process.env.SV_DISCORD_ID || '1583909178517364748';

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

function pipePath(i) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const dir = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp';
  return path.join(dir, `discord-ipc-${i}`);
}

class DiscordPresence {
  constructor() {
    this.socket = null;
    this.ready = false;
    this.activity = null;   // lo último que se quiere mostrar (null = nada)
    this.sent = '';         // lo último enviado, para no repetir
    this.buffer = Buffer.alloc(0);
    this.retryTimer = null;
    this.stopped = false;
    this.nonce = 0;
  }

  get available() { return !!CLIENT_ID; }

  // activity: { details, state, start } o null para quitar el estado.
  set(activity) {
    this.activity = activity;
    if (!this.available || this.stopped) return;
    if (this.ready) this._send();
    else this._connect();
  }

  _connect(i = 0) {
    if (this.socket || this.stopped) return;
    clearTimeout(this.retryTimer);
    if (i > 9) return this._retryLater();
    const sock = net.createConnection(pipePath(i));
    this.socket = sock;
    sock.once('connect', () => {
      sock.on('data', (d) => this._onData(d));
      this._write(OP.HANDSHAKE, { v: 1, client_id: CLIENT_ID });
    });
    sock.on('error', () => {
      // Ese número de canal no existe: se prueba el siguiente (Discord usa del 0 al 9).
      if (!this.ready && this.socket === sock) {
        this.socket = null;
        sock.destroy();
        this._connect(i + 1);
      }
    });
    sock.on('close', () => {
      if (this.socket !== sock) return;
      this.socket = null;
      this.ready = false;
      this.sent = '';
      this._retryLater();
    });
  }

  // Discord cerrado o reiniciado: se vuelve a intentar sin molestar.
  _retryLater() {
    if (this.stopped || !this.activity) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this._connect(), 15000);
    this.retryTimer.unref();
  }

  _write(op, payload) {
    if (!this.socket) return;
    const json = Buffer.from(JSON.stringify(payload));
    const head = Buffer.alloc(8);
    head.writeInt32LE(op, 0);
    head.writeInt32LE(json.length, 4);
    this.socket.write(Buffer.concat([head, json]));
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readInt32LE(0);
      const len = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + len) return;
      let msg = {};
      try { msg = JSON.parse(this.buffer.subarray(8, 8 + len).toString()); } catch {}
      this.buffer = this.buffer.subarray(8 + len);
      if (op === OP.PING) this._write(OP.PONG, msg);
      else if (op === OP.CLOSE) { this.socket && this.socket.destroy(); }
      else if (op === OP.FRAME && msg.evt === 'READY') { this.ready = true; this._send(); }
      else if (op === OP.FRAME && msg.evt === 'ERROR') console.error('Discord:', msg.data && msg.data.message);
    }
  }

  _send() {
    const a = this.activity;
    const activity = a ? {
      type: 0,
      details: a.details,
      state: a.state || undefined,
      timestamps: { start: a.start },
      // Imagen del preajuste (enlace público) con el ícono de OpenCapture en la esquina.
      assets: a.image ? {
        large_image: a.image,
        large_text: a.details,
        ...(a.smallImage ? { small_image: a.smallImage, small_text: 'OpenCapture' } : {}),
      } : undefined,
      instance: false,
    } : null;
    const key = JSON.stringify(activity);
    if (key === this.sent) return;
    this.sent = key;
    this._write(OP.FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: String(++this.nonce) });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    if (this.socket) {
      try { this._write(OP.FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: String(++this.nonce) }); } catch {}
      this.socket.end();
      this.socket = null;
    }
  }
}

module.exports = { DiscordPresence };
