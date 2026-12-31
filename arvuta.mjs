// Arvutab kord päevas failis kohad.json olevate kohtade allikate täpsuse sama koodiga, mida kasutab leht (rakendus/arvutus.js).
import fs from "node:fs";
import vm from "node:vm";
globalThis.window = globalThis;
const loe = f => fs.readFileSync(new URL(f, import.meta.url), "utf8");
vm.runInThisContext(["jaamad.js", "aemet.js", "arvutus.js"].map(f => loe("rakendus/" + f)).join("\n;\n") + "\n;globalThis.arvutaTapsus = tapsus;");

const FAIL = new URL("andmed/tapsus.json", import.meta.url), kohad = JSON.parse(loe("kohad.json"));
let vana = [];
try { vana = JSON.parse(fs.readFileSync(FAIL, "utf8")); } catch { }
const algus = Date.now(), uus = [];
let viga = 0;
for (const k of kohad) {
  const v = vana.find(x => x.lat === k.lat && x.lon === k.lon);
  let s = null;
  if (v && (v.stat.aemet || v.stat.kohalik) && Date.now() - v.stat.aeg < 20 * 3600e3) { // kohaliku võrdluseta tulemus arvutatakse uuesti
    uus.push({ ...k, stat: v.stat }); console.log(`${k.nimi}: värske`); continue; }
  for (let i = 0; i < 2 && !s && Date.now() - algus < 12 * 60e3; i++) try {
    if (i) await new Promise(f => setTimeout(f, 15e3));
    s = await arvutaTapsus(k);
    if (!s.jaamad.length || !s.S.T[1]) throw new Error("mõõtmisi ei saanud");
    console.log(`${k.nimi}: arvutatud, ${s.jaamad.length} jaama, kohalik kontroll ${s.aemet?.allikas || s.kohalik?.nimi || "puudub"}`);
  } catch (e) { console.log(`${k.nimi}: VIGA ${e.message} ${e.cause?.code || e.cause?.message || ""}`); s = null; }
  if (!s && !(v && Date.now() - v.stat.aeg < 48 * 3600e3)) viga = 1; // teade alles siis, kui tulemus puudub või on üle 2 päeva vana
  if (s || v) uus.push({ ...k, stat: s || v.stat }); // ebaõnnestumisel jääb eelmine tulemus alles
}
const tekst = JSON.stringify(uus, (_, x) => typeof x === "number" && !Number.isInteger(x) ? +x.toPrecision(5) : x);
fs.writeFileSync(FAIL, tekst);
fs.writeFileSync(new URL("rakendus/tapsus.json", import.meta.url), tekst);
process.exit(viga);
