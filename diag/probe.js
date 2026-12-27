// Temporary diagnostic: what do the IOD hosts actually answer from a runner?
const q = encodeURIComponent('anom[(last)][(0.0)][(-10):8:(10)][(50):8:(110)]');
const S = {
  'cw/nrt':   'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + q,
  'up/nrt':   'https://upwell.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + q,
  'cw/final': 'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg.csv0?' + q,
  'up/final': 'https://upwell.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg.csv0?' + q,
  'ncei/prelim': 'https://www.ncei.noaa.gov/erddap/griddap/ncdc_oisst_v2_avhrr_prelim_by_time_zlev_lat_lon.csv0?' + q,
};
const zz = ms => new Promise(r => setTimeout(r, ms));
async function one(name) {
  const t0 = Date.now();
  let out, ok = false;
  try {
    const r = await fetch(S[name], { signal: AbortSignal.timeout(40000), headers: { 'User-Agent': 'SUHU-monitor/1.0' } });
    const b = await r.text();
    const rows = b.split(/\r?\n/).map(l => l.split(',')).filter(c => c.length >= 5 && +c[4] > -9.98);
    ok = r.ok && rows.length > 100;
    const m = (a, z, w, e) => { const v = rows.filter(c => +c[2] >= a && +c[2] <= z && +c[3] >= w && +c[3] <= e).map(c => +c[4]); return v.reduce((x, y) => x + y, 0) / v.length; };
    out = ok ? `HTTP ${r.status} rows=${rows.length} date=${rows[0][0]} dmi=${(m(-10, 10, 50, 70) - m(-10, 0, 90, 110)).toFixed(3)}`
             : `HTTP ${r.status} server=${r.headers.get('server')} retry-after=${r.headers.get('retry-after')} len=${b.length} body=${JSON.stringify(b.slice(0, 400))}`;
  } catch (e) { out = 'THROW ' + e.name + ': ' + e.message + ' / ' + (e.cause ? (e.cause.code || e.cause.message) : ''); }
  console.log(new Date().toISOString().slice(11, 19), ok ? 'PASS' : 'FAIL', name, (Date.now() - t0) + 'ms', out);
  return ok;
}
(async () => {
  let todo = Object.keys(S);
  for (const wait of [0, 15, 45, 120, 180]) {
    if (!todo.length) break;
    if (wait) { console.log('-- waiting ' + wait + 's, retrying: ' + todo); await zz(wait * 1000); }
    const left = [];
    for (const n of todo) { if (!await one(n)) left.push(n); await zz(1500); }
    todo = left;
  }
  console.log('STILL FAILING: ' + (todo.join(' ') || 'none'));
})();
