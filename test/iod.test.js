// IOD feed tests. Run with:  node --test test/iod.test.js
// The two fixtures are real replies for 25 Dec 2026, one from each NOAA server.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const M = require('../fetch-data.js');

const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const NCEI = fx('ncei-oisst-20261225.ascii.txt');
const ERDDAP = fx('erddap-oisst-20261225.csv');
const BLOCKED = 'Error {\n    code=403;\n    message="Forbidden: Access Forbidden -- Your IP address is on this ERDDAP\'s request blacklist.";\n}\n';
const PSL_DEAD = 'Date, DMI\n2026-06-01, 0.310\n2026-07-01, 0.420\n2026-08-01, -9999.000\n';

const NOW = Date.UTC(2026, 11, 27, 0, 45);
M.pause.ms = async () => {};               // no real waiting in tests
console.warn = console.error = () => {};
let calls;
function net(route) {
  calls = [];
  globalThis.fetch = async (u) => {
    calls.push(String(u));
    const r = route(String(u));
    if (r instanceof Error) throw r;
    return new Response(r[1], { status: r[0] });
  };
}
const at = (fn) => { const real = Date.now; Date.now = () => NOW; return Promise.resolve().then(fn).finally(() => { Date.now = real; }); };
const isNcei = (u) => u.includes('ncei.noaa.gov'), isErd = (u) => u.includes('pfeg.noaa.gov');

test('both NOAA servers give the same grid and the same DMI', () => {
  const a = M.parseThreddsGrid(NCEI), b = M.parseErddapGrid(ERDDAP);
  assert.equal(a.date, '2026-12-25');
  assert.equal(b.date, '2026-12-25');
  assert.equal(a.rows.length, b.rows.length);
  const k = new Map(b.rows.map(r => [r.lat + ',' + r.lon, r.v]));
  for (const r of a.rows) assert.equal(r.v, k.get(r.lat + ',' + r.lon));
});

test('THE BUG: runner on the ERDDAP blacklist still gets a live, correctly dated IOD', () => at(async () => {
  net(u => isErd(u) ? [403, BLOCKED] : isNcei(u) ? (u.includes('20261226') ? [404, ''] : [200, NCEI]) : [200, PSL_DEAD]);
  const { patch } = await M.fetchDMI();
  assert.equal(patch.value, '+0.20°C');
  assert.equal(patch.asOf, '2026-12-25');
  assert.equal(patch.adviceOk, true);
}));

test('NCEI down: ERDDAP takes over', () => at(async () => {
  net(u => isNcei(u) ? [503, 'busy'] : [200, ERDDAP]);
  const { patch } = await M.fetchDMI();
  assert.equal(patch.value, '+0.20°C');
  assert.match(patch.src, /nrt\/coastwatch/);
  assert.equal(calls.filter(isNcei).length, 3, 'a 5xx is retried twice, then given up');
}));

test('a one-off NCEI hiccup is retried, not passed over', () => at(async () => {
  let n = 0;
  net(u => isNcei(u) ? (n++ ? [200, NCEI] : new TypeError('fetch failed')) : [500, '']);
  assert.match((await M.fetchDMI()).patch.src, /nrt\/ncei/);
}));

test('everything down: throws, and the message names the real cause', () => at(async () => {
  net(u => isNcei(u) ? [503, ''] : isErd(u) ? [403, BLOCKED] : [200, PSL_DEAD]);
  await assert.rejects(M.fetchDMI(), e => /DMI chain stale: newest month 2026-07/.test(e.message)
    && /nrt\/ncei: HTTP 503/.test(e.message) && /nrt\/coastwatch: HTTP 403/.test(e.message));
  assert.equal(calls.filter(isErd).length, 1, 'a blocked address stops asking the servers that blocked it');
}));

test('a posted but blank day is skipped for the last real one, with that day\'s date', () => at(async () => {
  const blank = NCEI.replace(/^(\[0\]\[0\]\[\d+\]), .*$/gm, (_, i) => i + ', ' + Array(31).fill(-999).join(', ')).replace('17890.0', '17891.0');
  net(u => isNcei(u) ? [200, u.includes('20261226') ? blank : NCEI] : [500, '']);
  assert.equal((await M.fetchDMI()).patch.asOf, '2026-12-25');
}));

test('old data is never passed off as current: a month-old grid is refused', () => at(async () => {
  const old = NCEI.replace('17890.0', '17850.0');            // 15 Nov 2026
  net(u => isNcei(u) ? [200, old] : [200, PSL_DEAD]);
  await assert.rejects(M.fetchDMI(), /computed DMI 2026-11-15 is 42d old/);
}));

test('a changed file layout fails loudly instead of giving a wrong number', () => {
  assert.throws(() => M.parseThreddsGrid(NCEI.replace('Int16 anom', 'Float32 anom')), /unexpected layout/);
  assert.throws(() => M.parseThreddsGrid('<html>maintenance</html>'), /unexpected layout/);
});

test('a failed row says when it last refreshed, never "just now"', () => {
  const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const data = { sources: [['DMI (IOD)', 'a', 'b', 'live', 'just now', ago(9)]] };
  M.setSource(data, 'DMI', false);
  assert.deepEqual(data.sources[0].slice(3, 5), ['stale', '9 h ago']);
  const d2 = { sources: [['DMI (IOD)', 'a', 'b', 'stale', '9 h ago', ago(80)]] };
  M.setSource(d2, 'DMI', false);
  assert.equal(d2.sources[0][4], '3 d ago');
  M.setSource({ sources: [d2.sources[0] = ['DMI (IOD)', 'a', 'b', 'stale', 'x']] }, 'DMI', false);
  assert.equal(d2.sources[0][4], '\u2014', 'unknown stays unknown');
  const shared = { sources: [['Niño 3.4 / ONI', 'a', 'b', 'live', 'just now', ago(6)]] };
  M.setSource(shared, 'Niño', true); M.setSource(shared, 'Niño', false);
  assert.deepEqual(shared.sources[0].slice(3, 5), ['stale', '6 h ago']);
});
