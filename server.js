const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const OT = require('./public/ot.js');

const rooms = new Map();
function getRoom(id) {
  if (!rooms.has(id)) rooms.set(id, { doc: '', history: [], clients: new Set() });
  return rooms.get(id);
}

// Apply a client's op list that was based on revision `base`. Returns the transformed list.
function receive(room, base, ops) {
  const concurrent = room.history.slice(base);
  const [mine] = OT.xform(ops, concurrent, false); // the incoming op loses insert ties
  room.doc = OT.applyAll(room.doc, mine);
  room.history.push(...mine);
  return mine;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.end('{"status":"ok"}'); return; }
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(__dirname, 'public', path.normalize(file).replace(/^(\.\.[\/\\])+/, ''));
  if (!full.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.statusCode = 404; res.end('not found'); return; }
  res.setHeader('content-type', TYPES[path.extname(full)] || 'application/octet-stream');
  fs.createReadStream(full).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const roomId = (new URL(req.url, 'http://x').searchParams.get('room') || 'main').slice(0, 40).replace(/[^\w-]/g, '');
  const room = getRoom(roomId);
  room.clients.add(ws);
  ws.send(JSON.stringify({ type: 'init', doc: room.doc, rev: room.history.length, users: room.clients.size }));
  for (const c of room.clients) if (c !== ws && c.readyState === 1) c.send(JSON.stringify({ type: 'users', users: room.clients.size }));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || !Array.isArray(m.ops) || !Number.isInteger(m.base) || m.base < 0 || m.base > room.history.length || m.ops.length > 50) return;
    for (const o of m.ops) {
      const ok = o && ((o.t === 'i' && typeof o.s === 'string' && o.s.length <= 100000) || (o.t === 'd' && Number.isInteger(o.n))) && Number.isInteger(o.p) && o.p >= 0;
      if (!ok) return;
    }
    const mine = receive(room, m.base, m.ops);
    ws.send(JSON.stringify({ type: 'ack', n: mine.length }));
    for (const c of room.clients) if (c !== ws && c.readyState === 1) c.send(JSON.stringify({ type: 'ops', ops: mine }));
  });
  ws.on('close', () => {
    room.clients.delete(ws);
    for (const c of room.clients) if (c.readyState === 1) c.send(JSON.stringify({ type: 'users', users: room.clients.size }));
  });
});

if (require.main === module) {
  const port = process.env.PORT || 8080;
  server.listen(port, () => console.log('listening on ' + port));
}
module.exports = { server, receive, getRoom };
