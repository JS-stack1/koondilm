// Sajutõenäosuse parandus: kui lubati näiteks 40%, kui sageli siis päriselt sadas? Arvutatakse kord päevas uuesti, nii et parandus muutub koos statistikaga.
// Päeva kokkuvõtted kogunevad faili andmed/sajustat.csv (hoitakse 2 aastat): allikas,päev,piirkond,mitu päeva ette,11 korda "tunde/vihmatunde" (0%, 10% … 100%).
//   A = Open-Meteo arhiiv (ainult sama päeva tõenäosus), mõõtmised Gibraltaril (Meteostat), Tallinnas ja Tartus (Keskkonnaagentuur)
//   K = Cloudflare'i koguja salvestatud tõenäosused 0–6 päeva ette (3–6 alates 2.1.2027), mõõtmised AEMETi ja Keskkonnaagentuuri jaamades
import fs from "node:fs";
import zlib from "node:zlib";
const TUND = 36e5, PAEV = 864e5, MIN_PAEVI = 21, MIN_VIHMA = 50, ETTE = 7, iso = (ms, n = 13) => new Date(ms).toISOString().slice(0, n);
const MUDELID = "ecmwf_ifs,icon_seamless,meteofrance_seamless,gfs_seamless,ukmo_seamless,gem_seamless";
const KOHAD = [["08495", 36.15, -5.35, "ES"], ["AJHARK01", 59.398, 24.603, "EE"], ["AJTART01", 58.264, 26.461, "EE"]];
const fail = f => new URL(f, import.meta.url), loe = f => { try { return fs.readFileSync(fail("andmed/" + f), "utf8").trim().split("\n").slice(1).map(r => r.trim().split(",")); } catch { return []; } };
async function get(u) {
  for (let i = 0; ; i++) try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw Object.assign(new Error("HTTP " + r.status + " " + new URL(u).host), { kood: r.status }); return r; }
    catch (e) { if (i >= 2 || e.kood === 404) throw e; await new Promise(f => setTimeout(f, 5000 * (i + 1))); }
}
const tyhi = () => Array.from({ length: 11 }, () => [0, 0]);
const lisa = (m, v, p, mm) => { const b = (m.get(v) || m.set(v, tyhi()).get(v))[Math.round(p / 10)]; b[0]++; b[1] += +(mm >= .1); };

async function eesti(jaamad, algus, lopp) { // Map "jaam tund" -> mm
  const o = new Map(), kuud = new Set(); for (let t = algus; t <= lopp + PAEV; t += PAEV) kuud.add(iso(t, 7));
  for (const k of kuud) for (let off = 0; ; off += 1000) { const [a, m] = k.split("-").map(Number);
    const l = await (await get(`https://keskkonnaandmed.envir.ee/f_kliima_tund?aasta=eq.${a}&kuu=eq.${m}&jaam_kood=in.(${jaamad})&element_kood=eq.PR1H&select=jaam_kood,paev,tund,vaartus&order=jaam_kood,paev,tund&limit=1000&offset=${off}`)).json();
    for (const x of l) if (x.vaartus != null) o.set(x.jaam_kood + " " + iso(Date.UTC(a, m - 1, x.paev, x.tund)), x.vaartus);
    if (l.length < 1000) break; }
  return o;
}
async function meteostat(id, algus, lopp) { // iga kolmas tund jääb välja, sest siis annavad jaamad mitme tunni summa
  const o = new Map();
  for (let a = +iso(algus, 4); a <= +iso(lopp, 4); a++) {
    let b; try { b = Buffer.from(await (await get(`https://data.meteostat.net/hourly/${a}/${id}.csv.gz`)).arrayBuffer()); } catch (e) { if (e.kood === 404) continue; throw e; }
    const read = (b[0] === 0x1f ? zlib.gunzipSync(b) : b).toString().trim().split("\n").map(r => r.trim().split(",")), i = n => read[0].indexOf(n), P = i("prcp"), S = i("prcp_source");
    for (const c of read.slice(1)) if (c[P] !== "" && c[S] && !/mosmix|forecast|model/i.test(c[S]) && c[3] % 3) o.set(id + " " + iso(Date.UTC(+c[0], c[1] - 1, +c[2], +c[3])), +c[P]);
  }
  return o;
}
async function arhiiv(algus, lopp) {
  const m = new Map();
  for (const g of ["ES", "EE"]) try {
    const l = KOHAD.filter(k => k[3] === g), sadu = g === "ES" ? await meteostat(l[0][0], algus, lopp) : await eesti(l.map(k => k[0]), algus, lopp);
    for (const k of l) { const h = (await (await get(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${k[1]}&longitude=${k[2]}&hourly=precipitation_probability&models=${MUDELID}&start_date=${iso(algus, 10)}&end_date=${iso(lopp, 10)}&timezone=UTC`)).json()).hourly, v = Object.entries(h).filter(([n]) => n !== "time").map(e => e[1]);
      h.time.forEach((t, i) => { const mm = sadu.get(k[0] + " " + t.slice(0, 13)), p = v.map(x => x[i]).filter(x => x != null); if (mm != null && p.length) lisa(m, `A,${t.slice(0, 10)},${g},0`, p.reduce((a, b) => a + b) / p.length, mm); }); }
  } catch (e) { console.log(`HOIATUS arhiiv ${g}: ${e.message}`); }
  return m;
}
async function kogutud() {
  const m = new Map(), read = loe("sajutoen.csv"), sadu = new Map(loe("aemet_tunnid.csv").filter(r => r[3] !== "").map(r => [r[0] + " " + r[1], +r[3]])), viimased = read.filter(r => Date.now() - Date.parse(r[1]) < 12 * PAEV);
  const ee = [...new Set(viimased.map(r => r[0]).filter(j => j.startsWith("AJ")))];
  if (ee.length) try { for (const x of await eesti(ee, Math.min(...viimased.map(r => Date.parse(r[1]))), Date.now())) sadu.set(...x); } catch (e) { console.log("HOIATUS Eesti: " + e.message); }
  for (const [jaam, paev, algus, tn] of read) { const g = jaam.startsWith("AJ") ? "EE" : "ES";
    tn.split(" ").forEach((s, i) => { const t = iso(Date.parse(algus + ":00:00Z") + i * TUND), mm = sadu.get(jaam + " " + t), d = (Date.parse(t.slice(0, 10)) - Date.parse(paev)) / PAEV; if (s !== "-" && mm != null && d < ETTE && !(g === "EE" && !d)) lisa(m, `K,${paev},${g},${d}`, +s, mm); }); } // Eesti tänane päev on juba arhiivist
  return m;
}

const summa = l => l.reduce((s, b) => s.map((x, i) => [x[0] + b[i][0], x[1] + b[i][1]]), tyhi());
export function kover(B) { // mittekahanev kõver (PAVA): väärtused 0, 10 … 100% juures
  const g = []; B.forEach((b, i) => { if (!b[0]) return; g.push({ i: [i], n: b[0], y: b[1] }); while (g.length > 1 && g.at(-2).y / g.at(-2).n >= g.at(-1).y / g.at(-1).n) { const c = g.pop(), a = g.at(-1); a.i.push(...c.i); a.n += c.n; a.y += c.y; } });
  const k = Array(11).fill(null); for (const a of g) for (const i of a.i) k[i] = a.y / a.n;
  for (let i = 1; i < 11; i++) k[i] ??= k[i - 1]; for (let i = 9; i >= 0; i--) k[i] ??= k[i + 1]; return k;
}
const brier = (B, q) => B.reduce((s, [n, y], i) => s + y * (1 - q[i]) ** 2 + (n - y) * q[i] ** 2, 0) / B.reduce((s, b) => s + b[0], 0);
export function arvuta(read) { // read: [päev, 11 paari]; tulemus ainult siis, kui andmeid on piisavalt ja parandus aitab ka päevadel, millest ta ei õppinud
  const l = [...read].sort((a, b) => a[0] < b[0] ? -1 : 1), koik = summa(l.map(r => r[1])), paevi = new Set(l.map(r => r[0])).size, tunde = koik.reduce((s, b) => s + b[0], 0), vihm = koik.reduce((s, b) => s + b[1], 0), t = { paevi, tunde, vihm, k: null };
  if (paevi < MIN_PAEVI || vihm < MIN_VIHMA) return t;
  const paevad = [...new Set(l.map(r => r[0]))], piir = paevad[Math.floor(paevad.length * 2 / 3)], test = summa(l.filter(r => r[0] >= piir).map(r => r[1]));
  t.enne = brier(test, test.map((_, i) => i / 10)); t.parast = brier(test, kover(summa(l.filter(r => r[0] < piir).map(r => r[1]))));
  t.algus = paevad[0]; t.lopp = paevad.at(-1); t.vahed = [[1, 2], [3, 4], [5, 6], [7, 10]].map(([a, b]) => { const s = koik.slice(a, b + 1).reduce((x, y) => [x[0] + y[0], x[1] + y[1]], [0, 0]); return [a * 10, b * 10, s[0], s[0] ? s[1] / s[0] * 100 : null]; });
  if (t.parast < t.enne) t.k = kover(koik); return t;
}

if (process.argv[1]?.endsWith("parandus.mjs")) {
  let vana = null; try { vana = JSON.parse(fs.readFileSync(fail("andmed/parandus.json"), "utf8")); } catch { }
  if (vana && Date.now() - vana.aeg < 20 * TUND && !process.argv[2]) console.log("sajuparandus: värske");
  else {
    const eile = Math.floor(Date.now() / PAEV) * PAEV - PAEV, algus = process.argv[2] ? Date.parse(process.argv[2]) : eile - 12 * PAEV, stat = new Map(loe("sajustat.csv").map(r => [r.slice(0, 4).join(), r.slice(4).map(x => x.split("/").map(Number))])), tunde = B => B.reduce((s, b) => s + b[0], 0);
    for (const [v, B] of [...await arhiiv(algus, eile), ...await kogutud()]) if (tunde(B) >= tunde(stat.get(v) || [])) stat.set(v, B); // poolik päev ei kirjuta täit üle
    for (const v of stat.keys()) if (v.split(",")[1] < iso(eile - 730 * PAEV, 10)) stat.delete(v);
    fs.writeFileSync(fail("andmed/sajustat.csv"), "allikas,paev,piirkond,ette," + Array.from({ length: 11 }, (_, i) => "p" + i * 10).join() + "\n" + [...stat].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([v, B]) => v + "," + B.map(b => b.join("/")).join()).join("\n") + "\n");
    vana = { aeg: Date.now() };
    for (const g of ["ES", "EE"]) vana[g] = Array.from({ length: ETTE }, (_, d) => arvuta([...stat].map(([v, B]) => [...v.split(","), B]).filter(r => r[2] === g && +r[3] === d).map(r => [r[1], r[4]])));
    fs.writeFileSync(fail("andmed/parandus.json"), JSON.stringify(vana, (_, x) => typeof x === "number" && !Number.isInteger(x) ? +x.toPrecision(3) : x));
    for (const g of ["ES", "EE"]) vana[g].forEach((t, d) => console.log(g, d, "päeva ette:", JSON.stringify(t, (_, x) => typeof x === "number" ? +x.toPrecision(3) : x)));
  }
  fs.copyFileSync(fail("andmed/parandus.json"), fail("rakendus/parandus.json"));
}
