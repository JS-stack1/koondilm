# Koondilm

Ilmaleht, mis koondab kuue ilmakeskuse prognoosid ja kaalub neid varasema täpsuse järgi.

- `rakendus/` – leht. `koguja.py` – kogub iga 3 tunni järel AEMETi mõõtmisi kausta `andmed/`. `arvuta.mjs` – arvutab kord päevas failis `kohad.json` olevate kohtade allikate täpsuse.
- Prognoosid: Open-Meteo.com (CC BY 4.0). Mõõtmised: Meteostat (CC BY 4.0), Keskkonnaagentuur (ilmateenistus.ee), © AEMET, Junta de Andalucía (RIA).
- Koondprognoos on arvutatud muu hulgas Hispaania riikliku ilmaameti (AEMET) andmetest. AEMET ei ole selle lehega seotud.