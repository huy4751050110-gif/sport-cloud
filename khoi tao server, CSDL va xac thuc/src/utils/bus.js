'use strict';

// Realtime event bus + Server-Sent Events fan-out.
// Events carry NO personal data: only type + court/date identifiers so any client may subscribe.
const clients = new Set();
let seq = 0;

function publish(type, payload = {}) {
  seq += 1;
  const frame = `id: ${seq}\nevent: ${type}\ndata: ${JSON.stringify({ type, ...payload, at: Date.now() })}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

function handleStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n');
  res.write(`event: hello\ndata: ${JSON.stringify({ ok: true, clients: clients.size + 1 })}\n\n`);
  clients.add(res);
  const beat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(beat);
      clients.delete(res);
    }
  }, 20000);
  req.on('close', () => {
    clearInterval(beat);
    clients.delete(res);
  });
}

function clientCount() {
  return clients.size;
}

function closeAll() {
  for (const res of clients) {
    try { res.end(); } catch { /* ignore */ }
  }
  clients.clear();
}

module.exports = { publish, handleStream, clientCount, closeAll };
