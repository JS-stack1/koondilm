// Vihmaradar: 2 tundi tagasi ja kuni 90 minutit ette (Pirate Weather / LibreWXR, võtmeta), sealt edasi mudelite tunnisadu (Open-Meteo).
"use strict";
const RADAR = ["https://api.pirateweather.net/librewxr", "https://api.librewxr.net"], VORK = 17, MUDEL_KM = 375, VMUD = ["ecmwf_ifs", "icon_seamless", "gfs_seamless"];
let vk = { ruudud: new Map(), kaadrid: [], i: 0, mang: 0, jrk: 0, nyyd: 0 };
const vKm = z => 40075 * Math.cos(koht.lat * Math.PI / 180) / 2 ** z / 2; // pool z-taseme ruudu laiust
const vPilt = u => new Promise((ok, ei) => { const p = new Image(); p.crossOrigin = "anonymous"; p.onload = () => ok(p); p.onerror = () => ei(new Error("pilt")); p.src = u; });
async function vihmleht() {
  $("vihm").innerHTML = `<p id="vihmseis" role="status">Laen radarit…</p>
  <div class="kaart" id="vkaart"><canvas id="vihmakiht" role="img" aria-label="Saju kaart. Suumi kahe sõrme või hiirerulliga, liiguta lohistades."></canvas>${SUUMINUPUD}<p class="kaardiaeg" id="vihmaeg">Laen kaarti…</p></div>
  <div class="mang"><button id="vmangi">▶ Mängi</button><input id="vkaader" type="range" min="0" max="0" value="0" aria-label="Kaardi kellaaeg"></div>
  <div class="ajad"><button data-h="tagasi">2 h tagasi</button><button data-h="nyyd">Praegu</button><button data-h="ette">Ettepoole</button></div>
  <p class="legend"><span><i style="background:linear-gradient(90deg,#88ddee,#0077aa,#ffcc00,#ff4400)"></i>nõrk – tugev sadu</span></p>
  <p class="selgitus">Suumi kaarti kahe sõrmega, arvutis hiirerulliga. Liiguta lohistades. Punane täpp on ${esc(koht.nimi)}. <b>Kuni 90 minutit ette</b> lükatakse radaripilti edasi saju liikumise järgi. Äkki tekkivat hoovihma see ette ei näe. Kõige kindlam on esimene pool tundi. <b>Sealt kuni 6 tundi ette</b> on kolme ilmamudeli keskmine tunnisadu: see näitab üldist ala kuni ${MUDEL_KM} km kaugusel, mitte täpset vihmapilve.</p>
  <p class="selgitus">Kus radarit ei ole, näitab kaart satelliidi hinnangut. Radar: <a href="https://pirateweather.net/">Pirate Weather</a>, <a href="https://librewxr.net/">LibreWXR</a>, Euroopas EUMETNET OPERA (CC BY 4.0). Mudelid: Open-Meteo.com. Kaart: EUMETSAT, Natural Earth.</p>`;
  laeVihm();
}
async function laeVihm() {
  vPeata(); vKaart.algus(); const k = koht, n = ++vk.jrk, sama = () => n === vk.jrk && $("vkaader");
  let d, host; for (host of RADAR) try { const r = await fetch(host + "/public/weather-maps.json", { cache: "no-store", signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("HTTP " + r.status); d = (await r.json()).radar; if (d.past?.length) break; d = null; } catch (e) { d = null; console.warn("radar", e); }
  if (!sama()) return;
  if (!d) { $("vihmseis").textContent = "Radarit ei saanud praegu laadida."; $("vihmaeg").textContent = "Radar puudub"; return; }
  const kaader = (f, e) => ({ t: f.time * 1000, ette: e, alus: `${host}${f.path}/512/` });
  vk.kaadrid = [...d.past.map(f => kaader(f, 0)), ...(d.nowcast || []).map(f => kaader(f, 1))];
  vk.nyyd = d.past.length - 1; $("vkaader").max = vk.kaadrid.length - 1; vNaita(vk.nyyd); vihmSeis(d, k, f => `${host}${f.path}/256/7/${k.lat.toFixed(4)}/${k.lon.toFixed(4)}/2/1_1.png`, sama);
  try { const m = await mudelSadu(k, vk.kaadrid.at(-1).t); if (!sama()) return; vk.kaadrid.push(...m); $("vkaader").max = vk.kaadrid.length - 1; } catch (e) { console.warn("mudelsadu", e); }
}
async function vihmSeis(d, k, url, sama) { // kas 5 km raadiuses sajab praegu või radari ettevaate järgi
  try {
    const km = vKm(7) * 2 / 256, r = Math.ceil(5 / km), l = [d.past.at(-1), ...(d.nowcast || [])], s = await Promise.all(l.map(f => satJrk(async () => {
      const p = await vPilt(url(f)), c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(p, 0, 0); const q = g.getImageData(128 - r, 128 - r, 2 * r, 2 * r).data; let a = 0; for (let i = 3; i < q.length; i += 4) a += q[i] > 60; return a / (q.length / 4) >= .1; })));
    if (!sama()) return; const aeg = i => hhmm(l[i].time * 1000), a = s.indexOf(true), b = s.indexOf(false), lopp = hhmm(l.at(-1).time * 1000);
    $("vihmseis").innerHTML = a < 0 ? `<b>Kella ${lopp}-ni ei ole radari järgi siia sadu tulemas.</b>` : a > 0 ? `<b>Sadu võib siia jõuda kella ${aeg(a)} paiku.</b>` : b > 0 ? `<b>Praegu sajab siin või lähedal. Sadu võib lõppeda kella ${aeg(b)} paiku.</b>` : `<b>Praegu sajab siin või lähedal ja sadu kestab vähemalt kella ${lopp}-ni.</b>`;
  } catch (e) { console.warn("vihmseis", e); if (sama()) $("vihmseis").textContent = "Radari hinnangut selle koha kohta ei saanud arvutada."; }
}
const vMalu = new Map();
async function mudelSadu(k, alates) { // tunnisadu 17 × 17 punktis, kaardi vahed silutakse
  const v = votm(k); let d = vMalu.get(v);
  if (!d || Date.now() - d.aeg > 30 * MIN) {
    const R = 6378137, m = MUDEL_KM * 1000 / Math.cos(k.lat * Math.PI / 180), x = k.lon * Math.PI / 180 * R, y = R * Math.log(Math.tan(Math.PI / 4 + k.lat * Math.PI / 360)), la = [], lo = [];
    for (let i = 0; i < VORK; i++) for (let j = 0; j < VORK; j++) { la.push((Math.atan(Math.exp((y + m - 2 * m * (i + .5) / VORK) / R)) * 360 / Math.PI - 90).toFixed(2)); lo.push((((x - m + 2 * m * (j + .5) / VORK) / R * 180 / Math.PI + 540) % 360 - 180).toFixed(2)); }
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=precipitation&models=${VMUD}&forecast_hours=8&timeformat=unixtime`, { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error("HTTP " + r.status);
    d = { aeg: Date.now(), r: await r.json() }; vMalu.set(v, d);
  }
  return d.r[0].hourly.time.map((t, h) => ({ t: t * 1000, mudel: d.r.map(p => { const a = VMUD.map(m => p.hourly["precipitation_" + m]?.[h]).filter(x => x != null); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }) })).filter(f => f.t - 30 * MIN > alates && f.t <= Date.now() + 6.5 * 60 * MIN); // väärtus on eelnenud tunni sadu
}
function mudelKiht(a) { // mm tunnis: helesinisest punaseni
  const A = [[.05, 136, 221, 238, 0], [.2, 136, 221, 238, 190], [1, 0, 140, 190, 210], [3, 0, 95, 150, 225], [6, 255, 204, 0, 235], [12, 255, 68, 0, 240]], W = 128, im = new ImageData(W, W), v = (i, j) => a[Math.max(0, Math.min(VORK - 1, i)) * VORK + Math.max(0, Math.min(VORK - 1, j))];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const fy = (y + .5) / W * VORK - .5, fx = (x + .5) / W * VORK - .5, i = Math.floor(fy), j = Math.floor(fx), u = fy - i, w = fx - j, q = (v(i, j) * (1 - w) + v(i, j + 1) * w) * (1 - u) + (v(i + 1, j) * (1 - w) + v(i + 1, j + 1) * w) * u;
    if (q < .05) continue; let n = A.findIndex((s, e) => e && q < s[0]); if (n < 0) n = A.length - 1; const s = A[n - 1], e = A[n], t = Math.min(1, (q - s[0]) / (e[0] - s[0])); for (let c = 0; c < 4; c++) im.data[(y * W + x) * 4 + c] = s[c + 1] + (e[c + 1] - s[c + 1]) * t;
  }
  const c = document.createElement("canvas"); c.width = c.height = W; c.getContext("2d").putImageData(im, 0, 0); return c;
}
// Kaardi ruudud 512 px. Korraga kuni 8 päringut, nähtav kaader enne.
const vOotel = []; let vTool = 0;
const vKaart = looKaart({ leht: "vihm", kast: "vkaart", louend: "vihmakiht", aken: "L-vihm", varv: "#ff3b30", maali: vMaali });
const vAlusUrl = (z, x, y) => { const S = 2 * Math.PI * 6378137, a = S / 2 ** z, l = x * a - S / 2, u = S / 2 - y * a; return `${SAT}wms?service=WMS&version=1.3.0&request=GetMap&layers=backgrounds:ne_gray,backgrounds:ne_10m_coastline&styles=&crs=EPSG:3857&bbox=${[l, u - a, l + a, u].map(Math.round)}&width=512&height=512&format=image/jpeg`; };
function vRuudud() { // vaates olevad ruudud
  const { x: kx, y: ky, z: kz } = vKaart, z = Math.floor(kz), n = 2 ** z, h = vKaart.laius() / 2 / (512 * 2 ** kz), l = [];
  for (let y = Math.max(0, Math.floor((ky - h) * n)); y <= Math.min(n - 1, Math.floor((ky + h) * n)); y++) for (let x = Math.max(0, Math.floor((kx - h) * n)); x <= Math.min(n - 1, Math.floor((kx + h) * n)); x++) l.push([z, x, y]);
  return l;
}
function vJarg() {
  while (vTool < 8 && vOotel.length) { const r = vOotel.shift(); vTool++; vPilt(r.url).then(p => { r.pilt = p; vKaart.joonista(); }, () => { r.viga = (r.viga || 0) + 1; if (r.viga < 3) return new Promise(f => setTimeout(f, 800 * r.viga)).then(() => { vOotel.push(r); }); }).finally(() => { vTool--; if (r.pilt || r.viga >= 3) r.ok(); vJarg(); }); }
}
function vRuut(url, kohe) {
  let r = vk.ruudud.get(url); if (r && !r.pilt && r.viga >= 3) { vk.ruudud.delete(url); r = null; }
  if (!r) { r = { url }; r.valmis = new Promise(f => { r.ok = f; }); vk.ruudud.set(url, r); if (kohe) vOotel.unshift(r); else vOotel.push(r); if (vk.ruudud.size > 500) for (const [u, q] of vk.ruudud) { if (vk.ruudud.size <= 400) break; if (q.pilt && u !== url) vk.ruudud.delete(u); } vJarg(); }
  return r;
}
const vRadarUrl = (f, z, x, y) => `${f.alus}${z}/${x}/${y}/2/1_1.png`, vLae = f => f.mudel ? Promise.resolve() : Promise.all(vRuudud().map(q => vRuut(vRadarUrl(f, ...q)).valmis));
function vMaali({ g, W, S, X, Y, kx, ky, kmPx }) {
  const f = vk.kaadrid[vk.i];
  const kiht = (url, kohe) => { for (const [z, x, y] of vRuudud()) { const a = 1 / 2 ** z, r = vRuut(url(z, x, y), kohe), L = X(x * a), T = Y(y * a), s = a * S; if (r.pilt) { g.drawImage(r.pilt, L, T, s + .5, s + .5); continue; }
    for (let q = 1; q <= 4 && z - q >= 0; q++) { const o = vk.ruudud.get(url(z - q, x >> q, y >> q)); if (o?.pilt) { const m = 512 >> q; g.drawImage(o.pilt, (x & (1 << q) - 1) * m, (y & (1 << q) - 1) * m, m, m, L, T, s + .5, s + .5); break; } } } };
  kiht(vAlusUrl, true); g.fillStyle = "#0006"; g.fillRect(0, 0, W, W);
  if (f?.mudel) { const m = MUDEL_KM * kmPx; g.imageSmoothingQuality = "high"; g.drawImage(f.pilt ||= mudelKiht(f.mudel), X(kx) - m, Y(ky) - m, 2 * m, 2 * m); } else if (f) kiht((z, x, y) => vRadarUrl(f, z, x, y), true);
}
function vNaita(i) {
  const f = vk.kaadrid[i]; if (!f || !$("vkaader")) return; vk.i = i; $("vkaader").value = i;
  const silt = f.mudel ? `Mudelid: kell ${hhmm(f.t - 60 * MIN)}–${hhmm(f.t)}` : f.ette ? `Ettevaade: kell ${hhmm(f.t)}` : `Radar: kell ${hhmm(f.t)}${i === vk.nyyd ? ", uusim" : ""}`;
  $("vihmaeg").textContent = silt; $("vihmaeg").dataset.liik = f.mudel ? "mudel" : f.ette ? "ette" : "radar"; $("vkaader").setAttribute("aria-valuetext", silt); vKaart.joonista();
}
function vPeata() { vk.mang = 0; if ($("vmangi")) $("vmangi").textContent = "▶ Mängi"; }
async function vMangi() {
  if (vk.mang) return vPeata(); const m = vk.mang = Date.now(); $("vmangi").textContent = "Laen…"; await Promise.allSettled(vk.kaadrid.map(vLae)); if (vk.mang !== m) return; $("vmangi").textContent = "❚❚ Peata";
  for (let i = vk.i >= vk.kaadrid.length - 1 ? 0 : vk.i; vk.mang === m && $("L-vihm").open; i = (i + 1) % vk.kaadrid.length) { await vLae(vk.kaadrid[i]); vNaita(i); await new Promise(f => setTimeout(f, i === vk.nyyd || i === vk.kaadrid.length - 1 ? 1300 : vk.kaadrid[i]?.mudel ? 900 : 400)); }
  if (vk.mang === m) vPeata();
}
$("vihm").addEventListener("click", e => { const h = e.target.closest("[data-h]")?.dataset.h; if (h && vk.kaadrid.length) { vPeata(); vNaita(h === "tagasi" ? 0 : h === "nyyd" ? vk.nyyd : Math.min(vk.kaadrid.length - 1, vk.i <= vk.nyyd ? vk.nyyd + 3 : vk.i + 3)); } else if (e.target.closest("#vmangi") && vk.kaadrid.length) vMangi(); });
$("vihm").addEventListener("input", e => { if (e.target.id === "vkaader") { vPeata(); vNaita(+e.target.value); } });
