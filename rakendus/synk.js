// Lemmikute sünkroonimine seadmete vahel. Kood luuakse seadmes, seda ei saadeta kuhugi ega panda lehe aadressi.
// Serverisse läheb ainult krüptitud tekst ja koodist arvutatud tunnus; ilma koodita ei saa lemmikuid lugeda.
"use strict";
const TAHED = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", KOODI_PIKKUS = 12, KUSTUTATUD_PAEVI = 365;
let synkVoti = null, synkTeade = "", synkTeel = null, synkUuesti = false, koodNahtav = false;
const puhasKood = s => s.toUpperCase().replace(/[^A-Z0-9]/g, ""), ilusKood = k => k.match(/.{1,4}/g).join("-");
const uusKood = () => [...crypto.getRandomValues(new Uint8Array(KOODI_PIKKUS))].map(b => TAHED[b % 32]).join("");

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
async function hoidla(x) {
  const r = await fetch(KOGUJA + "/lemmikud", { method: "POST", body: JSON.stringify(x), cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok && r.status !== 409) throw new Error("HTTP " + r.status); return { ...(await r.json()), vastuolu: r.status === 409 };
}
async function synkTee(kood, peabOlema) { // loe, ühenda, kirjuta; kui teine seade jõudis vahele, siis uuesti
  const v = await synkVotmed(kood); let s = await hoidla({ id: v.id });
  if (peabOlema && !s.rev) throw new Error("kood");
  for (let i = 0; i < 4; i++) {
    const kaug = s.rev ? await lahti(v.voti, s.andmed) : [], l = yhenda(kohalikud(), kaug);
    if (malu.v("synk", null) !== kood) return; // vahepeal katkestati
    if (!samad(l, kohalikud())) votaYle(l);
    if (s.rev && samad(l, kaug)) return;
    s = await hoidla({ id: v.id, rev: s.rev || 0, andmed: await krypti(v.voti, l) }); if (!s.vastuolu) return;
  }
  throw new Error("vastuolu");
}
function synki() { // korraga üks; kui vahepeal muudeti, tehakse kohe uuesti
  const kood = malu.v("synk", null); if (!kood) return Promise.resolve();
  if (synkTeel) { synkUuesti = true; return synkTeel; }
  return synkTeel = synkTee(kood).then(() => { malu.p("synkaeg", Date.now()); synkTeade = ""; }, e => { console.warn("sünkroonimine", e); synkTeade = "Praegu ei saanud sünkroonida. Muudatused on selles seadmes alles ja proovin uuesti, kui lehe järgmine kord avad."; })
    .then(() => { synkTeel = null; naitaSynki(); if (synkUuesti) { synkUuesti = false; return synki(); } });
}
function naitaSynki() {
  const kood = malu.v("synk", null), aeg = malu.v("synkaeg", 0), t = synkTeade ? `<p role="status"><b>${esc(synkTeade)}</b></p>` : "";
  $("synksisu").innerHTML = kood ? `<p>Selle seadme lemmikud on teiste seadmetega ühised.${aeg ? ` Viimati sünkroonitud ${new Date(aeg).toLocaleString("et", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}.` : ""}</p>${t}
  ${koodNahtav ? `<p>Ava Koondilm teises seadmes ja sisesta seal see kood:</p><p class="kood">${ilusKood(kood)}</p><p>Ära anna koodi kellelegi, kes ei tohi sinu lemmikuid näha ega muuta.</p>` : ""}
  <div class="nupud"><button data-s="nayta">${koodNahtav ? "Peida kood" : "Näita koodi"}</button><button data-s="katkesta">Lõpeta selles seadmes</button></div>`
    : `<p>Lemmikud on praegu ainult selles seadmes. Kui soovid sama nimekirja telefonis ja arvutis, loo ühes seadmes kood ja sisesta see teises. Lehe linki jagades sinu lemmikud kaasa ei lähe.</p>${t}
  <div class="nupud"><button data-s="loo">Loo kood</button></div>
  <form id="synkvorm"><input id="synkkood" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="Kood teisest seadmest" aria-label="Kood teisest seadmest"><button>Ühenda</button></form>`;
}
async function synkAlusta(kood, peabOlema) {
  const nupud = $("synksisu").querySelectorAll("button"); nupud.forEach(b => b.disabled = true); malu.p("synk", kood);
  try { if (malu.v("synk", null) !== kood) throw new Error("salvestus"); await synkTee(kood, peabOlema); malu.p("synkaeg", Date.now()); synkTeade = peabOlema ? "Ühendatud." : ""; koodNahtav = !peabOlema; }
  catch (e) { console.warn("sünkroonimine", e); malu.p("synk", null); synkTeade = e.message === "kood" ? "Sellist koodi ei ole. Kontrolli, kas kõik 12 märki on õiged." : e.message === "salvestus" ? "See brauser ei luba andmeid salvestada (näiteks privaatne aken)." : "Ühendust ei saanud. Proovi mõne aja pärast uuesti."; }
  naitaSynki();
}
$("synksisu").onclick = e => {
  const s = e.target.closest("[data-s]")?.dataset.s; if (!s) return;
  if (s === "loo") synkAlusta(uusKood(), false);
  else if (s === "nayta") { koodNahtav = !koodNahtav; naitaSynki(); }
  else if (confirm("Lõpetada sünkroonimine selles seadmes? Lemmikud jäävad siia alles.")) { malu.p("synk", null); malu.p("synkaeg", 0); koodNahtav = false; synkTeade = ""; naitaSynki(); }
};
$("synksisu").onsubmit = e => { e.preventDefault(); const k = puhasKood($("synkkood").value); if (k.length !== KOODI_PIKKUS) { const v = $("synkkood").value; synkTeade = "Koodis peab olema 12 märki."; naitaSynki(); $("synkkood").value = v; return; } synkAlusta(k, true); };
document.addEventListener("visibilitychange", () => { if (!document.hidden) synki(); });
addEventListener("online", () => synki());
naitaSynki(); synki();
