const test = require('node:test');
const assert = require('node:assert');
const OT = require('../public/ot.js');
const { receive } = require('../server.js');

function rnd(n) { return Math.floor(Math.random() * n); }
function randomEdit(doc) {
  if (doc.length && Math.random() < 0.4) { const p = rnd(doc.length); return [{ t: 'd', p, n: 1 + rnd(Math.min(4, doc.length - p)) }]; }
  const s = 'abcxyz'.slice(rnd(3), 3 + rnd(3)) || 'q';
  return [{ t: 'i', p: rnd(doc.length + 1), s }];
}

test('transform: concurrent insert and delete converge (TP1) on random pairs', () => {
  for (let i = 0; i < 5000; i++) {
    const doc = 'hello world, this is text'.slice(0, 5 + rnd(20));
    const a = randomEdit(doc), b = randomEdit(doc);
    const [a2, b2] = OT.xform(a, b, true);
    assert.strictEqual(OT.applyAll(OT.applyAll(doc, a), b2), OT.applyAll(OT.applyAll(doc, b), a2));
  }
});

test('diff produces ops that rebuild the new text', () => {
  const pairs = [['', 'abc'], ['abc', ''], ['hello world', 'hello brave world'], ['aaaa', 'aa'], ['abcdef', 'abXYef']];
  for (const [o, n] of pairs) assert.strictEqual(OT.applyAll(o, OT.diff(o, n)), n);
});

test('three clients with random concurrent edits and delayed delivery converge with the server', () => {
  for (let round = 0; round < 200; round++) {
    const room = { doc: 'start', history: [], clients: new Set() };
    const clients = [];
    const toServer = [], toClient = [[], [], []];
    for (let i = 0; i < 3; i++) {
      const c = new OT.Client(room.doc, (msg) => toServer.push([i, msg]));
      clients.push(c);
    }
    const queueOut = () => {
      while (toServer.length && Math.random() < 0.7) {
        const [i, msg] = toServer.shift();
        const mine = receive(room, msg.base, msg.ops);
        toClient[i].push({ type: 'ack', n: mine.length });
        for (let j = 0; j < 3; j++) if (j !== i) toClient[j].push({ type: 'ops', ops: mine });
      }
      for (let j = 0; j < 3; j++) while (toClient[j].length && Math.random() < 0.6) {
        const m = toClient[j].shift();
        if (m.type === 'ack') clients[j].ack(m.n); else clients[j].remote(m.ops);
      }
    };
    for (let step = 0; step < 25; step++) {
      const i = rnd(3);
      clients[i].local(randomEdit(clients[i].doc));
      queueOut();
    }
    for (let k = 0; k < 500 && (toServer.length || toClient.some((q) => q.length)); k++) queueOut();
    for (const c of clients) assert.strictEqual(c.doc, room.doc, 'round ' + round);
  }
});
