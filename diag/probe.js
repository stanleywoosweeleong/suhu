// Temporary diagnostic, round 6: the prepared code on several runners. Writes nothing.
const M = require('../fetch-data.js');
(async () => { const t = Date.now();
  try { const r = await M.fetchDMI('2026-12-29'); console.log('R|OK ' + Math.round((Date.now() - t) / 1000) + 's ' + r.patch.value + ' ' + r.patch.src); }
  catch (e) { console.log('R|FAIL ' + Math.round((Date.now() - t) / 1000) + 's ' + e.message); } })();
