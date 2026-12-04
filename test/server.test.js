const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
const { server } = require('../server.js');

function open(port, room) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws?room=${room}`);
    const q = []; const waiters = [];
    ws.on('message', (d) => { const m = JSON.parse(d); const w = waiters.shift(); if (w) w(m); else q.push(m); });
    const next = () => new Promise((r) => { const m = q.shift(); if (m) r(m); else waiters.push(r); });
    ws.on('open', () => resolve({ ws, next }));
  });
}

test('two websocket clients share a document and see each other\'s edits', async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const a = await open(port, 'r1');
  const init = await a.next();
  assert.deepStrictEqual([init.type, init.doc], ['init', '']);
  const b = await open(port, 'r1');
  assert.strictEqual((await b.next()).type, 'init');
  assert.strictEqual((await a.next()).users, 2);
  a.ws.send(JSON.stringify({ base: 0, ops: [{ t: 'i', p: 0, s: 'hello' }] }));
  assert.deepStrictEqual(await a.next(), { type: 'ack', n: 1 });
  const got = await b.next();
  assert.deepStrictEqual(got.ops, [{ t: 'i', p: 0, s: 'hello' }]);
  // b edits concurrently, based on revision 0 (has not applied a's op yet)
  b.ws.send(JSON.stringify({ base: 0, ops: [{ t: 'i', p: 0, s: 'X' }] }));
  await b.next(); // ack
  const fromB = await a.next();
  assert.deepStrictEqual(fromB.ops, [{ t: 'i', p: 5, s: 'X' }]);
  // a late joiner receives the merged document
  const c = await open(port, 'r1');
  assert.strictEqual((await c.next()).doc, 'helloX');
  // invalid messages are ignored
  a.ws.send('not json'); a.ws.send(JSON.stringify({ base: 99, ops: [] }));
  a.ws.close(); b.ws.close(); c.ws.close();
  await new Promise((r) => server.close(r));
});

test('health endpoint and static page', async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const h = await fetch(`http://localhost:${port}/health`);
  assert.deepStrictEqual(await h.json(), { status: 'ok' });
  const p = await fetch(`http://localhost:${port}/`);
  assert.match(await p.text(), /Collaborative Code Editor/);
  assert.strictEqual((await fetch(`http://localhost:${port}/../server.js`)).status, 404);
  await new Promise((r) => server.close(r));
});
