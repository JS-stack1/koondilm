// Kuvamine, kohavalik ja salvestamine.
"use strict";
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nr = (x, d = 0) => { const y = +x.toFixed(d); return (Object.is(y, -0) ? 0 : y).toFixed(d).replace(".", ",").replace("-", "−"); };
const malu = { v(k, d) { try { return JSON.parse(localStorage.getItem("ilm." + k)) ?? d; } catch (e) { return d; } }, p(k, x) { try { localStorage.setItem("ilm." + k, JSON.stringify(x)); } catch (e) { } } };
const VAIKIMISI = { nimi: "Estepona", lat: 36.46, lon: -5.05 };
const votm = k => k.lat + "," + k.lon, KINDLUS = ["", "madal", "keskmine", "kõrge"];
let koht = malu.v("koht", VAIKIMISI), lemmikud = malu.v("lemmikud", [VAIKIMISI]), toores = null, stat = null, tunnid = [], valitud = null, naitaja = "T", jrk = 0, laetud = 0;

const suund = d => ["põhjast", "kirdest", "idast", "kagust", "lõunast", "edelast", "läänest", "loodest"][Math.round(d / 45) % 8];
const pilv = c => c < 15 ? "selge" : c < 45 ? "vähese pilvisusega" : c < 80 ? "vahelduva pilvisusega" : "pilves";
const sajab = o => o.osa >= o.lave && o.P >= .05;
const prots = x => x == null || x < 5 ? "–" : Math.round(x / 5) * 5 + "%"; // tõenäosus 5% täpsusega
const sajuliik = o => !sajab(o) ? "" : (o.lumi ?? 0) > .8 ? "lumi" : (o.lumi ?? 0) < .2 ? "vihm" : "lörts", lumi = o => sajuliik(o) !== "vihm";
const aikeoht = o => o.ette <= 3 && (o.ai > 0 || o.av), mark = o => aikeoht(o) ? "äike" : sajuliik(o) || (o.udu >= 2 ? "udu" : "");
const VALK = '<path d="M27 25l-9 12h6l-3 10 11-14h-6l4-8z" fill="#ffc52e" stroke="#7a5200" stroke-width=".8"/>', VALGUMARK = `<svg width="26" height="32" viewBox="15 23 20 26" aria-hidden="true">${VALK.replace("#ffc52e", "currentColor").replace("#7a5200", "none")}</svg>`;
const MARGINIMI = { "äike": "äike võimalik", vihm: "vihm", lumi: "lumi", "lörts": "lörts", udu: "udu" };
const tugevus = p => p > 7.6 ? 3 : p >= 2.5 ? 2 : 1, TUGEVUS = ["", "nõrk vihm", "mõõdukas vihm", "tugev vihm"]; // mm tunnis
function ik(c, liik, paev, mm) { // mm = saju tugevus, vihma piiskade arv
  const tug = tugevus(mm || 0);
  const s = !liik && c < 15, tume = liik || c >= 80, H = x => `<path d="M${x - 3} 41h6M${x - 1.5} 38.4l3 5.2M${x + 1.5} 38.4l-3 5.2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`, P = x => `<path d="M${x + 1} 38l-2 6" stroke="#8fe0ff" stroke-width="3" stroke-linecap="round"/>`;
  const t = paev ? `<circle cx="${s ? 24 : 18}" cy="${s ? 24 : 17}" r="${s ? 12 : 10}" fill="#ffc52e"/>` : `<path d="${s ? "M30 34A13 13 0 1 1 26 10 10 10 0 0 0 30 34" : "M23 25A10 10 0 1 1 20 6 8 8 0 0 0 23 25"}z" fill="#ffe08a"/>`;
  const all = { "äike": VALK, vihm: [[26], [20, 31], [16, 26, 36]][tug - 1].map(P).join(""), lumi: H(16) + H(26) + H(36), "lörts": P(16) + H(26) + P(36), udu: '<path d="M9 39h30M13 44h26" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>' }[liik] || "";
  return `<svg class="i" viewBox="0 0 48 48" role="img" aria-label="${liik === "vihm" && mm != null ? TUGEVUS[tug] : MARGINIMI[liik] || pilv(c)}">${tume ? "" : t}${s ? "" : `<path d="M14 34a8 8 0 0 1 1-16 11 11 0 0 1 21 2 7 7 0 0 1 0 14z" fill="${liik === "äike" ? "#a9b8c9" : tume ? "#cfdce9" : "#e6eff8"}"/>`}${all}</svg>`;
}
const praegune = () => tunnid.find(o => o.t > Date.now() - TUND);
const nool = d => `<span class="noku" style="transform:rotate(${Math.round(d + 180)}deg)" aria-hidden="true">↑</span>`;
const paevaNimi = (kp, pikk) => { const d = new Date(kp + "T12:00:00"), i = [...new Set(tunnid.map(o => o.kp))].indexOf(kp); return i === 0 ? "Täna" : i === 1 ? "Homme" : d.toLocaleDateString("et", { weekday: pikk ? "long" : "short" }).replace(/^./, c => c.toUpperCase()); };
const lkp = kp => `${+kp.slice(8)}.${+kp.slice(5, 7)}`;
function paevaLiik(l) { // päeva saju liik koguse järgi
  const s = {}; let k = 0; for (const o of l) { const x = sajuliik(o); if (x) { s[x] = (s[x] || 0) + o.P; k += o.P; } }
  return s.vihm > k * .25 && s.lumi > k * .25 ? "lörts" : Object.keys(s).sort((a, b) => s[b] - s[a])[0] || "";
}
function kokku(l) {
  const m = (f, a) => a.reduce((s, o) => s + f(o), 0) / a.length;
  const p = l.filter(o => o.paev), q = p.length ? p : l;
  return { max: Math.max(...l.map(o => o.T)), min: Math.min(...l.map(o => o.T)), pr: Math.max(0, ...l.map(o => o.pr ?? 0)), prK: l.every(o => o.prK), prT: l.reduce((a, o) => (o.pr ?? 0) > (a.pr ?? 0) ? o : a).tund, mm: l.reduce((s, o) => s + (sajab(o) ? o.P : 0), 0), vt: l.filter(sajab), voib: l.filter(o => o.osa >= .25 && !sajab(o)), C: m(o => o.C, q), W: m(o => o.W, l), Wmax: Math.max(...l.map(o => o.W)), G: Math.max(...l.map(o => o.G ?? 0)), D: l.reduce((a, o) => o.W > a.W ? o : a).D, U: Math.max(...l.map(o => o.U ?? 0)), k: Math.round(m(o => o.k, l)), paev: p.length > 0, kylm: l.some(sajab) && l.filter(sajab).every(lumi), liik: paevaLiik(l), ai: l.filter(aikeoht), udu: l.filter(o => o.udu >= 2), uduv: l.filter(o => o.udu >= 1) };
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
function vahemikud(l) { const v = []; for (const o of l) { const e = v.at(-1); if (e && e[1] === o.tund) e[1] = o.tund + 1; else v.push([o.tund, o.tund + 1]); } return v.map(x => `${x[0]}–${x[1]}`).join(", "); }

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
const PAIKEMARK = u => `<svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1 13h18M5 13a5 5 0 0 1 10 0" fill="none" stroke="#ffe7a0" stroke-width="1.8"/><path d="${u ? "M10 6V1M7.6 3L10 .8 12.4 3" : "M10 .5v5M7.6 3.6L10 5.8l2.4-2.2"}" fill="none" stroke="#ffe7a0" stroke-width="1.6"/></svg>`;
const kellaPunkt = t => new Date(t).toLocaleTimeString("et", { hour: "numeric", minute: "2-digit", timeZone: toores?.timezone }).replace(":", ".").replace(/^0(?=\d)/, "");
const paikeAjad = kp => { const p = paike(koht, kp); return p ? `<span class="paike" role="img" aria-label="Päike tõuseb ${kellaPunkt(p[0])} ja loojub ${kellaPunkt(p[1])}">${PAIKEMARK(1)}${kellaPunkt(p[0])}${PAIKEMARK(0)}${kellaPunkt(p[1])}</span>` : ""; };
// Mõõtmised ja uuendamise ajad: peidus, ilmub lehte alla tõmmates või temperatuurile vajutades.
const ARVUTUSED = [["ecmwf_ifs025", "ECMWF"], ["ncep_gfs013", "NOAA GFS"], ["ukmo_global_deterministic_10km", "Met Office"], ["cmc_gem_gdps", "GEM"]]; let infoKaob;
async function uuedArvutused() { // millal keskused viimati andmeid andsid ja millal tuleb järgmine
  const l = (await Promise.all(ARVUTUSED.map(async ([m, nimi]) => { try { const r = await (await fetch(`https://api.open-meteo.com/data/${m}/static/meta.json`, { signal: AbortSignal.timeout(8000) })).json(), a = r.last_run_availability_time * 1000; return a && r.update_interval_seconds ? { nimi, a, j: a + r.update_interval_seconds * 1000 } : null; } catch (e) { return null; } }))).filter(Boolean);
  const v = l.sort((a, b) => b.a - a.a)[0], j = l.filter(x => x.j > Date.now()).sort((a, b) => a.j - b.j)[0]; return v ? `Uusim arvutus: ${v.nimi}, kell ${kellaPunkt(v.a)}.${j ? ` Järgmine umbes kell ${kellaPunkt(j.j)} (${j.nimi}).` : ""}` : "";
}
function infoSisu(lisa = "") { const d = new Date(), i = d.getMinutes(), jm = new Date(d); jm.setMinutes(i < 8 ? 8 : i < 38 ? 38 : 68, 0, 0); return `${moodetud()}${aemetLahedal(koht).length ? `<p class="vaike">Mõõtmisi küsin uuesti kell ${kellaPunkt(jm)}.</p>` : ""}<p class="vaike">Prognoos laetud kell ${kellaPunkt(laetud)}. ${lisa}</p>`; }
async function naitaInfo(uuenda) {
  const e = $("info"); if (!tunnid.length) return; clearTimeout(infoKaob); e.innerHTML = infoSisu(uuenda ? "Uuendan…" : ""); e.classList.add("lahti"); const kaua = () => { clearTimeout(infoKaob); infoKaob = setTimeout(peidaInfo, 9000); }; kaua();
  const t = uuedArvutused(); if (uuenda) { kysitud = 0; await ava(koht, false); await varsked(); } const x = await t; if (e.classList.contains("lahti")) { e.innerHTML = infoSisu(x); kaua(); }
}
function peidaInfo() { clearTimeout(infoKaob); $("info").classList.remove("lahti"); }
let tomme = null; const TOMME = 70;
addEventListener("touchstart", e => { tomme = scrollY <= 0 && e.touches.length === 1 && !document.querySelector("dialog[open]") ? [e.touches[0].clientX, e.touches[0].clientY, 0] : null; }, { passive: true });
addEventListener("touchmove", e => { if (!tomme) return; const x = e.touches[0].clientX - tomme[0], y = e.touches[0].clientY - tomme[1]; tomme[2] = y > Math.abs(x) * 1.5 ? y : 0; $("info").classList.toggle("tombab", tomme[2] > TOMME); }, { passive: true });
addEventListener("touchend", () => { if (tomme?.[2] > TOMME) naitaInfo(true); tomme = null; $("info").classList.remove("tombab"); }, { passive: true });
$("praegu").onclick = e => { if (e.target.closest("#infonupp")) $("info").classList.contains("lahti") ? peidaInfo() : naitaInfo(false); };
// Lemmikud on kahes osas: Eesti ja Mujal. Avaneb see osa, kus on praegu avatud koht. Piir on lihtsustatud, punktid on [laius, pikkus].
const EESTI_PIIR = [[57.55, 23.9], [57.87, 24.35], [57.88, 24.45], [57.98, 24.83], [58.05, 25], [58.07, 25.28], [57.99, 25.32], [57.92, 25.6], [57.85, 25.98], [57.785, 26.03], [57.72, 26.2], [57.62, 26.5], [57.53, 26.55], [57.56, 26.7], [57.52, 26.9], [57.51, 27.35], [57.6, 27.33], [57.69, 27.41], [57.79, 27.53], [57.85, 27.58], [57.84, 27.85], [57.97, 27.72], [58.1, 27.5], [58.33, 27.56], [58.8, 27.5], [58.98, 27.73], [59.15, 27.9], [59.28, 28.12], [59.38, 28.205], [59.48, 28.06], [59.9, 27.5], [59.9, 24], [59.6, 22.5], [59.3, 21.5], [58, 21.5], [57.85, 21.9], [57.7, 23.2]];
const onEesti = k => { let r = false; EESTI_PIIR.forEach((a, i) => { const b = EESTI_PIIR.at(i - 1); if ((a[1] > k.lon) !== (b[1] > k.lon) && k.lat < (b[0] - a[0]) * (k.lon - a[1]) / (b[1] - a[1]) + a[0]) r = !r; }); return r; };
let jagu = null; // null = avatud koha järgi
const suur = s => s.replace(/^./, c => c.toUpperCase());
function ylaosa() {
  document.querySelectorAll(".kohanupp").forEach(b => { b.innerHTML = `<span>${esc(koht.nimi)}</span>`; b.setAttribute("aria-label", `${koht.nimi}. Vaheta kohta`); });
  const kodus = lemmikud.map(onEesti), jagatud = kodus.includes(true) && kodus.includes(false), vaade = jagu ?? onEesti(koht), mitu = e => kodus.filter(x => x === e).length;
  $("lemmikujagu").hidden = !jagatud; $("lemmikujagu").innerHTML = [[true, "Eesti"], [false, "Mujal"]].map(([e, n]) => `<button data-jagu="${+e}" aria-pressed="${vaade === e}">${n} (${mitu(e)})</button>`).join("");
  $("lemmikud").innerHTML = lemmikud.map((k, i) => jagatud && kodus[i] !== vaade ? "" : `<button data-i="${i}" aria-current="${votm(k) === votm(koht)}">${esc(k.nimi)}</button>${kustutatav === votm(k) ? `<button class="kustuta" data-kustuta="${i}" aria-label="Kustuta lemmik ${esc(k.nimi)}">Kustuta</button>` : ""}`).join("") || "<p>Lemmikuid veel ei ole.</p>";
  const o = praegune(), on = lemmikud.some(k => votm(k) === votm(koht));
  $("kohatood").innerHTML = `<h3>Avatud koht: ${esc(koht.nimi)}</h3><p>${on ? `★ Lemmik <button id="muudanime">Muuda nime</button>` : `<button id="lemmik">☆ Lisa lemmikuks</button>`}</p>`;
  if (!o) { $("praegu").innerHTML = `<p id="olek">Laen prognoosi…</p>`; $("aikeoht").hidden = true; return; }
  const l = tunnid.filter(x => x.t >= o.t).slice(0, 24), j = l.find(sajab), jv = l.find(x => x.osa >= .25), sadu = x => ({ vihm: "vihma", lumi: "lund", "lörts": "lörtsi" })[sajuliik(x)], millal = x => `${x.kp === o.kp ? "täna" : "homme"} ${x.tund < 6 ? "öösel " : ""}kella ${x.tund} paiku`;
  document.body.dataset.ilm = !o.paev ? "oo" : o.C >= 80 || sajab(o) ? "hall" : "selge";
  $("praegu").innerHTML = `<div class="nr"><button id="infonupp" aria-label="${nr(o.T)}°. Näita mõõtmisi ja uuendamise aega">${nr(o.T)}°</button><p>Hetkel ${sajab(o) ? `sajab ${sadu(o)}` : pilv(o.C)}, tundub nagu ${nr(o.TT)}°. Tuul ${nr(o.W)}, puhang ${nr(o.G)} m/s.${sajab(o) ? "" : j ? `<br>${suur(sadu(j))} on oodata ${millal(j)}.` : jv ? `<br>Sadu on võimalik ${millal(jv)}.` : ""}</p></div>`;
  const ohud = tunnid.filter(x => x.t >= o.t && aikeoht(x)), kp = ohud[0]?.kp, e = $("aikeoht"); e.hidden = !kp;
  if (kp) e.innerHTML = `<button data-leht="aike">${VALGUMARK}<span><b>Äike on võimalik ${paevaNimi(kp, 1).toLowerCase()} kell ${vahemikud(ohud.filter(x => x.kp === kp))}</b>Ava äikeseleht ja kaart.</span></button>`;
}

// Tunniriba: telefonis mahub korraga kell 8–20, laial ekraanil terve ööpäev.
const RH = 142, VEERGE = 13; let cw = 29, riba = { votm: "", vaikne: 0 };
const temp2varv = t => { const a = [[-15, 110, 160, 255], [0, 170, 222, 255], [12, 255, 232, 150], [22, 255, 176, 77], [35, 255, 96, 60]]; t = Math.max(-15, Math.min(34.9, t)); const i = a.findIndex((x, j) => t < a[j + 1][0]), u = (t - a[i][0]) / (a[i + 1][0] - a[i][0]); return `rgb(${[1, 2, 3].map(k => Math.round(a[i][k] * (1 - u) + a[i + 1][k] * u))})`; };
const paevaKpd = () => [...new Set(tunnid.map(o => o.kp))].slice(0, 15);
const sajuTekst = s => s.mm >= .2 ? `${s.liik} ${nr(s.mm, 1)} mm${s.mm >= .2 ? ` kell ${vahemikud(s.vt)}` : ""}` : s.pr >= 30 ? "võib veidi sadada" : "kuiv";
function tunniriba() {
  const e = $("riba"), lai = e.clientWidth || innerWidth; cw = lai >= 700 ? lai / 24 : lai / VEERGE;
  const n = praegune(), kpd = paevaKpd(), skaalal = tunnid.filter(o => kpd.includes(o.kp)).map(o => o.T), lo = Math.min(...skaalal), hi = Math.max(...skaalal), Y = t => RH - 2 - (t - lo) / Math.max(4, hi - lo) * (RH - 26), x = i => (i + .5) * cw, uy = u => RH - u * 4.5, b = Math.min(30, cw * .66);
  // Temperatuur: 15 päeva madalaim on graafiku alumisel ja kõrgeim ülemisel serval. Saju ja UV arv tõuseb temperatuuri arvu kohale, kui need muidu kattuksid.
  // „Tundub nagu“ on sulgudes joone all; kui joon on alumises servas, on mõlemad arvud joone kohal.
  const all = o => Y(o.T) + 17 <= RH - 3, yT = o => Y(o.T) - (all(o) ? 8 : 22), yTT = o => Y(o.T) + (all(o) ? 17 : -8), tundub = o => { const a = nr(o.TT); return `(${a}${a.length > 2 ? "" : "°"})`; };
  const vaba = (y, o) => y > yT(o) - 15 && y < yTT(o) + 13 ? yT(o) - 15 : y;
  const ix = new Map(tunnid.map((o, i) => [o, i])), paevad = kpd.map(kp => tunnid.filter(o => o.kp === kp)), mm = o => Math.max(.1, o.P), kokkuV = paevad.reduce((s, l) => s + l.length, 0);
  const V = { vihm: "#8fe0ff", lumi: "#fff", "lörts": "url(#lortsimuster)" };
  e.innerHTML = paevad.map(l => `<section><h3>${paevaNimi(l[0].kp, 1)}, ${lkp(l[0].kp)}${paikeAjad(l[0].kp)}</h3><div class="tv">${l.map(o => `<div class="v ${o.paev ? "" : "oo"} ${o === n ? "nyyd" : o.t < n?.t ? "moodas" : ""}" style="width:${cw}px"><span>${o.tund}</span>${ik(o.C, mark(o), o.paev, o.P)}<span></span><span class="pr">${o.pr >= 5 ? prots(o.pr) : ""}</span><span>${nool(o.D)}</span><span>${nr(o.W)}</span><small>(${o.G == null ? "–" : nr(o.G)})</small></div>`).join("")}</div></section>`).join("") +
  `<svg class="joon" width="${kokkuV * cw}" height="${RH}" aria-hidden="true"><defs><pattern id="lortsimuster" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="3" fill="#fff"/><rect y="3" width="6" height="3" fill="#8fe0ff"/></pattern></defs>
  ${paevad.map(l => { const q = l.filter(o => o.U > .05); if (!q.length) return ""; const X = o => x(ix.get(o)), t = q.filter(o => !sajab(o) && o.U >= .95).reduce((a, o) => !a || o.U > a.U ? o : a, null); return `<path d="M${X(q[0]) - cw * .4} ${RH}L${q.map(o => X(o) + " " + uy(o.U).toFixed(1)).join("L")}L${X(q.at(-1)) + cw * .4} ${RH}z" fill="#ffe7a0" opacity=".3"/>${t ? `<text class="uv" x="${X(t)}" y="${vaba(uy(t.U) - 5, t).toFixed(1)}">UV ${nr(t.U)}</text>` : ""}`; }).join("")}
  ${paevad.flat().filter(sajab).map(o => { const h = Math.max(4, Math.min(42, 15 * Math.sqrt(mm(o)))), X = x(ix.get(o)); return `<rect x="${X - b / 2}" y="${RH - h}" width="${b}" height="${h}" rx="3" fill="${V[sajuliik(o)]}"/><text class="mm" x="${X}" y="${vaba(RH - h - 4, o).toFixed(1)}">${nr(mm(o), mm(o) < 9.95 ? 1 : 0)}</text>`; }).join("")}
  <path d="M${paevad.flat().map(o => x(ix.get(o)) + " " + Y(o.T).toFixed(1)).join("L")}" fill="none" stroke="#ffc52e" stroke-width="2.5" stroke-linejoin="round"/>${paevad.flat().map(o => `<text x="${x(ix.get(o))}" y="${yT(o).toFixed(1)}">${nr(o.T)}°</text>${o.TT == null ? "" : `<text class="tt${nr(o.TT).length > 2 ? " kitsas" : ""}" x="${x(ix.get(o))}" y="${yTT(o).toFixed(1)}">${tundub(o)}</text>`}`).join("")}</svg>`;
}
function ribaAlgus(kp) { // vaikimisi 8–20; kui praegune tund jääb sellest välja, alustatakse praegusest
  const a = tunnid.findIndex(o => o.kp === kp), n = tunnid.indexOf(praegune()); if (innerWidth >= 700) return a;
  if (kp === tunnid[0]?.kp && n >= 0 && (tunnid[n].tund < 8 || tunnid[n].tund > 20)) return n;
  const k = tunnid.findIndex(o => o.kp === kp && o.tund >= 8); return k < 0 ? a : k;
}
function keriRiba(kp) { riba.vaikne = Date.now() + 250; $("riba").scrollLeft = ribaAlgus(kp) * cw; }
function valiPaev(kp, keri) {
  valitud = kp; $("paevad").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.kp === kp));
  const b = $("paevad").querySelector(`[data-kp="${kp}"]`), p = $("paevad"); if (b && (b.offsetLeft < p.scrollLeft || b.offsetLeft + b.offsetWidth > p.scrollLeft + p.clientWidth)) p.scrollLeft = b.offsetLeft - p.clientWidth / 2 + b.offsetWidth / 2;
  const l = tunnid.filter(o => o.kp === kp), s = kokku(l), yld = paevaKpd().indexOf(kp) > 6;
  $("kokku").textContent = `${paevaNimi(kp, 1)}, ${lkp(kp)}: ${yld ? "nii kaugel on näha ainult üldine suund." : `usaldusväärsus ${KINDLUS[s.k]}.`}`;
  if (keri) keriRiba(kp);
}
function paevad() {
  const kpd = paevaKpd(), S = kpd.map(kp => kokku(tunnid.filter(o => o.kp === kp))), lo = Math.min(...S.map(s => s.min)), hi = Math.max(...S.map(s => s.max)), vh = Math.max(8, hi - lo), tel = innerWidth < 700, py = t => tel ? 21 + (hi - t) / vh * 62 : 24 + (hi - t) / vh * 106, e = $("paevad"), x = e.scrollLeft;
  $("paevapealkiri").hidden = false;
  e.innerHTML = kpd.map((kp, i) => { const s = S[i], y1 = py(s.max), y2 = Math.max(y1 + (tel ? 10 : 14), py(s.min)), L = s.ai.length ? "äike" : s.mm >= .2 ? s.liik : s.udu.length >= 4 ? "udu" : "";
    return `<button data-kp="${kp}" class="${i > 6 ? "kauge" : ""}" aria-pressed="false" aria-label="${paevaNimi(kp, 1)} ${lkp(kp)}, ${nr(s.min)} kuni ${nr(s.max)} kraadi, ${s.ai.length ? "äike võimalik, " : ""}${sajuTekst(s)}"><span>${i ? ["P", "E", "T", "K", "N", "R", "L"][new Date(kp + "T12:00").getDay()] : "Täna"}</span><b>${+kp.slice(8)}</b>${ik(s.C, L, 1, Math.max(0, ...s.vt.map(o => o.P)))}<span class="vah"><span class="mx" style="top:${y1 - (tel ? 20 : 22)}px">${nr(s.max)}°</span><i style="top:${y1}px;height:${y2 - y1}px;background:linear-gradient(${temp2varv(s.max)},${temp2varv(s.min)})"></i><span style="top:${y2 + 2}px">${nr(s.min)}°</span></span><span class="ps">${s.mm >= .2 ? `${nr(s.mm, s.mm < 10 ? 1 : 0)}<i class="${s.liik}" style="height:${tel ? Math.max(3, Math.min(17, 4.5 * Math.sqrt(s.mm))) : Math.max(4, Math.min(40, 9 * Math.sqrt(s.mm)))}px"></i>` : ""}</span><span class="pr">${s.pr >= 5 ? prots(s.pr) + (s.prK ? "" : "*") : ""}</span><small>${nr(s.G)} <br>m/s</small></button>`; }).join("");
  e.scrollLeft = x; $("tarnike").hidden = !e.textContent.includes("*"); $("tarnike").textContent = "* Kontrollimata protsent, võib olla liiga kõrge.";
}

// Tabeli selgitused. Allikad: Open-Meteo dokumentatsioon (pilvekihid, päikesepaiste, rõhk), NASA (pilvede läbipaistvus), NWS (kastepunkt, CAPE), Met Office (õhurõhk).
const TABELISELGITUS = `<p>Värvid võrdlevad sama päeva tunde omavahel.</p>
<h3>Mida näitajad tähendavad</h3><dl>
<dt>Pilvede kõrgus</dt><dd>Madalad pilved on kuni 3 km kõrgusel, siia kuulub ka udu. Keskmised on 3–8 km ja kõrged üle 8 km kõrgusel. Paksud madalad pilved varjavad päikese, õhukesed kõrged pilved lasevad suurema osa valgusest läbi. Protsent näitab, kui suur osa taevast on selle kihiga kaetud. Kihid võivad olla üksteise kohal, seepärast ei anna nende summa kogu pilvisust.</dd>
<dt>Päikest</dt><dd>Päikesepaiste minutid selles tunnis.</dd>
<dt>Niiskus</dt><dd>Kui suur osa on õhus veeauru võrreldes sellega, mida see õhk samal temperatuuril kõige rohkem mahutab. Jahe õhk mahutab vähem, seepärast on protsent öösel tavaliselt suurem kui päeval. 100% lähedal võib tekkida udu või kaste.</dd>
<dt>Kastepunkt</dt><dd>Temperatuur, milleni õhk peab jahtuma, et niiskus oleks 100%. See näitab paremini kui protsent, kas õhk tundub rõske. Suvel on alla 13° kuiv ja mugav, 13–18° juba niiske ja üle 18° lämbe. Kui temperatuur langeb kastepunktini, võib tekkida udu või kaste.</dd>
<dt>Õhurõhk</dt><dd>Arvutatud merepinna kõrgusele, et eri kohti saaks võrrelda. Kõrge rõhk toob enamasti püsivama ja kuivema ilma, madal rõhk muutlikuma ja sajusema. Muutus tundide jooksul ütleb rohkem kui üks arv: kiire langus tähendab sageli, et ilm halveneb.</dd>
<dt>CAPE**</dt><dd>Kui palju on õhus energiat, millest äike saab kasvada. Alla 1000 on nõrk, 1000–2500 mõõdukas, 2500–4000 tugev ja üle 4000 väga tugev. Piirid sõltuvad kohast ja aastaajast. Suur arv üksi äikest ei tähenda ja äike on võimalik ka väikese arvuga.</dd>
<dt>Usaldusväärsus</dt><dd>Kui kindel on selle tunni prognoos. Kõrge: temperatuuri kõikumine on kuni 2,5°, tuulel kuni 2,5 m/s ja vihma näitab kuni 15% allikatest. Keskmine: kuni 4°, kuni 4 m/s ning vihma näitab kuni 35% või vähemalt 65%. Muu on madal. Loeb kõige nõrgem kolmest. Vihmatund ei ole kunagi kõrge ja umbes 8. päevast alates on hinnang alati madal.</dd></dl>
<h3>Kuidas arvud saadakse</h3><ul>
<li><b>Temperatuur, tuul, sadu ja pilved</b> on kuni kuue ilmamudeli kaalutud keskmine. Mudel, mis on siin varem vähem eksinud, loeb rohkem. Kui võrdlust mõõtmistega ei ole, loevad kõik võrdselt. Pilvekihtidel on sama kaal mis kogu pilvisusel.</li>
<li><b>Päikesepaiste, niiskus, kastepunkt, õhurõhk, nähtavus ja CAPE</b> on nende mudelite tavaline keskmine, mis seda näitajat annavad. Nende täpsust ma mõõtmistega ei kontrolli.</li>
<li><b>Usaldusväärsuse kõikumine</b> on suurem kahest: kui palju on prognoosid siin varem eksinud või kui palju mudelid praegu üksteisest erinevad.</li>
<li>Mida kaugem päev, seda vähem mudeleid sinna ulatub.</li></ul>`;
// Päeva tabel. Lisanäitajad (pilvekihid, niiskus, rõhk jm) laaditakse alles siis, kui tabel avatakse. Need on allikate keskmised, nende täpsust ei kontrollita.
const LISA = ["cloud_cover_low", "cloud_cover_mid", "cloud_cover_high", "sunshine_duration", "relative_humidity_2m", "dew_point_2m", "pressure_msl", "visibility"];
let lisa = null, lisaTeel = "", tabelKoht = "";
async function laeLisa() {
  const k = koht, v = votm(k), m = MUDELID.map(x => x[0]); if (lisaTeel === v || (lisa?.koht === v && Date.now() - lisa.aeg < 30 * 60e3)) return; lisaTeel = v;
  try {
    const h = (await (await lae(`https://api.open-meteo.com/v1/forecast?latitude=${k.lat}&longitude=${k.lon}&hourly=${LISA}&models=${m}&forecast_days=15&timezone=auto&timeformat=unixtime`)).json()).hourly;
    lisa = { koht: v, aeg: Date.now(), ix: new Map(h.time.map((t, i) => [t * 1000, i])), a: Object.fromEntries(LISA.map(n => [n, m.map(x => h[`${n}_${x}`] || [])])) };
  } catch (e) { console.warn("tabeli lisa", e); lisa = { koht: v, aeg: Date.now() - 29 * 60e3, viga: true }; }
  if (lisaTeel === v) lisaTeel = ""; if (v === votm(koht) && $("L-paev").open) paev();
}
function paev() {
  const l = tunnid.filter(o => o.kp === valitud), L = lisa?.koht === votm(koht) && lisa.a ? lisa : null, kast = $("paev").querySelector(".suurtabel"), sama = tabelKoht === votm(koht) + valitud, x = kast?.scrollLeft || 0, yy = kast?.scrollTop || 0, n = praegune();
  const li = (nimi, o) => { const i = L?.ix.get(o.t); return i == null ? null : koonda(L.a[nimi].map(a => a[i] ?? null), nimi.startsWith("cloud") ? kaalud(stat, "C", o.ette) : MUDELID.map(() => 1)); };
  const cape = o => { const i = toores.hourly.time.indexOf(o.t / 1000); return koonda(MUDELID.map(m => toores.hourly["cape_" + m[0]]?.[i] ?? null), MUDELID.map(() => 1)); };
  const R = l.map(o => ({ o, m: li(LISA[0], o), k: li(LISA[1], o), h: li(LISA[2], o), s: li(LISA[3], o), n: li(LISA[4], o), kp: li(LISA[5], o), r: li(LISA[6], o), v: li(LISA[7], o), c: cape(o), P: sajab(o) ? Math.max(.1, o.P) : null }));
  const vr = k => l.map(o => o[k]), T = skaala("T", [...vr("T"), ...vr("TT")]), W = skaala("W", vr("W")), G = skaala("G", vr("G")), P = skaala("P", R.map(q => q.P || 0)), C = skaala("C", []), a = (v, d = 0, y = "") => v == null ? "–" : nr(v, d) + y;
  const V = [["Kell", q => `<th scope="row">${String(q.o.tund).padStart(2, "0")}</th>`], ["Ilm", q => `<td>${ik(q.o.C, mark(q.o), q.o.paev, q.o.P)}</td>`],
    ["Temp.<br>°C", q => `<td${T(q.o.T)}><b>${nr(q.o.T)}°</b></td>`], ["Tundub<br>°C", q => `<td${T(q.o.TT)}>${a(q.o.TT, 0, "°")}</td>`],
    ["Sadu<br>mm", q => `<td${P(q.P)}>${q.P ? `<b>${nr(q.P, 1)}</b>` : "·"}</td>`], ["Saju<br>tõenäosus", q => `<td>${prots(q.o.pr)}${q.o.pr >= 5 && !q.o.prK ? "*" : ""}</td>`],
    ["Tuul<br>m/s", q => `<td${W(q.o.W)}>${nool(q.o.D)} ${nr(q.o.W)}</td>`], ["Puhang<br>m/s", q => `<td${G(q.o.G)}>${a(q.o.G)}</td>`],
    ["Päikest<br>min", q => `<td>${!q.o.paev && !q.s ? "" : a(q.s == null ? null : q.s / 60)}</td>`], ["UV", q => `<td>${q.o.U >= .5 ? nr(q.o.U) : q.o.paev ? "0" : ""}</td>`],
    ["Pilvi<br>kokku %", q => `<td${C(q.o.C)}>${a(q.o.C)}</td>`], ["Madalad<br>pilved %", q => `<td${C(q.m)}>${a(q.m)}</td>`], ["Keskmised<br>pilved %", q => `<td${C(q.k)}>${a(q.k)}</td>`], ["Kõrged<br>pilved %", q => `<td${C(q.h)}>${a(q.h)}</td>`],
    ["Niiskus<br>%", q => `<td>${a(q.n)}</td>`], ["Kaste-<br>punkt °C", q => `<td>${a(q.kp, 0, "°")}</td>`], ["Õhurõhk<br>hPa", q => `<td>${a(q.r)}</td>`], ["Nähtavus<br>km", q => `<td>${q.v == null ? "–" : q.v >= 2e4 ? "üle 20" : nr(q.v / 1000, q.v < 1e4 ? 1 : 0)}</td>`],
    ["CAPE**<br>J/kg", q => `<td>${a(q.c)}</td>`], ["Usaldus-<br>väärsus", q => `<td><span class="kindlus k${q.o.k}">${KINDLUS[q.o.k]}</span></td>`]];
  $("paev").innerHTML = `${lisa?.koht === votm(koht) && lisa.viga ? `<p role="status">Osa näitajaid ei saanud laadida.</p>` : ""}<div class="suurtabel" tabindex="0" role="region" aria-label="Päeva tabel, keritav"><table class="tunnid"><thead><tr>${V.map(c => `<th scope="col">${c[0]}</th>`).join("")}</tr></thead><tbody>${R.map(q => `<tr class="${q.o === n ? "praegune" : ""}">${V.map(c => c[1](q)).join("")}</tr>`).join("")}</tbody></table></div>
  <div class="selgitus tabelimark">${l.some(o => o.pr >= 5 && !o.prK) ? "<p>* Kontrollimata protsent, võib olla liiga kõrge.</p>" : ""}${TABELISELGITUS}</div>`;
  const u = $("paev").querySelector(".suurtabel"); if (sama) { u.scrollLeft = x; u.scrollTop = yy; } else { const r = u.querySelector(".praegune"); if (r) u.scrollTop = Math.max(0, r.offsetTop - u.querySelector("thead").offsetHeight - 2); }
  tabelKoht = votm(koht) + valitud; laeLisa();
}

function allikad() {
  const l = tunnid.filter(o => o.kp === valitud), N = { T: ["Temperatuur", "°", 1, 0], W: ["Tuul", " m/s", 1, 0], P: ["Sademed", " mm", 1, 1], C: ["Pilvisus", "%", 0, 0] }, [nimi, yh, d, dt] = N[naitaja];
  const n = l[l.length >> 1].ette, st = stat?.S[naitaja]?.[Math.min(7, n)], w = kaalud(stat, naitaja, n), olemas = MUDELID.map((_, j) => l.some(o => o.allikad[naitaja][j] != null)), sum = w.reduce((s, x, j) => s + (olemas[j] ? x : 0), 0);
  const varv = skaala(naitaja, l.flatMap(o => o.allikad[naitaja])), lahter = x => `<td class="v"${varv(x)}>${x == null ? "–" : naitaja === "P" && x < .05 ? "·" : nr(x, dt)}</td>`;
  const vh = v => v == null ? "–" : naitaja === "P" ? nr(v * 100, 0) + "%" : nr(v, d) + yh, k = st?.koond;
  $("allikad").innerHTML = `<div class="valik">${Object.entries(N).map(([a, b]) => `<button data-n="${a}" aria-pressed="${a === naitaja}">${b[0]}</button>`).join("")}</div>
  <div class="scroll"><table class="vordlus"><thead><tr><th>${nimi}, kell</th><th>Kaal</th><th>${naitaja === "P" ? "Eksis" : "Viga"}</th>${l.map(o => `<th class="v">${o.tund}</th>`).join("")}</tr></thead><tbody>
  <tr class="koond"><td>Koond</td><td></td><td>${k && n <= 7 ? vh(k.viga) : "–"}</td>${l.map(o => lahter(o[naitaja])).join("")}</tr>
  ${MUDELID.map((m, j) => `<tr><td>${m[1]}<br><small>${m[2]}</small></td><td>${olemas[j] && sum ? nr(100 * w[j] / sum) + "%" : "–"}</td><td>${n <= 7 ? vh(k ? k.allikad[j] : st?.viga[j]) : "–"}</td>${l.map(o => lahter(o.allikad[naitaja][j])).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="selgitus">${naitaja === "T" && stat?.nihe?.some(v => v?.min || v?.max) ? "Koond sisaldab kohalikku parandust ja võib seetõttu olla allikatest soojem või jahedam. " : ""}${naitaja === "T" ? "Sinine on päeva jahedam ja oranž soojem aeg" : "Tugevam värv tähendab suuremat väärtust"}. ${st && n <= 7 ? `Vead on mõõdetud prognoosidel, mis tehti ${n} ${n === 1 ? "päev" : "päeva"} ette.${k ? ` Kõigi allikate lihtne keskmine eksis ${vh(k.lihtne)}.` : ""}${naitaja === "P" && k ? ` Viimase 20 päeva kontrollis tabas koondprognoos ${k.tabas} vihmatundi, ${k.magas} jäi märkamata ja ${k.vale} oli valehäire.` : ""}` : "Selle näitaja või päeva kohta ei ole piisavalt mõõtmisi. Allikate kaalud on siis võrdsed või võetud lühemast prognoosist."}</p>`;
}
function selgitus() {
  $("selgitus").innerHTML = `<h3>Kuidas usaldusväärsust arvutatakse</h3>
  <p>${stat?.jaamad.length ? `Võrdlen iga allika varasemaid prognoose (1–7 päeva ette) sellega, mida mõõdeti jaamades ${stat.jaamad.map(j => `${esc(j[0])} (${j[1]} km)`).join(", ")}. Aluseks on viimased ${PAEVI} päeva, ja arvutus uueneb kord päevas.` : !stat ? "Arvutan allikate täpsust. Seni on kõik allikad võrdse kaaluga." : "Selle koha jaoks ei ole mõõtmiste võrdlust praegu olemas, seega on kõik allikad võrdse kaaluga."}</p>
  ${kohalikTekst()}
  <ul><li>Täpsem allikas saab suurema kaalu. Temperatuuril, tuulel, pilvisusel ja sademetel on eraldi kaalud.</li><li>Tabelis olev viga on viimaselt 20 päevalt. Kontrolli jaoks arvutati kaalud ainult varasematest päevadest.</li>
  <li>Kõrge: temperatuuri kõikumine kuni 2,5°, tuulel kuni 2,5 m/s ja vihma näitab kuni 15% allikate kaalust. Keskmine: kuni 4°, 4 m/s ning vihma osas kuni 35% või vähemalt 65%. Muu on madal. Päeva hinnang on tundide keskmine, alates 8. päevast alati madal.</li><li>Vihma täpset kellaaega tabavad allikad halvasti, seepärast ei ole vihmatunni usaldusväärsus kunagi kõrge. Millimeetrid ilmuvad, kui vihma näitab vähemalt pool allikate kaalust.${kaugus(koht.lat, koht.lon, IDAVOOL.lat, IDAVOOL.lon) <= IDAVOOL.km ? " Kui ilm tuleb idast, on siin kuni 3 päeva ette vaja 80%: Estepona jaama 2025.–2026. aasta mõõtmistega vähenes nii valehäirete arv 34-lt 27-le." : ""} Sajutõenäosus tuleb eraldi arvutustest, kus iga keskus arvutab ilma läbi palju kordi veidi erineva algusega. Näitan viie keskuse keskmist (Météo-France seda ei anna). ${vihmaKontroll()}</li>
  <li>${stat?.aemet ? "Tuntava" : "Puhangute, tuntava"} temperatuuri, tuule suuna ja UV täpsust ei kontrollita. Mõõtejaam võib olla sinu kohast erineva ilmaga, eriti tuule osas.</li><li>Lume, lörtsi, udu ja UV täpsust ei ole kontrollitud. Äikese kohta vaata lehte „Äike ja välk“.</li></ul>`;
}
function margid() {
  $("margid").innerHTML = `<ul class="margid">${[["äike", "Äike on võimalik. Märk on ainult kuni kolme päeva kohta. Kui märki ei ole, ei tähenda see, et äikest kindlasti ei tule."], ["vihm", "Nõrk vihm: alla 2,5 mm tunnis.", 1], ["vihm", "Mõõdukas vihm: 2,5–7,6 mm tunnis.", 5], ["vihm", "Tugev vihm: üle 7,6 mm tunnis. Päeva märk näitab kõige tugevamat tundi.", 10], ["lörts", "Lörts või segasadu: osa sajust on vihm, osa lumi."], ["lumi", "Lumi"], ["udu", "Udu: vähemalt kaks allikat näitavad udu."]].map(([a, b, c]) => `<li>${ik(90, a, 1, c)}<span>${b}</span></li>`).join("")}</ul>
  <p><b>Päevad,</b> ülalt alla: kõrgeim ja madalaim temperatuur, saju hulk (mm), saju tõenäosus ja tugevaim puhang. Kahvatumad päevad näitavad ainult üldist suunda.</p>
  <p><b>Tunnid:</b> telefonis on korraga näha kell 8–20. Teisi tunde näed vasakule või paremale kerides. Praegune tund on heledam.</p>
  <p><b>Mõõtmised ja uuendamise aeg</b> ilmuvad, kui tõmbad lehte ülalt alla või vajutad suurele temperatuurile.</p>
  <p><b>Kollane joon</b> on temperatuur. Arv sulgudes selle juures näitab, millisena temperatuur tundub, kui arvestada tuult, õhuniiskust ja päikesekiirgust.</p>
  <p><b>Tulbad</b> on saju hulk tunnis, number tulba kohal on millimeetrid. Sinine on vihm, valge lumi, triibuline lörts. Lume hulk on antud sulanud veena. Suure saju juures kasvab tulp aeglasemalt, et ka nõrk sadu oleks näha.</p>
  <p><b>Protsent</b> on tõenäosus, et selle tunni jooksul sajab vähemalt 0,1 mm.</p><p><b>Kollane küngas</b> on UV-indeks, number on päeva tipu juures.</p><p><b>Tuul</b> on m/s, sulgudes puhang. Nool näitab, kuhu tuul puhub.</p>`;
}
// Sajutõenäosuse kontroll ja parandus (parandus.json, arvutatakse iga päev uuesti).
function vihmaKontroll() {
  const l = toores?.sajuparandus, q = l?.[0]; if (!q?.k) return "Nende täpsust ei ole siin kontrollitud, need võivad olla liiga kõrged.";
  const kp = s => lkp(s) + "." + s.slice(0, 4), paevad = l.map((x, i) => x.k ? ["täna", "homme", "ülehomme"][i] || `${i + 1}. päev` : 0).filter(Boolean);
  return `Lubatud protsendid olid liiga kõrged, seepärast parandan neid mõõtmiste järgi (${paevad.join(", ")}). Parandus arvutatakse iga päev uuesti. Kontroll ${SAJU_PIIRKOND(koht) === "ES" ? "Gibraltari ja lähedaste AEMETi jaamade" : "Tallinna ja Tartu"} mõõtmistega ${kp(q.algus)}–${kp(q.lopp)}: ${q.vahed.filter(v => v[2] >= 20).map(v => `kui allikad lubasid ${v[0]}–${v[1]}%, sadas ${nr(v[3])}% tundidest`).join("; ")}.${paevad.length < 7 ? " Tärniga päevade protsendid on parandamata. Kuni 7. päevani kogun nende kohta alles andmeid." : ""}`;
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
function joonista() {
  ylaosa(); if (!tunnid.length) { for (const i of ["riba", "paevad", "paev", "allikad"]) $(i).innerHTML = ""; $("kokku").textContent = ""; $("tarnike").hidden = $("paevapealkiri").hidden = true; riba.votm = ""; return; }
  const kpd = paevaKpd(), uus = riba.votm !== votm(koht) || !kpd.includes(valitud), t = uus ? 0 : tunnid[Math.round($("riba").scrollLeft / cw)]?.t, x = $("riba").scrollLeft; if (uus) valitud = kpd[0]; riba.votm = votm(koht);
  tunniriba(); paevad(); valiPaev(valitud, uus); if (!uus) { riba.vaikne = Date.now() + 250; $("riba").scrollLeft = x; }
  lehtUuesti();
}
// Lisalehed avanevad allosas olevatest linkidest; telefoni tagasiliigutus sulgeb lehe.
const LEHED = { paev: () => { paevavalik("L-paev"); paev(); }, allikad: () => { paevavalik("L-allikad"); allikad(); }, selgitus, margid, aike: () => aikeleht(), vihm: () => vihmleht(), tegelik: () => tegelikleht() };
const virn = [], avatudLeht = () => virn.at(-1); let kaardiKoht = ""; // virn: kohavalik võib avaneda teise lehe peal
function paevavalik(d) { $(d).querySelector(".paevavalik").innerHTML = paevaKpd().map(kp => `<button data-paev="${kp}" aria-pressed="${kp === valitud}">${paevaNimi(kp)} ${lkp(kp)}</button>`).join(""); }
const KAARDID = ["aike", "vihm"];
function lehtUuesti() { // uuendab kõik avatud lehed; kaart laaditakse uuesti ainult siis, kui koht vahetus
  for (const d of virn) { const n = d.id.slice(2); if (!LEHED[n]) continue; if (KAARDID.includes(n)) { if (kaardiKoht !== votm(koht)) { kaardiKoht = votm(koht); LEHED[n](); } } else if (tunnid.length) LEHED[n](); }
}
function avaLeht(n) { const d = $("L-" + n); if (d.open) return; if (n === "kohad") { jagu = null; ylaosa(); } d.showModal(); d.scrollTop = 0; virn.push(d); history.pushState({ leht: n, sygavus: virn.length }, ""); if (KAARDID.includes(n)) kaardiKoht = votm(koht); if (n === "paev") tabelKoht = ""; if (LEHED[n] && (tunnid.length || n === "margid" || n === "tegelik" || KAARDID.includes(n))) LEHED[n](); }
function sulgeLeht() { const d = virn.pop(); if (!d) return; d.close(); if (history.state?.leht) history.back(); }
addEventListener("popstate", e => { while (virn.length > (e.state?.sygavus || 0)) virn.pop().close(); });
for (const d of document.querySelectorAll("dialog.leht")) d.addEventListener("cancel", e => { if (e.target === d) { e.preventDefault(); sulgeLeht(); } });
document.addEventListener("click", e => {
  const a = e.target.closest("[data-leht]"), p = e.target.closest("[data-paev]"); if (a) avaLeht(a.dataset.leht); else if (e.target.closest("[data-kinni]")) sulgeLeht();
  else if (p) { valiPaev(p.dataset.paev, true); lehtUuesti(); }
});
aemetAeg();
function teade(t) { $("teade").hidden = !t; $("teade").textContent = t || ""; }

async function ava(k, vaheta = true) {
  const nr1 = ++jrk; koht = k; if (vaheta) jagu = null; malu.p("koht", k); teade("");
  if (vaheta) { tunnid = []; valitud = null; }
  const stK = "stat7." + votm(k), prK = "prog19"; stat = malu.v(stK, null);
  const vana = malu.v(prK, null); toores = vana && vana.k === votm(k) ? vana.r : null; if (toores) { laetud = vana.aeg; tunnid = koondprognoos(toores, stat); }
  joonista(); varsked(); try { localStorage.removeItem("ilm.prog"); } catch (e) { } if (typeof laeHoiatused === "function") laeHoiatused(k); if (typeof laeValk === "function") laeValk(k);
  const p1 = prognoos(k).then(r => { if (nr1 !== jrk) return; toores = r; laetud = Date.now(); malu.p(prK, { k: votm(k), aeg: laetud, r }); tunnid = koondprognoos(r, stat); joonista(); })
    .catch(e => { if (nr1 === jrk) { console.error(e); teade(tunnid.length ? "Uut prognoosi ei saanud laadida. Näitan viimast salvestatud prognoosi." : "Prognoosi ei saanud laadida. Kontrolli internetiühendust ja ava koht uuesti."); if (!tunnid.length) $("olek").textContent = ""; lehtUuesti(); } });
  if (!stat || Date.now() - stat.aeg > 864e5) valmisTapsus(k).then(v => v || tapsus(k)).then(async s => { if (nr1 !== jrk) return; malu.p(stK, s); stat = s; await p1; if (toores && nr1 === jrk) { tunnid = koondprognoos(toores, s); joonista(); } })
    .catch(e => { if (nr1 === jrk) { console.error(e); teade(stat ? "" : "Allikate täpsust ei saanud praegu arvutada. Prognoos on olemas, aga allikad on võrdse kaaluga. Proovi hiljem uuesti."); } });
  await p1;
}

// Otsing: linnad ja postiindeksid leiab Open-Meteo, golfiväljakud golf.json (OpenStreetMap, tööriistad/golf.py). Hotelle ja aadresse küsitakse Photonilt ainult nupuvajutusel, sest kiiresti korduvad päringud ta tõkestab.
let ot, otsijrk = 0, leitud = [], golfid = null;
const lihtne = t => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const KOHALIIK = { golf_course: "golfiväljak", aerodrome: "lennujaam", hotel: "hotell", station: "jaam", beach: "rand", marina: "jahisadam", peak: "mägi", restaurant: "restoran", island: "saar" };
const GOLFISONA = /^(golf\p{L}*|club|klubi|country|course|campo|and|the|de|del|la|el|ja|real)$/u, vahe = (a, b) => kaugus(a.lat, a.lon, b.lat, b.lon);
const riigiNimi = r => { try { return new Intl.DisplayNames(["et"], { type: "region" }).of(r.toUpperCase()); } catch (e) { return r; } };
const laeGolf = () => golfid ||= lae("golf.json").then(r => r.json()).then(l => l.map(([nimi, lisa, lat, lon, r]) => { const a = lihtne(nimi).split(" "), t = x => x.map(y => y[0]).join(""); return { nimi, lat, lon, r, n: a.join(" "), s: [...a, ...lihtne(lisa).split(" "), t(a), t(a.filter(x => !/^(and|the|de|del|la|el|of)$/.test(x)))] }; })).catch(e => { golfid = null; console.warn("golf", e); return []; });
const golfKoht = (x, a) => { const km = vahe(x, a); return { nimi: x.nimi, lat: x.lat, lon: x.lon, kus: ["golfiväljak", riigiNimi(x.r), km < 300 ? `${Math.round(km)} km kohast ${a.nimi}` : ""].filter(Boolean).join(", ") }; };
async function otsiNimi(q) {
  const o = lihtne(q), sonad = o.split(" "), oma = sonad.filter(x => !GOLFISONA.test(x)), golfi = sonad.some(x => /^golf/.test(x)), lahim = (l, a) => l.map(x => [vahe(x, a), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const linnad = nimi => lae(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nimi)}&count=6&language=et&format=json`, 9000).then(r => r.json()).then(r => (r.results || []).map(x => ({ nimi: x.name, lat: +x.latitude.toFixed(2), lon: +x.longitude.toFixed(2), kus: [...new Set([x.admin2, x.admin1, x.country].filter(Boolean))].join(", ") })));
  const [G, l] = await Promise.all([laeGolf(), !oma.length ? [] : linnad(golfi ? oma.join(" ") : q).catch(e => { console.warn("otsing", e); return null; })]);
  const nime = oma.length && o.length > 2 ? lahim(G.filter(x => oma.every(s => x.s.some(y => y.startsWith(s)))), koht).sort((a, b) => (b.n === o) - (a.n === o) || b.n.startsWith(sonad[0]) - a.n.startsWith(sonad[0])).slice(0, 5) : [];
  const keskus = !golfi ? null : oma.length ? l?.[0] : koht, lahedal = keskus ? lahim(G.filter(x => vahe(x, keskus) < 40 && !nime.includes(x)), keskus).slice(0, 6) : []; // „golf Estepona“ või ainult „golf“: väljakud lähedal
  const g = [...nime.map(x => golfKoht(x, koht)), ...lahedal.map(x => golfKoht(x, keskus))], t = l || [], p = !golfi && t[0] && lihtne(t[0].nimi) === lihtne(q.split(",")[0]) ? 1 : 0;
  const tul = golfi ? [...g, ...t.slice(0, 2)] : [...t.slice(0, p), ...g, ...t.slice(p)]; const yks = tul.filter((x, i) => !tul.slice(0, i).some(y => lihtne(y.nimi) === lihtne(x.nimi) && vahe(x, y) < 5 && y.kus.startsWith("golf") === x.kus.startsWith("golf"))).slice(0, 9); yks.viga = l === null; return yks;
}
async function otsiKaardilt(q) { // Photon: umbes 100 km täpsusega lähtekoht toob lähemad ette
  const oma = lihtne(q).split(" ").filter(x => !GOLFISONA.test(x)), d = await (await lae(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=12&lat=${Math.round(koht.lat)}&lon=${Math.round(koht.lon)}`, 9000)).json(), valik = [];
  for (const { properties: x, geometry: { coordinates: c } } of d.features) {
    const tanav = x.osm_key === "highway", nimi = x.name || [x.street, x.housenumber].filter(Boolean).join(" "), t = [x.name, x.street, x.city, x.district, x.county, x.state, x.country, x.housenumber, x.postcode].map(lihtne).join(" ").split(" ");
    const k = { nimi, lat: +c[1].toFixed(2), lon: +c[0].toFixed(2), kus: [KOHALIIK[x.osm_value] || (tanav ? "tänav" : ""), ...new Set([x.city, x.county, x.countrycode ? riigiNimi(x.countrycode) : x.country])].filter(Boolean).join(", ") };
    if (nimi && (!oma.length || oma.some(s => t.some(y => y.startsWith(s)))) && !valik.some(y => lihtne(y.nimi) === lihtne(nimi) && vahe(y, k) < 5)) valik.push(k);
  }
  return valik.slice(0, 8);
}
const otsiTeade = t => `<p style="padding:10px;margin:0">${t}</p>`;
function naitaLeitud(lopp) { $("tulemused").innerHTML = leitud.map((x, i) => `<button type="button" data-i="${i}">${esc(x.nimi)} <small>${esc(x.kus)}</small></button>`).join("") + lopp; }
$("otsi").onfocus = () => { laeGolf(); };
$("otsi").oninput = () => { clearTimeout(ot); ot = setTimeout(otsi, 300); };
async function otsi() {
  const q = $("otsi").value.trim(), n = ++otsijrk, m = q.match(/^(-?\d{1,2}[.,]\d+)\s*[,; ]\s*(-?\d{1,3}[.,]\d+)$/); $("tulemused").hidden = q.length < 2; leitud = []; if (q.length < 2) return;
  $("tulemused").innerHTML = otsiTeade("Otsin…");
  if (m) { const [la, lo] = [m[1], m[2]].map(s => +(+s.replace(",", ".")).toFixed(2)); leitud = Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [{ nimi: `${nr(la, 2)} / ${nr(lo, 2)}`, lat: la, lon: lo, kus: "koordinaadid" }] : []; return naitaLeitud(leitud.length ? "" : otsiTeade("Need koordinaadid ei sobi.")); }
  const l = await otsiNimi(q); if (n !== otsijrk) return; leitud = l;
  naitaLeitud((l.viga ? otsiTeade("Linnade otsing praegu ei vasta. Proovi uuesti.") : l.length ? "" : otsiTeade("Selle nimega linna ega golfiväljakut ei leidnud.")) + `<button type="button" id="kaardilt"><b>Otsi kaardilt</b> <small>hotellid, aadressid ja muud kohad</small></button>`);
  if (!l.length && !l.viga && q.length >= 4) { $("kaardilt").disabled = true; $("kaardilt").innerHTML = "Otsin kaardilt…"; setTimeout(() => { if (n === otsijrk) kaardilt(); }, 900); } // otsib ise edasi, kui kirjutamine on lõppenud
}
async function kaardilt() {
  const q = $("otsi").value.trim(), n = ++otsijrk; if (q.length < 3) return; $("tulemused").innerHTML = otsiTeade("Otsin kaardilt…");
  try { const l = await otsiKaardilt(q); if (n !== otsijrk) return; leitud = l; naitaLeitud(l.length ? "" : otsiTeade("Sellist kohta ei leidnud. Kirjuta nimi täpsemalt või lisa linn.")); }
  catch (e) { console.warn("kaardiotsing", e); if (n === otsijrk) { leitud = []; naitaLeitud(otsiTeade("Kaardiotsing praegu ei vasta. Proovi minuti pärast uuesti.")); } }
}
const vali = x => { sulgeLeht(); $("tulemused").hidden = true; $("otsi").value = ""; $("otsi").blur(); ava({ nimi: x.nimi, lat: x.lat, lon: x.lon }); };
$("tulemused").onclick = e => { const b = e.target.closest("button"); if (b?.id === "kaardilt") kaardilt(); else if (b) vali(leitud[b.dataset.i]); };
$("otsing").onsubmit = async e => { // avab kohe ainult siis, kui vaste on selge; muidu valib kasutaja ise
  e.preventDefault(); clearTimeout(ot); await otsi(); const q = $("otsi").value; if (!leitud.length) { if ($("kaardilt")) await kaardilt(); return; } if (leitud.length === 1 || lihtne(leitud[0].nimi) === lihtne(q)) vali(leitud[0]); };
$("gps").onclick = () => {
  sulgeLeht(); if (!navigator.geolocation) return teade("See brauser ei anna asukohta.");
  teade("Otsin asukohta…");
  navigator.geolocation.getCurrentPosition(p => ava({ nimi: "Minu asukoht", lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }), e => teade(e.code === 1 ? "Asukoha kasutamine ei ole lubatud. Luba see seadme või brauseri seadetes või otsi kohta nime järgi." : "Asukohta ei õnnestunud leida. Proovi uuesti või otsi kohta nime järgi."), { timeout: 15000, maximumAge: 300000 });
};
// Lemmiku kustutamine: telefonis hoia nuppu 1,5 sekundit all, arvutis parem klahv. Siis ilmub punane nupp, mis kaob mujale vajutades või 8 sekundi pärast.
function salvestaLemmikud() { malu.p("lemmikud", lemmikud); if (typeof synki === "function") synki(); } // synk.js viib muudatuse teistesse seadmetesse
let kustutatav = null, hoidja, kaob, hoitud = false, hoiuKoht = null;
function naitaKustuta(v) { clearTimeout(kaob); kustutatav = v; ylaosa(); if (v) { kaob = setTimeout(() => naitaKustuta(null), 8000); document.querySelector(".kustuta")?.scrollIntoView({ block: "nearest", inline: "nearest" }); } }
const lopetaHoidmine = () => { clearTimeout(hoidja); hoiuKoht = null; };
$("lemmikujagu").onclick = e => { const b = e.target.closest("[data-jagu]"); if (b) { jagu = b.dataset.jagu === "1"; naitaKustuta(null); $("lemmikujagu").querySelector("[aria-pressed=true]")?.focus(); } };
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
  if (d) { const k = lemmikud.splice(d.dataset.kustuta, 1)[0]; malu.p("kustutatud", [...malu.v("kustutatud", []).filter(x => votm(x) !== votm(k)), { ...k, t: Date.now(), x: 1 }]); salvestaLemmikud(); naitaKustuta(null); } else if (b) { const k = lemmikud[b.dataset.i]; if (kustutatav) naitaKustuta(null); sulgeLeht(); ava(k); }
};
$("kohatood").onclick = e => { if (e.target.closest("#muudanime")) { $("uusnimi").value = koht.nimi; $("nimeaken").showModal(); $("uusnimi").select(); return; } if (!e.target.closest("#lemmik")) return; if (!lemmikud.some(k => votm(k) === votm(koht))) { lemmikud.push({ nimi: koht.nimi, lat: koht.lat, lon: koht.lon, t: Date.now(), j: Date.now() }); malu.p("kustutatud", malu.v("kustutatud", []).filter(x => votm(x) !== votm(koht))); } salvestaLemmikud(); ylaosa(); }; // siit saab ainult lisada
$("nimeaken").querySelector("form").onsubmit = e => {
  const n = $("uusnimi").value.trim().slice(0, 30), k = lemmikud.find(x => votm(x) === votm(koht)); if (e.submitter?.value === "" || !n || !k) return;
  k.nimi = n; k.t = Date.now(); koht = { ...koht, nimi: n }; salvestaLemmikud(); malu.p("koht", koht); ylaosa();
};
$("paevad").onclick = e => { const b = e.target.closest("button"); if (b) valiPaev(b.dataset.kp, true); };
$("riba").onscroll = () => { if (Date.now() < riba.vaikne || !tunnid.length) return; const e = $("riba"), o = tunnid[Math.min(tunnid.length - 1, Math.floor((e.scrollLeft + e.clientWidth / 2) / cw))]; if (o && o.kp !== valitud && paevaKpd().includes(o.kp)) valiPaev(o.kp); };
$("allikad").onclick = e => { const b = e.target.closest("[data-n]"); if (b) { naitaja = b.dataset.n; allikad(); } };
let rt, laius = innerWidth; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (!tunnid.length || innerWidth === laius) return; laius = innerWidth; const kp = valitud; tunniriba(); paevad(); valiPaev(kp, true); lehtUuesti(); }, 150); });
let naidatud = 0; setInterval(() => { const t = praegune()?.t; if (!document.hidden && t && naidatud && t !== naidatud && toores) { tunnid = koondprognoos(toores, stat); joonista(); } naidatud = t || 0; }, 60e3); // tunni vahetudes liigub märk edasi
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - laetud > 30 * 60e3) ava(koht, false); });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(console.error);
addEventListener("DOMContentLoaded", () => ava(koht)); // kui ka hoiatused.js on laetud
