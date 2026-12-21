// Collects local Croatian data that browsers can't fetch directly (no CORS) into data/live.json.
// Runs in GitHub Actions every 30 minutes. Sources: DHMZ (meteo.hr / vrijeme.hr), credited in the app.
import { writeFile, readFile } from 'node:fs/promises';

const UA = { 'user-agent': 'istra-ribolov data collector (personal, non-commercial)' };
const get = async (url) => { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); };
const tags = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>|<${tag}(\\s[^>]*)?/>`, 'g'))].map(m => ({ attrs: m[1] || m[3] || '', body: (m[2] ?? '').trim() }));
const one = (xml, tag) => tags(xml, tag)[0]?.body ?? null;
const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const num = (s) => { const v = parseFloat(String(s ?? '').replace(',', '.')); return isNaN(v) ? null : v; };

async function seaTemps() {
  const x = await get('https://vrijeme.hr/more_n.xml');
  const date = one(x, 'Datum');
  const rows = tags(x, 'Podatci').map(r => ({ name: one(r.body, 'Postaja'), vals: tags(r.body, 'Termin').map(t => t.body) }));
  const hours = rows.shift().vals;
  return { date, stations: rows.map(r => {
    let last = null; r.vals.forEach((v, i) => { if (num(v) != null) last = { hour: hours[i], t: num(v) }; });
    return { name: r.name.replace(/\*$/, '').trim(), ...last };
  }).filter(s => s.t != null) };
}

async function observations() {
  const x = await get('https://vrijeme.hr/hrvatska_n.xml');
  const head = one(x, 'DatumTermin') || '';
  const date = one(head, 'Datum'), hour = one(head, 'Termin');
  return { date, hour, stations: tags(x, 'Grad').map(g => {
    const p = one(g.body, 'Podatci') || '';
    return { name: one(g.body, 'GradIme'), lat: num(one(g.body, 'Lat')), lon: num(one(g.body, 'Lon')),
      temp: num(one(p, 'Temp')), hum: num(one(p, 'Vlaga')), pres: num(one(p, 'Tlak')), presTend: num(one(p, 'TlakTend')),
      windDir: (one(p, 'VjetarSmjer') || '').trim() || null, windMs: num(one(p, 'VjetarBrzina')), wx: (one(p, 'Vrijeme') || '').trim() };
  }).filter(s => s.lat && s.lat > 44.3 && s.lat < 46 && s.lon > 13 && s.lon < 15.2) };
}

async function adriaticForecast() {
  const h = await get('https://meteo.hr/prognoze_e.php?section=prognoze_specp&param=jadran');
  const title = strip(h.match(/<h4>([\s\S]*?)<\/h4>/)?.[1] || '');
  const parts = [...h.matchAll(/<h5[^>]*>([\s\S]*?)<\/h5>\s*<div[^>]*>([\s\S]*?)<\/div>/g)]
    .map(m => ({ h: strip(m[1]), t: strip(m[2]) })).filter(p => p.t && !/Douglas|Beaufort/i.test(p.h));
  return { title, parts };
}

async function warnings() {
  const out = [];
  for (const day of ['today', 'tomorrow']) {
    const x = await get(`https://meteo.hr/upozorenja/cap_hr_${day}.xml`);
    for (const i of tags(x, 'info')) {
      const b = i.body, lang = one(b, 'language');
      if (lang && !/en/i.test(lang)) continue;
      const areas = tags(b, 'areaDesc').map(a => a.body).join(', ');
      if (!/istr|rije|kvarner|north(ern)? adriatic|sjeverni jadran/i.test(areas)) continue;
      out.push({ day, event: one(b, 'event'), severity: one(b, 'severity'), onset: one(b, 'onset'), expires: one(b, 'expires'), areas, text: strip(one(b, 'description') || '') });
    }
  }
  return out;
}

const result = { updated: new Date().toISOString(), source: 'DHMZ / meteo.hr' };
for (const [k, fn] of Object.entries({ sea: seaTemps, obs: observations, adriatic: adriaticForecast, warnings })) {
  try { result[k] = await fn(); } catch (e) { result[k + 'Error'] = String(e.message || e); }
}
let prev = null; try { prev = JSON.parse(await readFile('data/live.json', 'utf8')); } catch {}
const same = prev && JSON.stringify({ ...prev, updated: 0 }) === JSON.stringify({ ...result, updated: 0 });
if (!same) await writeFile('data/live.json', JSON.stringify(result, null, 1));
console.log(same ? 'no change' : 'written', Object.keys(result));
