// Suumitav kaart: ühine osa vihma- ja äikesekaardile. Vaade on keskpunkt (0…1) ja murdarvuline suum, 0. tasemel on maailm 512 px.
"use strict";
const vMaailm = k => [(k.lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + k.lat * Math.PI / 360)) / Math.PI) / 2]; // Mercatori kaart
const SUUMINUPUD = `<div class="suum"><button data-suum="1" aria-label="Suumi lähemale">+</button><button data-suum="-1" aria-label="Suumi kaugemale">−</button><button data-suum="0" aria-label="Tagasi koha juurde">◎</button></div>`;
function looKaart({ leht, kast, louend, aken, zMax = 9, varv, maali, muutus = () => { } }) {
  const K = { z: 0, x: 0, y: 0, koht: "" }, sormed = new Map(); let joonis = 0, tapp = 0, liikus = 0;
  const umbermoot = () => 40075 * Math.cos(koht.lat * Math.PI / 180), laius = () => $(kast)?.clientWidth || 340, skaala = () => 512 * 2 ** K.z;
  const suru = () => { K.z = Math.max(3, Math.min(zMax, K.z)); K.x = Math.max(0, Math.min(1, K.x)); K.y = Math.max(.05, Math.min(.95, K.y)); };
  const punkt = e => { const r = $(kast).getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const muudetud = () => { suru(); K.joonista(); muutus(); };
  K.laius = laius;
  K.algus = () => { if (K.koht !== votm(koht)) { K.koht = votm(koht); K.z = 0; } if (!K.z) { [K.x, K.y] = vMaailm(koht); K.z = Math.log2(umbermoot() * laius() / 512 / 500); } K.joonista(); }; // alguses 500 km lai
  K.joonista = () => { if (!joonis) joonis = requestAnimationFrame(() => {
    joonis = 0; const e = $(louend), W = $(kast)?.clientWidth; if (!e || !W || !K.z) return; const d = Math.min(3, devicePixelRatio || 1), P = Math.round(W * d); if (e.width !== P) e.width = e.height = P;
    const g = e.getContext("2d"), S = skaala(), X = x => (x - K.x) * S + W / 2, Y = y => (y - K.y) * S + W / 2, [kx, ky] = vMaailm(koht), kmPx = S / umbermoot(); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = "#333"; g.fillRect(0, 0, W, W);
    maali({ g, W, S, X, Y, kx, ky, kmPx });
    const ring = [10, 25, 50, 100, 200, 400, 800].find(r => r * kmPx > W * .14) || 800; g.strokeStyle = "#fff"; g.lineWidth = 1; g.setLineDash([4, 4]); g.font = "600 12px system-ui,sans-serif"; g.textAlign = "center";
    for (const r of [ring, ring * 2]) { g.beginPath(); g.arc(X(kx), Y(ky), r * kmPx, 0, 7); g.stroke(); const y = Y(ky) - r * kmPx - 4; g.save(); g.setLineDash([]); g.lineWidth = 3; g.strokeStyle = "#000a"; g.strokeText(r + " km", X(kx), y); g.fillStyle = "#fff"; g.fillText(r + " km", X(kx), y); g.restore(); }
    g.setLineDash([]); g.beginPath(); g.arc(X(kx), Y(ky), 5, 0, 7); g.fillStyle = varv; g.fill(); g.lineWidth = 2; g.stroke();
  }); };
  K.suumi = (m, px, py) => { // m = mitu korda, punkt px, py jääb paigale
    const W = laius(), S = skaala(), x = K.x + (px - W / 2) / S, y = K.y + (py - W / 2) / S; K.z += Math.log2(m); suru(); const T = skaala(); K.x = x - (px - W / 2) / T; K.y = y - (py - W / 2) / T; muudetud();
  };
  const L = $(leht);
  L.addEventListener("pointerdown", e => { if (e.target.id !== louend || e.button) return; try { e.target.setPointerCapture(e.pointerId); } catch (q) { } sormed.set(e.pointerId, punkt(e)); liikus = sormed.size === 1 ? 0 : 99; });
  L.addEventListener("pointermove", e => {
    const v = sormed.get(e.pointerId); if (!v) return; const u = punkt(e), S = skaala(), teine = [...sormed].find(([i]) => i !== e.pointerId)?.[1];
    if (teine) { const a = Math.hypot(v[0] - teine[0], v[1] - teine[1]), b = Math.hypot(u[0] - teine[0], u[1] - teine[1]); K.x -= (u[0] - v[0]) / 2 / S; K.y -= (u[1] - v[1]) / 2 / S; if (a > 10 && b > 10) K.suumi(b / a, (u[0] + teine[0]) / 2, (u[1] + teine[1]) / 2); }
    else { K.x -= (u[0] - v[0]) / S; K.y -= (u[1] - v[1]) / S; liikus += Math.hypot(u[0] - v[0], u[1] - v[1]); muudetud(); }
    sormed.set(e.pointerId, u);
  });
  for (const n of ["pointerup", "pointercancel"]) L.addEventListener(n, e => { if (!sormed.delete(e.pointerId) || sormed.size || n === "pointercancel" || liikus > 8) return; if (Date.now() - tapp < 350) { K.suumi(2, ...punkt(e)); tapp = 0; } else tapp = Date.now(); }); // topeltpuudutus suumib
  L.addEventListener("wheel", e => { if (e.target.id !== louend) return; e.preventDefault(); K.suumi(2 ** (-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) / 240), ...punkt(e)); }, { passive: false });
  L.addEventListener("gesturestart", e => e.preventDefault());
  L.addEventListener("click", e => { const z = e.target.closest("[data-suum]")?.dataset.suum; if (!z) return; if (+z) K.suumi(+z > 0 ? 2 : .5, laius() / 2, laius() / 2); else { K.z = 0; K.algus(); muutus(); } });
  addEventListener("resize", () => { if ($(aken).open) { K.joonista(); muutus(); } });
  return K;
}
