// Temporary diagnostic, round 4: who can reach which NOAA centre right now, and how does it fail?
const d = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const E = encodeURIComponent;
const U = {
  ncei: 'https://www.ncei.noaa.gov/thredds/dodsC/OisstBase/NetCDF/V2.1/AVHRR/' + d(3).slice(0, 6) + '/oisst-avhrr-v02r01.' + d(3) + '_preliminary.nc.ascii?' + E('anom[0:1:0][0:1:0][320:8:400][200:8:440]'),
  nceierd: 'https://www.ncei.noaa.gov/erddap/griddap/ncdc_oisst_v2_avhrr_prelim_by_time_zlev_lat_lon.csv0?' + E('anom[last-3:1:last][(0.0)][(-10):8:(10)][(50):8:(110)]'),
  nceifile: 'https://www.ncei.noaa.gov/data/sea-surface-temperature-optimum-interpolation/v2.1/access/avhrr/' + d(3).slice(0, 6) + '/',
  coastwatch: 'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + E('anom[(last)][(0.0)][(-10):8:(10)][(50):8:(110)]'),
  cpc: 'https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices',
  enso: 'https://stanleywoosweeleong.github.io/enso/data/dmi.json',
};
(async () => { for (const k in U) { const t = Date.now(); let o;
  try { const r = await fetch(U[k], { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'SUHU-monitor/1.0' } }); const b = await r.text(); o = 'HTTP ' + r.status + ' len=' + b.length;
    if (k === 'nceierd' || k === 'coastwatch') { const by = {}; for (const l of b.split('\n')) { const c = l.split(','); if (c.length > 4) { const q = by[c[0].slice(0, 10)] = by[c[0].slice(0, 10)] || { w: [], e: [] }; const la = +c[2], lo = +c[3], v = +c[4]; if (v > -9.98) { if (Math.abs(la) <= 10 && lo >= 50 && lo <= 70) q.w.push(v); if (la >= -10 && la <= 0 && lo >= 90 && lo <= 110) q.e.push(v); } } }
      const m = x => x.reduce((a, b) => a + b, 0) / x.length; for (const t in by) o += ' ' + t + '=' + (m(by[t].w) - m(by[t].e)).toFixed(3) + '/' + by[t].w.length + '+' + by[t].e.length; } }
  catch (e) { o = 'THROW ' + e.name + ' ' + e.message + ' cause=' + (e.cause ? (e.cause.code || e.cause.message) : ''); }
  console.log('R|' + k + ' ' + (Date.now() - t) + 'ms ' + o); } })();
