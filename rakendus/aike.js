// Välk ja äikesepilved satelliidilt (EUMETSAT EUMETView, võtmeta). Prognoosi äikesemärk tuleb failist arvutus.js.
"use strict";
const SAT = "https://view.eumetsat.int/geoserver/", MIN = 60e3, VALK_KM = 150, VALK_PX = 300;
let valk = null, valkJrk = 0, kaart = { kaadrid: [], i: 0, mang: 0 };
const isoZ = t => new Date(t).toISOString().slice(0, 19) + "Z", hhmm = t => new Date(t).toLocaleTimeString("et", { hour: "2-digit", minute: "2-digit", timeZone: toores?.timezone });
let satTool = 0; const satOotel = [];
async function satJrk(f) { // korraga kuni 4 päringut ja tõrke korral kuni 2 uut katset, et satelliidi teenust mitte koormata
  if (satTool >= 4) await new Promise(r => satOotel.push(r)); else satTool++;
  try { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i >= 2) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); } }
  finally { const j = satOotel.shift(); if (j) j(); else satTool--; }
}
function satUrl(kihid, k, km, px, t, vorm = "image/png") { // ruut koha ümber; Mercatori meetrid venivad laiusega
  const R = 6378137, x = k.lon * Math.PI / 180 * R, y = R * Math.log(Math.tan(Math.PI / 4 + k.lat * Math.PI / 360)), m = km * 1000 / Math.cos(k.lat * Math.PI / 180);
  return `${SAT}wms?service=WMS&version=1.3.0&request=GetMap&layers=${kihid}&styles=&crs=EPSG:3857&bbox=${[x - m, y - m, x + m, y + m].map(Math.round)}&width=${px}&height=${px}&format=${vorm}&transparent=${vorm === "image/png"}&time=${isoZ(t)}`;
}
async function satAeg(kiht) { // kihi uusim pilt
  const r = await fetch(`${SAT}mtg_fd/${kiht}/wms?service=WMS&version=1.3.0&request=GetCapabilities`, { cache: "no-store", signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("HTTP " + r.status);
  const t = Date.parse((await r.text()).match(/<Dimension name="time" default="([^"]+)"/)?.[1]); if (!t) throw new Error("aeg puudub"); return t;
}
async function valkPilt(k, t) { // lähim välk ühel 5 minuti pildil
  const r = await fetch(satUrl("mtg_fd:li_afa", k, VALK_KM, VALK_PX, t), { signal: AbortSignal.timeout(20000) }); if (!r.ok || !/png/.test(r.headers.get("content-type"))) throw new Error("välgupilt " + r.status);
  const b = await createImageBitmap(await r.blob()), c = document.createElement("canvas"); c.width = c.height = VALK_PX; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(b, 0, 0);
  const d = g.getImageData(0, 0, VALK_PX, VALK_PX).data, s = 2 * VALK_KM / VALK_PX; let m = null;
  for (let y = 0; y < VALK_PX; y++) for (let x = 0; x < VALK_PX; x++) if (d[(y * VALK_PX + x) * 4 + 3] > 127) { const dx = (x + .5 - VALK_PX / 2) * s, dy = (VALK_PX / 2 - y - .5) * s, km = Math.hypot(dx, dy); if (km <= VALK_KM && (!m || km < m.km)) m = { km, suund: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 }; }
  return { t, m };
}
async function laeValk(k) {
  const n = ++valkJrk, v = votm(k); if (valk?.koht !== v) { valk = null; naitaValk(); }
  try {
    const uus = await satJrk(() => satAeg("li_afa")); if (n !== valkJrk) return; if (valk?.uus === uus && !valk.viga) { valk.kysitud = Date.now(); naitaValk(); return; }
    const vana = new Map((valk?.l || []).map(x => [x.t, x])), l = await Promise.all(Array.from({ length: 12 }, (_, i) => vana.get(uus - i * 5 * MIN) || satJrk(() => valkPilt(k, uus - i * 5 * MIN)))); if (n !== valkJrk) return;
    valk = { koht: v, uus, l, kysitud: Date.now() };
  } catch (e) { if (n !== valkJrk) return; console.warn("välk", e); if (!valk?.l) valk = { koht: v, viga: true }; }
  naitaValk();
}
const ILMAKAAR = ["põhjas", "kirdes", "idas", "kagus", "lõunas", "edelas", "läänes", "loodes"], valgus = m => m.km < 5 ? "siinsamas" : `${Math.round(m.km / 5) * 5} km ${ILMAKAAR[Math.round(m.suund / 45) % 8]}`;
const valkVana = () => !valk || valk.viga || Date.now() - valk.uus > 45 * MIN;
const lahimValk = min => valkVana() ? null : valk.l.filter(x => x.m && x.t > valk.uus - min * MIN).sort((a, b) => a.m.km - b.m.km)[0];
function naitaValk() { // punane teade avalehel, kui viimase 30 minuti jooksul oli välk kuni 50 km kaugusel
  const x = lahimValk(30), e = $("valk"); e.hidden = !(x && x.m.km <= 50);
  if (!e.hidden) e.innerHTML = `<button data-leht="aike">${VALGUMARK}<span><b>Välk ${valgus(x.m)}</b>Satelliit nägi seda kell ${hhmm(x.t)}. Ava kaart.</span></button>`;
  const s = $("valkseis"); if (s) s.innerHTML = valkTekst();
}
function valkTekst() {
  if (valk?.viga || (valk && valkVana())) return `<b>Värsket välguinfot ei ole praegu saada.</b> See ei tähenda, et äikest ei ole.`; if (!valk) return "Laen välguinfot…";
  const a = lahimValk(60), kuni = hhmm(valk.uus + 5 * MIN);
  if (!a) return `<b>Viimase tunni jooksul satelliit ${VALK_KM} km raadiuses välku ei näinud.</b> Andmed on kuni kella ${kuni}.`;
  const v = valk.l.find(x => x.m), r = valk.l.slice(0, 3).filter(x => x.m).map(x => x.m.km), e = valk.l.slice(6, 9).filter(x => x.m).map(x => x.m.km), d = r.length && e.length ? Math.min(...r) - Math.min(...e) : 0;
  return `<b>Lähim välk viimase tunni jooksul: ${valgus(a.m)}, kell ${hhmm(a.t)}.</b> Viimati oli välku näha kell ${hhmm(v.t)}, siis lähim ${valgus(v.m)}.${d <= -15 ? " Välk on poole tunniga lähemale tulnud." : d >= 15 ? " Välk on poole tunniga kaugemale läinud." : ""} Andmed on kuni kella ${kuni}.`;
}
// Äikeseleht
const KIHID = "mtg_fd:ir105_hrfi,mtg_fd:h40b,mtg_fd:li_afa";
function aikeleht() {
  const paevad3 = [...new Set(tunnid.map(o => o.kp))].map(kp => [kp, tunnid.filter(o => o.kp === kp && o.t > Date.now() - TUND)]).filter(x => x[1].some(o => o.ette <= 3)).slice(0, 3);
  $("aike").innerHTML = `<h3>Kas praegu on välku?</h3><p id="valkseis" role="status">${valkTekst()}</p>
  <div id="kaart" class="kaart"><canvas id="aikekiht" role="img" aria-label="Satelliidikaart: pilved, sadu ja välk. Suumi kahe sõrme või hiirerulliga, liiguta lohistades."></canvas>${SUUMINUPUD}<p id="kaardiaeg">Laen kaarti…</p></div>
  <div class="mang"><button id="mangi" aria-label="Mängi viimaste tundide liikumine">▶ Mängi</button><input id="kaader" type="range" min="0" max="0" value="0" aria-label="Kaardi kellaaeg"></div>
  <p class="legend"><span><i style="background:linear-gradient(90deg,#fef9bd,#fd8d3c,#b10026)"></i>välk</span><span><i style="background:linear-gradient(90deg,#ccffcc,#33b333,#3399cc)"></i>sadu</span><span><i style="background:linear-gradient(90deg,#333,#fff)"></i>pilved, valgem on kõrgem</span></p>
  <p class="selgitus">Suumi kaarti kahe sõrmega, arvutis hiirerulliga. Liiguta lohistades. Sinine täpp on ${esc(koht.nimi)}. Äikesepilv on kaardil ere valge ala, mille kohal on sadu ja välk.</p>
  <p class="hviga"><b>Kaart jääb tegelikkusest 10–30 minutit maha.</b> Kui näed välku või kuuled äikest, mine kohe varju ega oota kaardi uuenemist.</p>
  <h3>Kas äikest on oodata?</h3>${tunnid.length ? `<ul class="aikepaevad">${paevad3.map(([kp, l]) => { const a = l.filter(aikeoht); return `<li><b>${paevaNimi(kp, 1)}, ${lkp(kp)}:</b> ${a.length ? `äike on võimalik kell ${vahemikud(a)}` : "äikese märke ei ole"}</li>`; }).join("")}</ul>` : ""}
  <p class="selgitus">Äikest on raske ette näha. Proovisin seda reeglit 2026. aasta prognoosidel, mis olid tehtud üks päev ette, ja võrdlesin Gibraltari, Málaga ja Tallinna lennujaama vaatlustega: 26 äikesepäevast tabas see 17. Hoiatusi tuli 85 päeval, seega umbes neli viiest jäi tulemata. Märk tähendab „võimalik“, märgi puudumine ei tähenda „kindlasti mitte“. Kaugemale kui kolm päeva ma äikest ei näita.</p>
  <p class="selgitus">Ametlikud äikesehoiatused on avalehel tundide kohal, kui mõni kehtib.</p>
  <p class="selgitus">Satelliit: EUMETSAT Meteosat (välk MTG LI, pilved FCI) ja H SAF (sadu), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, kaardiks kokku pandud. Sadu on satelliidi hinnang, mitte ilmaradar. Rannajoon: Natural Earth.</p>`;
  laeKaart();
}
// Üks satelliidipilt katab vaate ja veerandi jagu selle ümber. Liigutamise ajal nihkub vana pilt, uus küsitakse pärast peatumist.
const aKaart = looKaart({ leht: "aike", kast: "kaart", louend: "aikekiht", aken: "L-aike", zMax: 8, varv: "#1d7ff0", maali: aMaali, muutus: () => { clearTimeout(kaart.taimer); kaart.taimer = setTimeout(uusVaade, 450); } });
function looVaade() { const W = aKaart.laius(), h = W / 2 / (512 * 2 ** aKaart.z) * 1.25; return { x: aKaart.x, y: aKaart.y, z: aKaart.z, h, px: Math.min(1000, Math.round(W * 1.25 * Math.min(2, devicePixelRatio || 1))) }; }
function uusVaade() { // kas praegune pilt enam ei kata vaadet või on liiga udune
  if (!$("aikekiht") || !kaart.kaadrid.length) return; const v = kaart.vaade, u = looVaade(), n = u.h / 1.25; if (Math.abs(u.z - v.z) < .4 && Math.abs(u.x - v.x) + n <= v.h * 1.001 && Math.abs(u.y - v.y) + n <= v.h * 1.001) return;
  kaart.vaade = u; laeRand(); naitaKaader(kaart.i);
}
function vaateUrl(kihid, v, t, vorm) { const S = 2 * Math.PI * 6378137, x = a => a * S - S / 2, y = a => S / 2 - a * S; return `${SAT}wms?service=WMS&version=1.3.0&request=GetMap&layers=${kihid}&styles=&crs=EPSG:3857&bbox=${[x(v.x - v.h), y(v.y + v.h), x(v.x + v.h), y(v.y - v.h)].map(Math.round)}&width=${v.px}&height=${v.px}&format=${vorm || "image/png"}&transparent=${!vorm}&time=${isoZ(t)}`; }
const vaatePilt = (v, url) => satJrk(() => v === kaart.vaade ? vPilt(url) : null); // vahepeal vahetunud vaate pilti ei küsita
async function laeRand() { const v = kaart.vaade; try { const p = await vaatePilt(v, vaateUrl("backgrounds:ne_10m_coastline", v, kaart.kaadrid[0].t)); if (p && v === kaart.vaade) { kaart.rand = { v, p: [p] }; aKaart.joonista(); } } catch (e) { console.warn("rannajoon", e); } }
function aMaali({ g, X, Y, S }) { const kiht = o => { if (o) for (const p of o.p) g.drawImage(p, X(o.v.x - o.v.h), Y(o.v.y - o.v.h), 2 * o.v.h * S, 2 * o.v.h * S); }; kiht(kaart.naha?.pilt); g.globalAlpha = .8; kiht(kaart.rand); g.globalAlpha = 1; }
async function laeKaart() {
  peata(); const jrk = kaart.jrk = (kaart.jrk || 0) + 1; kaart.kaadrid = []; kaart.naha = kaart.rand = null; aKaart.algus();
  try {
    const [a, b, v] = await Promise.all(["h40b", "ir105_hrfi", "li_afa"].map(x => satJrk(() => satAeg(x)))), h = Math.min(a, b); if (jrk !== kaart.jrk || !$("kaader")) return;
    kaart.kaadrid = Array.from({ length: 12 }, (_, i) => ({ t: h - (11 - i) * 10 * MIN })); if (v > h) kaart.kaadrid.push({ t: v, pilved: h }); // välk jõuab kohale enne pilvi
    kaart.vaade = looVaade(); laeRand(); $("kaader").max = kaart.kaadrid.length - 1; naitaKaader(kaart.kaadrid.length - 1);
  } catch (e) { console.warn("kaart", e); if (jrk === kaart.jrk && $("kaardiaeg")) $("kaardiaeg").textContent = "Kaarti ei saanud laadida."; }
}
function laeKaader(f) { // f.pilt jääb alles, kuni uue vaate oma kohale jõuab
  const v = kaart.vaade; if (f.pilt?.v === v) return Promise.resolve(); if (f.laeb?.v === v) return f.laeb.p;
  const l = f.pilved ? [vaateUrl("mtg_fd:ir105_hrfi,mtg_fd:h40b", v, f.pilved, "image/jpeg"), vaateUrl("mtg_fd:li_afa", v, f.t)] : [vaateUrl(KIHID, v, f.t, "image/jpeg")];
  const p = Promise.all(l.map(u => vaatePilt(v, u))).then(p => { if (p.every(Boolean) && v === kaart.vaade) { f.pilt = { v, p }; if (kaart.naha === f) aKaart.joonista(); } }).finally(() => { if (f.laeb?.v === v) f.laeb = null; }); f.laeb = { v, p }; return p;
}
function kaadriSilt(f) { kaart.naha = f; $("kaardiaeg").textContent = f.pilved ? `Välk ${hhmm(f.t)}, pilved ${hhmm(f.pilved)}, uusim pilt` : `Kell ${hhmm(f.t)}`; $("kaader").setAttribute("aria-valuetext", hhmm(f.t)); aKaart.joonista(); }
async function naitaKaader(i) {
  kaart.i = i; const f = kaart.kaadrid[i]; if (!f || !$("kaader")) return; $("kaader").value = i; if (f.pilt) kaadriSilt(f); else if (!kaart.mang) $("kaardiaeg").textContent = `Laen kella ${hhmm(f.t)} pilti…`;
  try { await laeKaader(f); if (kaart.i === i && kaart.kaadrid[i] === f && f.pilt && $("kaader")) kaadriSilt(f); }
  catch (e) { if (kaart.i === i && kaart.kaadrid[i] === f && !f.pilt && $("kaardiaeg")) $("kaardiaeg").textContent = "Seda pilti ei saanud laadida."; }
}
function peata() { kaart.mang = 0; if ($("mangi")) $("mangi").textContent = "▶ Mängi"; }
async function mangi() {
  if (kaart.mang) return peata(); const m = kaart.mang = Date.now(); $("mangi").textContent = "Laen…"; const l = kaart.kaadrid; await Promise.allSettled(l.map(laeKaader)); if (kaart.mang !== m) return;
  $("mangi").textContent = "❚❚ Peata";
  for (let i = 0; kaart.mang === m && $("L-aike").open; i = (i + 1) % l.length) { const n = naitaKaader(i); if (!l[i].pilt) await n; await new Promise(f => setTimeout(f, i === l.length - 1 ? 1500 : 450)); }
  if (kaart.mang === m) peata();
}
$("aike").addEventListener("click", e => { if (e.target.closest("#mangi") && kaart.kaadrid.length) mangi(); });
$("aike").addEventListener("input", e => { if (e.target.id === "kaader") { peata(); naitaKaader(+e.target.value); } });
setInterval(() => { if (!document.hidden) laeValk(koht); }, 5 * MIN);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { naitaValk(); if (!valk?.kysitud || Date.now() - valk.kysitud > 4 * MIN) laeValk(koht); } });
