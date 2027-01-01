// Lemmikute sünkroonimine. Seadmed ühendatakse sama 4-kohalise numbriga, mis annab teisele seadmele edasi pika võtme (kehtib 15 minutit, üks kord).
// Lemmikud on serveris krüptitud selle pika võtmega. Lehe aadressis ei ole võtit ega lemmikuid, seega jagatud link neid ei sisalda.
"use strict";
const TAHED = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", KOODI_PIKKUS = 12, KUSTUTATUD_PAEVI = 365;
let synkVoti = null, synkTeade = "", synkTeel = null, synkUuesti = false, lisan = false, ootaja = null;
const uusVoti = () => [...crypto.getRandomValues(new Uint8Array(KOODI_PIKKUS))].map(b => TAHED[b % 32]).join("");

async function synkVotmed(kood) { // tunnus ja krüptovõti tulevad koodist eri osadena, tunnusest võtit tuletada ei saa
  if (synkVoti?.kood === kood) return synkVoti;
  const e = new TextEncoder(), alus = await crypto.subtle.importKey("raw", e.encode(kood), "PBKDF2", false, ["deriveBits"]);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: e.encode("koondilm-lemmikud-1"), iterations: 200000 }, alus, 512));
  return synkVoti = { kood, id: [...b.slice(0, 32)].map(x => x.toString(16).padStart(2, "0")).join(""), voti: await crypto.subtle.importKey("raw", b.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]) };
}
async function krypti(v, x) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, v, new TextEncoder().encode(JSON.stringify(x)))); return btoa(String.fromCharCode(...iv, ...c)); }
async function lahti(v, s) { const b = Uint8Array.from(atob(s), c => c.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, v, b.slice(12)))); }

// Kirje: {nimi, lat, lon, t: viimane muutus, j: lisamise aeg, x: 1 kui kustutatud}. Iga koha kohta jääb alles hiliseim muutus.
function yhenda(a, b) {
  const m = new Map();
  for (const k of [...a, ...b]) {
    const v = votm(k), o = m.get(v), t = k.t || 0, vt = o?.t || 0;
    if (!o || t > vt || (t === vt && !o.x && (k.x || (o.nimi === VAIKIMISI.nimi && k.nimi !== o.nimi)))) m.set(v, { ...k, j: Math.min(k.j ?? 0, o?.j ?? Infinity) });
    else o.j = Math.min(o.j ?? 0, k.j ?? 0);
  }
  const piir = Date.now() - KUSTUTATUD_PAEVI * 864e5;
  return [...m.values()].filter(k => !k.x || k.t > piir).sort((p, q) => p.j - q.j || (votm(p) < votm(q) ? -1 : 1));
}
const samad = (a, b) => { const f = l => JSON.stringify(l.map(k => [k.nimi, k.lat, k.lon, k.t || 0, k.j || 0, k.x ? 1 : 0]).sort()); return f(a) === f(b); };
const kohalikud = () => [...lemmikud, ...malu.v("kustutatud", [])];
function votaYle(l) {
  lemmikud = l.filter(k => !k.x); malu.p("lemmikud", lemmikud); malu.p("kustutatud", l.filter(k => k.x));
  const k = lemmikud.find(x => votm(x) === votm(koht)); if (k && k.nimi !== koht.nimi) { koht = { ...koht, nimi: k.nimi }; malu.p("koht", koht); }
  ylaosa();
}
const oota = ms => new Promise(f => setTimeout(f, ms));
async function saada(tee, x) { // ajutise tõrke korral proovitakse kolm korda
  for (let i = 0; ; i++) {
    let r, viga;
    try { r = await fetch(KOGUJA + tee, { method: "POST", body: JSON.stringify(x), cache: "no-store", signal: AbortSignal.timeout(12000) }); } catch (e) { viga = "võrk: " + (e.name || e); }
    if (r && (r.ok || r.status === 409)) return { ...(await r.json()), vastuolu: r.status === 409 };
    if (r && r.status < 500) throw new Error("HTTP " + r.status);
    if (i >= 2) throw new Error(viga || "HTTP " + r.status);
    await oota(1000 * (i + 1));
  }
}
const hoidla = x => saada("/lemmikud", x);

async function synkTee(voti, sunni) { // loe, ühenda, kirjuta; kui teine seade jõudis vahele, siis uuesti. sunni = kirjuta ka muutuseta, et ootav seade märkaks
  const v = await synkVotmed(voti); let s = await hoidla({ id: v.id });
  for (let i = 0; i < 4; i++) {
    const kaug = s.rev ? await lahti(v.voti, s.andmed) : [];
    if (kaug.viide) { if (malu.v("synk", null) === voti) malu.p("synk", kaug.viide); return synkTee(kaug.viide); } // nimekiri koliti teise võtme alla
    const l = yhenda(kohalikud(), kaug);
    if (malu.v("synk", null) !== voti) return; // vahepeal katkestati
    if (!samad(l, kohalikud())) votaYle(l);
    if (s.rev && !sunni && samad(l, kaug)) return;
    s = await hoidla({ id: v.id, rev: s.rev || 0, andmed: await krypti(v.voti, l) }); if (!s.vastuolu) return;
  }
  throw new Error("vastuolu");
}
async function koli() { // vana nimekirja jääb viide uuele, et varem ühendatud seadmed kaasa tuleksid
  const k = malu.v("synkkoli", null); if (!k) return;
  const v = await synkVotmed(k.vana), s = await hoidla({ id: v.id }); if (s.rev) { const q = await hoidla({ id: v.id, rev: s.rev, andmed: await krypti(v.voti, { viide: k.uus }) }); if (q.vastuolu) return koli(); }
  malu.p("synkkoli", null);
}
function synki() { // korraga üks; kui vahepeal muudeti, tehakse kohe uuesti
  const voti = malu.v("synk", null); if (!voti) return Promise.resolve();
  if (synkTeel) { synkUuesti = true; return synkTeel; }
  return synkTeel = synkTee(voti).then(koli).then(() => { malu.p("synkaeg", Date.now()); synkTeade = ""; }, e => { console.warn("sünkroonimine", e); synkTeade = `Praegu ei saanud sünkroonida (${e.message}). Muudatused on selles seadmes alles ja proovin uuesti, kui lehe järgmine kord avad.`; })
    .then(() => { synkTeel = null; naitaSynki(); if (synkUuesti) { synkUuesti = false; return synki(); } });
}

// Ühendamine: esimene seade jääb ootama ({voti, kuni, rev, kood}), teine saab tema võtme.
async function yhendaSeade(kood) {
  const oma = malu.v("synk", null), ootel = malu.v("synkootel", null), voti = oma || ootel?.voti || uusVoti(); synkTeade = "";
  try {
    const rev = oma ? (await hoidla({ id: (await synkVotmed(oma)).id })).rev : 0, r = await saada("/paar", { kood, voti });
    navigator.storage?.persist?.().catch(() => {}); if (!r.leitud) { malu.p("synkootel", { voti, kuni: r.kuni, rev, kood }); if (!malu.v("synkootel", null)) throw new Error("see brauser ei luba andmeid salvestada"); lisan = false; ootan(); return; }
    if (oma) malu.p("synkkoli", { vana: oma, uus: r.leitud });
    malu.p("synk", r.leitud); malu.p("synkootel", null); lisan = false;
    try { await synkTee(r.leitud, true); } catch (e) { await oota(1500); await synkTee(r.leitud, true); }
    await koli(); malu.p("synkaeg", Date.now()); synkTeade = "Seadmed on ühendatud.";
    for (let i = 1; i <= 20; i++) setTimeout(() => { if (!document.hidden) synki(); }, i * 4000); // ootav seade lisab oma lemmikud mõne sekundi pärast
  } catch (e) { console.warn("ühendamine", e); synkTeade = e.message === "HTTP 429" ? "Liiga palju katseid. Oota 10 minutit ja proovi uuesti." : `Ühendust ei saanud (${e.message}). Proovi uuesti.`; }
  naitaSynki();
}
async function ootan() { // vaatab iga 4 sekundi järel, kas teine seade on tulnud
  clearTimeout(ootaja); const o = malu.v("synkootel", null); if (!o) return;
  if (Date.now() > o.kuni) { malu.p("synkootel", null); synkTeade = "Teist seadet ei tulnud 15 minuti jooksul. Proovi uuesti."; naitaSynki(); return; }
  naitaSynki();
  if (!document.hidden) try {
    const s = await hoidla({ id: (await synkVotmed(o.voti)).id });
    if (s.rev > o.rev && malu.v("synkootel", null)?.voti === o.voti) { malu.p("synk", o.voti); malu.p("synkootel", null); await synki(); if (!synkTeade) synkTeade = "Seadmed on ühendatud."; naitaSynki(); return; }
  } catch (e) { console.warn("ootan", e); }
  clearTimeout(ootaja); ootaja = setTimeout(ootan, 4000);
}
const numbriVorm = `<form id="synkvorm"><input id="synkkood" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="Näiteks 6754" aria-label="Neljakohaline number"><button>Ühenda</button></form>`;
function naitaSynki() {
  const voti = malu.v("synk", null), ootel = malu.v("synkootel", null), aeg = malu.v("synkaeg", 0), t = synkTeade ? `<p role="status"><b>${esc(synkTeade)}</b></p>` : "", pooleli = $("synkkood")?.value || "", fookus = document.activeElement?.id === "synkkood";
  $("synksisu").innerHTML = ootel ? `<p role="status"><b>Ootan teist seadet.</b></p><p>Ava Koondilm teises seadmes ja sisesta samas kohas number:</p><p class="kood">${esc(ootel.kood)}</p><p>Number kehtib kella ${new Date(ootel.kuni).toLocaleTimeString("et", { hour: "2-digit", minute: "2-digit" })}-ni.</p><div class="nupud"><button data-s="loobu">Loobu</button></div>`
    : voti ? `${t}<p>Selle seadme lemmikud on teiste seadmetega ühised.${aeg ? ` Viimati sünkroonitud ${new Date(aeg).toLocaleString("et", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}.` : ""}</p>
  ${lisan ? `<p>Vali neljakohaline number ja sisesta see siin. Seejärel sisesta sama number uues seadmes.</p>${numbriVorm}` : ""}<div class="nupud">${lisan ? "" : `<button data-s="lisa">Lisa veel üks seade</button>`}<button data-s="katkesta">Lõpeta selles seadmes</button></div>`
      : `${t}<p>Et lemmikud oleksid telefonis ja arvutis ühised, vali ise neljakohaline number. Sisesta see siin ja seejärel samas kohas teises seadmes.</p>${numbriVorm}<p>Mõlema seadme lemmikud pannakse kokku, midagi ei lähe kaotsi.</p><p><b>Kui ühendus kaob iga kord, kui brauseri sulged,</b> on brauser seatud lehtede andmeid kustutama. Luba brauseri seadetes sellel lehel andmeid alles hoida: js-stack1.github.io</p>`;
  if ($("synkkood") && pooleli) $("synkkood").value = pooleli; if (fookus) $("synkkood")?.focus();
}
$("synksisu").onclick = e => {
  const s = e.target.closest("[data-s]")?.dataset.s; if (!s) return;
  if (s === "lisa") { lisan = true; synkTeade = ""; naitaSynki(); $("synkkood").focus(); }
  else if (s === "loobu") { clearTimeout(ootaja); malu.p("synkootel", null); synkTeade = ""; naitaSynki(); }
  else if (confirm("Lõpetada sünkroonimine selles seadmes? Lemmikud jäävad siia alles.")) { malu.p("synk", null); malu.p("synkaeg", 0); lisan = false; synkTeade = ""; naitaSynki(); }
};
$("synksisu").onsubmit = async e => {
  e.preventDefault(); const k = $("synkkood").value.trim(); if (!/^\d{4}$/.test(k)) { synkTeade = "Sisesta neli numbrit."; naitaSynki(); return; }
  $("synksisu").querySelectorAll("button").forEach(b => b.disabled = true); $("synkkood").value = ""; await yhendaSeade(k);
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) { synki(); ootan(); } });
addEventListener("online", () => synki());
naitaSynki(); synki(); ootan();
