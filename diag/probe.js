// Temporary diagnostic, round 3: run the repaired code on several runners.
const M = require('../fetch-data.js');
const real = fetch; const log = [];
globalThis.fetch = async (u, o) => { const r = await real(u, o); const b = await r.text(); log.push([String(u), r.status, b]); return new Response(b, { status: r.status }); };
(async () => {
  const cw = await fetch('https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + encodeURIComponent('anom[(last)][(0.0)][(-10):8:(10)][(50):8:(110)]'));
  console.log('R| old route:', cw.status);
  const csv = log[0][2]; log.length = 0;
  const r = await M.fetchDMI();
  console.log('R| fetchDMI:', JSON.stringify(r));
  const c = await M.dmiFromNcei(); console.log('R| ncei raw:', JSON.stringify(c));
  if (cw.status === 200) { const g = M.parseErddapGrid(csv); const t = M.parseThreddsGrid(log[log.length - 1][2]);
    const k = x => x.lat + ',' + x.lon; const a = new Map(g.rows.map(x => [k(x), x.v]));
    console.log('R| cells erddap', g.date, g.rows.length, 'ncei', t.date, t.rows.length, 'max diff', Math.max(...t.rows.map(x => Math.abs(x.v - a.get(k(x))))));
    console.log('R| CSV64 ' + require('zlib').gzipSync(csv).toString('base64')); }
  console.log('R| NC64 ' + require('zlib').gzipSync(log[log.length - 1][2]).toString('base64'));
})().catch(e => { console.log('R| THREW', e.message); process.exit(1); });
