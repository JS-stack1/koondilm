// Leht „Prognoos ja tegelik“: viimased 3 päeva (3 päeva varem tehtud prognoos ja mõõdetud ilm) ning järgmised 3 päeva. Ainult Estepona, sest mõõtmised on vaja lähedasest jaamast.
"use strict";
const TEG = { jaam: "6058I", lat: 36.417, lon: -5.155, korgus: 19, tapsus: { lat: 36.46, lon: -5.05 }, tunde: 72, tz: "Europe/Madrid" };
const TEG_S = { T: "temperature_2m", D: "dew_point_2m", R: "pressure_msl", P: "precipitation", W: "wind_speed_10m", G: "wind_gusts_10m" };
let teg = null, tegTeel = null, tegLaius = 0;
const tegKp = new Intl.DateTimeFormat("sv", { timeZone: TEG.tz, dateStyle: "short" }), tegTund = new Intl.DateTimeFormat("en-GB", { timeZone: TEG.tz, hour: "2-digit", hourCycle: "h23" });
const kastepunkt = (t, rh) => { const g = Math.log(rh / 100) + 17.625 * t / (243.04 + t); return 243.04 * g / (17.625 - g); }; // Magnuse valem
const merepinnal = (p, t, h) => p * Math.exp(h / (29.27 * (t + 273.15))); // jaama kõrgusel mõõdetud rõhk merepinnale
function tegPrognoos(h, liide, ette, stat) { // kõigi allikate prognoos tunni kaupa; temperatuur samade kaalude ja kohaliku parandusega nagu avalehel
  const a = n => MUDELID.map(m => h[`${TEG_S[n]}${liide}_${m[0]}`] || []), A = { T: a("T"), D: a("D"), R: a("R"), P: a("P"), W: a("W"), G: a("G") }, uks = MUDELID.map(() => 1), tul = new Map(), paevad = {};
  h.time.forEach((s, i) => {
    const t = s * 1000, n = ette ?? Math.max(1, Math.ceil((t - Date.now()) / 864e5)), v = k => A[k].map(x => x[i] ?? null);
    const o = { n, T: koonda(v("T"), kaalud(stat, "T", n)), D: koonda(v("D"), uks), R: koonda(v("R"), uks), P: koonda(v("P"), kaalud(stat, "P", n)), W: koonda(v("W"), kaalud(stat, "W", n)), G: koonda(v("G"), kaalud(stat, stat?.S.G ? "G" : "W", n)) }; tul.set(t, o); if (o.T != null) (paevad[tegKp.format(t)] ||= []).push(o);
  });
  if (stat?.nihe) for (const l of Object.values(paevad)) { if (l.length < 20) continue; const x = l.map(o => o.T), lo = Math.min(...x), hi = Math.max(...x); l.forEach((o, i) => { const n = stat.nihe[Math.min(7, o.n)], f = hi > lo ? (x[i] - lo) / (hi - lo) : .5; if (n) o.T += n.min * (1 - f) + n.max * f; }); }
  return tul;
}
async function laeTegelik() {
  const url = (host, ots, liide) => `https://${host}.open-meteo.com/v1/forecast?latitude=${TEG.lat}&longitude=${TEG.lon}&hourly=${Object.values(TEG_S).map(x => x + liide)}&models=${MUDELID.map(m => m[0])}&${ots}&timezone=Europe%2FMadrid&wind_speed_unit=ms&timeformat=unixtime`;
  const json = async (u, ms) => (await lae(u, ms)).json();
  const [vana, uus, stat, m] = await Promise.all([json(url("previous-runs-api", "past_days=4&forecast_days=1", "_previous_day3")), json(url("api", "past_days=0&forecast_days=5", "")), valmisTapsus(TEG.tapsus),
    json(`${KOGUJA}/tegelik`, 12000).catch(e => { console.warn("mõõtmised", e); return null; })]);
  const mooda = new Map(), pane = (aeg, x) => { const t = Date.parse(aeg + ":00:00Z"); mooda.set(t, { ...mooda.get(t), ...x }); };
  for (const r of window.AEMET?.jaamad.find(j => j.id === TEG.jaam)?.tunnid || []) pane(r[0], { T: r[1], P: r[2], W: r[3], G: r[4] });
  for (const [aeg, T, P, rh, rohk, W, G] of m?.read || []) pane(aeg, { T, P, W, G, D: T != null && rh > 0 ? kastepunkt(T, rh) : null, R: rohk != null ? merepinnal(rohk, T ?? 15, TEG.korgus) : null });
  const nyyd = Math.floor(Date.now() / TUND) * TUND, tunde = Array.from({ length: 2 * TEG.tunde + 1 }, (_, i) => nyyd + (i - TEG.tunde) * TUND), v = tegPrognoos(vana.hourly, "_previous_day3", 3, stat), u = tegPrognoos(uus.hourly, "", null, stat);
  return { aeg: Date.now(), nyyd, tunde, viga: !m, vana: tunde.map(t => t <= nyyd ? v.get(t) : null), uus: tunde.map(t => t >= nyyd ? u.get(t) : null), mooda: tunde.map(t => t <= nyyd ? mooda.get(t) : null) };
}
async function tegelikleht() {
  if (!$("teggraaf")) $("tegelik").innerHTML = `<p id="tegnait" role="status">Laen andmeid…</p><div id="teggraaf"></div><div id="teglegend" class="legend" hidden></div><div id="tegkokku"></div><div id="tegselgitus" class="selgitus"></div>`;
  if (teg) naitaTegelik(); if (tegTeel || (teg && Date.now() - teg.aeg < 10 * 60e3)) return;
  tegTeel = laeTegelik().then(x => { teg = x; naitaTegelik(); }).catch(e => { console.error("prognoos ja tegelik", e); $(teg ? "tegkokku" : "tegnait").innerHTML = `${teg ? "Uusi andmeid ei saanud laadida. Näitan varasemaid." : "Andmeid ei saanud laadida. Proovi mõne minuti pärast uuesti."}`; }).finally(() => { tegTeel = null; });
}
const tegAeg = t => `${lkp(tegKp.format(t))} kell ${+tegTund.format(t)}`;
function naitaTegelik() {
  const { tunde, vana, uus, mooda, nyyd } = teg, paarid = k => tunde.map((t, i) => [vana[i]?.[k], mooda[i]?.[k], t]).filter(x => x[0] != null && x[1] != null), viga = k => { const l = paarid(k); return l.length < 6 ? null : l.reduce((s, x) => s + Math.abs(x[0] - x[1]), 0) / l.length; };
  const sadu = paarid("P"), puhang = paarid("G"), sum = j => sadu.reduce((s, x) => s + x[j], 0), algab = k => tunde.find((t, i) => mooda[i]?.[k] != null), e = [["T", "temperatuur", "°"], ["D", "kastepunkt", "°"], ["W", "tuul", " m/s"], ["G", "puhang", " m/s"], ["R", "õhurõhk", " hPa"]].map(([k, n, y]) => [n, viga(k), y]).filter(x => x[1] != null);
  const hilja = Math.max(algab("D") ?? nyyd + 1, algab("R") ?? nyyd + 1); // kogumine algas 2.1.2027, seni on vasak pool osalt tühi
  $("tegkokku").innerHTML = `<p><b>Viimase 3 päeva keskmine viga:</b> ${e.length ? e.map(([n, x, y]) => `${n} ${nr(x, 1)}${y}`).join(", ") : "mõõtmisi on veel liiga vähe"}.${sadu.length ? ` Vihma oodati ${nr(sum(0), 1)} mm, sadas ${nr(sum(1), 1)} mm.` : ""}${puhang.length ? ` Tugevaim puhang: oodati ${nr(Math.max(...puhang.map(x => x[0])))} m/s, mõõdeti ${nr(Math.max(...puhang.map(x => x[1])))} m/s.` : ""}</p>${teg.viga ? `<p class="hviga">Värskeid mõõtmisi ei saanud praegu laadida.</p>` : hilja > tunde[0] + 6 * TUND ? `<p class="selgitus">Kastepunkti ja õhurõhu mõõtmised ${hilja > nyyd ? "alles hakkavad kogunema" : `algavad ${tegAeg(hilja)}, varasemad puuduvad`}.</p>` : ""}`;
  $("teglegend").hidden = false;
  $("teglegend").innerHTML = `<span><svg width="28" height="8" aria-hidden="true"><path d="M0 4H28" stroke="currentColor" stroke-width="3"/></svg>mõõdetud</span><span><svg width="28" height="8" aria-hidden="true"><path d="M0 4H28" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3"/></svg>prognoos</span>` + [["T", "temperatuur"], ["D", "kastepunkt"], ["W", "tuul"], ["G", "puhang"], ["R", "õhurõhk"], ["P", "vihm, kahvatu on prognoos"]].map(([k, n]) => `<span><b class="teg${k}"></b>${n}</span>`).join("");
  $("tegselgitus").innerHTML = `<h3>Mis on mis</h3><p>Puuduta graafikut või liigu hiirega sellel: valitud tunni arvud on graafiku kohal.</p><ul>
  <li><b>Joonest „Praegu“ vasakul</b> on viimased 3 päeva. Pidev joon on Estepona jaamas mõõdetud ilm. Katkendjoon on Koondilma enda prognoos (mitte jaama oma), mis põhineb iga tunni kohta 3 päeva varem tehtud arvutustel. Mida lähemal need on, seda täpsem prognoos oli.</li>
  <li><b>Paremal</b> on järgmise 3 päeva prognoos. See võib eksida umbes sama palju kui vasakul, tavaliselt lähematel tundidel vähem.</li>
  <li><b>Kastepunkt</b> on temperatuur, milleni jahtudes hakkab õhust vesi välja tulema. See näitab, kui palju niiskust õhus tegelikult on.</li>
  <li><b>Tuul</b> on tunni keskmine ja <b>puhang</b> tunni tugevaim hetk, meetrites sekundis. Jaam mõõdab neid ühes kohas: lahtisel rannal või mäe otsas võib tuul olla tugevam.</li>
  <li><b>Õhurõhk</b> on arvutatud merepinna kõrgusele, nagu ilmakaartidel.</li>
  <li><b>Vihm</b> on millimeetrites tunni kohta. Kahvatu tulp on prognoos, erksam on mõõdetud.</li></ul>
  <h3>Mida muutused tähendavad</h3><ul>
  <li><b>Rõhk langeb:</b> tavaliselt läheneb pilvisem, sajusem ja tuulisem ilm. Langus üle 3,5 hPa kolme tunniga on kiire, üle 6 hPa väga kiire.</li>
  <li><b>Puhang on tuulest palju tugevam:</b> tuul on hooti ja ettearvamatum.</li>
  <li><b>Rõhk tõuseb:</b> ilm tavaliselt rahuneb ja selgineb, kuigi tuul võib esialgu veel tugev olla.</li>
  <li><b>Kastepunkt tõuseb:</b> kohale jõuab niiskem õhk. Kui see langeb, muutub õhk kuivemaks.</li>
  <li><b>Temperatuur ja kastepunkt on lähestikku</b> (vahe alla umbes 3°): õhk on niiske, võimalik on udu või kaste. Suur vahe tähendab kuiva õhku.</li>
  <li><b>Rõhk langeb kiiresti ja kastepunkt tõuseb korraga:</b> vihma võimalus kasvab. Üks märk eraldi ütleb vähem.</li></ul>
  <p>Need on üldised seaduspärasused, mitte kindlad reeglid. Väike rõhu kõikumine kaks korda ööpäevas on tavaline.</p>
  <p>Mõõtmised: © AEMET, Estepona jaam. Kastepunkt on arvutatud temperatuurist ja niiskusest. Prognoos: Open-Meteo.com, kuue ilmamudeli keskmine, temperatuuril on sama kohalik parandus nagu avalehel. Tuulel kohalikku parandust ei ole. Kellaajad on Hispaania aja järgi.</p>`;
  joonistaTegelik();
}
function joonistaTegelik() {
  const kast = $("teggraaf"), W = tegLaius = Math.round(kast.clientWidth); if (!teg || W < 200) return;
  const { tunde, vana, uus, mooda } = teg, N = tunde.length - 1, n0 = TEG.tunde, L = 40, R = W - 6, x = i => L + i / N * (R - L), koik = k => [...vana, ...uus, ...mooda].map(o => o?.[k]).filter(v => v != null);
  const ala = (k, samm, vahim) => { const l = koik(k); let a = Math.floor(Math.min(...l) / samm) * samm, b = Math.ceil(Math.max(...l) / samm) * samm; while (b - a < vahim) { b += samm; if (b - a < vahim) a -= samm; } return [a, b]; };
  const [t0, t1] = (() => { const a = ala("T", 5, 10), b = ala("D", 5, 10); return [Math.min(a[0], b[0]), Math.max(a[1], b[1])]; })(), [r0, r1] = ala("R", 5, 20), w1 = Math.max(10, Math.ceil(Math.max(0, ...koik("W"), ...koik("G")) / 5) * 5), p1 = Math.max(2, Math.ceil(Math.max(0, ...koik("P"))));
  const y = (a, b, yla, alla) => v => alla - (v - a) / (b - a) * (alla - yla), kitsas = W < 520, v1 = kitsas ? Math.max(5, Math.ceil(Math.max(0, ...koik("W")) / 5) * 5) : w1, leht = $("L-tegelik");
  // Telefonis on tuul ja puhang eraldi ribadel ning graafik nii kõrge, et valitud tunni arvud, graafik ja joonte seletus mahuvad korraga ekraanile.
  const vaba = leht.clientHeight - (kast.getBoundingClientRect().top - leht.getBoundingClientRect().top + leht.scrollTop) - $("teglegend").offsetHeight - 32, H = kitsas ? Math.max(450, Math.min(716, vaba)) : 592, pohi = H - 24;
  const ribad = []; if (kitsas) { let yla = 38; for (const osa of [.33, .175, .195, .195, .105]) { const k = (pohi - 38 - 4 * 28) * osa; ribad.push([yla, yla + k]); yla += k + 28; } } else ribad.push([46, 216], [250, 350], [250, 350], [384, 484], [518, 568]);
  const [yT, yW, yG, yR, yP] = [[t0, t1], [0, v1], [0, w1], [r0, r1], [0, p1]].map((a, i) => y(...a, ...ribad[i])), tSamm = (t1 - t0) / 5 * 15 > ribad[0][1] - ribad[0][0] ? 10 : 5, rSamm = r1 - r0 > 20 ? 10 : 5;
  const tekst = (X, Y, s, ank = "start", kl = "") => `<text x="${X.toFixed(1)}" y="${Y}" text-anchor="${ank}" class="${kl}">${s}</text>`;
  const joon = (l, k, f, kl) => { let d = "", sees = false; l.forEach((o, i) => { const v = o?.[k]; if (v == null) { sees = false; return; } d += `${sees ? "L" : "M"}${x(i).toFixed(1)} ${f(v).toFixed(1)}`; sees = true; }); return `<path d="${d}" class="j${k} ${kl}"/>`; };
  let h = ""; const algused = [0, ...tunde.map((t, i) => i && +tegTund.format(t) === 0 ? i : 0).filter(Boolean), N];
  for (let j = 0; j < algused.length - 1; j++) { const a = x(algused[j]), b = x(algused[j + 1]), kp = tegKp.format(tunde[algused[j]] + 60e3); if (Math.floor(Date.parse(kp) / 864e5) % 2) h += `<rect x="${a}" y="30" width="${b - a}" height="${pohi - 30}" class="paev"/>`; if (b - a > 34) h += tekst((a + b) / 2, pohi + 17, lkp(kp), "middle"); }
  const vork = (f, a, b, samm) => { for (let v = a; v <= b; v += samm) h += `<path d="M${L} ${f(v)}H${R}" class="vork"/>${tekst(L - 5, f(v) + 4, nr(v), "end")}`; };
  vork(yT, Math.ceil(t0 / tSamm) * tSamm, t1, tSamm); vork(yW, 0, v1, v1 > 15 ? 10 : 5); if (kitsas) vork(yG, 0, w1, w1 > 15 ? 10 : 5); vork(yR, r0, r1, rSamm); vork(yP, 0, p1, p1 > 4 ? Math.ceil(p1 / 2) : p1);
  h += ["°C", kitsas ? "Tuul, m/s" : "m/s", kitsas ? "Puhang, m/s" : "", "hPa", "mm"].map((n, i) => n && tekst(2, (ribad[i][0] - (kitsas ? 11 : 14)).toFixed(1), n)).join("");
  const samm = (R - L) / N, tulp = (l, kl, osa) => l.forEach((o, i) => { if (o?.P >= .05 && i) h += `<rect x="${(x(i) - samm * (.5 + osa / 2)).toFixed(1)}" y="${yP(o.P).toFixed(1)}" width="${(samm * osa).toFixed(1)}" height="${(yP(0) - yP(o.P)).toFixed(1)}" class="${kl}"/>`; }); // tulp katab tundi, mis lõpeb kellaajal i
  tulp(vana, "sp", .96); tulp(uus.map((o, i) => i > n0 ? o : null), "sp", .96); tulp(mooda, "sm", .5);
  for (const [k, f] of [["T", yT], ["D", yT], ["W", yW], ["G", yG], ["R", yR]]) h += joon(vana, k, f, "pr") + joon(uus, k, f, "pr") + joon(mooda, k, f, "mo");
  h += `<path d="M${x(n0)} 26V${pohi}" class="nyydjoon"/>${tekst(x(n0), 18, "Praegu", "middle", "tugev")}${tekst((L + x(n0)) / 2 - 8, 18, W < 520 ? "3 päeva tagasi" : "Viimased 3 päeva", "middle")}${tekst((R + x(n0)) / 2 + 8, 18, W < 520 ? "3 päeva ette" : "Järgmised 3 päeva", "middle")}<path id="tegrist" class="rist"/>`;
  const aar = (l, k) => { const v = l.map(o => o?.[k]).filter(z => z != null); return v.length ? `${nr(Math.min(...v))} kuni ${nr(Math.max(...v))}` : "puudub"; };
  kast.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" tabindex="0" role="img" aria-label="Graafik Estepona kohta. Mõõdetud temperatuur ${aar(mooda, "T")} kraadi, järgmise 3 päeva prognoos ${aar(uus, "T")} kraadi. Puhangu prognoos ${aar(uus, "G")} meetrit sekundis, õhurõhu prognoos ${aar(uus, "R")} hektopaskalit. Nooleklahvidega saab tunde vaadata.">${h}</svg>`;
  let i = n0; const svg = kast.firstChild, vali = j => {
    i = Math.max(0, Math.min(N, j)); $("tegrist").setAttribute("d", `M${x(i)} 30V${pohi}`); const p = i > n0 ? uus[i] : vana[i], m = mooda[i], o = (n, k, d, yh) => p?.[k] == null && m?.[k] == null ? "" : `${n} ${p?.[k] == null ? "–" : nr(p[k], d) + yh}${m?.[k] == null ? "" : ` (mõõdeti ${nr(m[k], d)}${yh})`}`;
    $("tegnait").textContent = `${tegAeg(tunde[i])}. Prognoos: ` + [o("temperatuur", "T", 0, "°"), o("kastepunkt", "D", 0, "°"), o("tuul", "W", 0, " m/s"), o("puhang", "G", 0, " m/s"), o("õhurõhk", "R", 0, " hPa"), o("vihm", "P", 1, " mm")].filter(Boolean).join(", ") + ".";
  };
  vali(n0);
  const koht2 = e => { const b = svg.getBoundingClientRect(); vali(Math.round(((e.clientX - b.left) / b.width * W - L) / (R - L) * N)); };
  svg.addEventListener("pointermove", koht2); svg.addEventListener("pointerdown", koht2);
  svg.addEventListener("keydown", e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); vali(i + s); } });
}
addEventListener("resize", () => { if ($("L-tegelik").open && $("teggraaf") && Math.round($("teggraaf").clientWidth) !== tegLaius) joonistaTegelik(); });
