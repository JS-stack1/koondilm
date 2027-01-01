// Andmete laadimine, allikate täpsuse arvutus ja koondprognoos.
"use strict";
const MUDELID = [
  ["ecmwf_ifs", "ECMWF", "Euroopa keskus"], ["icon_seamless", "DWD ICON", "Saksamaa"],
  ["meteofrance_seamless", "Météo-France", "Prantsusmaa"], ["gfs_seamless", "NOAA GFS", "USA"],
  ["ukmo_seamless", "Met Office", "Suurbritannia"], ["gem_seamless", "GEM", "Kanada"]];
// tähis: [Open-Meteo nimi, Meteostati veerg, kordaja meie ühikutesse]
const SUURUSED = { T: ["temperature_2m", "temp", 1], W: ["wind_speed_10m", "wspd", 1 / 3.6], C: ["cloud_cover", "cldc", 12.5], P: ["precipitation", "prcp", 1] };
const ETTE = [1, 3, 5, 7]; // mitu päeva ette tehtud prognoose kontrollitakse; vahepealsed võetakse lühemast, et päring oleks väiksem
const PAEVI = 60, VIHM = 0.1, TUND = 3600e3;
const kuup = ms => new Date(ms).toISOString().slice(0, 10); // ainult UTC-arhiivide jaoks
const kaugus = (a, b, c, d) => 111.2 * Math.hypot(a - c, (((b - d + 540) % 360) - 180) * Math.cos(a * Math.PI / 180));

// Open-Meteo lubab korraga vähe päringuid (429 „Too many concurrent requests“), seepärast on ajaloopäringud järjekorras, kaks korraga.
let kaigus = 0; const jarjekord = [];
async function lae(url, ms = 25000) {
  const jarjest = url.includes("previous-runs");
  if (jarjest) { if (kaigus >= 2) await new Promise(f => jarjekord.push(f)); else kaigus++; }
  try {
    for (let i = 0; ; i++) {
      let r;
      try { r = await fetch(url, { signal: AbortSignal.timeout(ms) }); }
      catch (e) { if (!jarjest || i > 2) throw e; await new Promise(f => setTimeout(f, 3000 * (i + 1))); continue; } // ühendus katkes
      if (r.ok) return r;
      if (r.status !== 429 || !jarjest || i > 2) throw new Error("HTTP " + r.status);
      const pohjus = await r.text(), samaaegne = /concurrent/i.test(pohjus);
      if (/daily|hourly/i.test(pohjus)) throw new Error("Open-Meteo päeva- või tunnipiirang on täis"); // ootamine ei aita
      await new Promise(f => setTimeout(f, samaaegne ? 2000 * (i + 1) : 61e3));
    }
  } finally { if (jarjest) { const f = jarjekord.shift(); if (f) f(); else kaigus--; } }
}

async function mootmised(id, algus, lopp) {
  const m = new Map(), aastad = new Set([kuup(algus).slice(0, 4), kuup(lopp).slice(0, 4)]);
  for (const a of aastad) {
    let r;
    try { r = await lae(`https://data.meteostat.net/hourly/${a}/${id}.csv.gz`); } catch (e) { continue; } // uue aasta faili ei pruugi veel olla
    let b = new Uint8Array(await r.arrayBuffer());
    if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const read = new TextDecoder().decode(b).trim().split("\n"), pea = read[0].trim().split(",");
    const veerg = Object.entries(SUURUSED).map(([k, s]) => [k, pea.indexOf(s[1]), pea.indexOf(s[1] + "_source"), s[2]]).filter(v => v[1] >= 0 && v[2] >= 0);
    for (const rida of read.slice(1)) {
      const c = rida.trim().split(","), t = Date.UTC(+c[0], c[1] - 1, +c[2], +c[3]);
      if (t < algus || t > lopp) continue;
      const o = {};
      // Ainult päris mõõtmised: mudeliga täidetud väärtused (mosmix, forecast, model) jäävad välja.
      for (const [k, i, j, f] of veerg) if (c[i] !== "" && c[j] && !/mosmix|forecast|model/i.test(c[j])) o[k] = c[i] * f;
      m.set(t, o);
    }
  }
  return m;
}

function koonda(p, w, vihm) { // kaalutud keskmine; puuduvad allikad jäävad välja
  let s = 0, k = 0;
  for (let i = 0; i < p.length; i++) if (p[i] != null && w[i] > 0) { s += w[i] * (vihm ? +(p[i] >= VIHM) : p[i]); k += w[i]; }
  return k ? s / k : null;
}
function hinda(valim, vihm) { // iga allika keskmine viga ja kaal (1 / ruutviga)
  const n = MUDELID.length, abs = Array(n).fill(0), ruut = Array(n).fill(0), arv = Array(n).fill(0);
  for (const x of valim) for (let i = 0; i < n; i++) if (x.p[i] != null) {
    const e = vihm ? +(x.p[i] >= VIHM) - +(x.o >= VIHM) : x.p[i] - x.o;
    abs[i] += Math.abs(e); ruut[i] += e * e; arv[i]++;
  }
  return { viga: abs.map((a, i) => arv[i] > 100 ? a / arv[i] : null), kaal: ruut.map((r, i) => arv[i] > 100 ? 1 / (r / arv[i] + (vihm ? .02 : .05)) : 0) };
}

// Eesti: Keskkonnaagentuuri tunnimõõtmised (UTC, võtmeta, uuenevad kord ööpäevas). [kood, nimi, laius, pikkus, kõrgus]
const EESTI = [["AJHELT01","Heltermaa",58.864,23.044,4],["AJJOGE01","Jõgeva",58.75,26.415,70],["AJJOHV01","Jõhvi",59.329,27.398,73],["AJKIHN01","Kihnu",58.099,23.97,3],["AJKUND01","Kunda",59.521,26.541,3],["AJKUUS01","Kuusiku",58.973,24.734,53],["AJNIGU01","Lääne-Nigula",58.951,23.816,24],["AJNARV01","Narva",59.389,28.109,28],["AJPAKR01","Pakri",59.389,24.04,23],["AJPARN01","Pärnu",58.385,24.485,2],["AJRIST01","Ristna",58.921,22.066,7],["AJROOM01","Roomassaare",58.218,22.506,1],["AJRUHN01","Ruhnu",57.783,23.26,2],["AJSORV01","Sõrve",57.914,22.058,3],["AJHARK01","Tallinn-Harku",59.398,24.603,33],["AJTART01","Tartu-Tõravere",58.264,26.461,70],["AJTIIR01","Tiirikoja",58.865,26.952,33],["AJTOOM01","Tooma",58.873,26.273,89],["AJTURI01","Türi",58.809,25.409,60],["AJVALG01","Valga",57.79,26.038,64],["AJVILJ01","Viljandi",58.378,25.6,86],["AJVILS01","Vilsandi",58.383,21.814,6],["AJVIRT01","Virtsu",58.573,23.514,2],["AJV-MA01","Väike-Maarja",59.141,26.231,121],["AJVORU01","Võru",57.846,27.02,82]];
async function eestiLahedal(koht, algus, lopp) {
  if (koht.lat < 57.4 || koht.lat > 59.9 || koht.lon < 21.5 || koht.lon > 28.3) return [];
  const l = EESTI.map(e => ({ id: e[0], nimi: e[1], lat: e[2], lon: e[3], korgus: e[4], km: kaugus(koht.lat, koht.lon, e[2], e[3]), allikas: "Keskkonnaagentuur", aarmus: 0, o: new Map() })).sort((a, b) => a.km - b.km).slice(0, 4);
  const kuud = [...new Set(Array.from({ length: PAEVI }, (_, i) => kuup(algus + i * 864e5).slice(0, 7)))], kood = { TA: "T", WS10M: "W", PR1H: "P", WSX1H: "G" }, jaam = Object.fromEntries(l.map(a => [a.id, a]));
  await Promise.all(kuud.map(async k => {
    const [a, m] = k.split("-").map(Number);
    const read = await (await lae(`https://keskkonnaandmed.envir.ee/f_kliima_tund?aasta=eq.${a}&kuu=eq.${m}&jaam_kood=in.(${l.map(x => x.id)})&element_kood=in.(${Object.keys(kood)})&select=jaam_kood,paev,tund,element_kood,vaartus`)).json();
    for (const r of read) { const t = Date.UTC(a, m - 1, r.paev, r.tund); if (r.vaartus == null || t < algus || t > lopp) continue; const o = jaam[r.jaam_kood].o; if (!o.has(t)) o.set(t, {}); o.get(t)[kood[r.element_kood]] = r.vaartus; }
  }));
  for (const a of l) { // ööpäeva kokkuvõtted samal kujul nagu AEMETil: [kuupäev, min, max, sademed, tuul, puhang]
    const p = {}; for (const [t, o] of a.o) (p[kuup(t)] ||= []).push(o);
    const f = (v, k, g) => { const x = v.map(o => o[k]).filter(y => y != null); return x.length > 20 ? g(x) : null; }, sum = x => x.reduce((s, y) => s + y, 0);
    a.paevad = Object.entries(p).sort().map(([d, v]) => [d, f(v, "T", x => Math.min(...x)), f(v, "T", x => Math.max(...x)), f(v, "P", sum), f(v, "W", x => sum(x) / x.length), f(v, "G", x => Math.max(...x))]);
  }
  return l.filter(a => a.o.size >= PAEVI * 12);
}

// GitHubis kord päevas valmis arvutatud täpsus (tapsus.json); sobib, kui koht on kuni 10 km kaugusel ja tulemus alla 3 päeva vana.
async function valmisTapsus(koht) {
  try {
    const r = await fetch("tapsus.json", { cache: "no-cache", signal: AbortSignal.timeout(8000) }); if (!r.ok) return null;
    const l = (await r.json()).map(x => ({ ...x, km: kaugus(koht.lat, koht.lon, x.lat, x.lon) })).filter(x => x.km <= 10 && Date.now() - x.stat.aeg < 3 * 864e5).sort((a, b) => a.km - b.km);
    return l[0]?.stat || null;
  } catch (e) { return null; }
}

async function tapsus(koht) {
  const lopp = Math.floor(Date.now() / 864e5) * 864e5 - TUND, algus = lopp + TUND - PAEVI * 864e5;
  const lahimad = JAAMAD.map(j => [...j, kaugus(koht.lat, koht.lon, j[2], j[3])]).filter(j => j[4] < 150).sort((a, b) => a[4] - b[4]).slice(0, 5);
  const KOIK = { ...SUURUSED, G: ["wind_gusts_10m"] }, vars = f => Object.keys(KOIK).filter(f).flatMap(k => ETTE.map(n => `${KOIK[k][0]}_previous_day${n}`)).join();
  let eesti = []; try { eesti = await eestiLahedal(koht, algus, lopp); } catch (e) { console.warn("Eesti", e); }
  // AEMETi jaamad lisanduvad tunniarvutusse ise, kui neil on koos vähemalt 30 päeva tunniandmeid.
  const omad = eesti.length ? eesti.map(a => ({ j: [a.id, a.nimi, a.lat, a.lon, a.km], aemet: true, o: a.o })) : aemetLahedal(koht).map(a => ({ j: [a.id, a.nimi, a.lat, a.lon, a.km], aemet: true, o: new Map(a.tunnid.map(t => [Date.parse(t[0] + ":00:00Z"), { T: t[1], P: t[2], W: t[3], G: t[4] }]).filter(t => t[0] >= algus && t[0] <= lopp)) })).filter(x => x.o.size >= PAEVI * 12).slice(0, 4);
  const saadud = await Promise.all(lahimad.map(async j => {
    try {
      const o = await mootmised(j[0], algus, lopp);
      if ([...o.values()].filter(x => x.T != null).length < PAEVI * 12) return null;
      return { j, o };
    } catch (e) { return null; }
  }));
  const jaamad = [...omad, ...saadud.filter(Boolean).slice(0, 3)], valim = {}, ajalugu = new Map();
  for (const k in KOIK) valim[k] = Array.from({ length: 8 }, () => []);
  await Promise.all(jaamad.map(async ({ j, o, aemet }) => {
    const sobib = k => aemet ? k !== "C" : k !== "G" && (!omad.length || k === "C"); // kohalikud mõõtmised asendavad kaugemad lennujaamad, pilvisus tuleb lennujaamadest
    const r = await (await lae(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${j[2]}&longitude=${j[3]}&hourly=${vars(sobib)}&models=${MUDELID.map(m => m[0])}&start_date=${kuup(algus)}&end_date=${kuup(lopp)}&wind_speed_unit=ms&timeformat=unixtime`)).json();
    if (aemet) ajalugu.set(j[0], { ...r.hourly, time: r.hourly.time.map(t => new Date(t * 1000).toISOString().slice(0, 16)) });
    for (const k in KOIK) for (const n of ETTE) {
      if (!sobib(k)) continue;
      const read = MUDELID.map(m => r.hourly[`${KOIK[k][0]}_previous_day${n}_${m[0]}`] || []);
      r.hourly.time.forEach((t, i) => { const x = o.get(t * 1000)?.[k]; if (x != null && (k !== "P" || aemet || new Date(t * 1000).getUTCHours() % 3)) valim[k][n].push({ t: t * 1000, o: x, p: read.map(a => a[i] ?? null) }); });
    }
  }));
  // Sademetel jäetakse välja iga kolmas tund (00, 03, 06 …), sest siis annavad jaamad mitme tunni summa.
  // Kontroll: kaalud esimesest 40 päevast, koondprognoosi viga mõõdetakse viimase 20 päeva peal.
  const piir = algus + 40 * 864e5, tul = { aeg: Date.now(), algus, lopp, jaamad: jaamad.map(x => [x.j[1], Math.round(x.j[4])]), S: {} };
  for (const k in KOIK) tul.S[k] = valim[k].map((v, n) => {
    if (!n || v.length < 300) return null;
    const vihm = k === "P", koik = hinda(v, vihm), test = v.filter(x => x.t >= piir), kaal = hinda(v.filter(x => x.t < piir), vihm).kaal;
    const e = [], lihtne = []; let tabas = 0, magas = 0, vale = 0;
    for (const x of test) {
      const c = koonda(x.p, kaal, vihm); if (c == null) continue;
      if (vihm) { const a = c >= .5, b = x.o >= VIHM; if (a && b) tabas++; else if (b) magas++; else if (a) vale++; }
      e.push(Math.abs(c - (vihm ? +(x.o >= VIHM) : x.o)));
      lihtne.push(Math.abs(koonda(x.p, x.p.map(() => 1), vihm) - (vihm ? +(x.o >= VIHM) : x.o)));
    }
    if (e.length < 100) return { ...koik, koond: null };
    const kesk = a => a.reduce((s, y) => s + y, 0) / a.length, jarj = [...e].sort((a, b) => a - b);
    return { ...koik, koond: { n: e.length, viga: kesk(e), p80: jarj[Math.floor(e.length * .8)], lihtne: kesk(lihtne), allikad: hinda(test, vihm).viga, tabas, magas, vale } };
  });
  for (const k in KOIK) for (let n = 2; n < 8; n++) if (!ETTE.includes(n)) tul.S[k][n] = tul.S[k][n - 1];
  if (!tul.S.G.some(Boolean)) delete tul.S.G;
  try { tul.aemet = await aemetVordlus(koht, tul, eesti.length ? eesti : aemetLahedal(koht), ajalugu); if (tul.aemet) tul.aemet.tunniga = omad.length > 0; } catch (e) { console.warn("AEMET", e); tul.aemet = null; tul.aeg -= 23 * TUND; } // proovitakse tunni pärast uuesti
  if (tul.aemet) { tul.S.G ||= tul.aemet.G; tul.nihe = tul.aemet.nihe; }
  else try { tul.kohalik = await kohalik(koht, tul); } catch (e) { console.warn("RIA", e); tul.kohalik = null; }
  return tul;
}

function aemetLahedal(koht) {
  return (globalThis.AEMET?.jaamad || []).map(a => ({ ...a, km: kaugus(koht.lat, koht.lon, a.lat, a.lon) })).filter(a => a.km <= 45).sort((a, b) => a.km - b.km);
}

// AEMETi ja Keskkonnaagentuuri ööpäevaandmed: puhangute kaalud, päeva soojima ja jahedaima temperatuuri kohalik parandus ning tuule kontroll.
async function aemetVordlus(koht, stat, jaamad0, ajalugu) {
  let l = jaamad0.filter(a => a.paevad.filter(p => p[4] != null).length >= 40);
  if (l.length < 2) return null;
  const korgus = (await (await lae(`https://api.open-meteo.com/v1/elevation?latitude=${koht.lat}&longitude=${koht.lon}`)).json()).elevation[0];
  l = l.filter(a => a.korgus != null && Math.abs(a.korgus - korgus) < 400).slice(0, 4); if (l.length < 2) return null; // mägijaamad jäävad välja
  const kuupaevad = [...new Set(l.flatMap(a => a.paevad.map(p => p[0])))].sort(), a0 = kuupaevad.at(-61) || kuupaevad[0], a1 = kuupaevad.at(-1), piir = kuupaevad.at(-20);
  const suured = ["temperature_2m", "wind_speed_10m", "wind_gusts_10m", "precipitation"], kesk = v => v.reduce((s, x) => s + x, 0) / v.length;
  const vars = suured.flatMap(s => ETTE.map(n => `${s}_previous_day${n}`)).join();
  const read = []; // {n, d, a, tmin/tmax/P/W/G: {o, p[6]}}
  await Promise.all(l.map(async a => {
    const h = ajalugu.get(a.id) || (await (await lae(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}&hourly=${vars}&models=${MUDELID.map(m => m[0])}&start_date=${a0}&end_date=${a1}&wind_speed_unit=ms&timezone=UTC`)).json()).hourly;
    const koht0 = new Map(); h.time.forEach((t, i) => { if (t.endsWith("T00:00")) koht0.set(t.slice(0, 10), i); });
    for (const p of a.paevad) {
      const i = koht0.get(p[0]); if (i == null) continue;
      for (const n of ETTE) {
        const v = (s, f) => MUDELID.map(m => { const x = (h[`${s}_previous_day${n}_${m[0]}`] || []).slice(i, i + 24).filter(y => y != null); return x.length > 20 ? f(x) : null; });
        read.push({ n, d: p[0], a: a.id, x: { min: { o: p[1], p: v(suured[0], y => Math.min(...y)) }, max: { o: p[2], p: v(suured[0], y => Math.max(...y)) }, P: { o: p[3], p: v(suured[3], y => y.reduce((s, z) => s + z, 0)) }, W: { o: p[4], p: v(suured[1], kesk) }, G: { o: p[5], p: v(suured[2], y => Math.max(...y)) } } });
      }
    }
  }));
  const votta = (k, n, f = () => true) => read.filter(r => r.n === n && r.x[k].o != null && f(r)).map(r => ({ ...r.x[k], a: r.a }));
  const nihe = [null], G = [null];
  let test = null;
  for (let n = 1; n < 8; n++) {
    if (!ETTE.includes(n)) { nihe.push(nihe[n - 1]); G.push(G[n - 1]); continue; }
    const wT = kaalud(stat, "T", n), v = {};
    // Jaam mõõdab hetke äärmust, prognoos täistunde: sellest tuleb umbes 0,25° vahet, mida ei parandata.
    for (const k of ["min", "max"]) { const e = votta(k, n).map(x => { const c = koonda(x.p, wT); return c == null ? null : c - x.o; }).filter(x => x != null); const b = e.length > 60 ? kesk(e) : 0, vahe = (l[0].aarmus ?? .25) * (k === "max" ? 1 : -1); v[k] = Math.abs(b) > .25 ? Math.max(-2.5, Math.min(2.5, -(b + vahe))) : 0; }
    nihe.push(v);
    const g = hinda(votta("G", n), false), gt = votta("G", n, r => r.d >= piir), gw = hinda(votta("G", n, r => r.d < piir), false).kaal, ge = gt.map(x => { const c = koonda(x.p, gw); return c == null ? null : Math.abs(c - x.o); }).filter(x => x != null);
    G.push({ ...g, koond: ge.length > 40 ? { viga: kesk(ge) } : null });
  }
  { // Aus kontroll: parandus ja kaalud arvutatakse varasematest päevadest, viga viimasest 20 päevast.
    const wT = kaalud(stat, "T", 1), mae = (k, w, b) => kesk(votta(k, 1, r => r.d >= piir).map(x => Math.abs(koonda(x.p, w) + b - x.o))), b = k => -kesk(votta(k, 1, r => r.d < piir).map(x => koonda(x.p, wT) - x.o));
    test = { maxE: mae("max", wT, 0), maxP: mae("max", wT, b("max")), minE: mae("min", wT, 0), minP: mae("min", wT, b("min")) };
    for (const v of nihe.slice(1)) for (const k of ["min", "max"]) if (!(test[k + "P"] < test[k + "E"] - .05)) v[k] = 0; // parandus jääb sisse ainult siis, kui see kontrollis aitas
  }
  const wW = kaalud(stat, "W", 1), wP = kaalud(stat, "P", 1), vihm = { tabas: 0, magas: 0, vale: 0 };
  for (const x of votta("P", 1)) { const c = koonda(x.p, wP) >= 1, o = x.o >= 1; if (c && o) vihm.tabas++; else if (o) vihm.magas++; else if (c) vihm.vale++; }
  const jaamad = l.map(a => { const t = votta("W", 1).filter(x => x.a === a.id), g = votta("G", 1).filter(x => x.a === a.id), c = x => koonda(x.p, wW), gc = x => koonda(x.p, G[1].kaal); return { nimi: a.nimi, km: Math.round(a.km), korgus: a.korgus, m: kesk(t.map(x => x.o)), viga: kesk(t.map(x => Math.abs(c(x) - x.o))), nihe: kesk(t.map(x => c(x) - x.o)), gm: kesk(g.map(x => x.o)), gviga: kesk(g.map(x => Math.abs(gc(x) - x.o))) }; });
  return { allikas: l[0].allikas || "AEMET", algus: a0, lopp: a1, jaamad, vihm, test, nihe, G };
}

// Andaluusia põllumajandusilma võrk (RIA): lähemad jaamad, aga ainult ööpäeva kokkuvõtted. Kasutatakse kontrolliks, mitte kaaludeks.
async function kohalik(koht, stat) {
  if (koht.lat < 35.9 || koht.lat > 38.8 || koht.lon < -7.6 || koht.lon > -1.6) return null;
  const api = "https://www.juntadeandalucia.es/agriculturaypesca/ifapa/riaws/", kr = s => (+s.slice(0, 2) + s.slice(2, 4) / 60 + s.slice(4, 9) / 36e5) * (/[WS]$/.test(s) ? -1 : 1);
  const j = (await (await lae(api + "estaciones")).json()).filter(x => x.activa && !x.bajoplastico).map(x => ({ ...x, la: kr(x.latitud), lo: kr(x.longitud) })).map(x => ({ ...x, km: kaugus(koht.lat, koht.lon, x.la, x.lo) })).sort((a, b) => a.km - b.km)[0];
  if (!j || j.km > 40) return null;
  const a = kuup(stat.algus), b = kuup(stat.lopp), la = j.la.toFixed(3), lo = j.lo.toFixed(3);
  const [m, r] = await Promise.all([lae(`${api}datosdiarios/${j.provincia.id}/${j.codigoEstacion}/${a}/${b}/false`).then(x => x.json()),
    lae(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=temperature_2m_previous_day1,wind_speed_10m_previous_day1,precipitation_previous_day1&models=${MUDELID.map(x => x[0])}&start_date=${a}&end_date=${b}&wind_speed_unit=ms&timezone=Europe%2FMadrid`).then(x => x.json())]);
  const P = {}, w = { T: kaalud(stat, "T", 1), W: kaalud(stat, "W", 1), P: kaalud(stat, "P", 1) };
  r.hourly.time.forEach((t, i) => { const p = P[t.slice(0, 10)] ||= { T: [], W: [], P: [] }; for (const k in p) { const v = koonda(MUDELID.map(x => r.hourly[`${SUURUSED[k][0]}_previous_day1_${x[0]}`]?.[i] ?? null), w[k]); if (v != null) p[k].push(v); } });
  const read = m.filter(x => P[x.fecha]?.T.length >= 23 && x.tempMax != null && x.tempMin != null && x.precipitacion != null && x.velViento != null).map(x => ({ x, p: P[x.fecha] }));
  if (read.length < 30) return null;
  const kesk = f => read.reduce((s, y) => s + f(y), 0) / read.length, sum = v => v.reduce((s, y) => s + y, 0);
  const vihm = { tabas: 0, magas: 0, vale: 0 }; for (const { x, p } of read) { const c = sum(p.P) >= 1, o = x.precipitacion >= 1; if (c && o) vihm.tabas++; else if (o) vihm.magas++; else if (c) vihm.vale++; }
  const W = y => sum(y.p.W) / y.p.W.length, O = y => y.x.velViento, mw = kesk(W), mo = kesk(O);
  const korr = kesk(y => (W(y) - mw) * (O(y) - mo)) / Math.sqrt(kesk(y => (W(y) - mw) ** 2) * kesk(y => (O(y) - mo) ** 2));
  return { nimi: j.nombre, km: Math.round(j.km), korgus: j.altitud, paevi: read.length, vihm, korr, tuulP: mw, tuulM: mo, maxV: kesk(y => Math.abs(Math.max(...y.p.T) - y.x.tempMax)), maxN: kesk(y => Math.max(...y.p.T) - y.x.tempMax), minV: kesk(y => Math.abs(Math.min(...y.p.T) - y.x.tempMin)) };
}

// Estepona ümbrus: idavooluga (45–135° umbes 1,5 km kõrgusel) jääb lubatud vihm siin sageli tulemata, seepärast nõutakse siis suuremat üksmeelt.
// Kontroll RIA Estepona jaamaga 2025–2026: valehäireid 34 asemel 27, tabamusi 105 asemel 104. Aitas 1–3 päeva ette, 5 päeva ette enam mitte. Põhjavoolu kohta oli päevi liiga vähe.
const IDAVOOL = { lat: 36.45, lon: -5.13, km: 12, osa: .8, ette: 3 };
async function idavool(koht) {
  if (kaugus(koht.lat, koht.lon, IDAVOOL.lat, IDAVOOL.lon) > IDAVOOL.km) return null;
  try { const h = (await (await lae(`https://api.open-meteo.com/v1/forecast?latitude=${koht.lat}&longitude=${koht.lon}&hourly=wind_direction_850hPa&models=gfs_seamless&forecast_days=15&timezone=auto&timeformat=unixtime`, 12000)).json()).hourly; return h.time.filter((_, i) => { const d = h.wind_direction_850hPa[i]; return d != null && d >= 45 && d < 135; }); }
  catch (e) { console.warn("idavool", e); return null; } // siis kehtib tavaline reegel
}
// Sajutõenäosuse parandus (parandus.json, GitHub arvutab iga päev mõõtmiste järgi uuesti). Kehtib ainult seal ja nii mitu päeva ette, kus seda on kontrollitud.
const SAJU_PIIRKOND = k => kaugus(k.lat, k.lon, 36.15, -5.35) <= 150 ? "ES" : k.lat > 57.4 && k.lat < 59.9 && k.lon > 21.5 && k.lon < 28.3 ? "EE" : null;
async function sajuparandus(koht) {
  const g = SAJU_PIIRKOND(koht); if (!g) return null;
  try { const r = await fetch((location.protocol === "file:" ? "https://js-stack1.github.io/koondilm/" : "") + "parandus.json", { cache: "no-cache", signal: AbortSignal.timeout(8000) }); return r.ok ? (await r.json())[g] || null : null; }
  catch (e) { console.warn("sajuparandus", e); return null; }
}
const parandaSadu = (k, p) => { const i = Math.min(9, Math.floor(p / 10)), u = p / 10 - i; return 100 * (k[i] * (1 - u) + k[i + 1] * u); };
async function prognoos(koht) {
  const v = "temperature_2m,apparent_temperature,precipitation,precipitation_probability,cloud_cover,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index,is_day,weather_code,snowfall,cape";
  const [r, ida, sp] = await Promise.all([lae(`https://api.open-meteo.com/v1/forecast?latitude=${koht.lat}&longitude=${koht.lon}&hourly=${v}&models=${MUDELID.map(m => m[0])}&forecast_days=15&timezone=auto&wind_speed_unit=ms&timeformat=unixtime`).then(x => x.json()), idavool(koht), sajuparandus(koht)]);
  if (sp) r.sajuparandus = sp;
  if (ida) r.idavool = ida;
  return r;
}

function kaalud(stat, k, ette) { // ette = mitu päeva; kui selle kohta statistikat pole, võetakse lähim lühem
  return MUDELID.map((_, i) => { for (let n = Math.min(7, Math.max(1, ette)); n; n--) { const w = stat?.S[k]?.[n]?.kaal[i]; if (w) return w; } return stat?.S[k]?.some(Boolean) ? 0 : 1; });
}

const GFS = MUDELID.findIndex(m => m[0] === "gfs_seamless");
function koondprognoos(r, stat) {
  const h = r.hourly, a = n => MUDELID.map(m => h[`${n}_${m[0]}`] || []), nyyd = Date.now(), ida = new Set(r.idavool || []);
  const T = a("temperature_2m"), TT = a("apparent_temperature"), P = a("precipitation"), C = a("cloud_cover"), W = a("wind_speed_10m"), G = a("wind_gusts_10m"), D = a("wind_direction_10m"), U = a("uv_index"), Y = a("is_day"), PR = a("precipitation_probability"), KO = a("weather_code"), LU = a("snowfall"), EN = a("cape")[GFS] || [];
  const fk = new Intl.DateTimeFormat("sv", { timeZone: r.timezone, dateStyle: "short" }), ft = new Intl.DateTimeFormat("en-GB", { timeZone: r.timezone, hour: "2-digit", hourCycle: "h23" });
  const tana = Date.parse(fk.format(nyyd)), vahemaluk = {}, kk = (k, n) => vahemaluk[k + n] ||= kaalud(stat, k, n);
  const koik = h.time.map((s, i) => {
    const t = s * 1000, ette = Math.max(1, Math.ceil((t - nyyd) / 864e5)), v = x => x.map(y => y[i] ?? null);
    const o = { t, ette, kp: fk.format(t), tund: +ft.format(t), allikad: { T: v(T), W: v(W), C: v(C), P: v(P) } };
    const wT = kk("T", ette), wW = kk("W", ette), wP = kk("P", ette);
    o.T = koonda(o.allikad.T, wT); o.TT = koonda(v(TT), wT); o.C = koonda(o.allikad.C, kk("C", ette)); o.W = koonda(o.allikad.W, wW); o.G = koonda(v(G), stat?.S.G ? kk("G", ette) : wW);
    o.P = koonda(o.allikad.P, wP); o.osa = koonda(o.allikad.P, wP, true);
    const pr = v(PR).filter(z => z != null); o.pr = pr.length ? pr.reduce((s, z) => s + z, 0) / pr.length : null; // sajutõenäosus: ansamblite lihtne keskmine
    const sk = r.sajuparandus?.[Math.round((Date.parse(o.kp) - tana) / 864e5)]?.k; o.prK = !!sk; if (sk && o.pr != null) o.pr = parandaSadu(sk, o.pr); // prK = mõõtmistega kontrollitud
    o.lave = ette <= IDAVOOL.ette && ida.has(s) ? IDAVOOL.osa : .5; // kui suur osa allikatest peab vihma näitama
    let x = 0, y = 0; v(D).forEach((d, j) => { if (d != null) { const w = wW[j] * (o.allikad.W[j] ?? 0); x += w * Math.sin(d * Math.PI / 180); y += w * Math.cos(d * Math.PI / 180); } });
    o.D = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
    o.U = koonda(v(U), v(U).map(() => 1)); o.paev = v(Y).find(z => z != null) !== 0;
    // Saju liik: lume osakaal (1 mm vett = 0,7 cm lund). Äike: mõne allika äikesekood või GFS-i äikeseenergia koos sajuga (kontrollitud lennujaamade vaatlustega).
    let vesi = 0, lund = 0; o.allikad.P.forEach((z, j) => { const q = LU[j]?.[i]; if (z > 0 && q != null) { vesi += z; lund += Math.min(z, q / .7); } }); o.lumi = vesi ? lund / vesi : LU.some(x => x[i] != null) ? null : o.T < 1 ? 1 : 0;
    const kood = v(KO); o.ai = kood.filter(z => z >= 95).length; o.udu = kood.filter(z => z === 45 || z === 48).length; o.av = EN[i] >= 100 && P[GFS]?.[i] >= .5;
    o.arv = o.allikad.T.filter(z => z != null).length;
    // Kõikumine: suurem kahest – mineviku viga (8 juhul 10-st) või allikate praegune lahknevus.
    const lahk = (p, w, c) => { let s = 0, q = 0; p.forEach((z, j) => { if (z != null && w[j]) { s += w[j] * Math.abs(z - c); q += w[j]; } }); return q ? 1.5 * s / q : 0; };
    const p80 = k => { for (let n = Math.min(7, ette); n; n--) { const q = stat?.S[k]?.[n]?.koond?.p80; if (q) return q; } return 0; };
    o.eT = Math.max(p80("T"), lahk(o.allikad.T, wT, o.T)); o.eW = Math.max(p80("W"), lahk(o.allikad.W, wW, o.W));
    const aste = (e, a, b) => e <= a ? 3 : e <= b ? 2 : 1;
    o.kT = aste(o.eT, 2.5, 4); o.kW = aste(o.eW, 2.5, 4); o.kP = o.osa <= .15 ? 3 : o.osa <= .35 || o.osa >= .65 ? 2 : 1; // vihma täpne kellaaeg ei ole kunagi "kõrge"
    o.k = o.T == null ? 1 : Math.min(ette > 7 ? 1 : 3, stat ? 3 : 2, Math.min(o.kT, o.kW, o.kP));
    return o;
  });
  if (stat?.nihe) { // kohalik parandus: päeva jahedaimal tunnil min-parandus, soojimal max-parandus, vahepeal sujuvalt
    const p = {}; for (const o of koik) if (o.T != null) (p[o.kp] ||= []).push(o);
    for (const l of Object.values(p)) { if (l.length < 20) continue; const a = Math.min(...l.map(o => o.T)), b = Math.max(...l.map(o => o.T)); for (const o of l) { const n = stat.nihe[Math.min(7, o.ette)], f = b > a ? (o.T - a) / (b - a) : .5; o.parandus = n.min * (1 - f) + n.max * f; o.T += o.parandus; if (o.TT != null) o.TT += o.parandus; } }
  }
  const algus = fk.format(nyyd); return koik.filter(o => o.T != null && o.kp >= algus); // tänased möödunud tunnid jäävad alles
}
// Päikesetõus ja -loojang (minuti täpsusega piisav lihtvalem); null, kui päike sel päeval ei tõuse või ei looju.
function paike(k, kp) {
  const r = Math.PI / 180, d = Math.round(Date.parse(kp + "T12:00Z") / 864e5 + 2440587.5 - 2451545 + .0008), J = d - k.lon / 360, M = (357.5291 + .98560028 * J) % 360;
  const C = 1.9148 * Math.sin(M * r) + .02 * Math.sin(2 * M * r) + .0003 * Math.sin(3 * M * r), L = (M + C + 282.9372) % 360, T = 2451545 + J + .0053 * Math.sin(M * r) - .0069 * Math.sin(2 * L * r), s = Math.sin(L * r) * Math.sin(23.4397 * r);
  const w = (Math.sin(-.833 * r) - Math.sin(k.lat * r) * s) / (Math.cos(k.lat * r) * Math.cos(Math.asin(s))); if (Math.abs(w) > 1) return null;
  const h = Math.acos(w) / r / 360, t = x => (x - 2440587.5) * 864e5; return [t(T - h), t(T + h)];
}
