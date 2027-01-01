// Temporary diagnostic, round 4: who can reach which NOAA centre right now, and how does it fail?
const d = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const E = encodeURIComponent;
const U = {
  ncei: 'https://www.ncei.noaa.gov/thredds/dodsC/OisstBase/NetCDF/V2.1/AVHRR/' + d(3).slice(0, 6) + '/oisst-avhrr-v02r01.' + d(3) + '_preliminary.nc.ascii?' + E('anom[0:1:0][0:1:0][320:8:400][200:8:440]'),
  nceihome: 'https://www.ncei.noaa.gov/robots.txt',
  coastwatch: 'https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg.csv0?' + E('anom[(last)][(0.0)][(-10):8:(10)][(50):8:(110)]'),
  cpc: 'https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices',
  enso: 'https://stanleywoosweeleong.github.io/enso/data/dmi.json',
};
(async () => { for (const k in U) { const t = Date.now(); let o;
  try { const r = await fetch(U[k], { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'SUHU-monitor/1.0' } }); const b = await r.text(); o = 'HTTP ' + r.status + ' len=' + b.length; }
  catch (e) { o = 'THROW ' + e.name + ' ' + e.message + ' cause=' + (e.cause ? (e.cause.code || e.cause.message) : ''); }
  console.log('R|' + k + ' ' + (Date.now() - t) + 'ms ' + o); } })();
