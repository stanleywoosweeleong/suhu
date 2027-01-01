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

// 29 Dec 2026, 14:52 UTC: NCEI timed out and both ERDDAP hosts failed to connect.
const card = () => ({ sources: [['DMI (IOD)', 'a', 'b', 'live', 'just now', new Date(NOW - 13 * 3600000).toISOString()]],
                      drivers: [{ key: 'iod', value: '+0.00°C', asOf: '2026-12-27' }] });
const allDown = (u) => u.includes('psl.noaa.gov') ? [200, PSL_DEAD] : new TypeError('fetch failed');

test('a short NOAA outage: the later try in the same run brings the IOD back', () => at(async () => {
  let down = true; const waits = [], real = M.pause.ms;
  M.pause.ms = async (ms) => { waits.push(ms); if (ms >= 300000) down = false; };
  net(u => down ? allDown(u) : isNcei(u) ? [200, NCEI] : [500, '']);
  const data = card();
  await M.runDriver(data, 'iod', 'DMI', M.fetchDMI);
  assert.equal(data.sources[0][3], 'stale');
  await M.retryIodLater(data);
  M.pause.ms = real;
  assert.deepEqual(data.sources[0].slice(3, 5), ['live', 'just now']);
  assert.equal(data.drivers[0].asOf, '2026-12-25');
  assert.equal(waits.filter(w => w >= 300000).length, 1, 'stops as soon as one try works');
}));

test('a long outage still ends stale, with the old value, its date and its true age', () => at(async () => {
  net(allDown);
  const data = card();
  await M.runDriver(data, 'iod', 'DMI', M.fetchDMI);
  await M.retryIodLater(data);
  assert.deepEqual(data.sources[0].slice(3, 5), ['stale', '13 h ago']);
  assert.equal(data.drivers[0].value, '+0.00°C');
  assert.equal(data.drivers[0].asOf, '2026-12-27');
}));

test('a healthy run waits for nothing', () => at(async () => {
  net(u => isNcei(u) ? [200, NCEI] : [500, '']);
  const data = card();
  await M.runDriver(data, 'iod', 'DMI', M.fetchDMI);
  const n = calls.length;
  await M.retryIodLater(data);
  assert.equal(calls.length, n);
}));

// 31 Dec 2026, 14:13 UTC: NCEI's data service hung, ERDDAP was out of reach, and
// the ENSO Monitor app held the newest day NOAA had posted (29 Dec).
const isEnso = (u) => u.includes('/enso/data/dmi.json');
const saved = (o) => JSON.stringify({ ok: true, computed: true, value: 0.08, date: '2026-12-25', ...o });
const onlyEnso = (body) => (u) => isEnso(u) ? [200, body] : allDown(u);
const noWait = async () => { const real = M.pause.ms, w = []; M.pause.ms = async (ms) => { w.push(ms); }; return { w, undo: () => { M.pause.ms = real; } }; };

test('both NOAA routes out: the ENSO Monitor reading is used, with its own date and name', () => at(async () => {
  net(onlyEnso(saved()));
  const { patch } = await M.fetchDMI('2026-12-25');
  assert.equal(patch.value, '+0.08°C');
  assert.equal(patch.asOf, '2026-12-25');
  assert.match(patch.src, /2026-12-25 \(saved by ENSO Monitor\)/);
}));

test('NCEI down and this machine on the blacklist: the saved reading is used too', () => at(async () => {
  net(u => isEnso(u) ? [200, saved()] : isErd(u) ? [403, BLOCKED] : allDown(u));
  assert.equal((await M.fetchDMI()).patch.asOf, '2026-12-25');
  assert.equal(calls.filter(isErd).length, 1);
}));

test('a direct NOAA reading always wins over the saved one', () => at(async () => {
  net(u => isNcei(u) ? [503, ''] : isErd(u) ? [200, ERDDAP] : [200, saved({ value: 9 })]);
  assert.equal((await M.fetchDMI()).patch.value, '+0.20°C');
  assert.equal(calls.filter(isEnso).length, 0);
}));

test('a saved reading that is old, broken or from the future is refused', () => at(async () => {
  for (const bad of [saved({ date: '2026-12-23' }), saved({ date: '2026-12-30' }), saved({ date: 'x' }), saved({ ok: false }),
                     saved({ value: null }), saved({ value: '0.1' }), saved({ computed: false }), '<html>', 'null']) {
    net(onlyEnso(bad));
    await assert.rejects(M.fetchDMI(), /saved\/enso-monitor/, bad);
  }
}));

test('an older day never replaces a newer one on the card', () => at(async () => {
  net(onlyEnso(saved({ date: '2026-12-25' })));
  await assert.rejects(M.fetchDMI('2026-12-26'), /older than the 2026-12-26 reading already held/);
  net(u => isErd(u) && u.includes('Oisst21Agg') ? [200, ERDDAP.replaceAll('2026-12-25T', '2026-12-10T')] : allDown(u));
  await assert.rejects(M.fetchDMI('2026-12-25'), /older than/);
  assert.equal((await M.fetchDMI(null)).patch.asOf, '2026-12-10', 'with nothing held it is still better than nothing');
}));

test('whole run: card stays live through the 31 Dec outage, without waiting 20 minutes', () => at(async () => {
  const z = await noWait(); net(onlyEnso(saved()));
  const data = { ...card() }; data.drivers[0] = { key: 'iod', value: '+0.08°C', asOf: '2026-12-25', computed: true };
  await M.runDriver(data, 'iod', 'DMI', () => M.fetchDMI(M.heldIodDate(data)));
  await M.retryIodLater(data); z.undo();
  assert.equal(data.sources[0][3], 'live');
  assert.equal(z.w.filter(w => w >= 300000).length, 0);
}));
