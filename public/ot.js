// Operational Transformation for plain text. Ops: {t:'i',p:pos,s:text} insert, {t:'d',p:pos,n:len} delete.
(function (root) {
  function apply(doc, op) {
    if (op.t === 'i') return doc.slice(0, op.p) + op.s + doc.slice(op.p);
    return doc.slice(0, op.p) + doc.slice(op.p + op.n);
  }
  // Transform op `a` so it applies after `b` has been applied. `aWins` breaks insert-insert ties at the same position.
  function transform(a, b, aWins) {
    if (a.t === 'i' && b.t === 'i') {
      if (a.p < b.p || (a.p === b.p && aWins)) return [a];
      return [{ t: 'i', p: a.p + b.s.length, s: a.s }];
    }
    if (a.t === 'i' && b.t === 'd') {
      if (a.p <= b.p) return [a];
      if (a.p >= b.p + b.n) return [{ t: 'i', p: a.p - b.n, s: a.s }];
      return [{ t: 'i', p: b.p, s: a.s }];
    }
    if (a.t === 'd' && b.t === 'i') {
      if (b.p >= a.p + a.n) return [a];
      if (b.p <= a.p) return [{ t: 'd', p: a.p + b.s.length, n: a.n }];
      // insert inside the deleted range: split the delete around it
      const left = b.p - a.p;
      return [{ t: 'd', p: a.p, n: left }, { t: 'd', p: a.p + b.s.length, n: a.n - left }];
    }
    // delete vs delete
    const aEnd = a.p + a.n, bEnd = b.p + b.n;
    if (aEnd <= b.p) return [a];
    if (a.p >= bEnd) return [{ t: 'd', p: a.p - b.n, n: a.n }];
    const start = Math.min(a.p, b.p);
    const overlap = Math.min(aEnd, bEnd) - Math.max(a.p, b.p);
    const n = a.n - overlap;
    if (n <= 0) return [];
    return [{ t: 'd', p: start, n }];
  }
  // Transform two op lists against each other. Returns [a', b'] such that apply(a, b') == apply(b, a').
  // aWins decides insert-insert ties at the same position (a goes first when true).
  function xform(a, b, aWins) {
    if (a.length === 0 || b.length === 0) return [a, b];
    if (a.length === 1 && b.length === 1) {
      return [transform(a[0], b[0], aWins), transform(b[0], a[0], !aWins)];
    }
    if (a.length > 1) {
      const [a1, b1] = xform([a[0]], b, aWins);
      const [a2, b2] = xform(a.slice(1), b1, aWins);
      return [a1.concat(a2), b2];
    }
    const [a1, b1] = xform(a, [b[0]], aWins);
    const [a2, b2] = xform(a1, b.slice(1), aWins);
    return [a2, b1.concat(b2)];
  }
  function applyAll(doc, ops) { return ops.reduce(apply, doc); }
  // Diff two strings into at most one delete + one insert (common prefix/suffix).
  function diff(oldText, newText) {
    let s = 0;
    while (s < oldText.length && s < newText.length && oldText[s] === newText[s]) s++;
    let eo = oldText.length, en = newText.length;
    while (eo > s && en > s && oldText[eo - 1] === newText[en - 1]) { eo--; en--; }
    const ops = [];
    if (eo > s) ops.push({ t: 'd', p: s, n: eo - s });
    if (en > s) ops.push({ t: 'i', p: s, s: newText.slice(s, en) });
    return ops;
  }
  // Client state machine: one in-flight op list, plus a buffer of later local ops.
  function Client(doc, send) { this.doc = doc; this.rev = 0; this.inflight = null; this.buffer = []; this.send = send; }
  Client.prototype.local = function (ops) {
    if (!ops.length) return;
    this.doc = applyAll(this.doc, ops);
    if (this.inflight === null) { this.inflight = ops; this.send({ base: this.rev, ops: ops }); }
    else this.buffer = this.buffer.concat(ops);
  };
  Client.prototype.remote = function (ops) {
    let r = xform(this.inflight || [], ops, false);
    const inflight = r[0];
    r = xform(this.buffer, r[1], false);
    this.inflight = this.inflight === null ? null : inflight;
    this.buffer = r[0];
    this.doc = applyAll(this.doc, r[1]);
    this.rev += ops.length;
  };
  Client.prototype.ack = function (n) {
    this.rev += n;
    this.inflight = null;
    if (this.buffer.length) { this.inflight = this.buffer; this.buffer = []; this.send({ base: this.rev, ops: this.inflight }); }
  };
  const api = { apply, applyAll, transform, xform, diff, Client };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OT = api;
})(typeof self !== 'undefined' ? self : this);
