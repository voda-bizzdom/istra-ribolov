'use strict';
/* Istra Ribolov: free fishing conditions for Istria.
   Tides: HHI harmonic constants. Local measurements: DHMZ, ARSO. Clouds: EUMETSAT. Weather: Open-Meteo with 2 km ICON-2I + ICON-D2.
   Data: Open-Meteo (weather + marine, no key), SunCalc (sun/moon, computed locally),
   RainViewer (radar), Esri/OSM/CARTO tiles, OpenSeaMap seamarks, EMODnet bathymetry. */
{
const $ = id => document.getElementById(id);
const TZ = 'Europe/Zagreb';
const PRESETS = [
  {n:'Umag', la:45.432, lo:13.505}, {n:'Novigrad', la:45.318, lo:13.545},
  {n:'Poreč', la:45.226, lo:13.585}, {n:'Vrsar', la:45.150, lo:13.592},
  {n:'Lim bay', la:45.133, lo:13.640}, {n:'Rovinj', la:45.080, lo:13.625},
  {n:'Fažana', la:44.925, lo:13.795}, {n:'Pula', la:44.870, lo:13.830},
  {n:'Premantura', la:44.795, lo:13.900}, {n:'Medulin', la:44.810, lo:13.945},
  {n:'Rabac', la:45.075, lo:14.160}, {n:'Plomin', la:45.120, lo:14.205}
];
const DAYN = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const COMP = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];

/* ---------- storage ---------- */
const store = {
  get(k, d){ try{ const v = localStorage.getItem('rib.'+k); return v==null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('rib.'+k, JSON.stringify(v)); }catch(e){} }
};

/* ---------- state ---------- */
const S = {
  loc: store.get('loc', PRESETS[2]),
  spots: store.get('spots', []),
  view: store.get('view', 'fish'),
  day: null, w: null, m: null, range: null,
  waveKind: 'wave', wKind: 'temp', base: store.get('base', 'sat'),
  ovl: Object.assign({seamarks:true, depth:false, contours:true, radar:false, clouds:false}, store.get('ovl', {}))
};

/* ---------- date helpers (device is assumed to be on Croatian time) ---------- */
const pad = n => String(n).padStart(2,'0');
const dkey = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today = () => dkey(new Date());
const addDays = (k, n) => { const d = new Date(k+'T12:00'); d.setDate(d.getDate()+n); return dkey(d); };
const hm = d => d && !isNaN(d) ? pad(d.getHours())+':'+pad(d.getMinutes()) : '–';
const hOf = d => d.getHours() + d.getMinutes()/60;
const dirTxt = deg => deg==null ? '–' : Math.round(deg)+'° '+COMP[Math.round(deg/22.5)%16];
const fmt = (v, dp=1) => v==null || isNaN(v) ? '–' : v.toFixed(dp).replace('.', ',');
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arrow = (deg) => `<svg class="arrow" viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 2 5 21l7-4 7 4z"/></svg>`;

let stT;
function status(msg, ms=2500){ const s=$('status'); s.textContent=msg; s.classList.add('show'); clearTimeout(stT); if(ms) stT=setTimeout(()=>s.classList.remove('show'), ms); }

/* ---------- data loading ---------- */
const W_H = 'temperature_2m,relative_humidity_2m,precipitation,weather_code,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index';
const HIRES = ['italia_meteo_arpae_icon_2i','icon_d2'];  // 2 km models that cover Istria
const MERGE = ['temperature_2m','relative_humidity_2m','precipitation','pressure_msl','cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','wind_speed_10m','wind_gusts_10m'];
const W_D = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant';
const M_H = 'wave_height,wave_direction,wave_period,wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl,invert_barometer_height';

function indexHourly(d){
  if(!d || !d.hourly) return d;
  d.idx = {}; d.hourly.time.forEach((t,i) => d.idx[t]=i);
  return d;
}
async function getJSON(url){
  const r = await fetch(url);
  if(!r.ok) throw new Error((await r.text()).slice(0,160));
  return r.json();
}
async function load(center){
  const {la, lo} = S.loc;
  let rangeW, rangeM;
  if(center){ // a date outside the default window: load a window around it
    const s = addDays(center,-7), e = addDays(center,7);
    rangeW = rangeM = `start_date=${s}&end_date=${e}`;
    S.range = {s, e};
  } else {
    rangeW = 'past_days=31&forecast_days=16'; rangeM = 'past_days=31&forecast_days=8';
    S.range = null;
  }
  status('Loading forecast…', 0);
  const common = `latitude=${la}&longitude=${lo}&timezone=${encodeURIComponent(TZ)}`;
  const wU = `https://api.open-meteo.com/v1/forecast?${common}&${rangeW}&hourly=${W_H}&daily=${W_D}&wind_speed_unit=kn`;
  const mU = `https://marine-api.open-meteo.com/v1/marine?${common}&${rangeM}&hourly=${M_H}&cell_selection=sea`;
  const hU = `https://api.open-meteo.com/v1/forecast?${common}&${center?rangeW:'past_days=31&forecast_days=3'}&hourly=${MERGE.join(',')},wind_direction_10m&models=${HIRES.join(',')}&wind_speed_unit=kn`;
  const [w, m, hr] = await Promise.allSettled([getJSON(wU), getJSON(mU), getJSON(hU)]);
  if(w.status==='fulfilled') S.w = indexHourly(mergeHires(w.value, hr.status==='fulfilled' ? hr.value : null));
  if(m.status==='fulfilled') S.m = indexHourly(m.value);
  if(w.status==='rejected' && m.status==='rejected'){
    status('No connection. Showing saved data.', 4000);
  } else {
    status('Updated '+hm(new Date()), 1500);
    if(!center) store.set('cache', {loc:S.loc, w:S.w, m:S.m, at:Date.now()});
  }
  if(S.m) S.tides = tideExtremes(S.m);
  loadLive();
}
/* measured local data: DHMZ (collected into data/live.json by a GitHub Action) and ARSO Koper (direct) */
async function loadLive(){
  try{ S.live = await getJSON('data/live.json?'+Math.floor(Date.now()/600e3)); }catch(e){}
  try{
    const x = new DOMParser().parseFromString(await (await fetch('https://www.arso.gov.si/xml/vode/hidro_podatki_zadnji.xml')).text(), 'text/xml');
    const p = [...x.querySelectorAll('postaja')].find(p => p.getAttribute('sifra')==='9350');
    if(p) S.koper = {t: parseFloat(p.querySelector('temp_vode')?.textContent), at: p.querySelector('datum')?.textContent};
  }catch(e){}
  if(['wave','weather'].includes(S.view)) render();
}

/* Replace the global blend with the average of the 2 km local models where they have data,
   and keep the spread between models for wind so the app can show how sure the forecast is. */
function mergeHires(w, h){
  if(!h || !h.hourly) return w;
  const idx = {}; h.hourly.time.forEach((t,i) => idx[t]=i);
  const H = w.hourly; H.local = H.time.map(()=>false); H.wind_lo = H.time.map(()=>null); H.wind_hi = H.time.map(()=>null);
  H.time.forEach((t, i) => {
    const j = idx[t]; if(j==null) return;
    MERGE.forEach(k => {
      const vals = HIRES.map(m => h.hourly[k+'_'+m]?.[j]).filter(v => v!=null);
      if(!vals.length) return;
      if(k==='wind_speed_10m'){ const all = vals.concat(H[k][i]!=null?[H[k][i]]:[]); H.wind_lo[i] = Math.min(...all); H.wind_hi[i] = Math.max(...all); }
      H[k][i] = vals.reduce((a,b)=>a+b,0)/vals.length; H.local[i] = true;
    });
    const d = HIRES.map(m => h.hourly['wind_direction_10m_'+m]?.[j]).find(v => v!=null);
    if(d!=null) H.wind_direction_10m[i] = d;
  });
  return w;
}

/* series for one day, 24 values (null where missing) */
function daySeries(d, key, day){
  if(!d || !d.hourly || !d.hourly[key]) return null;
  const out = [];
  for(let h=0; h<24; h++){ const i = d.idx[day+'T'+pad(h)+':00']; out.push(i==null ? null : d.hourly[key][i]); }
  return out.some(v => v!=null) ? out : null;
}
/* value interpolated at a Date */
function valueAt(d, key, date){
  if(!d || !d.hourly || !d.hourly[key]) return null;
  const base = new Date(date); base.setMinutes(0,0,0);
  const k0 = dkey(base)+'T'+pad(base.getHours())+':00';
  const i = d.idx[k0]; if(i==null) return null;
  const a = d.hourly[key][i], b = d.hourly[key][i+1];
  if(a==null) return null; if(b==null) return a;
  const f = date.getMinutes()/60; return a + (b-a)*f;
}

/* ---------- harmonic tide prediction ----------
   Official harmonic constants from the Croatian Hydrographic Institute (HHI), "Mijene 2026".
   Checked against HHI's printed Rovinj table (1-3 Jan 2026): within 2 min and 1 cm. */
const TIDE_ST = {
  rovinj: {n:'Rovinj (HHI standard port)', z0:49, c:{M2:[18.49,276.0],S2:[10.33,281.5],N2:[3.12,275.7],K2:[2.72,289.8],K1:[14.87,77.1],O1:[4.37,54.3],P1:[5.51,68.1]}},
  bakar:  {n:'Bakar (HHI standard port)', z0:33, c:{M2:[10.50,250.2],S2:[5.44,251.9],N2:[1.87,250.1],K2:[1.36,255.9],K1:[12.73,72.8],O1:[3.74,49.1],P1:[4.70,62.8]}}
};
const DOOD = {M2:[2,0,0,0,0],S2:[2,2,-2,0,0],N2:[2,-1,0,1,0],K2:[2,2,0,0,0],K1:[1,1,0,0,90],O1:[1,-1,0,0,-90],P1:[1,1,-2,0,-90]};
function tideStation(loc){
  if(loc.lo > 14.05) return {...TIDE_ST.bakar, dt:0, k:1, note:'Kvarner side: Bakar constants'};
  if(loc.la < 44.95) return {...TIDE_ST.rovinj, n:'Pula (HHI secondary port of Rovinj)', dt:-14, k:0.9, note:'Pula corrections: −14 min'};
  return {...TIDE_ST.rovinj, dt:0, k:1, note:''};
}
function nodal(k, N){
  const c=Math.cos, sn=Math.sin, r=N*Math.PI/180;
  switch(k){
    case 'M2': case 'N2': return [1.0004-0.0373*c(r)+0.0002*c(2*r), -2.14*sn(r)];
    case 'K1': return [1.006+0.115*c(r)-0.0088*c(2*r)+0.0006*c(3*r), -8.86*sn(r)+0.68*sn(2*r)-0.07*sn(3*r)];
    case 'O1': return [1.0089+0.1871*c(r)-0.0147*c(2*r)+0.0014*c(3*r), 10.8*sn(r)-1.34*sn(2*r)+0.19*sn(3*r)];
    case 'K2': return [1.0241+0.2863*c(r)+0.0083*c(2*r)-0.0015*c(3*r), -17.74*sn(r)+0.68*sn(2*r)-0.04*sn(3*r)];
    default: return [1, 0];
  }
}
/* height in metres relative to mean sea level at time ms (epoch ms) */
function tideAt(ms, st){
  const t = ms - st.dt*60e3 + 3600e3; // HHI phases are referred to CET
  const T = (t/86400000 + 2440587.5 - 2451545)/36525;
  const sM = 218.3164477+481267.88123421*T, hS = 280.46646+36000.76983*T, p = 83.3532465+4069.0137287*T, N = 125.04452-1934.136261*T;
  const d = new Date(t), ut = d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600;
  const tau = 15*ut + hS - sM;
  let z = 0;
  for(const k in st.c){ const [H,g] = st.c[k], D = DOOD[k];
    const V = D[0]*tau + D[1]*sM + D[2]*hS + D[3]*p + D[4];
    const [f,u] = nodal(k, N); z += f*H*Math.cos((V+u-g)*Math.PI/180); }
  return z*st.k/100;
}
/* extremes for a local day, found at 1-minute resolution */
function tideDay(day, st){
  const t0 = new Date(day+'T00:00').getTime(), pts = [], ex = [];
  for(let m=0; m<=1440; m+=10) pts.push({x:m/60, y:tideAt(t0+m*60e3, st)});
  let prev = tideAt(t0-60e3, st), cur = tideAt(t0, st);
  for(let m=1; m<=1441; m++){ const nx = tideAt(t0+m*60e3, st);
    if((cur>prev && cur>=nx) || (cur<prev && cur<=nx)) ex.push({t:new Date(t0+(m-1)*60e3), v:cur, hi:cur>prev});
    prev = cur; cur = nx; }
  return {pts, ex: ex.filter(e => dkey(e.t)===day)};
}
function nextTide(st){
  const now = Date.now(); let prev = tideAt(now, st), cur = tideAt(now+60e3, st);
  for(let m=2; m<1500; m++){ const nx = tideAt(now+m*60e3, st);
    if((cur>prev && cur>=nx) || (cur<prev && cur<=nx)) return {t:new Date(now+(m-1)*60e3), v:cur, hi:cur>prev};
    prev = cur; cur = nx; }
  return null;
}

/* ---------- tides (model) ---------- */
function tideExtremes(m){
  const t = m.hourly.time, v = m.hourly.sea_level_height_msl, out = [];
  if(!v) return out;
  for(let i=1; i<v.length-1; i++){
    const a=v[i-1], b=v[i], c=v[i+1];
    if(a==null||b==null||c==null) continue;
    const hi = b>a && b>=c, lo = b<a && b<=c;
    if(!hi && !lo) continue;
    const den = a-2*b+c; const off = den ? clamp(0.5*(a-c)/den, -0.5, 0.5) : 0;
    const val = b - 0.25*(a-c)*off;
    const d = new Date(t[i]); d.setMinutes(d.getMinutes()+Math.round(off*60));
    out.push({t:d, v:val, hi});
  }
  return out;
}

/* ---------- sun / moon / solunar ---------- */
function astro(day){
  const {la, lo} = S.loc;
  const d0 = new Date(day+'T00:00'), noon = new Date(day+'T12:00');
  const sun = SunCalc.getTimes(noon, la, lo);
  const mt = SunCalc.getMoonTimes(d0, la, lo);
  const ill = SunCalc.getMoonIllumination(noon);
  const alt = [], majors = [];
  for(let i=-1; i<=145; i++){
    const t = new Date(d0.getTime()+i*600e3);
    alt.push({t, a: SunCalc.getMoonPosition(t, la, lo).altitude});
  }
  for(let i=1; i<alt.length-1; i++){
    const p=alt[i-1].a, c=alt[i].a, n=alt[i+1].a;
    if(alt[i].t < d0 || hOf(alt[i].t) < 0 || alt[i].t.getDate() !== d0.getDate()) continue;
    if(c>p && c>=n) majors.push({t:alt[i].t, kind:'overhead'});
    if(c<p && c<=n) majors.push({t:alt[i].t, kind:'underfoot'});
  }
  const minors = [mt.rise, mt.set].filter(Boolean).map(t => ({t}));
  return {sun, mt, ill, alt: alt.slice(1,146), majors, minors,
          pos: SunCalc.getMoonPosition(noon, la, lo)};
}
const gauss = (dt, s) => Math.exp(-(dt*dt)/(2*s*s));
function fishDay(day){
  const A = astro(day);
  const lv = daySeries(S.m, 'sea_level_height_msl', day);
  const wind = daySeries(S.w, 'wind_speed_10m', day);
  const gust = daySeries(S.w, 'wind_gusts_10m', day);
  const wave = daySeries(S.m, 'wave_height', day);
  const prec = daySeries(S.w, 'precipitation', day);
  // pressure trend needs the 3 hours before midnight too
  const pres = [];
  for(let h=-3; h<24; h++){ const d=new Date(day+'T00:00'); d.setHours(h); pres.push(valueAt(S.w,'pressure_msl',d)); }
  // tide movement 0..1 relative to the strongest flow of the day
  let rates = null;
  { const st = tideStation(S.loc), t0 = new Date(day+'T00:00').getTime();
    rates = Array.from({length:24}, (_,h) => Math.abs(tideAt(t0+(h+0.5)*3600e3, st) - tideAt(t0+(h-0.5)*3600e3, st)));
    const mx = Math.max(...rates, 0.01); rates = rates.map(r => r/mx); }
  if(!rates && lv){ rates = lv.map((v,i) => { const a=lv[Math.max(0,i-1)], b=lv[Math.min(23,i+1)]; return v==null||a==null||b==null ? null : Math.abs(b-a)/2; });
    const mx = Math.max(...rates.filter(x=>x!=null), 0.01); rates = rates.map(r => r==null ? 0.5 : r/mx); }
  const phase = A.ill.fraction; // 0 new .. 1 full
  const phaseF = 0.85 + 0.3*Math.abs(phase-0.5)*2;
  const sr = A.sun.sunrise, ss = A.sun.sunset;
  const pts = [];
  let sumParts = {sol:0, light:0, tide:0, weather:0}, n=0;
  for(let q=0; q<=96; q++){
    const h = q/4; const hi = Math.min(23, Math.floor(h));
    let sol = 0;
    A.majors.forEach(M => sol = Math.max(sol, gauss(h-hOf(M.t), 0.75)));
    A.minors.forEach(M => { if(M.t.getDate()===new Date(day+'T12:00').getDate()) sol = Math.max(sol, 0.6*gauss(h-hOf(M.t), 0.45)); });
    let light = 0;
    if(sr && !isNaN(sr)) light = Math.max(light, gauss(h-hOf(sr)+0.25, 0.8));
    if(ss && !isNaN(ss)) light = Math.max(light, gauss(h-hOf(ss)-0.25, 0.8));
    const tide = rates ? rates[hi] : 0.5;
    let wm = 1;
    const wk = wind && wind[hi], gk = gust && gust[hi], wv = wave && wave[hi], pr = prec && prec[hi];
    if(wk!=null){ if(wk>28) wm*=0.55; else if(wk>20) wm*=0.75; else if(wk>14) wm*=0.9; }
    if(gk!=null && gk>35) wm*=0.85;
    if(wv!=null){ if(wv>2) wm*=0.7; else if(wv>1.3) wm*=0.85; }
    if(pr!=null && pr>4) wm*=0.85;
    const p0 = pres[hi], p3 = pres[hi+3];
    if(p0!=null && p3!=null){ const dp = p3-p0; if(dp<-0.8 && dp>-4) wm*=1.06; else if(dp<=-4) wm*=0.85; else if(dp>2) wm*=0.9; }
    const raw = 0.28 + 0.32*sol + 0.22*light + 0.18*tide;
    const score = clamp(Math.round(raw*phaseF*wm*100), 0, 100);
    pts.push({h, score});
    if(q%4===0){ sumParts.sol+=sol; sumParts.light+=light; sumParts.tide+=tide; sumParts.weather+=wm; n++; }
  }
  const scores = pts.map(p=>p.score).sort((a,b)=>b-a);
  const top = scores.slice(0,12).reduce((a,b)=>a+b,0)/12;
  const mean = scores.reduce((a,b)=>a+b,0)/scores.length;
  const day_score = Math.round(top*0.6 + mean*0.4);
  return {A, pts, score: day_score, phaseF, parts:{
    sol: sumParts.sol/n, light: sumParts.light/n, tide: rates ? sumParts.tide/n : null, weather: sumParts.weather/n }};
}
const label = s => s>=75 ? ['Excellent activity',4] : s>=58 ? ['Good activity',3] : s>=42 ? ['Average activity',2] : ['Low activity',1];

/* ---------- SVG chart ---------- */
function smoothPath(P){
  if(P.length<2) return '';
  let d = `M${P[0][0]},${P[0][1]}`;
  for(let i=0; i<P.length-1; i++){
    const p0=P[i-1]||P[i], p1=P[i], p2=P[i+1], p3=P[i+2]||p2;
    const c1=[p1[0]+(p2[0]-p0[0])/6, p1[1]+(p2[1]-p0[1])/6], c2=[p2[0]-(p3[0]-p1[0])/6, p2[1]-(p3[1]-p1[1])/6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
/* series: [{x:hours, y}], opts: {min,max,ticks:[], fmt, color, fill, now, bars, extra(svgFns)} */
function chart(el, series, o){
  const W = el.clientWidth || 340, H = el.clientHeight || 220;
  const L = o.left ?? 38, R = 8, T = 16, B = 22;
  const iw = W-L-R, ih = H-T-B;
  const all = series.flatMap(s => s.pts.map(p=>p.y)).filter(v=>v!=null);
  if(!all.length){ el.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><text x="${W/2}" y="${H/2}" text-anchor="middle">No data for this day</text></svg>`; return; }
  let mn = o.min ?? Math.min(...all), mx = o.max ?? Math.max(...all);
  if(o.pad){ const p=(mx-mn)*o.pad || 1; if(o.min==null) mn-=p; if(o.max==null) mx+=p; }
  if(mx===mn) mx = mn+1;
  const X = h => L + iw*h/24, Y = v => T + ih*(1-(v-mn)/(mx-mn));
  let g = '';
  for(let h=0; h<=24; h+=4){ g += `<line x1="${X(h)}" x2="${X(h)}" y1="${T}" y2="${T+ih}" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="3 4"/>`;
    if(h>0 && h<24) g += `<text x="${X(h)}" y="${H-5}" text-anchor="middle">${pad(h)}:00</text>`; }
  const ticks = o.ticks || [mn, (mn+mx)/2, mx];
  ticks.forEach(t => { g += `<line x1="${L}" x2="${W-R}" y1="${Y(t)}" y2="${Y(t)}" stroke="currentColor" stroke-opacity=".12"/><text x="${L-5}" y="${Y(t)+4}" text-anchor="end">${(o.fmt||(v=>fmt(v,0)))(t)}</text>`; });
  if(o.zero && mn<0 && mx>0) g += `<line x1="${L}" x2="${W-R}" y1="${Y(0)}" y2="${Y(0)}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="4 4"/>`;
  series.forEach((s, si) => {
    const P = s.pts.filter(p=>p.y!=null).map(p=>[X(p.x), Y(p.y)]);
    if(!P.length) return;
    if(s.bars){ const bw = Math.max(2, iw/24-3); s.pts.forEach(p => { if(p.y) g += `<rect x="${X(p.x)-bw/2+iw/48}" y="${Y(p.y)}" width="${bw}" height="${Y(mn)-Y(p.y)}" rx="2" fill="${s.color}" opacity=".85"/>`; }); return; }
    const path = smoothPath(P);
    if(s.fill){ const id='g'+Math.random().toString(36).slice(2,7);
      g += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`;
      g += `<path d="${path}L${P[P.length-1][0]},${T+ih}L${P[0][0]},${T+ih}Z" fill="url(#${id})"/>`; }
    g += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="${s.width||2.5}" ${s.dash?`stroke-dasharray="${s.dash}"`:''} stroke-linejoin="round" stroke-linecap="round"/>`;
  });
  if(o.extra) g += o.extra(X, Y, T, ih);
  if(o.now!=null){
    const s0 = series[0].pts, i = Math.floor(o.now*(s0.length-1)/24);
    const a = s0[i], b = s0[i+1] || a;
    let ny = null; if(a && a.y!=null && b && b.y!=null){ const f=(o.now-a.x)/((b.x-a.x)||1); ny = a.y+(b.y-a.y)*f; }
    g += `<line x1="${X(o.now)}" x2="${X(o.now)}" y1="${T-6}" y2="${T+ih}" stroke="currentColor" stroke-opacity=".55"/>`;
    if(ny!=null && !o.noDot) g += `<circle cx="${X(o.now)}" cy="${Y(ny)}" r="6" fill="${o.dot||'#ff7a2f'}" stroke="#fff" stroke-width="2.5"/>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="color:${o.ink||'currentColor'}">${g}</svg>`;
}
const nowH = day => day===today() ? hOf(new Date()) : null;

/* ---------- icons ---------- */
const IC = {
  sun:'<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="12" fill="#ffc531"/><g stroke="#ffc531" stroke-width="4" stroke-linecap="round"><path d="M32 6v8M32 50v8M6 32h8M50 32h8M13.6 13.6l5.7 5.7M44.7 44.7l5.7 5.7M13.6 50.4l5.7-5.7M44.7 19.3l5.7-5.7"/></g></svg>',
  part:'<svg viewBox="0 0 64 64"><circle cx="24" cy="24" r="10" fill="#ffc531"/><g stroke="#ffc531" stroke-width="3.5" stroke-linecap="round"><path d="M24 4v6M4 24h6M10 10l4 4M38 10l-4 4"/></g><path d="M20 52a10 10 0 0 1 1-20 13 13 0 0 1 25 3 8.5 8.5 0 0 1-1 17z" fill="#c9d3dd"/></svg>',
  cloud:'<svg viewBox="0 0 64 64"><path d="M16 50a11 11 0 0 1 1-22 15 15 0 0 1 29 4 9 9 0 0 1-1 18z" fill="#b8c4cf"/></svg>',
  fog:'<svg viewBox="0 0 64 64"><path d="M16 38a10 10 0 0 1 1-20 14 14 0 0 1 27 4 8 8 0 0 1-1 16z" fill="#c4ced8"/><g stroke="#9fb0bf" stroke-width="4" stroke-linecap="round"><path d="M12 46h40M18 54h28"/></g></svg>',
  rain:'<svg viewBox="0 0 64 64"><path d="M16 40a11 11 0 0 1 1-22 15 15 0 0 1 29 4 9 9 0 0 1-1 18z" fill="#aab6c2"/><g stroke="#3d8be0" stroke-width="4" stroke-linecap="round"><path d="M22 46l-3 8M33 46l-3 8M44 46l-3 8"/></g></svg>',
  storm:'<svg viewBox="0 0 64 64"><path d="M16 38a11 11 0 0 1 1-22 15 15 0 0 1 29 4 9 9 0 0 1-1 18z" fill="#8e9aa6"/><path d="M34 38l-8 13h7l-4 11 12-16h-7l4-8z" fill="#ffc531"/></svg>',
  snow:'<svg viewBox="0 0 64 64"><path d="M16 40a11 11 0 0 1 1-22 15 15 0 0 1 29 4 9 9 0 0 1-1 18z" fill="#c4ced8"/><g fill="#7fb6ec"><circle cx="22" cy="50" r="3"/><circle cx="32" cy="56" r="3"/><circle cx="42" cy="50" r="3"/></g></svg>'
};
function wIcon(code){
  if(code==null) return IC.cloud;
  if(code<=1) return IC.sun; if(code<=2) return IC.part; if(code===3) return IC.cloud;
  if(code===45||code===48) return IC.fog; if(code>=95) return IC.storm;
  if((code>=71&&code<=77)||code===85||code===86) return IC.snow;
  return IC.rain;
}
const WTXT = c => c==null?'':c<=1?'Clear':c<=2?'Partly cloudy':c===3?'Overcast':c<=48?'Fog':c<=57?'Drizzle':c<=67?'Rain':c<=77?'Snow':c<=82?'Showers':c<=86?'Snow showers':'Thunderstorm';
const bft = kn => kn==null?'–':[1,4,7,11,17,22,28,34,41,48,56,64].findIndex(x=>kn<x) === -1 ? 12 : [1,4,7,11,17,22,28,34,41,48,56,64].findIndex(x=>kn<x);

/* ---------- day strip ---------- */
function dataRange(){
  const t = (S.w && S.w.hourly.time) || [];
  return t.length ? [t[0].slice(0,10), t[t.length-1].slice(0,10)] : [addDays(today(),-31), addDays(today(),15)];
}
function renderDays(){
  const [a, b] = dataRange(), el = $('days'), td = today();
  const marine = S.m && S.m.hourly.time; const mEnd = marine ? marine[marine.length-1].slice(0,10) : null;
  let h = '', k = a;
  while(k <= b){
    const d = new Date(k+'T12:00');
    const nodata = (S.view==='tide'||S.view==='wave') && mEnd && k>mEnd;
    h += `<button data-d="${k}" class="${k===S.day?'on':''} ${k<td?'past':''} ${nodata?'nodata':''}"><b>${d.getDate()}</b><span>${k===td?'Today':DAYN[d.getDay()]}</span></button>`;
    k = addDays(k, 1);
  }
  el.innerHTML = h;
  const on = el.querySelector('.on'); if(on) on.scrollIntoView({inline:'center', block:'nearest'});
}

/* ---------- views ---------- */
const TITLES = {fish:'Fish activity', tide:'Tides', wave:'Waves & sea', weather:'Weather', sun:'Sun & moon', map:'Map'};
function render(){
  $('title').textContent = TITLES[S.view];
  $('locName').textContent = S.loc.n;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id==='v-'+S.view));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v===S.view));
  document.body.classList.toggle('mapmode', S.view==='map');
  if(S.view==='map'){ initMap(); setTimeout(()=>{ map.invalidateSize(); setHeading(S.heading||0, !S.heading); }, 50); return; }
  renderDays();
  try{ ({fish:renderFish, tide:renderTide, wave:renderWave, weather:renderWeather, sun:renderSun})[S.view](); }
  catch(e){ console.error(e); status('Could not draw this view: '+e.message, 5000); }
}

function gauge(score, stars){
  const r=70, c=2*Math.PI*r; let ticks='';
  for(let i=0;i<60;i++){ const a=i/60*2*Math.PI-Math.PI/2, on=i/60<score/100;
    ticks += `<line x1="${85+Math.cos(a)*62}" y1="${85+Math.sin(a)*62}" x2="${85+Math.cos(a)*78}" y2="${85+Math.sin(a)*78}" stroke="#fff" stroke-opacity="${on?1:.25}" stroke-width="3" stroke-linecap="round"/>`; }
  const st = '★'.repeat(stars)+'<tspan opacity=".3">'+'★'.repeat(4-stars)+'</tspan>';
  return `<svg viewBox="0 0 170 170">${ticks}<text x="85" y="98" text-anchor="middle" font-size="50" font-weight="300" fill="#fff">${score}</text><text x="85" y="124" text-anchor="middle" font-size="16" fill="#fff">${st}</text></svg>`;
}
function renderFish(){
  const F = fishDay(S.day), [lbl, stars] = label(F.score);
  $('gauge').innerHTML = gauge(F.score, stars);
  $('fishLabel').textContent = lbl;
  const el = $('fishChart');
  chart(el, [{pts:F.pts.map(p=>({x:p.h, y:p.score})), color:'#ffffff', fill:true, width:3}], {
    min:0, max:100, ticks:[20,50,80], fmt:v=>({20:'Low',50:'Mid',80:'High'})[v], left:40, ink:'#cfe4f8', now:nowH(S.day), dot:'#ff5a4a',
    extra:(X,Y,T,ih)=>{
      let s=''; const sr=F.A.sun.sunrise, ss=F.A.sun.sunset;
      if(sr&&!isNaN(sr)&&ss&&!isNaN(ss)){ s += `<rect x="${X(0)}" y="${T}" width="${X(hOf(sr))-X(0)}" height="${ih}" fill="#001a33" opacity=".25"/><rect x="${X(hOf(ss))}" y="${T}" width="${X(24)-X(hOf(ss))}" height="${ih}" fill="#001a33" opacity=".25"/>`; }
      return s;
    }
  });
  const win = (t, m) => hm(new Date(t.getTime()-m*60e3))+' – '+hm(new Date(t.getTime()+m*60e3));
  $('major').innerHTML = F.A.majors.map(M => `<div>${win(M.t,75)}</div>`).join('') || '–';
  $('minor').innerHTML = F.A.minors.map(M => `<div>${win(M.t,45)}</div>`).join('') || '–';
  const P = F.parts, rows = [
    ['Moon (solunar)', P.sol/0.6], ['Dawn / dusk', P.light/0.35], ['Tide movement', P.tide],
    ['Moon phase', (F.phaseF-0.85)/0.3], ['Weather & sea', P.weather/1.06]];
  $('fishWhy').innerHTML = rows.map(([n,v]) => v==null ? `<div><span>${n}</span><i></i><span>no data</span></div>` :
    `<div><span>${n}</span><i><u style="width:${clamp(v,0,1)*100}%"></u></i><span>${Math.round(clamp(v,0,1)*100)}%</span></div>`).join('');
}

function renderTide(){
  const st = tideStation(S.loc), D = tideDay(S.day, st);
  const lv = daySeries(S.m, 'sea_level_height_msl', S.day);
  const model = lv ? lv.map((y,h)=>({x:h,y})) : [];
  chart($('tideChart'), [{pts:D.pts, color:'#1673c4', fill:true}, {pts:model, color:'#ff7a2f', dash:'5 5', width:1.6}], {pad:.15, zero:true, fmt:v=>fmt(v,1)+' m', left:46, now:nowH(S.day),
    dot:'#fff', extra:(X,Y)=>D.ex.map(e=>`<circle cx="${X(hOf(e.t))}" cy="${Y(e.v)}" r="4" fill="${e.hi?'#1673c4':'#ff7a2f'}"/>`).join('')});
  const row = e => `<div>${hm(e.t)}<span>${fmt(e.v,2)} m</span></div>`;
  $('lows').innerHTML = D.ex.filter(e=>!e.hi).map(row).join('') || '–';
  $('highs').innerHTML = D.ex.filter(e=>e.hi).map(row).join('') || '–';
  const now = Date.now(), cur = tideAt(now, st), rate = (tideAt(now+30*60e3, st)-cur)*2*100;
  const ib = valueAt(S.m, 'invert_barometer_height', new Date());
  $('tideNow').textContent = fmt(cur,2)+' m';
  $('tideDir').innerHTML = rate<0 ? '↓ Falling' : '↑ Rising';
  $('tideRate').textContent = (rate>0?'+':'')+fmt(rate,0)+' cm/h';
  const nx = nextTide(st);
  if(nx){ const mins = Math.round((nx.t-now)/60e3);
    $('nextTideLbl').textContent = nx.hi ? 'Next high' : 'Next low';
    $('nextTide').textContent = `${Math.floor(mins/60)} h ${mins%60} min`; }
  $('tideSrc').innerHTML = `Blue: astronomical tide from ${esc(st.n)} harmonic constants (Croatian Hydrographic Institute). ${st.note?esc(st.note)+'. ':''}`+
    `Dashed orange: Copernicus ocean model, which also includes wind and pressure.`+
    (ib!=null ? ` Air pressure is moving the sea <b>${ib>=0?'up':'down'} about ${Math.abs(Math.round(ib*100))} cm</b> right now.` : '')+
    ` Heights are relative to mean sea level (HHI chart datum is ${fmt(st.z0/100,2)} m lower). Not for navigation.`;
}

function renderWave(){
  const now = new Date();
  const sst = valueAt(S.m, 'sea_surface_temperature', now);
  const cv = valueAt(S.m, 'ocean_current_velocity', now), cd = valueAt(S.m, 'ocean_current_direction', now);
  $('sst').textContent = sst==null ? '–' : fmt(sst,1)+'°';
  const ms = measuredSea();
  $('sstMeas').innerHTML = ms.length ? ms.map(m => `<div><span>${esc(m.n)}</span><b>${fmt(m.t,1)}°</b><small>${esc(m.when)}</small></div>`).join('') : '<small>No measurements loaded yet</small>';
  $('cur').textContent = cv==null ? '–' : fmt(cv/3.6,2)+' m/s';
  $('curDir').innerHTML = cd==null ? '' : `towards ${dirTxt(cd)} ${arrow(cd)}`;
  const k = S.waveKind;
  document.querySelectorAll('#waveSeg button').forEach(b=>b.classList.toggle('on', b.dataset.k===k));
  const hs = daySeries(S.m, k+'_height', S.day), ps = daySeries(S.m, k+'_period', S.day), ds = daySeries(S.m, k+'_direction', S.day);
  const at = S.day===today() ? now.getHours() : 12;
  $('wvLbl').textContent = S.day===today() ? 'Height now' : 'Height at noon';
  $('wvH').textContent = hs && hs[at]!=null ? fmt(hs[at],1)+' m' : '–';
  $('wvP').textContent = ps && ps[at]!=null ? fmt(ps[at],0)+' s' : '–';
  $('wvD').innerHTML = ds && ds[at]!=null ? dirTxt(ds[at])+' '+arrow(ds[at]+180) : '–';
  const mx = hs ? Math.max(0.5, ...hs.filter(v=>v!=null))*1.25 : 1;
  chart($('waveChart'), [{pts: hs ? hs.map((y,h)=>({x:h,y})) : [], color:'#1673c4', fill:true}], {min:0, max:mx, fmt:v=>fmt(v,1)+' m', left:44, now:nowH(S.day),
    extra:(X,Y)=> ds && hs ? [2,8,14,20].map(h => ds[h]==null||hs[h]==null ? '' : `<g transform="translate(${X(h)},${Y(hs[h])-16}) rotate(${ds[h]+180})"><path d="M0,-7 L5,6 L0,3 L-5,6Z" fill="#1673c4"/></g>`).join('') : ''});
}

const SEA_ST = {'Rovinj-Sv.Ivan n/p':[45.044,13.616], 'Pula':[44.87,13.84], 'Opatija':[45.33,14.31], 'Malinska':[45.12,14.53], 'Mali Losinj':[44.53,14.47]};
const distKm = (a,b,c,d) => Math.hypot((a-c)*111, (b-d)*111*Math.cos(a*Math.PI/180));
function measuredSea(){
  const out = [];
  if(S.koper && !isNaN(S.koper.t)) out.push({n:'Koper (ARSO)', t:S.koper.t, when:(S.koper.at||'').slice(11), d:distKm(S.loc.la,S.loc.lo,45.548,13.724)});
  (S.live?.sea?.stations||[]).forEach(s => { const p = SEA_ST[s.name]; if(p) out.push({n:s.name.replace(' n/p','')+' (DHMZ)', t:s.t, when:s.hour+':00', d:distKm(S.loc.la,S.loc.lo,p[0],p[1])}); });
  return out.sort((a,b)=>a.d-b.d).slice(0,3);
}
function renderLive(){
  const L = S.live;
  const ob = (L?.obs?.stations||[]).map(s => ({...s, d:distKm(S.loc.la,S.loc.lo,s.lat,s.lon)})).sort((a,b)=>a.d-b.d).slice(0,4);
  $('obs').innerHTML = ob.length ? ob.map(s => `<div class="obs"><b>${esc(s.name)}</b><span>${s.temp??'–'}°</span><span>${s.windMs!=null ? Math.round(s.windMs*1.944)+' kn '+esc(s.windDir||'') : '–'}</span><span>${s.pres? Math.round(s.pres)+' hPa' : ''}</span></div>`).join('')
    + `<small>DHMZ stations, ${esc(L.obs.hour||'')}:00 · ${esc(L.obs.date||'')}</small>` : '<small>Measurements load every 30 minutes from DHMZ.</small>';
  const A = L?.adriatic;
  $('adriatic').innerHTML = A ? `<small>${esc(A.title)}</small>` + A.parts.map(p => `<p><b>${esc(p.h)}</b><br>${esc(p.t)}</p>`).join('') : '<small>Not loaded yet.</small>';
  const W = (L?.warnings||[]);
  $('warn').hidden = !W.length;
  $('warn').innerHTML = W.map(w => `<div><b>${esc(w.event||'Warning')}</b> ${esc(w.day==='tomorrow'?'(tomorrow)':'')}<br><small>${esc(w.areas)}</small>${w.text?'<p>'+esc(w.text)+'</p>':''}</div>`).join('');
}

function renderWeather(){
  const now = new Date(), isToday = S.day===today();
  const at = isToday ? now : new Date(S.day+'T12:00');
  const g = k => valueAt(S.w, k, at);
  const di = S.w ? S.w.daily.time.indexOf(S.day) : -1;
  $('wTemp').textContent = g('temperature_2m')==null ? '–' : Math.round(g('temperature_2m'))+'°';
  const code = S.w && S.w.idx[dkey(at)+'T'+pad(at.getHours())+':00']!=null ? S.w.hourly.weather_code[S.w.idx[dkey(at)+'T'+pad(at.getHours())+':00']] : null;
  $('wIcon').innerHTML = wIcon(code) + `<div>${WTXT(code)}</div>`;
  $('wHiLo').textContent = di>=0 ? `${Math.round(S.w.daily.temperature_2m_max[di])}° / ${Math.round(S.w.daily.temperature_2m_min[di])}°` : '';
  $('wPrec').textContent = g('precipitation')==null ? '–' : fmt(g('precipitation'),1)+' mm/h';
  const p = g('pressure_msl'), p3 = valueAt(S.w,'pressure_msl', new Date(at.getTime()-3*3600e3));
  $('wPres').textContent = p==null ? '–' : Math.round(p)+' hPa '+(p3==null?'':p-p3>0.7?'↑':p-p3<-0.7?'↓':'→');
  $('wHum').textContent = g('relative_humidity_2m')==null ? '–' : Math.round(g('relative_humidity_2m'))+'%';
  const ws = g('wind_speed_10m'), wd = g('wind_direction_10m');
  $('wWind').innerHTML = ws==null ? '–' : `${Math.round(ws)} kn (${bft(ws)} Bft) ${COMP[Math.round(wd/22.5)%16]} ${arrow(wd+180)}`;
  $('wGust').textContent = g('wind_gusts_10m')==null ? '–' : Math.round(g('wind_gusts_10m'))+' kn';
  const uv = g('uv_index'); $('wUv').textContent = uv==null ? '–' : (uv<3?'Low ':uv<6?'Moderate ':uv<8?'High ':'Very high ')+Math.round(uv);
  document.querySelectorAll('#wSeg button').forEach(b=>b.classList.toggle('on', b.dataset.k===S.wKind));
  const s = k => { const v = daySeries(S.w, k, S.day); return v ? v.map((y,h)=>({x:h,y})) : []; };
  const nh = nowH(S.day), el = $('wChart');
  if(S.wKind==='temp') chart(el, [{pts:s('temperature_2m'), color:'#ff7a2f', fill:true}], {pad:.2, fmt:v=>Math.round(v)+'°', now:nh});
  if(S.wKind==='rain') chart(el, [{pts:s('precipitation'), color:'#3d8be0', bars:true}], {min:0, max:Math.max(2, ...s('precipitation').map(p=>p.y||0)), fmt:v=>fmt(v,1), now:nh, noDot:true});
  if(S.wKind==='pres') chart(el, [{pts:s('pressure_msl'), color:'#7a5af5', fill:true}], {pad:.3, fmt:v=>Math.round(v), now:nh});
  if(S.wKind==='cloud') chart(el, [{pts:s('cloud_cover_low'), color:'#7d8b99', fill:true}, {pts:s('cloud_cover_mid'), color:'#3d8be0', width:2}, {pts:s('cloud_cover_high'), color:'#b49cf0', width:2, dash:'4 3'}], {min:0, max:100, ticks:[0,50,100], fmt:v=>v+'%', now:nh, noDot:true});
  if(S.wKind==='wind'){ const dir = daySeries(S.w,'wind_direction_10m',S.day), sp = s('wind_speed_10m');
    const lo = s('wind_lo'), hi = s('wind_hi');
    chart(el, [{pts:sp, color:'#1673c4', fill:true}, {pts:s('wind_gusts_10m'), color:'#1673c4', dash:'4 4', width:1.5}, {pts:hi, color:'#1673c4', width:1, dash:'1 3'}, {pts:lo, color:'#1673c4', width:1, dash:'1 3'}], {min:0, pad:.15, fmt:v=>Math.round(v)+' kn', left:44, now:nh,
      extra:(X,Y,T)=> dir ? [1,4,7,10,13,16,19,22].map(h => dir[h]==null ? '' : `<g transform="translate(${X(h)},${T+4}) rotate(${dir[h]+180})"><path d="M0,-7 L5,6 L0,3 L-5,6Z" fill="currentColor" opacity=".7"/></g>`).join('') : ''}); }
  const loc = daySeries(S.w, 'local', S.day);
  $('wSrc').textContent = S.wKind==='cloud' ? 'Grey: low clouds · blue: mid · purple: high' :
    (loc && loc.some(Boolean) ? 'Today–day 3: average of the 2 km local models ICON-2I (Italy) and ICON-D2 (Germany)'+(S.wKind==='wind'?'; dotted lines show the spread between models':'')+'. Later: global best-match blend.' : 'Global best-match blend (ECMWF, ICON, GFS…).');
  renderLive(); initSat();
  // daily list
  if(S.w){
    const D = S.w.daily, start = Math.max(0, D.time.indexOf(today()));
    const tmin = Math.min(...D.temperature_2m_min.slice(start)), tmax = Math.max(...D.temperature_2m_max.slice(start));
    $('daily').innerHTML = D.time.slice(start).map((t,j) => { const i=start+j, d=new Date(t+'T12:00');
      const l=(D.temperature_2m_min[i]-tmin)/(tmax-tmin||1)*100, r=(D.temperature_2m_max[i]-tmin)/(tmax-tmin||1)*100;
      return `<div class="drow"><span>${t===today()?'Today':DAYN[d.getDay()]+' '+d.getDate()}</span>${wIcon(D.weather_code[i])}<div><div class="tbar" style="margin-left:${l}%;width:${Math.max(4,r-l)}%"></div></div><span>${Math.round(D.temperature_2m_min[i])}° / ${Math.round(D.temperature_2m_max[i])}°</span><span class="r">${Math.round(D.wind_speed_10m_max[i])} kn ${COMP[Math.round(D.wind_direction_10m_dominant[i]/22.5)%16]}<br>${fmt(D.precipitation_sum[i],1)} mm</span></div>`; }).join('');
  }
  initRadar();
}

const PHASES = [[0.03,'New moon'],[0.22,'Waxing crescent'],[0.28,'First quarter'],[0.47,'Waxing gibbous'],[0.53,'Full moon'],[0.72,'Waning gibbous'],[0.78,'Last quarter'],[0.97,'Waning crescent'],[1.01,'New moon']];
function moonSvg(phase, frac){
  // lit part drawn with two arcs: outer limb + terminator ellipse
  const r=48, cx=55, cy=55, k = Math.cos(phase*2*Math.PI); // 1 new, -1 full
  const waxing = phase < 0.5, rx = Math.abs(k)*r;
  const sweepOuter = waxing ? 1 : 0;
  const sweepTerm = (k>0) === waxing ? 0 : 1;
  const d = `M${cx},${cy-r} A${r},${r} 0 0 ${sweepOuter} ${cx},${cy+r} A${rx},${r} 0 0 ${sweepTerm} ${cx},${cy-r}Z`;
  return `<svg viewBox="0 0 110 110"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#24354a"/><path d="${d}" fill="#f4efd9"/></svg>`;
}
function renderSun(){
  const A = astro(S.day), ph = A.ill.phase;
  $('moonPic').innerHTML = moonSvg(ph, A.ill.fraction);
  $('moonName').textContent = PHASES.find(p => ph < p[0])[1];
  $('moonIll').textContent = fmt(A.ill.fraction*100,0)+'%';
  $('moonAge').textContent = fmt(ph*29.53,1)+' days';
  $('moonDist').textContent = Math.round(A.pos.distance).toLocaleString('hr-HR')+' km';
  $('moonRise').textContent = hm(A.mt.rise); $('moonSet').textContent = hm(A.mt.set);
  const pts = A.alt.filter(p=>dkey(p.t)===S.day).map(p => ({x:hOf(p.t), y:p.a*180/Math.PI}));
  chart($('moonChart'), [{pts, color:'#8a9bd8', fill:true}], {pad:.1, zero:true, fmt:v=>Math.round(v)+'°', ticks:[-45,0,45], now:nowH(S.day), dot:'#f4efd9'});
  const s = A.sun;
  $('sDawn').textContent = hm(s.dawn); $('sRise').textContent = hm(s.sunrise); $('sNoon').textContent = hm(s.solarNoon);
  $('sSet').textContent = hm(s.sunset); $('sDusk').textContent = hm(s.dusk);
  const len = (s.sunset - s.sunrise)/60e3; $('sLen').textContent = isNaN(len) ? '–' : `${Math.floor(len/60)} h ${Math.round(len%60)} min`;
  const pc = d => (hOf(d)/24*100).toFixed(2)+'%';
  $('sunBar').style.background = `linear-gradient(90deg,#0d1b3a 0,#0d1b3a ${pc(s.dawn)},#4a6fa5 ${pc(s.sunrise)},#8fc4f2 ${pc(s.solarNoon)},#4a6fa5 ${pc(s.sunset)},#0d1b3a ${pc(s.dusk)},#0d1b3a 100%)`;
  $('sunBar').innerHTML = S.day===today() ? `<i style="left:${pc(new Date())}"></i>` : '';
}

/* ---------- radar (RainViewer) ---------- */
let radarMap, radarLayers = [], radarTimer, radarAt = 0, radarDot;
async function initRadar(){
  if(!radarMap){
    radarMap = L.map('radar', {zoomControl:false, attributionControl:true}).setView([45.1, 13.9], 7);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {attribution:'© Esri', maxZoom:12}).addTo(radarMap);
  }
  setTimeout(()=>{ radarMap.invalidateSize(); radarMap.setView([S.loc.la, S.loc.lo], 7); }, 60);
  if(radarDot) radarDot.setLatLng([S.loc.la, S.loc.lo]);
  else radarDot = L.circleMarker([S.loc.la, S.loc.lo], {radius:6, color:'#fff', weight:2, fillColor:'#1673c4', fillOpacity:1}).addTo(radarMap);
  if(radarLayers.length && Date.now()-radarAt < 10*60e3) return;
  try{
    const j = await getJSON('https://api.rainviewer.com/public/weather-maps.json');
    radarLayers.forEach(l => radarMap.removeLayer(l.layer));
    const frames = (j.radar.past||[]).slice(-8);
    radarLayers = frames.map(f => ({time:f.time, layer:L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/4/1_1.png`, {opacity:0, maxNativeZoom:7, maxZoom:12, attribution:'Radar © RainViewer'}).addTo(radarMap)}));
    radarAt = Date.now();
    let i = 0; clearInterval(radarTimer);
    const step = () => { radarLayers.forEach((l,k)=>l.layer.setOpacity(k===i?0.75:0)); const f = radarLayers[i]; if(f) $('radarTime').textContent = hm(new Date(f.time*1000)); i = (i+1)%radarLayers.length; };
    step(); radarTimer = setInterval(step, 900);
  }catch(e){ $('radarTime').textContent = 'unavailable'; }
}

/* ---------- satellite clouds (EUMETSAT, Meteosat Third Generation, 10-minute images) ---------- */
const EUM = 'https://view.eumetsat.int/geoserver/ows';
const satLayer = (time, opacity) => L.tileLayer.wms(EUM, {layers:'mtg_fd:rgb_geocolour', format:'image/png', transparent:true, version:'1.3.0', opacity, time, attribution:'Satellite © EUMETSAT'});
const satTimes = n => { const t = Math.floor((Date.now()-40*60e3)/600e3)*600e3; return Array.from({length:n}, (_,k) => new Date(t-(n-1-k)*20*60e3).toISOString().slice(0,19)+'Z'); };
let satMap, satFrames = [], satTimer, satAt = 0;
function initSat(){
  if(!satMap){
    satMap = L.map('sat', {zoomControl:false}).setView([45.0, 13.9], 7);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {attribution:'© Esri', maxZoom:12}).addTo(satMap);
  }
  setTimeout(()=>{ satMap.invalidateSize(); }, 60);
  if(satFrames.length && Date.now()-satAt < 10*60e3) return;
  satFrames.forEach(f => satMap.removeLayer(f.layer));
  satFrames = satTimes(7).map(t => ({t, layer: satLayer(t, 0).addTo(satMap)}));
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {maxZoom:12, pane:'overlayPane'}).addTo(satMap);
  satAt = Date.now(); let i = 0; clearInterval(satTimer);
  satTimer = setInterval(() => { satFrames.forEach((f,k)=>f.layer.setOpacity(k===i?1:0)); $('satTime').textContent = hm(new Date(satFrames[i].t)); i = (i+1)%satFrames.length; }, 1000);
}

/* ---------- main map ---------- */
let map, baseLayers, ovls, meMarker, spotLayer, tapMarker, watchId;
function initMap(){
  if(map) return;
  map = L.map('map', {zoomControl:false}).setView([S.loc.la, S.loc.lo], 13);
  baseLayers = {
    sat: L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:18, attribution:'Imagery © Esri, Maxar, Earthstar'}),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:18, attribution:'Labels © Esri'})]),
    map: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap contributors'}),
    night: L.layerGroup([L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:16, attribution:'© Esri'}), L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:16})]),
    nautical: L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:16, attribution:'© Esri'}),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, maxNativeZoom:16}),
      L.tileLayer.wms('https://ows.emodnet-bathymetry.eu/wms', {layers:'emodnet:mean_multicolour', format:'image/png', transparent:true, opacity:.55, attribution:'Bathymetry © EMODnet'})])
  };
  ovls = {
    depth: L.tileLayer.wms('https://ows.emodnet-bathymetry.eu/wms', {layers:'emodnet:mean_multicolour', format:'image/png', transparent:true, opacity:.45, attribution:'Bathymetry © EMODnet'}),
    contours: L.tileLayer.wms('https://ows.emodnet-bathymetry.eu/wms', {layers:'emodnet:contours', format:'image/png', transparent:true, attribution:'Bathymetry © EMODnet'}),
    seamarks: L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {maxZoom:18, attribution:'Seamarks © OpenSeaMap'}),
    radar: L.layerGroup(),
    clouds: satLayer(satTimes(1)[0], .8)
  };
  applyLayers();
  spotLayer = L.layerGroup().addTo(map); drawSpots();
  map.on('click', e => mapTap(e.latlng));
  setTimeout(()=>{ $('mapHint').style.opacity=0; }, 5000);
  startGps(false);
}
function applyLayers(){
  Object.values(baseLayers).forEach(l => map.removeLayer(l)); Object.values(ovls).forEach(l => map.removeLayer(l));
  baseLayers[S.base].addTo(map);
  Object.entries(S.ovl).forEach(([k,on]) => { if(on && !(k==='depth' && S.base==='nautical')) ovls[k].addTo(map); });
  if(S.ovl.radar) loadMapRadar();
}
async function loadMapRadar(){
  try{ const j = await getJSON('https://api.rainviewer.com/public/weather-maps.json'); const f = j.radar.past.at(-1);
    ovls.radar.clearLayers(); ovls.radar.addLayer(L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/4/1_1.png`, {opacity:.6, maxNativeZoom:7, maxZoom:19, attribution:'Radar © RainViewer'})); }
  catch(e){ status('Radar unavailable'); }
}
function drawSpots(){
  if(!spotLayer) return; spotLayer.clearLayers();
  S.spots.forEach((s,i) => L.marker([s.la, s.lo], {icon:L.divIcon({className:'', html:'<div class="spot"></div>', iconSize:[30,30], iconAnchor:[15,30]})})
    .bindPopup(`<b>${esc(s.n)}</b><button data-act="use" data-i="${i}">Forecast for this spot</button>`).addTo(spotLayer));
}
function mapTap(ll){
  if(tapMarker) map.removeLayer(tapMarker);
  tapMarker = L.circleMarker(ll, {radius:8, color:'#fff', weight:3, fillColor:'#ff7a2f', fillOpacity:1}).addTo(map);
  const html = d => `<b>${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)}</b><br>Depth: ${d}<button data-act="fc">Forecast here</button><button class="alt" data-act="save">Save spot</button>`;
  tapMarker.bindPopup(html('…')).openPopup();
  S.tap = ll;
  getJSON(`https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(${ll.lng.toFixed(5)}%20${ll.lat.toFixed(5)})`)
    .then(j => { const v = j.smoothed ?? j.avg; tapMarker.setPopupContent(html(v==null ? 'land / no data' : v<0 ? `<b>${fmt(-v,1)} m</b> <small style="display:inline">(EMODnet)</small>` : 'land')); })
    .catch(() => tapMarker.setPopupContent(html('unavailable')));
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if(!b) return;
  if(b.dataset.act==='fc') setLoc({n:'Pin '+S.tap.lat.toFixed(3)+', '+S.tap.lng.toFixed(3), la:+S.tap.lat.toFixed(4), lo:+S.tap.lng.toFixed(4)}, 'fish');
  if(b.dataset.act==='save') openSave();
  if(b.dataset.act==='use') setLoc(S.spots[+b.dataset.i], 'fish');
});
function openSave(){
  sheet(`<h3>Save this spot</h3><input id="spotName" placeholder="Name, e.g. Lanterna rocks" style="width:100%;font-size:17px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"><button class="primary" id="spotSave">Save</button>`);
  $('spotName').focus();
  $('spotSave').onclick = () => { const n = $('spotName').value.trim() || 'Spot '+(S.spots.length+1);
    S.spots.push({n, la:+S.tap.lat.toFixed(4), lo:+S.tap.lng.toFixed(4)}); store.set('spots', S.spots); drawSpots(); closeSheet(); status('Saved'); };
}

/* GPS + compass */
let me = null;
function startGps(center){
  if(!navigator.geolocation) return;
  if(watchId==null) watchId = navigator.geolocation.watchPosition(p => {
    me = p.coords; const ll = [me.latitude, me.longitude];
    if(map){ if(!meMarker) meMarker = L.marker(ll, {icon:L.divIcon({className:'', html:'<div class="me"></div>', iconSize:[18,18]})}).addTo(map); else meMarker.setLatLng(ll); }
    $('cSpeed').textContent = me.speed==null ? '–' : fmt(me.speed*1.94384,1)+' kn';
    $('cCourse').textContent = me.heading==null || isNaN(me.heading) || (me.speed||0)<0.5 ? '–' : Math.round(me.heading)+'° '+COMP[Math.round(me.heading/22.5)%16];
    if(S.wantCenter && map){ map.setView(ll, 15); S.wantCenter=false; }
  }, err => { if(center) status('Location not allowed'); }, {enableHighAccuracy:true, maximumAge:5000});
  if(center){ if(me) map.setView([me.latitude, me.longitude], 15); else S.wantCenter = true; }
}
function buildTape(){
  let h = '';
  for(let d=-360; d<=720; d+=15){ const x = d*2; const n = ((d%360)+360)%360;
    if(n%45===0) h += `<span style="left:${x}px">${COMP[n/22.5]}</span>`;
    h += `<span class="t ${n%45?'m':''}" style="left:${x}px"></span>`; }
  $('cTape').innerHTML = `<div id="cStrip">${h}</div>`;
}
function setHeading(hd, quiet){
  const w = $('cTape').clientWidth; $('cStrip').style.transform = `translateX(${w/2 - hd*2}px)`;
  if(quiet) return; S.heading = hd;
  $('cHead').textContent = Math.round(hd)+'° '+COMP[Math.round(hd/22.5)%16];
}
function onOrient(e){
  let hd = e.webkitCompassHeading;
  if(hd==null && e.absolute && e.alpha!=null) hd = 360-e.alpha;
  if(hd!=null) setHeading((hd+360)%360);
}
async function enableCompass(){
  try{
    if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission){
      const r = await DeviceOrientationEvent.requestPermission(); if(r!=='granted'){ status('Compass not allowed'); return; } }
    window.addEventListener('deviceorientationabsolute', onOrient); window.addEventListener('deviceorientation', onOrient);
    $('cHead').textContent = '…';
  }catch(e){ status('Compass not available'); }
}

/* ---------- sheets ---------- */
function sheet(html){ $('sheetBody').innerHTML = html; $('sheet').hidden = false; }
function closeSheet(){ $('sheet').hidden = true; }
$('sheetClose').onclick = closeSheet;
$('sheet').addEventListener('click', e => { if(e.target.id==='sheet') closeSheet(); });

function openLocations(){
  const it = (s, i, kind) => `<button class="item ${s.n===S.loc.n?'sel':''}" data-k="${kind}" data-i="${i}"><span>${esc(s.n)}</span>${kind==='s'?'<span class="del" data-del="'+i+'">Delete</span>':''}</button>`;
  sheet(`<button class="primary" id="useGps">Use my current location</button>
    ${S.spots.length?'<h3>My spots</h3>'+S.spots.map((s,i)=>it(s,i,'s')).join(''):''}
    <h3>Istria</h3>${PRESETS.map((s,i)=>it(s,i,'p')).join('')}
    <p class="note">Tip: in the Map tab, tap any point on the sea to get its forecast or save it as a spot.</p>`);
  $('sheetBody').onclick = e => {
    const del = e.target.closest('[data-del]');
    if(del){ e.stopPropagation(); S.spots.splice(+del.dataset.del,1); store.set('spots',S.spots); drawSpots(); openLocations(); return; }
    const b = e.target.closest('.item'); if(!b) return;
    setLoc((b.dataset.k==='s'?S.spots:PRESETS)[+b.dataset.i]);
  };
  $('useGps').onclick = () => { status('Finding you…', 0);
    navigator.geolocation.getCurrentPosition(p => setLoc({n:'My location', la:+p.coords.latitude.toFixed(4), lo:+p.coords.longitude.toFixed(4)}),
      () => status('Location not allowed', 3000), {enableHighAccuracy:true, timeout:15000}); };
}
function openLayers(){
  const names = {sat:'Satellite', map:'Map', night:'Night', nautical:'Depth'};
  const tg = (k, n) => `<label class="tog"><span>${n}</span><input type="checkbox" data-o="${k}" ${S.ovl[k]?'checked':''}></label>`;
  sheet(`<h3>Base map</h3><div class="layers">${Object.entries(names).map(([k,n])=>`<button data-b="${k}" class="${S.base===k?'on':''}">${n}</button>`).join('')}</div>
    <h3>Overlays</h3>${tg('seamarks','Seamarks, buoys, lights (OpenSeaMap)')}${tg('contours','Depth contour lines (EMODnet)')}${tg('depth','Depth colours (EMODnet)')}${tg('radar','Rain radar (RainViewer)')}${tg('clouds','Clouds, satellite (EUMETSAT, ~40 min old)')}
    <p class="note">Tap the sea to read the depth at that point. Depth data is EMODnet's survey model at about 115 m resolution. It shows the drop-offs and channels well, but not single rocks close to shore.</p>`);
  $('sheetBody').onclick = e => { const b = e.target.closest('[data-b]'); if(!b) return; S.base = b.dataset.b; store.set('base', S.base); applyLayers(); openLayers(); };
  $('sheetBody').onchange = e => { const k = e.target.dataset.o; if(!k) return; S.ovl[k] = e.target.checked; store.set('ovl', S.ovl); applyLayers(); };
}

/* ---------- actions ---------- */
async function setLoc(loc, view){
  S.loc = loc; store.set('loc', loc); closeSheet();
  if(view){ S.view = view; store.set('view', view); }
  render(); await load(S.range ? S.day : null); render();
  if(map) map.setView([loc.la, loc.lo], Math.max(map.getZoom(), 12));
}
$('locBtn').onclick = openLocations;
$('refreshBtn').onclick = async () => { await load(S.range ? S.day : null); render(); };
$('datePick').onchange = async e => {
  const d = e.target.value; if(!d) return; S.day = d;
  const [a,b] = dataRange();
  if(d<a || d>b) await load(d);
  render();
};
$('days').onclick = e => { const b = e.target.closest('button'); if(!b) return; S.day = b.dataset.d; render(); };
$('nav').onclick = e => { const b = e.target.closest('button'); if(!b) return; S.view = b.dataset.v; store.set('view', S.view); render(); window.scrollTo(0,0); };
$('waveSeg').onclick = e => { const b = e.target.closest('button'); if(!b) return; S.waveKind = b.dataset.k; renderWave(); };
$('wSeg').onclick = e => { const b = e.target.closest('button'); if(!b) return; S.wKind = b.dataset.k; renderWeather(); };
$('layerBtn').onclick = openLayers;
$('gpsBtn').onclick = () => startGps(true);
$('compass').onclick = enableCompass;
let rT; window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(render, 150); });
document.addEventListener('visibilitychange', async () => {
  if(document.visibilityState==='visible' && S.loadedAt && Date.now()-S.loadedAt > 30*60e3){ await load(); S.loadedAt=Date.now(); render(); } });

/* ---------- boot ---------- */
(async function boot(){
  S.day = today();
  buildTape();
  const c = store.get('cache', null);
  if(c && c.loc && c.loc.n===S.loc.n){ S.w = indexHourly(c.w); S.m = indexHourly(c.m); if(S.m) S.tides = tideExtremes(S.m); }
  render();
  await load(); S.loadedAt = Date.now();
  render();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
