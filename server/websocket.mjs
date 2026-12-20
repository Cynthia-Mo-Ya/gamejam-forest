import crypto from 'node:crypto';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD = 2 * 1024 * 1024;

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

class WsClient {
  constructor(socket) {
    this.socket = socket;
    this.closed = false;
    this.alive = true;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragOpcode = 0;
  }

  send(obj, frame) {
    if (this.closed || this.socket.destroyed) return frame;
    try {
      frame ??= encodeWsFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
      this.socket.write(frame);
    } catch {
      this.close();
    }
    return frame;
  }

  ping() {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
    } catch {
      this.close();
    }
  }

  pong(payload = Buffer.alloc(0)) {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeWsFrame(0xa, payload));
    } catch {
      this.close();
    }
  }

  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    try {
      const buf = Buffer.allocUnsafe(2);
      buf.writeUInt16BE(code, 0);
      this.socket.end(encodeWsFrame(0x8, buf));
    } catch {
      this.socket.destroy();
    }
  }

  feed(chunk, onMessage, onClose) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD)) {
          this.close(1009);
          onClose();
          return;
        }
        len = Number(bigLen);
        offset = 10;
      }

      if (len > MAX_PAYLOAD) {
        this.close(1009);
        onClose();
        return;
      }

      const maskBytes = masked ? 4 : 0;
      if (this.buffer.length < offset + maskBytes + len) return;

      let payload = this.buffer.subarray(offset + maskBytes, offset + maskBytes + len);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buffer = this.buffer.subarray(offset + maskBytes + len);

      if (opcode === 0x8) {
        this.close(1000);
        onClose();
        return;
      }
      if (opcode === 0x9) {
        this.pong(payload);
        continue;
      }
      if (opcode === 0xa) {
        this.alive = true;
        continue;
      }

      if (opcode === 0x0) {
        this.fragments.push(payload);
        if (fin) {
          const full = Buffer.concat(this.fragments);
          const op = this.fragOpcode;
          this.fragments = [];
          this.fragOpcode = 0;
          if (op === 0x1) onMessage(full.toString('utf8'));
        }
      } else if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          if (opcode === 0x1) onMessage(payload.toString('utf8'));
        } else {
          this.fragOpcode = opcode;
          this.fragments = [payload];
        }
      }
    }
  }
}

export function acceptWebSocket(req, socket) {
  const url = URL.parse(req.url || '/', 'http://localhost');
  if (url?.pathname !== '/ws' || req.headers.upgrade?.toLowerCase() !== 'websocket') {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  return new WsClient(socket);
}
