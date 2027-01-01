// Kontrollib sajutõenäosust: kui lubati näiteks 30%, kui sageli siis päriselt sadas?
// Prognoosid salvestab Cloudflare'i koguja kord päevas (andmed/sajutoen.csv), mõõtmised on AEMETilt ja Keskkonnaagentuurilt.
import fs from "node:fs";
const loe = f => { try { return fs.readFileSync(new URL("andmed/" + f, import.meta.url), "utf8").trim().split("\n").slice(1).map(r => r.trim().split(",")); } catch { return []; } };
const TUND = 3600e3, VAHED = [[0, 10], [10, 30], [30, 50], [50, 70], [70, 101]];

export function hinda(prognoosid, sadu) { // prognoosid: [jaam, päev, algustund, "p p p …"], sadu: Map "jaam tund" -> mm
  const k = {};
  for (const [jaam, paev, algus, tn] of prognoosid) {
    const g = k[jaam.startsWith("AJ") ? "EE" : "ES"] ||= { paevad: new Set(), n: 0, vihm: 0, brier: 0, v: VAHED.map(() => [0, 0, 0]) };
    tn.split(" ").slice(0, 24).forEach((s, i) => { // ainult esimene ööpäev
      const o = sadu.get(jaam + " " + new Date(Date.parse(algus + ":00:00Z") + i * TUND).toISOString().slice(0, 13)); if (s === "-" || o == null) return;
      const p = +s, y = +(o > .1), b = g.v[VAHED.findIndex(([a, c]) => p >= a && p < c)]; // sama piir mis prognoosil: üle 0,1 mm tunnis
      b[0]++; b[1] += p; b[2] += y; g.n++; g.vihm += y; g.brier += (p / 100 - y) ** 2; g.paevad.add(paev);
    });
  }
  return Object.fromEntries(Object.entries(k).filter(([, g]) => g.n).map(([r, g]) => { const s = g.vihm / g.n; return [r, { paevi: g.paevad.size, tunde: g.n, vihm: g.vihm, brier: g.brier / g.n, lihtne: s * (1 - s), vahed: g.v.map(([n, p, y], i) => ({ a: VAHED[i][0], b: Math.min(100, VAHED[i][1]), n, lubati: n ? p / n : null, sadas: n ? 100 * y / n : null })) }]; }));
}

async function eesti(prognoosid) {
  const sadu = new Map(), jaamad = [...new Set(prognoosid.map(r => r[0]).filter(j => j.startsWith("AJ")))]; if (!jaamad.length) return sadu;
  const kuud = new Set(prognoosid.flatMap(r => [r[2].slice(0, 7), new Date(Date.parse(r[2] + ":00:00Z") + 24 * TUND).toISOString().slice(0, 7)]));
  for (const k of kuud) { const [a, m] = k.split("-").map(Number);
    const r = await fetch(`https://keskkonnaandmed.envir.ee/f_kliima_tund?aasta=eq.${a}&kuu=eq.${m}&jaam_kood=in.(${jaamad})&element_kood=eq.PR1H&select=jaam_kood,paev,tund,vaartus`, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error("Keskkonnaagentuur HTTP " + r.status);
    for (const x of await r.json()) if (x.vaartus != null) sadu.set(x.jaam_kood + " " + new Date(Date.UTC(a, m - 1, x.paev, x.tund)).toISOString().slice(0, 13), x.vaartus); }
  return sadu;
}

if (process.argv[1]?.endsWith("vihm.mjs")) {
  const p = loe("sajutoen.csv"), sadu = new Map(loe("aemet_tunnid.csv").filter(r => r[3] !== "").map(r => [r[0] + " " + r[1], +r[3]]));
  try { for (const [a, b] of await eesti(p)) sadu.set(a, b); } catch (e) { console.log("HOIATUS", e.message); }
  const t = hinda(p, sadu); console.log("sajutõenäosus:", JSON.stringify(t, (_, x) => typeof x === "number" ? +x.toPrecision(4) : x));
  fs.writeFileSync(new URL("rakendus/vihm.json", import.meta.url), JSON.stringify(t));
}
