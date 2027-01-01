// Ametlikud ilmahoiatused (MeteoAlarm): Hispaania ja Eesti. Õige piirkond leitakse seadmes, asukohta kuhugi ei saadeta.
// MeteoAlarmi tingimus: viivitus ei tohi ületada 10 minutit, seepärast vanemat nimekirja ei näidata.
"use strict";
const HOIATUS_VANUS = 10 * 60e3, RANNIK_KM = 5;
const MEREALA = /^Costa - |Gulf|Baltic|Moonsund|Peipus/i;
const HOIATUSLIIK = { "wind": "tugev tuul", "rain": "tugev vihm", "snow-ice": "lumi ja jää", "thunderstorm": "äike", "fog": "udu", "high-temperature": "kuumus", "low-temperature": "külm", "coastalevent": "tuul ja lained rannikul", "forest-fire": "metsatulekahju oht", "forestfire": "metsatulekahju oht", "avalanches": "laviinioht", "avalanche": "laviinioht", "flooding": "üleujutus", "rain-flood": "vihm ja üleujutus" };
const TASE = { Yellow: ["kollane", 1, "Ole tähelepanelik."], Orange: ["oranž", 2, "Ohtlik ilm, ole valmis."], Red: ["punane", 3, "Väga ohtlik ilm, järgi ametiasutuste juhiseid."] };
const ALANIMI = { "Lake Peipus": "Peipsi järv", "Northern Baltic Sea": "Läänemere põhjaosa", "Western Gulf of Finland": "Soome lahe lääneosa", "Eastern Gulf of Finland": "Soome lahe idaosa", "Northern Gulf of Riga": "Liivi lahe põhjaosa", "Moonsund": "Väinameri" };
let zonad = null, hoiatused = null, hoiatusJrk = 0; // hoiatused = {koht, aeg, read, viga}

function ringiKaugus(lat, lon, r) { // [kas sees, kaugus km]; r = [laius, pikkus, laius, pikkus …] tuhandikes
  const k = Math.cos(lat * Math.PI / 180); let sees = false, d = Infinity;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const ay = r[i] / 1000 - lat, ax = (r[i + 1] / 1000 - lon) * k, by = r[j] / 1000 - lat, bx = (r[j + 1] / 1000 - lon) * k;
    if (ay > 0 !== by > 0 && 0 < (bx - ax) * -ay / (by - ay) + ax) sees = !sees;
    const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, s = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0; d = Math.min(d, Math.hypot(ax + s * dx, ay + s * dy) * 111.2);
  }
  return [sees, d];
}
function alaKaugus(k, ringid) { let sees = false, d = Infinity; for (const r of ringid) { const [s, e] = ringiKaugus(k.lat, k.lon, r); if (s) sees = !sees; d = Math.min(d, e); } return sees ? 0 : d; } // augud tasanduvad paarsusega
function sobivadAlad(k, alad) { // alad: [[nimi, ringid]] -> nimed: maismaal see, kus koht asub (või lähim kuni 5 km), merealad kuni 5 km
  const l = alad.map(([nimi, r]) => ({ nimi, meri: MEREALA.test(nimi), km: alaKaugus(k, r) })), maa = l.filter(a => !a.meri && a.km <= RANNIK_KM).sort((a, b) => a.km - b.km);
  const min = maa[0]?.km; return new Set([...maa.filter(a => a.km === min), ...l.filter(a => a.meri && a.km <= RANNIK_KM)].map(a => a.nimi));
}
const hoiatusMaa = k => k.lat > 57.3 && k.lat < 60.2 && k.lon > 21.3 && k.lon < 28.4 ? "eesti" : (k.lat > 35 && k.lat < 44 && k.lon > -9.5 && k.lon < 4.5) || (k.lat > 27.4 && k.lat < 29.6 && k.lon > -18.4 && k.lon < -13.2) ? "hispaania" : null;

async function laeHoiatused(k) {
  const maa = hoiatusMaa(k), n = ++hoiatusJrk; if (!maa) { hoiatused = null; naitaHoiatusi(); return; }
  if (hoiatused && hoiatused.koht !== votm(k)) { hoiatused = null; naitaHoiatusi(); }
  try {
    if (maa === "hispaania" && !zonad) { const r = await fetch("zonad.json"); if (!r.ok) throw new Error("zonad HTTP " + r.status); zonad = await r.json(); }
    const r = await fetch(`${KOGUJA}/hoiatused?maa=${maa}`, { cache: "no-store", signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("HTTP " + r.status);
    const x = await r.json(); if (n !== hoiatusJrk) return;
    const nimed = sobivadAlad(k, maa === "hispaania" ? zonad.map(z => [z[1], z[2]]) : Object.entries(x.alad));
    hoiatused = { koht: votm(k), maa, aeg: x.aeg, read: x.read.filter(h => nimed.has(h.ala)), viga: false };
  } catch (e) { if (n !== hoiatusJrk) return; console.warn("hoiatused", e); if (!hoiatused) hoiatused = { koht: votm(k), maa, aeg: 0, read: [], viga: true }; }
  naitaHoiatusi();
}
function naitaHoiatusi() {
  const e = $("hoiatused"), h = hoiatused; if (!h) { e.hidden = true; e.innerHTML = ""; return; }
  const lahti = new Set([...e.querySelectorAll("details[open]")].map(d => d.dataset.id)), tekstid = new Map([...e.querySelectorAll("details")].map(d => [d.dataset.id, d.querySelector(".algne").innerHTML]));
  if (h.viga || Date.now() - h.aeg > HOIATUS_VANUS) { e.hidden = false; e.innerHTML = `<p class="hviga">Ametlikke ilmahoiatusi ei saanud praegu laadida. Vaata neid lehelt <a href="https://www.meteoalarm.org/">www.meteoalarm.org</a>.</p>`; return; }
  const nyyd = Date.now(), tase = x => TASE[x.tase] || [x.tase, 1, ""], read = h.read.filter(x => Date.parse(x.lopp) > nyyd).sort((a, b) => tase(b)[1] - tase(a)[1] || Date.parse(a.algus) - Date.parse(b.algus));
  const tz = h.maa === "eesti" ? "Europe/Tallinn" : h.koht.split(",")[1] < -13 ? "Atlantic/Canary" : "Europe/Madrid", aeg = s => new Date(s).toLocaleString("et", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz });
  e.hidden = !read.length;
  e.innerHTML = read.map(x => { const t = tase(x), kehtib = Date.parse(x.algus) <= nyyd; return `<article class="hoiatus h${t[1]}"><h3><span aria-hidden="true">⚠</span> ${esc(t[0].replace(/^./, c => c.toUpperCase()))} hoiatus: ${esc(HOIATUSLIIK[x.liik.toLowerCase()] || x.liik)}</h3>
  <p><b>${kehtib ? `Kehtib praegu, kuni ${aeg(x.lopp)}` : `${aeg(x.algus)} kuni ${aeg(x.lopp)}`}</b>. ${esc(ALANIMI[x.ala] || x.ala)}. ${t[2]}</p>
  <details data-id="${esc(x.id)}" ${lahti.has(x.id) ? "open" : ""}><summary>Ametlik tekst</summary><div class="algne">${tekstid.get(x.id) || "<p>Laen…</p>"}</div></details>
  <p class="vaike">Allikas: EUMETNET – MeteoAlarm (${h.maa === "eesti" ? "Keskkonnaagentuur" : "AEMET"}), <a href="https://www.meteoalarm.org/">www.meteoalarm.org</a>. Välja antud ${aeg(x.antud)}.</p></article>`; }).join("");
  for (const d of e.querySelectorAll("details[open]")) laeTekst(d);
}
async function laeTekst(d) { // hoiatuse muutmata algtekst
  if (d.dataset.ok || !d.querySelector(".algne").textContent.startsWith("Laen")) return; d.dataset.ok = 1;
  try {
    const r = await fetch(`${KOGUJA}/hoiatus?maa=${hoiatused.maa}&id=${encodeURIComponent(d.dataset.id)}`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("HTTP " + r.status);
    d.querySelector(".algne").innerHTML = (await r.json()).tekstid.map(t => `<div lang="${esc(t.keel)}"><p><b>${esc(t.pealkiri)}</b></p><p>${esc(t.kirjeldus)}</p>${/^https?:/.test(t.juhis) ? "" : `<p>${esc(t.juhis)}</p>`}</div>`).join("");
  } catch (e) { d.querySelector(".algne").innerHTML = `<p>Teksti ei saanud laadida. Vaata <a href="https://www.meteoalarm.org/">www.meteoalarm.org</a>.</p>`; }
}
$("hoiatused").addEventListener("toggle", e => { if (e.target.open) laeTekst(e.target); }, true);
setInterval(() => { if (!document.hidden) laeHoiatused(koht); }, 4 * 60e3);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (hoiatused) naitaHoiatusi(); laeHoiatused(koht); } });
