// Kuvamine, kohavalik ja salvestamine.
"use strict";
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nr = (x, d = 0) => { const y = +x.toFixed(d); return (Object.is(y, -0) ? 0 : y).toFixed(d).replace(".", ",").replace("-", "−"); };
const malu = { v(k, d) { try { return JSON.parse(localStorage.getItem("ilm." + k)) ?? d; } catch (e) { return d; } }, p(k, x) { try { localStorage.setItem("ilm." + k, JSON.stringify(x)); } catch (e) { } } };
const VAIKIMISI = { nimi: "Estepona", lat: 36.46, lon: -5.05 };
const votm = k => k.lat + "," + k.lon, KINDLUS = ["", "madal", "keskmine", "kõrge"];
let koht = malu.v("koht", VAIKIMISI), lemmikud = malu.v("lemmikud", [VAIKIMISI]), toores = null, stat = null, tunnid = [], valitud = null, naitaja = "T", jrk = 0, laetud = 0, avatud = {};

const suund = d => ["põhjast", "kirdest", "idast", "kagust", "lõunast", "edelast", "läänest", "loodest"][Math.round(d / 45) % 8];
const pilv = c => c < 15 ? "selge" : c < 45 ? "vähese pilvisusega" : c < 80 ? "vahelduva pilvisusega" : "pilves";
const sajab = o => o.osa >= o.lave && o.P >= .05;
const prots = x => x == null || x < 5 ? "–" : Math.round(x / 5) * 5 + "%"; // tõenäosus 5% täpsusega
const lumi = o => o.T < 1; // alla 1° loetakse sadu lumeks või lörtsiks
function ikoon(c, vihm, paev, kylm) {
  const taht = paev ? `<circle cx="${c < 15 ? 24 : 18}" cy="${c < 15 ? 24 : 18}" r="${c < 15 ? 12 : 10}" fill="#ffc52e"/>` : `<path d="M${c < 15 ? "30 34A13 13 0 1 1 26 10 10 10 0 0 0 30 34" : "23 26A10 10 0 1 1 20 7 8 8 0 0 0 23 26"}z" fill="#ffc52e"/>`;
  const p = c >= 80 || vihm, pv = c < 15 && !vihm ? "" : `<path d="M14 36a8 8 0 0 1 1-16 11 11 0 0 1 21 2 7 7 0 0 1 0 14z" fill="${p ? "#7f97b0" : "#a9bed3"}"/>`;
  const v = vihm && kylm ? `<g fill="#6cb2f5"><circle cx="16" cy="42" r="2.5"/><circle cx="25" cy="42" r="2.5"/><circle cx="34" cy="42" r="2.5"/></g>` : vihm ? `<path d="M17 39l-2 6M26 39l-2 6M35 39l-2 6" stroke="#2a9fd0" stroke-width="3" stroke-linecap="round"/>` : "";
  return `<svg viewBox="0 0 48 48" role="img" aria-label="${vihm ? kylm ? "sajab lund või lörtsi" : "sajab vihma" : pilv(c)}">${p ? "" : taht}${pv}${v}</svg>`;
}
const nool = d => `<span class="noku" style="transform:rotate(${Math.round(d + 180)}deg)" aria-hidden="true">↑</span>`;
const paevaNimi = (kp, pikk) => { const d = new Date(kp + "T12:00:00"), i = [...new Set(tunnid.map(o => o.kp))].indexOf(kp); return i === 0 ? "Täna" : i === 1 ? "Homme" : d.toLocaleDateString("et", { weekday: pikk ? "long" : "short" }).replace(/^./, c => c.toUpperCase()); };
const lkp = kp => `${+kp.slice(8)}.${+kp.slice(5, 7)}`;
function kokku(l) {
  const m = (f, a) => a.reduce((s, o) => s + f(o), 0) / a.length;
  const p = l.filter(o => o.paev), q = p.length ? p : l;
  return { max: Math.max(...l.map(o => o.T)), min: Math.min(...l.map(o => o.T)), pr: Math.max(0, ...l.map(o => o.pr ?? 0)), prK: l.every(o => o.prK), prT: l.reduce((a, o) => (o.pr ?? 0) > (a.pr ?? 0) ? o : a).tund, mm: l.reduce((s, o) => s + (sajab(o) ? o.P : 0), 0), vt: l.filter(sajab), voib: l.filter(o => o.osa >= .25 && !sajab(o)), C: m(o => o.C, q), W: m(o => o.W, l), Wmax: Math.max(...l.map(o => o.W)), G: Math.max(...l.map(o => o.G ?? 0)), D: l.reduce((a, o) => o.W > a.W ? o : a).D, U: Math.max(...l.map(o => o.U ?? 0)), k: Math.round(m(o => o.k, l)), paev: p.length > 0, kylm: l.some(sajab) && l.filter(sajab).every(lumi) };
}
// Värviskaala nagu Excelis: päeva väikseimast suurimani. Väike kõikumine jääb kahvatuks, sest skaalal on vähim ulatus.
const ULATUS = { T: 6, W: 4, G: 6 };
function skaala(liik, vaartused) {
  const v = vaartused.filter(x => x != null); let a = Math.min(...v), b = Math.max(...v);
  if (liik === "C") { a = 0; b = 100; } else if (liik === "P") { a = 0; b = Math.max(2, b); }
  else if (b - a < ULATUS[liik]) { const k = (a + b) / 2, u = ULATUS[liik] / 2; a = k - u; b = k + u; if (liik !== "T" && a < 0) { b -= a; a = 0; } }
  return x => {
    if (x == null || (liik === "P" && x < .05)) return "";
    const s = Math.max(0, Math.min(1, (x - a) / (b - a))), [toon, osa] = liik === "T" ? (s < .5 ? ["kylm", (.5 - s) * 2] : ["soe", (s - .5) * 2]) : [{ W: "tuul", G: "tuul", C: "pilv", P: "sadu" }[liik], s];
    return ` style="background:color-mix(in srgb,var(--v-${toon}) ${Math.round(osa * 100)}%,transparent)"`;
  };
}
function muutused(l) { // suurim muutus kolme tunni jooksul ja päeva tipud
  if (l.length < 6) return "";
  const suurim = (k, m) => { let q = null; for (let i = 0; i + 3 < l.length; i++) { const d = (l[i + 3][k] - l[i][k]) * m; if (!q || d > q.d) q = { d, a: l[i].tund, b: l[i + 3].tund }; } return q; };
  const tipp = (k, m) => l.reduce((x, o) => (o[k] ?? -1e9 * m) * m > (x[k] ?? -1e9 * m) * m ? o : x), r = [];
  const lisa = (k, m, lave, nimi, yh) => { const q = suurim(k, m); if (q && q.d >= lave) r.push(`<li><b>${nimi}</b> kell ${q.a}–${q.b}: ${m > 0 ? "+" : "−"}${nr(q.d)}${yh}</li>`); };
  lisa("T", 1, 2, "Soojeneb kõige kiiremini", "°"); lisa("T", -1, 2, "Jahtub kõige kiiremini", "°"); lisa("W", 1, 1.5, "Tuul tugevneb", " m/s"); lisa("W", -1, 1.5, "Tuul nõrgeneb", " m/s");
  const s = tipp("T", 1), j = tipp("T", -1), g = tipp("G", 1);
  r.push(`<li><b>Tipud:</b> soojim kell ${s.tund} (${nr(s.T)}°), jahedaim kell ${j.tund} (${nr(j.T)}°), tugevaim puhang kell ${g.tund} (${nr(g.G)} m/s)</li>`);
  return `<ul class="muutused">${r.join("")}</ul>`;
}
const LEGEND = `<p class="legend"><span><i class="lT"></i>jahe – soe</span><span><i class="lW"></i>nõrk – tugev tuul</span><span><i class="lP"></i>sademed</span></p>`;
function vahemikud(l) { const v = []; for (const o of l) { const e = v.at(-1); if (e && e[1] === o.tund) e[1] = o.tund + 1; else v.push([o.tund, o.tund + 1]); } return v.map(x => `${x[0]}–${x[1]}`).join(", "); }

function taevas(o) {
  const oo = !o.paev, hall = o.C >= 80 || sajab(o), v = oo ? ["#0a1c3a", "#23477c", "#0b2036", "#122f4c", "#17456b"] : hall ? ["#54718e", "#93abc1", "#3d5a52", "#56745f", "#4b7692"] : ["#1766b5", "#79bdf0", "#3f6b62", "#6d8f5a", "#1c86bd"];
  const n = Math.round(o.C / 100 * 5), pl = [[820, 120, 1], [560, 80, .7], [1010, 190, .8], [330, 150, .8], [680, 200, .6]].slice(0, n);
  $("maastik").innerHTML = `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${v[0]}"/><stop offset="1" stop-color="${v[1]}"/></linearGradient></defs><rect width="1200" height="420" fill="url(#g)"/>
  ${hall ? "" : `<circle cx="900" cy="130" r="${oo ? 34 : 52}" fill="${oo ? "#f3eccd" : "#ffc52e"}"/>`}
  ${pl.map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M-80 40a34 34 0 0 1 6-67 52 52 0 0 1 98-8 40 40 0 0 1 56 34 21 21 0 0 1-4 41z" fill="${oo ? "#5b7596" : hall ? "#c3d0dc" : "#fff"}" opacity=".9"/>`).join("")}
  <path d="M0 330C150 250 260 300 380 240S560 270 660 300 900 210 1010 262 1140 290 1200 262V420H0z" fill="${v[2]}"/><path d="M0 368C180 318 330 352 520 336S860 300 1200 346V420H0z" fill="${v[3]}"/>
  <path d="M0 386C300 372 760 392 1200 374V420H0z" fill="${v[4]}"/>${oo ? "" : `<g fill="#fff"><path d="M700 330h26v18h-26zM730 322h22v25h-22zM757 332h30v14h-30zM612 338h22v13h-22z"/></g>`}`;
}

// Värsked mõõtmised otse Cloudflare'i kogujast, et leht ei sõltuks GitHubi ajakavast. Kui see ei vasta, jäävad aemet.js andmed.
const KOGUJA = "https://koondilm-koguja.meteo24.workers.dev";
let kysitud = 0;
async function varsked() {
  if (!aemetLahedal(koht).length || Date.now() - kysitud < 5 * 60e3) return; kysitud = Date.now();
  try {
    const r = await fetch(`${KOGUJA}/tunnid?alates=${new Date(Date.now() - 12 * TUND).toISOString().slice(0, 13)}`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error("HTTP " + r.status);
    for (const [id, ...t] of (await r.json()).read) { const a = AEMET.jaamad.find(x => x.id === id); if (a && (!a.tunnid.length || t[0] > a.tunnid.at(-1)[0])) a.tunnid.push(t); }
    aemetAeg(); ylaosa();
  } catch (e) { console.warn("koguja", e); }
}
const kellaaeg = (aeg, v) => new Date(aeg).toLocaleString("et", { ...v, hour: "2-digit", minute: "2-digit", timeZone: toores?.timezone });
function aemetAeg() { const v = (globalThis.AEMET?.jaamad || []).reduce((m, a) => a.tunnid.at(-1)?.[0] > m ? a.tunnid.at(-1)[0] : m, ""); if (v) $("aemetaeg").textContent = ` (viimane mõõtmine ${kellaaeg(Date.parse(v + ":00:00Z"), { day: "numeric", month: "numeric" })})`; }
function moodetud() { // lähima AEMETi jaama viimane mõõtmine, kui see on alla 4 tunni vana; muidu teade, et mõõtmised on vanad
  let viimane = 0;
  for (const a of aemetLahedal(koht)) { const t = a.tunnid.at(-1); if (!t || t[1] == null || t[3] == null) continue; const aeg = Date.parse(t[0] + ":00:00Z"); viimane = Math.max(viimane, aeg); if (Date.now() - aeg > 4 * TUND) continue;
    return `<p class="vaike">Mõõdeti kell ${new Date(aeg).toLocaleTimeString("et", { hour: "2-digit", minute: "2-digit", timeZone: toores.timezone })}: ${nr(t[1], 1)}°, tuul ${nr(t[3], 1)} m/s${t[4] != null ? `, puhang ${nr(t[4], 1)}` : ""} (${esc(ilus(a.nimi))}, ${Math.round(a.km)} km)</p>`; }
  return viimane ? `<p class="vaike">Jaamade mõõtmised on vanad: viimane on ${kellaaeg(viimane, { day: "numeric", month: "numeric" })}. Prognoosi see ei muuda.</p>` : "";
}
const ilus = s => s.toLowerCase().replace(" - automatica", "").replace(/(^|[\s(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace("Banus", "Banús").replace("Benahavis", "Benahavís");
function ylaosa() {
  $("lemmikud").innerHTML = lemmikud.map((k, i) => `<button data-i="${i}" aria-current="${votm(k) === votm(koht)}">${esc(k.nimi)}</button>${kustutatav === votm(k) ? `<button class="kustuta" data-kustuta="${i}" aria-label="Kustuta lemmik ${esc(k.nimi)}">Kustuta</button>` : ""}`).join("");
  const o = tunnid[0], on = lemmikud.some(k => votm(k) === votm(koht));
  const pea = `<h1 id="koht">${esc(koht.nimi)} ${on ? `<span class="tarn">★ Lemmik</span>` : `<button id="lemmik">☆ Lisa lemmikuks</button>`}${on ? ` <button id="muudanime">Muuda nime</button>` : ""}</h1>`;
  if (!o) { $("praegu").innerHTML = pea + `<p id="olek">Laen prognoosi…</p>`; return; }
  const l = tunnid.filter(x => x.kp === o.kp), s = kokku(l), j = tunnid.slice(0, 24).find(sajab), jv = tunnid.slice(0, 24).find(x => x.osa >= .25);
  $("praegu").innerHTML = pea + `<p class="suur">${nr(o.T)}°</p><p class="lause">${sajab(o) ? lumi(o) ? "Praegu sajab lund või lörtsi" : "Praegu sajab vihma" : "Praegu " + pilv(o.C)}, tundub nagu ${nr(o.TT)}°. Tuul ${nr(o.W)} m/s ${suund(o.D)}, puhanguti ${nr(o.G)}.</p>
  <p class="lause">${sajab(o) ? "" : j ? `${lumi(j) ? "Lund või lörtsi" : "Vihma"} on oodata ${j.kp === o.kp ? "täna" : "homme"} kella ${j.tund} paiku.` : jv ? `Järgmise 24 tunni jooksul on sadu võimalik, osa allikaid näitab seda kella ${jv.tund} paiku.` : "Järgmise 24 tunni jooksul sadu ei ole näha."}</p><p class="vaike">Prognoos selleks tunniks, laetud kell ${new Date(laetud).toLocaleTimeString("et", { hour: "2-digit", minute: "2-digit" })}</p>${moodetud()}`;
  taevas(o);
}

function paevad() {
  const kpd = [...new Set(tunnid.map(o => o.kp))].slice(0, 15); if (!kpd.includes(valitud)) valitud = kpd[0];
  const x = $("paevad").scrollLeft;
  $("paevad").innerHTML = kpd.map((kp, i) => { const s = kokku(tunnid.filter(o => o.kp === kp)); return `<button data-kp="${kp}" class="${i > 6 ? "uldine" : ""}" aria-pressed="${kp === valitud}"><span>${paevaNimi(kp)}<br>${lkp(kp)}</span>${ikoon(s.C, s.mm >= .2, s.paev, s.kylm)}<b>${nr(s.max)}°</b><span>${nr(s.min)}°</span><span class="mm">${s.mm >= .2 ? nr(s.mm, s.mm < 10 ? 1 : 0) + " mm" : s.pr >= 30 ? "võib sadada" : "kuiv"}</span><span class="mm">${s.pr >= 5 ? prots(s.pr) + (s.prK ? "" : "*") : "&nbsp;"}</span></button>`; }).join(""); $("tarnike").hidden = !$("paevad").textContent.includes("*");
  $("paevad").scrollLeft = x;
}

function paev() {
  const l = tunnid.filter(o => o.kp === valitud), s = kokku(l), i = [...new Set(tunnid.map(o => o.kp))].indexOf(valitud), yld = i > 6;
  const kesk = l[l.length >> 1], n = kesk.ette, tv = stat?.S.T?.[Math.min(7, n)]?.koond;
  const vihm = s.vt.length ? `${s.kylm ? "Lund või lörtsi" : "Sadu"} kell ${vahemikud(s.vt)}, kokku umbes ${nr(s.mm, 1)} mm.` : s.voib.length ? `Pigem kuiv, aga osa allikaid näitab sadu kell ${vahemikud(s.voib)}.${s.voib.some(o => o.osa >= .5) ? " Ilm tuleb idast ja siis jääb lubatud vihm siin sageli tulemata." : ""}` : s.pr >= 30 ? "Pigem kuiv, aga võib sadada." : "Kuiv.";
  const tn = s.pr >= 5 ? ` Sajutõenäosus on suurim kell ${s.prT}: ${prots(s.pr)}${s.prK ? "" : " (kontrollimata, võib olla liiga kõrge)"}.` : "";
  const vr = k => l.map(o => o[k]), v = { T: skaala("T", vr("T")), TT: skaala("T", vr("TT")), C: skaala("C", vr("C")), P: skaala("P", l.map(o => sajab(o) ? o.P : 0)), W: skaala("W", vr("W")), G: skaala("G", vr("G")) };
  const osad = [["Öö", 0, 6], ["Hommik", 6, 12], ["Päev", 12, 18], ["Õhtu", 18, 24]].map(([nimi, a, b]) => {
    const q = l.filter(o => o.tund >= a && o.tund < b); if (!q.length) return ""; const z = kokku(q);
    return `<div><h3>${nimi}</h3>${ikoon(z.C, z.vt.length > 0, a >= 6 && a < 18, z.kylm)}<b>${nr(z.min) === nr(z.max) ? "" : nr(z.min) + "…"}${nr(z.max)}°</b><span>${z.vt.length ? `${nr(z.mm, 1)} mm` : z.voib.length || z.pr >= 30 ? "võib sadada" : "kuiv"}${z.pr >= 5 ? `, sajutõenäosus ${prots(z.pr)}` : ""}</span><span>tuul ${nr(z.W)} m/s, puhang ${nr(z.G)}</span></div>`;
  }).join("");
  $("paev").innerHTML = `<div class="pea"><h2>${paevaNimi(valitud, 1)}, ${lkp(valitud)}: ${nr(s.min) === nr(s.max) ? "" : nr(s.min) + "…"}${nr(s.max)}°</h2><span class="kindlus k${s.k}">Usaldusväärsus ${KINDLUS[s.k]}</span></div>
  <p>${pilv(s.C).replace(/^./, c => c.toUpperCase())}. ${vihm}${tn} Tuul kuni ${nr(s.Wmax)} m/s ${suund(s.D)}, puhanguti ${nr(s.G)} m/s.${s.U >= 1 ? ` UV-indeks kuni ${nr(s.U)}.` : ""}</p>
  <p class="selgitus">${yld ? `Nii kaugele ette ulatub ${kesk.arv} allikat 6-st ja täpsust ei ole kontrollitud. Vaata ainult üldist suunda.` : tv ? `Nii kaugele ette tehtud koondprognoos on 8 tunnil 10-st eksinud temperatuuriga kuni ${nr(tv.p80, 1)}°. Praegu on allikaid ${kesk.arv}.` : stat ? "Selle koha lähedal ei ole piisavalt mõõtmisi, seega on hinnang ainult allikate üksmeele järgi." : "Arvutan allikate täpsust…"}</p>
  <div class="osad">${osad}</div>
  ${yld ? "" : `<h3>Temperatuur tunni kaupa</h3><p class="selgitus">Joon on koondprognoos, sinine ala näitab tõenäolist kõikumist, hallid jooned on üksikud allikad.</p><svg id="graafik" role="img" aria-label="Temperatuuri graafik; samad arvud on allolevas tabelis"></svg>
  <h3>Tunnid</h3>${muutused(l)}${LEGEND}<p class="selgitus">Protsent on tõenäosus, et selle tunni jooksul sajab vähemalt 0,1 mm. ${s.prK ? "See on parandatud varasemate mõõtmiste järgi." : "Selle päeva protsente ei ole mõõtmistega kontrollitud ja need võivad olla liiga kõrged."} „Tundub“ arvestab niiskust ja tuult, aga päikest alles siis, kui see on väga tugev. Talvel näitab see sisuliselt tunnet varjus, päikese käes on soojem.</p>
  <table class="tunnid"><thead><tr><th>Kell</th><th>Ilm</th><th>Temp.</th><th class="lai">Tundub</th><th class="lai">Pilvi</th><th>Sademed</th><th>Tuul, m/s</th><th>Puhang</th><th class="lai">Usaldusväärsus</th></tr></thead><tbody>${l.map((o, i) => `<tr class="${o === tunnid[0] ? "praegune" : ""}"><td>${String(o.tund).padStart(2, "0")}</td><td>${ikoon(o.C, sajab(o), o.paev, lumi(o))}</td><td${v.T(o.T)}><b>${nr(o.T)}°</b>${i && Math.abs(o.T - l[i - 1].T) >= 1.5 ? `<span class="hype" title="suur muutus tunniga">${o.T > l[i - 1].T ? "▲" : "▼"}</span>` : ""}</td><td class="lai"${v.TT(o.TT)}>${nr(o.TT)}°</td><td class="lai"${v.C(o.C)}>${nr(o.C)}%</td><td${v.P(sajab(o) ? Math.max(.1, o.P) : null)}>${sajab(o) ? `<span class="vihm">${nr(Math.max(.1, o.P), 1)} mm</span> <small>${prots(o.pr)}</small>` : `<small>${prots(o.pr)}</small>`}</td><td${v.W(o.W)}>${nool(o.D)} ${nr(o.W)}</td><td${v.G(o.G)}>${o.G == null ? "–" : nr(o.G)}</td><td class="lai"><span class="kindlus k${o.k}">${KINDLUS[o.k]}</span></td></tr>`).join("")}</tbody></table>`}`;
  graafik(l);
}

function graafik(l) {
  const g = $("graafik"); if (!g || l.length < 2) { if (g) g.remove(); return; }
  const w = g.clientWidth || 600, h = 230, x = i => 34 + i * (w - 46) / (l.length - 1), koik = l.flatMap(o => [o.T - o.eT, o.T + o.eT, ...o.allikad.T.filter(v => v != null)]);
  const a = Math.floor(Math.min(...koik) / 5) * 5, b = Math.ceil(Math.max(...koik) / 5) * 5, y = v => 10 + (b - v) * (h - 40) / (b - a), tee = f => l.map((o, i) => { const v = f(o); return v == null ? "" : `${x(i).toFixed(1)} ${y(v).toFixed(1)}`; }).filter(Boolean).join("L");
  let s = ""; for (let v = a; v <= b; v += 5) s += `<path d="M34 ${y(v)}H${w}" stroke="var(--joon)"/><text x="0" y="${y(v) + 4}">${v}°</text>`;
  const samm = Math.ceil(l.length / (w < 500 ? 6 : 12)); l.forEach((o, i) => { if (i % samm === 0) s += `<text x="${x(i)}" y="${h - 4}" text-anchor="middle">${o.tund}</text>`; });
  s += `<path d="M${tee(o => o.T + o.eT)}L${l.map((o, i) => `${x(i)} ${y(o.T - o.eT)}`).reverse().join("L")}z" fill="var(--riba)" opacity=".6"/>`;
  MUDELID.forEach((m, j) => { const d = tee(o => o.allikad.T[j]); if (d) s += `<path d="M${d}" fill="none" stroke="var(--vaikne)" opacity=".55"/>`; });
  g.innerHTML = s + `<path d="M${tee(o => o.T)}" fill="none" stroke="var(--sinine)" stroke-width="3" stroke-linejoin="round"/><g id="osuti"></g>`;
  g.onpointermove = g.onpointerdown = e => {
    const i = Math.max(0, Math.min(l.length - 1, Math.round((e.clientX - g.getBoundingClientRect().left - 34) / ((w - 46) / (l.length - 1))))), o = l[i], X = x(i), v = X > w - 150;
    $("osuti").innerHTML = `<path d="M${X} 10V${h - 26}" stroke="var(--ink)"/><circle cx="${X}" cy="${y(o.T)}" r="5" fill="var(--sinine)" stroke="var(--bg)" stroke-width="2"/><rect x="${v ? X - 146 : X + 8}" y="8" width="138" height="26" rx="6" fill="var(--ink)"/><text x="${v ? X - 138 : X + 16}" y="26" style="fill:var(--bg)">kell ${o.tund}: ${nr(o.T, 1)}° ±${nr(o.eT, 1)}</text>`;
  };
  g.onpointerleave = () => { $("osuti").innerHTML = ""; };
}

function allikad() {
  const l = tunnid.filter(o => o.kp === valitud), N = { T: ["Temperatuur", "°", 1, 0], W: ["Tuul", " m/s", 1, 0], P: ["Sademed", " mm", 1, 1], C: ["Pilvisus", "%", 0, 0] }, [nimi, yh, d, dt] = N[naitaja];
  const n = l[l.length >> 1].ette, st = stat?.S[naitaja]?.[Math.min(7, n)], w = kaalud(stat, naitaja, n), olemas = MUDELID.map((_, j) => l.some(o => o.allikad[naitaja][j] != null)), sum = w.reduce((s, x, j) => s + (olemas[j] ? x : 0), 0);
  const varv = skaala(naitaja, l.flatMap(o => o.allikad[naitaja])), lahter = x => `<td class="v"${varv(x)}>${x == null ? "–" : naitaja === "P" && x < .05 ? "·" : nr(x, dt)}</td>`;
  const vh = v => v == null ? "–" : naitaja === "P" ? nr(v * 100, 0) + "%" : nr(v, d) + yh, k = st?.koond;
  $("allikad").innerHTML = `<details id="d1" ${avatud.d1 ? "open" : ""}><summary>Allikate võrdlus</summary>
  <div class="valik">${Object.entries(N).map(([a, b]) => `<button data-n="${a}" aria-pressed="${a === naitaja}">${b[0]}</button>`).join("")}</div>
  <div class="scroll"><table class="vordlus"><thead><tr><th>${nimi}, kell</th><th>Kaal</th><th>${naitaja === "P" ? "Eksis" : "Viga"}</th>${l.map(o => `<th class="v">${o.tund}</th>`).join("")}</tr></thead><tbody>
  <tr class="koond"><td>Koond</td><td></td><td>${k && n <= 7 ? vh(k.viga) : "–"}</td>${l.map(o => lahter(o[naitaja])).join("")}</tr>
  ${MUDELID.map((m, j) => `<tr><td>${m[1]}<br><small>${m[2]}</small></td><td>${olemas[j] && sum ? nr(100 * w[j] / sum) + "%" : "–"}</td><td>${n <= 7 ? vh(k ? k.allikad[j] : st?.viga[j]) : "–"}</td>${l.map(o => lahter(o.allikad[naitaja][j])).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="selgitus">${naitaja === "T" && stat?.nihe?.some(v => v?.min || v?.max) ? "Koond sisaldab kohalikku parandust ja võib seetõttu olla allikatest soojem või jahedam. " : ""}${naitaja === "T" ? "Sinine on päeva jahedam ja oranž soojem aeg" : "Tugevam värv tähendab suuremat väärtust"}. ${st && n <= 7 ? `Vead on mõõdetud prognoosidel, mis tehti ${n} ${n === 1 ? "päev" : "päeva"} ette.${k ? ` Kõigi allikate lihtne keskmine eksis ${vh(k.lihtne)}.` : ""}${naitaja === "P" && k ? ` Viimase 20 päeva kontrollis tabas koondprognoos ${k.tabas} vihmatundi, ${k.magas} jäi märkamata ja ${k.vale} oli valehäire.` : ""}` : "Selle näitaja või päeva kohta ei ole piisavalt mõõtmisi. Allikate kaalud on siis võrdsed või võetud lühemast prognoosist."}</p></details>
  <details id="d2" ${avatud.d2 ? "open" : ""}><summary>Kuidas usaldusväärsust arvutatakse</summary>
  <p>${stat?.jaamad.length ? `Võrdlen iga allika varasemaid prognoose (1–7 päeva ette) sellega, mida mõõdeti jaamades ${stat.jaamad.map(j => `${esc(j[0])} (${j[1]} km)`).join(", ")}. Aluseks on viimased ${PAEVI} päeva, ja arvutus uueneb kord päevas.` : !stat ? "Arvutan allikate täpsust. Seni on kõik allikad võrdse kaaluga." : "Selle koha jaoks ei ole mõõtmiste võrdlust praegu olemas, seega on kõik allikad võrdse kaaluga."}</p>
  ${kohalikTekst()}
  <ul><li>Täpsem allikas saab suurema kaalu. Temperatuuril, tuulel, pilvisusel ja sademetel on eraldi kaalud.</li><li>Tabelis olev viga on viimaselt 20 päevalt. Kontrolli jaoks arvutati kaalud ainult varasematest päevadest.</li>
  <li>Kõrge: temperatuuri kõikumine kuni 2,5°, tuulel kuni 2,5 m/s ja vihma näitab kuni 15% allikate kaalust. Keskmine: kuni 4°, 4 m/s ning vihma osas kuni 35% või vähemalt 65%. Muu on madal. Päeva hinnang on tundide keskmine, alates 8. päevast alati madal.</li><li>Vihma täpset kellaaega tabavad allikad halvasti, seepärast ei ole vihmatunni usaldusväärsus kunagi kõrge. Millimeetrid ilmuvad, kui vihma näitab vähemalt pool allikate kaalust.${kaugus(koht.lat, koht.lon, IDAVOOL.lat, IDAVOOL.lon) <= IDAVOOL.km ? " Kui ilm tuleb idast, on siin kuni 3 päeva ette vaja 80%: Estepona jaama 2025.–2026. aasta mõõtmistega vähenes nii valehäirete arv 34-lt 27-le." : ""} Sajutõenäosus tuleb eraldi arvutustest, kus iga keskus arvutab ilma läbi palju kordi veidi erineva algusega. Näitan viie keskuse keskmist (Météo-France seda ei anna). ${vihmaKontroll()}</li>
  <li>${stat?.aemet ? "Tuntava" : "Puhangute, tuntava"} temperatuuri, tuule suuna ja UV täpsust ei kontrollita. Mõõtejaam võib olla sinu kohast erineva ilmaga, eriti tuule osas.</li></ul></details>`;
}
// Sajutõenäosuse kontroll ja parandus (parandus.json, arvutatakse iga päev uuesti).
function vihmaKontroll() {
  const l = toores?.sajuparandus, q = l?.[0]; if (!q?.k) return "Nende täpsust ei ole siin kontrollitud, need võivad olla liiga kõrged.";
  const kp = s => lkp(s) + "." + s.slice(0, 4), paevad = l.map((x, i) => x.k ? ["täna", "homme", "ülehomme"][i] : 0).filter(Boolean);
  return `Lubatud protsendid olid liiga kõrged, seepärast parandan neid mõõtmiste järgi (${paevad.join(", ")}). Parandus arvutatakse iga päev uuesti. Kontroll ${SAJU_PIIRKOND(koht) === "ES" ? "Gibraltari ja lähedaste AEMETi jaamade" : "Tallinna ja Tartu"} mõõtmistega ${kp(q.algus)}–${kp(q.lopp)}: ${q.vahed.filter(v => v[2] >= 20).map(v => `kui allikad lubasid ${v[0]}–${v[1]}%, sadas ${nr(v[3])}% tundidest`).join("; ")}.${paevad.length < 3 ? " Tärniga päevade protsendid on parandamata, sest nende kohta alles kogun andmeid." : ""}`;
}
function kohalikTekst() {
  const q = stat?.aemet; if (q) return `<h3>Kohalik kontroll: ${q.allikas === "AEMET" ? "AEMETi" : "Keskkonnaagentuuri"} jaamad</h3><p>24 tundi ette tehtud koondprognoos võrreldes ööpäevaandmetega ${lkp(q.algus)}–${lkp(q.lopp)}. Tuul on ööpäeva keskmine, puhang päeva tugevaim, m/s.</p>
  <div class="scroll"><table class="vordlus"><thead><tr><th>Jaam</th><th>Mõõdeti tuult</th><th>Prognoosi viga</th><th>Kaldub</th><th>Mõõdeti puhangut</th><th>Puhangu viga</th></tr></thead><tbody>${q.jaamad.map(j => `<tr><td>${esc(ilus(j.nimi))}<br><small>${j.km} km, kõrgus ${j.korgus} m</small></td><td>${nr(j.m, 1)}</td><td>${nr(j.viga, 1)}</td><td>${Math.abs(j.nihe) < .3 ? "–" : (j.nihe > 0 ? "liiga tugev " : "liiga nõrk ") + nr(Math.abs(j.nihe), 1)}</td><td>${nr(j.gm, 1)}</td><td>${nr(j.gviga, 1)}</td></tr>`).join("")}</tbody></table></div>
  <ul><li>${[["max", "päeva soojima"], ["min", "päeva jahedaima"]].map(([k, n]) => q.nihe.some(v => v?.[k]) ? `Prognoosis on ${n} temperatuuri kohalik parandus: viimase 20 päeva kontrollis vähenes viga ${nr(q.test[k + "E"], 1)}°-lt ${nr(q.test[k + "P"], 1)}°-ni.` : `Prognoos eksis ${n} temperatuuriga keskmiselt ${nr(q.test[k + "E"], 1)}°, kohalikku parandust ei ole vaja.`).join(" ")}</li>
  <li>Vihmapäevad (vähemalt 1 mm, kõik jaamad kokku): tabas ${q.vihm.tabas}, magas maha ${q.vihm.magas}, valehäireid ${q.vihm.vale}.</li><li>${q.tunniga ? "Temperatuuri, tuule, puhangute ja sademete kaalud tulevad nendest jaamadest, pilvisuse kaalud lennujaamadest." : "Puhangute kaalud tulevad nendest jaamadest. Tuule tunnikaalud tulevad kaugematest jaamadest seni, kuni AEMETi tunniandmeid on kogutud 30 päeva."}</li></ul>`;
  const k = stat?.kohalik; if (!k) return "";
  return `<h3>Kohalik kontroll: ${esc(k.nimi)}, ${k.km} km</h3><p>Lähem jaam (Andaluusia võrk RIA, ${k.korgus} m merepinnast) annab ainult ööpäeva kokkuvõtteid. Nendega kontrollin koondprognoosi, aga kaalusid ei muuda. Viimase ${k.paevi} päeva 24 tunni prognoosid:</p>
  <ul><li>Vihmapäevad (vähemalt 1 mm): tabas ${k.vihm.tabas}, magas maha ${k.vihm.magas}, valehäireid ${k.vihm.vale}.</li>
  <li>Päeva soojim temperatuur eksis keskmiselt ${nr(k.maxV, 1)}° (${k.maxN < 0 ? "prognoos oli enamasti jahedam" : "prognoos oli enamasti soojem"}), öö jahedaim ${nr(k.minV, 1)}°.</li>
  <li>Tuul: ${k.korr >= .8 ? "tuulised ja vaiksed päevad tabas hästi" : k.korr >= .6 ? "tuulised ja vaiksed päevad tabas rahuldavalt" : "tuuliseid ja vaikseid päevi tabas halvasti"} (seos ${nr(k.korr, 2)}, täiuslik on 1). Jaam mõõtis keskmiselt ${nr(k.tuulM, 1)} m/s ja prognoos andis ${nr(k.tuulP, 1)} m/s. Prognoos käib 10 m kõrguse kohta, jaama anduri kõrgus ei ole teada, seega tugevust ennast nii võrrelda ei saa.</li></ul>`;
}
function joonista() { ylaosa(); if (!tunnid.length) { for (const i of ["paevad", "paev", "allikad"]) $(i).innerHTML = ""; return; } paevad(); paev(); allikad(); }
aemetAeg();
function teade(t) { $("teade").hidden = !t; $("teade").textContent = t || ""; }

async function ava(k, vaheta = true) {
  const nr1 = ++jrk; koht = k; malu.p("koht", k); teade("");
  if (vaheta) { tunnid = []; valitud = null; }
  const stK = "stat7." + votm(k), prK = "prog"; stat = malu.v(stK, null);
  const vana = malu.v(prK, null); toores = vana && vana.k === votm(k) ? vana.r : null; if (toores) { laetud = vana.aeg; tunnid = koondprognoos(toores, stat); }
  joonista(); varsked(); if (typeof laeHoiatused === "function") laeHoiatused(k);
  const p1 = prognoos(k).then(r => { if (nr1 !== jrk) return; toores = r; laetud = Date.now(); malu.p(prK, { k: votm(k), aeg: laetud, r }); tunnid = koondprognoos(r, stat); joonista(); })
    .catch(e => { if (nr1 === jrk) { console.error(e); teade(tunnid.length ? "Uut prognoosi ei saanud laadida. Näitan viimast salvestatud prognoosi." : "Prognoosi ei saanud laadida. Kontrolli internetiühendust ja ava koht uuesti."); if (!tunnid.length) $("olek").textContent = ""; } });
  if (!stat || Date.now() - stat.aeg > 864e5) valmisTapsus(k).then(v => v || tapsus(k)).then(async s => { if (nr1 !== jrk) return; malu.p(stK, s); stat = s; await p1; if (toores && nr1 === jrk) { tunnid = koondprognoos(toores, s); joonista(); } })
    .catch(e => { if (nr1 === jrk) { console.error(e); teade(stat ? "" : "Allikate täpsust ei saanud praegu arvutada. Prognoos on olemas, aga allikad on võrdse kaaluga. Proovi hiljem uuesti."); } });
  await p1;
}

let ot, otsijrk = 0, leitud = [];
$("otsi").oninput = () => { clearTimeout(ot); ot = setTimeout(otsi, 300); };
async function otsi() {
  const q = $("otsi").value.trim(), n = ++otsijrk, m = q.match(/^(-?\d{1,2}[.,]\d+)\s*[,; ]\s*(-?\d{1,3}[.,]\d+)$/); $("tulemused").hidden = q.length < 2; if (q.length < 2) return;
  if (m) { const [la, lo] = [m[1], m[2]].map(s => +(+s.replace(",", ".")).toFixed(2)); leitud = Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [{ nimi: `${nr(la, 2)} / ${nr(lo, 2)}`, lat: la, lon: lo, kus: "koordinaadid" }] : []; }
  else try { const r = await (await lae(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=et&format=json`)).json(); if (n !== otsijrk) return; leitud = (r.results || []).map(x => ({ nimi: x.name, lat: +x.latitude.toFixed(2), lon: +x.longitude.toFixed(2), kus: [x.admin2, x.admin1, x.country].filter(Boolean).join(", ") })); } catch (e) { leitud = []; }
  $("tulemused").innerHTML = leitud.map((x, i) => `<button type="button" data-i="${i}">${esc(x.nimi)} <small>${esc(x.kus)}</small></button>`).join("") || "<p style='padding:10px'>Sellist kohta ei leidnud.</p>";
}
const vali = x => { $("tulemused").hidden = true; $("otsi").value = ""; $("otsi").blur(); ava({ nimi: x.nimi, lat: x.lat, lon: x.lon }); };
$("tulemused").onclick = e => { const b = e.target.closest("button"); if (b) vali(leitud[b.dataset.i]); };
$("otsing").onsubmit = async e => { e.preventDefault(); clearTimeout(ot); await otsi(); if (leitud[0] && !$("tulemused").hidden) vali(leitud[0]); };
$("gps").onclick = () => {
  if (!navigator.geolocation) return teade("See brauser ei anna asukohta.");
  teade("Otsin asukohta…");
  navigator.geolocation.getCurrentPosition(p => ava({ nimi: "Minu asukoht", lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }), e => teade(e.code === 1 ? "Asukoha kasutamine ei ole lubatud. Luba see seadme või brauseri seadetes või otsi kohta nime järgi." : "Asukohta ei õnnestunud leida. Proovi uuesti või otsi kohta nime järgi."), { timeout: 15000, maximumAge: 300000 });
};
// Lemmiku kustutamine: telefonis hoia nuppu 1,5 sekundit all, arvutis parem klahv. Siis ilmub punane nupp, mis kaob mujale vajutades või 8 sekundi pärast.
function salvestaLemmikud() { malu.p("lemmikud", lemmikud); if (typeof synki === "function") synki(); } // synk.js viib muudatuse teistesse seadmetesse
let kustutatav = null, hoidja, kaob, hoitud = false, hoiuKoht = null;
function naitaKustuta(v) { clearTimeout(kaob); kustutatav = v; ylaosa(); if (v) { kaob = setTimeout(() => naitaKustuta(null), 8000); document.querySelector(".kustuta")?.scrollIntoView({ block: "nearest", inline: "nearest" }); } }
const lopetaHoidmine = () => { clearTimeout(hoidja); hoiuKoht = null; };
$("lemmikud").onpointerdown = e => {
  hoitud = false; lopetaHoidmine(); const b = e.target.closest("[data-i]"); if (!b || e.button) return;
  const v = votm(lemmikud[b.dataset.i]); hoiuKoht = [e.clientX, e.clientY]; hoidja = setTimeout(() => { hoitud = true; hoiuKoht = null; naitaKustuta(v); }, 1500);
};
$("lemmikud").onpointermove = e => { if (hoiuKoht && Math.hypot(e.clientX - hoiuKoht[0], e.clientY - hoiuKoht[1]) > 12) lopetaHoidmine(); }; // lemmikute kerimine ei ole hoidmine
for (const s of ["pointerup", "pointercancel", "pointerleave"]) $("lemmikud").addEventListener(s, lopetaHoidmine);
$("lemmikud").oncontextmenu = e => { const b = e.target.closest("[data-i]"); if (!b) return; e.preventDefault(); if (e.pointerType !== "touch") naitaKustuta(votm(lemmikud[b.dataset.i])); };
document.addEventListener("pointerdown", e => { if (kustutatav && !e.target.closest("#lemmikud")) naitaKustuta(null); });
document.addEventListener("keydown", e => { if (kustutatav && e.key === "Escape") naitaKustuta(null); });
$("lemmikud").onclick = e => {
  if (hoitud) { hoitud = false; return; } // sõrme tõstmine pärast hoidmist ei ava ega kustuta midagi
  const d = e.target.closest("[data-kustuta]"), b = e.target.closest("[data-i]");
  if (d) { const k = lemmikud.splice(d.dataset.kustuta, 1)[0]; malu.p("kustutatud", [...malu.v("kustutatud", []).filter(x => votm(x) !== votm(k)), { ...k, t: Date.now(), x: 1 }]); salvestaLemmikud(); naitaKustuta(null); } else if (b) { const k = lemmikud[b.dataset.i]; if (kustutatav) naitaKustuta(null); ava(k); }
};
$("praegu").onclick = e => { if (e.target.closest("#muudanime")) { $("uusnimi").value = koht.nimi; $("nimeaken").showModal(); $("uusnimi").select(); return; } if (!e.target.closest("#lemmik")) return; if (!lemmikud.some(k => votm(k) === votm(koht))) { lemmikud.push({ nimi: koht.nimi, lat: koht.lat, lon: koht.lon, t: Date.now(), j: Date.now() }); malu.p("kustutatud", malu.v("kustutatud", []).filter(x => votm(x) !== votm(koht))); } salvestaLemmikud(); ylaosa(); }; // siit saab ainult lisada
$("nimeaken").querySelector("form").onsubmit = e => {
  const n = $("uusnimi").value.trim().slice(0, 30), k = lemmikud.find(x => votm(x) === votm(koht)); if (e.submitter?.value === "" || !n || !k) return;
  k.nimi = n; k.t = Date.now(); koht = { ...koht, nimi: n }; salvestaLemmikud(); malu.p("koht", koht); ylaosa();
};
$("paevad").onclick = e => { const b = e.target.closest("button"); if (b) { valitud = b.dataset.kp; paevad(); paev(); allikad(); } };
$("allikad").onclick = e => { const b = e.target.closest("[data-n]"); if (b) { naitaja = b.dataset.n; allikad(); } };
$("allikad").addEventListener("toggle", e => { avatud[e.target.id] = e.target.open; }, true);
let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (tunnid.length) graafik(tunnid.filter(o => o.kp === valitud)); }, 150); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - laetud > 30 * 60e3) ava(koht, false); });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(console.error);
addEventListener("DOMContentLoaded", () => ava(koht)); // kui ka hoiatused.js on laetud
