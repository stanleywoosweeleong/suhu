// Temporary diagnostic, round 2: official sources that do not sit behind the blacklist.
const E = q => encodeURIComponent(q);
const now = new Date(); const day = n => new Date(now - n * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const T = 'https://www.ncei.noaa.gov/thredds/dodsC/OisstBase/NetCDF/V2.1/AVHRR/';
const f = (n, s) => T + day(n).slice(0, 6) + '/oisst-avhrr-v02r01.' + day(n) + s + '.nc';
const SL = 'anom[0:1:0][0:1:0][320:8:400][200:8:440]';
const N = 'https://www.ncei.noaa.gov/erddap/griddap/ncdc_oisst_v2_avhrr_prelim_by_time_zlev_lat_lon.csv0?';
const box = '[(0.0)][(-10):8:(10)][(50):8:(110)]';
const U = [
  ['cw/nrt', 'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + E('anom[(last)]' + box)],
  ['ncei-erddap anom last-1', N + E('anom[last-1]' + box)],
  ['ncei-erddap anom last-3', N + E('anom[last-3]' + box)],
  ['ncei-erddap sst last', N + E('sst[last]' + box)],
  ['ncei-thredds catalog', 'https://www.ncei.noaa.gov/thredds/catalog/OisstBase/NetCDF/V2.1/AVHRR/' + day(2).slice(0, 6) + '/catalog.html'],
  ['ncei-thredds d1 prelim', f(1, '_preliminary') + '.ascii?' + E(SL)],
  ['ncei-thredds d2 prelim', f(2, '_preliminary') + '.ascii?' + E(SL)],
  ['ncei-thredds d3 prelim', f(3, '_preliminary') + '.ascii?' + E(SL)],
  ['ncei-files dir', 'https://www.ncei.noaa.gov/data/sea-surface-temperature-optimum-interpolation/v2.1/access/avhrr/' + day(2).slice(0, 6) + '/'],
  ['psl-thredds', 'https://psl.noaa.gov/thredds/dodsC/Datasets/noaa.oisst.v2.highres/sst.day.anom.' + now.getUTCFullYear() + '.nc.dds'],
];
(async () => { for (const [n, u] of U) {
  const t0 = Date.now(); let o;
  try { const r = await fetch(u, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'SUHU-monitor/1.0' } });
    const b = await r.text(); o = `HTTP ${r.status} len=${b.length} NaN=${(b.match(/NaN/g) || []).length} HEAD=${JSON.stringify(b.replace(/<[^>]+>\s*/g, ' ').slice(0, 420))} TAIL=${JSON.stringify(b.replace(/<[^>]+>\s*/g, ' ').slice(-420))}`;
  } catch (e) { o = 'THROW ' + e.message + ' ' + (e.cause ? e.cause.code || e.cause.message : ''); }
  console.log('R|', n, '|', (Date.now() - t0) + 'ms', o); await new Promise(r => setTimeout(r, 1200));
} })();
