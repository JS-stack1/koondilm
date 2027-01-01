"""Kogub AEMETi mõõtmisi ja teeb faili rakendus/aemet.js. Võti tuleb keskkonnamuutujast AEMET_KEY ja seda ei kirjutata kuhugi."""
import csv, datetime as dt, json, math, os, pathlib, re, sys, time, urllib.parse, urllib.request

LAT, LON, KM, PAEVAD_KM, HOIA = 36.46, -5.05, 100, 45, 75
JUUR = pathlib.Path(__file__).resolve().parent
ANDMED = JUUR / "andmed"
nyyd = dt.datetime.now(dt.timezone.utc)


def lae(url, voti=None):
    r = urllib.request.Request(url, headers={"api_key": voti} if voti else {})
    with urllib.request.urlopen(r, timeout=45) as v:
        return v.read()


def aemet(tee, voti):
    for i in range(1, 4):
        try:
            v = json.loads(lae("https://opendata.aemet.es/opendata/api/" + tee, voti).decode("iso-8859-15"))
            if v.get("estado") != 200:
                raise RuntimeError(f"vastus {v.get('estado')} {v.get('descripcion')}")
            if not (urllib.parse.urlparse(v["datos"]).hostname or "").endswith(".aemet.es"):
                raise RuntimeError("ootamatu andmete aadress")
            return json.loads(lae(v["datos"]).decode("iso-8859-15"))  # siia võtit ei saadeta
        except Exception:
            if i == 3:
                raise
            time.sleep(10 * i)


def kaugus(o):
    return 111.2 * math.hypot(o["lat"] - LAT, (o["lon"] - LON) * math.cos(math.radians(LAT)))


def arv(x):
    return "" if x is None else f"{float(x):.10g}"


def paeva_arv(x):  # "Ip" = alla 0,1 mm
    x = x or ""
    return "0.05" if x == "Ip" else x.replace(",", ".") if re.fullmatch(r"-?\d+(,\d+)?", x) else ""


def loe(nimi):
    f = ANDMED / nimi
    if not f.exists():
        return []
    with f.open(encoding="utf-8", newline="") as h:
        return list(csv.reader(h))[1:]


def salvesta(nimi, pea, uued, alates=None):  # esimesed kaks veergu on võti; uuem väärtus asendab vana
    k = {(r[0], r[1]): r for r in loe(nimi)}
    enne = len(k)
    k.update({(r[0], r[1]): r for r in uued})
    print(f"{nimi}: {len(k) - enne} uut, kokku {len(k)}")
    read = sorted(r for r in k.values() if not alates or r[1] >= alates)
    with (ANDMED / nimi).open("w", encoding="utf-8", newline="") as h:
        w = csv.writer(h, lineterminator="\n")
        w.writerow(pea)
        w.writerows(read)


def kogu(voti):
    koik = [o for o in aemet("observacion/convencional/todas", voti) if kaugus(o) <= KM]
    if not koik:
        raise RuntimeError("ühtegi jaama ei tulnud")
    alates = (nyyd - dt.timedelta(days=HOIA)).strftime("%Y-%m-%d")
    salvesta("aemet_tunnid.csv", ["jaam", "aeg_utc", "temp", "sademed", "tuul", "puhang", "suund"],
             [[o["idema"], o["fint"][:13]] + [arv(o.get(n)) for n in ("ta", "prec", "vv", "vmax", "dv")] for o in koik], alates)
    salvesta("aemet_jaamad.csv", ["jaam", "tyyp", "lat", "lon", "korgus", "nimi"],
             [[o["idema"], "AEMET", arv(o["lat"]), arv(o["lon"]), arv(o.get("alt")), re.sub(r"[\s,]+", " ", o["ubi"])] for o in koik])
    jaamad = ",".join(sorted({o["idema"] for o in koik if kaugus(o) <= PAEVAD_KM}))
    p = aemet(f"valores/climatologicos/diarios/datos/fechaini/{alates}T00:00:00UTC/fechafin/{nyyd:%Y-%m-%d}T23:59:59UTC/estacion/{jaamad}", voti)
    salvesta("aemet_paevad.csv", ["jaam", "kuupaev", "tmin", "tmax", "sademed", "tuul", "puhang"],
             [[o["indicativo"], o["fecha"]] + [paeva_arv(o.get(n)) for n in ("tmin", "tmax", "prec", "velmedia", "racha")] for o in p], alates)


def sajutoen():  # Cloudflare'i salvestatud sajutõenäosused, et neid mõõtmistega võrrelda (parandus.mjs)
    r = urllib.request.Request("https://koondilm-koguja.meteo24.workers.dev/sajutoen", headers={"User-Agent": "koondilm"})
    with urllib.request.urlopen(r, timeout=60) as v:
        read = json.loads(v.read())["read"]
    salvesta("sajutoen.csv", ["jaam", "paev", "algus_utc", "protsendid"], read, (nyyd - dt.timedelta(days=HOIA)).strftime("%Y-%m-%d"))


# Samad kohad ja mudelid nagu Workeris (worker.js, SAJU_KOHAD)
SAJU_KOHAD = [["6058I", 36.417, -5.155], ["6076X", 36.484, -4.953], ["6069X", 36.544, -5.025], ["6057X", 36.378, -5.26], ["6083X", 36.483, -4.74], ["6050X", 36.519, -5.319], ["6056X", 36.273, -5.284], ["6042I", 36.436, -5.395], ["6045X", 36.633, -5.203], ["6040X", 36.544, -5.386], ["6143X", 36.658, -4.761], ["6032X", 36.75, -5.169], ["5911X", 36.76, -5.375], ["AJHARK01", 59.398, 24.603], ["AJTART01", 58.264, 26.461], ["AJPARN01", 58.385, 24.485]]
SAJU_MUDELID = "ecmwf_ifs,icon_seamless,meteofrance_seamless,gfs_seamless,ukmo_seamless,gem_seamless"


def sajutoen_varu():  # kui Cloudflare ei ole tänaseid tõenäosusi salvestanud, küsitakse need siit otse; hiljem neid enam kuskilt ei saa
    tana = nyyd.strftime("%Y-%m-%d")
    if nyyd.hour < 2 or any(r[1] == tana for r in loe("sajutoen.csv")):
        return
    u = ("https://api.open-meteo.com/v1/forecast?latitude=" + ",".join(str(k[1]) for k in SAJU_KOHAD) + "&longitude=" + ",".join(str(k[2]) for k in SAJU_KOHAD)
         + f"&hourly=precipitation_probability&models={SAJU_MUDELID}&forecast_days=8&timezone=UTC")
    algus, read = (nyyd + dt.timedelta(hours=1)).strftime("%Y-%m-%dT%H"), []
    for k, x in zip(SAJU_KOHAD, json.loads(lae(u))):
        h = x["hourly"]
        i0, v, tn = h["time"].index(algus + ":00"), [a for n, a in h.items() if n != "time"], []
        for i in range(i0, i0 + 168):
            p = [a[i] for a in v if i < len(a) and a[i] is not None]
            tn.append(str(math.floor(sum(p) / len(p) + .5)) if p else "-")
        if any(y != "-" for y in tn):
            read.append([k[0], tana, algus, " ".join(tn)])
    print("sajutõenäosus: Cloudflare jättis vahele, küsisin otse")
    salvesta("sajutoen.csv", ["jaam", "paev", "algus_utc", "protsendid"], read)


def pilvest():  # Cloudflare'i koguja (iga 30 minuti järel) täidab lüngad, kui GitHub jätab käivitusi vahele
    r = urllib.request.Request("https://koondilm-koguja.meteo24.workers.dev/tunnid", headers={"User-Agent": "koondilm"})
    with urllib.request.urlopen(r, timeout=60) as v:
        read = json.loads(v.read())["read"]
    print(f"Cloudflare: {len(read)} rida")
    salvesta("aemet_tunnid.csv", ["jaam", "aeg_utc", "temp", "sademed", "tuul", "puhang", "suund"], [[x[0], x[1]] + [arv(y) for y in x[2:]] for x in read])


def tee_fail():
    x = lambda v: float(v) if v else None
    alates = (nyyd - dt.timedelta(days=60)).strftime("%Y-%m-%dT%H")
    info = {r[0]: r for r in loe("aemet_jaamad.csv")}
    paevad, tunnid = {}, {}
    for r in loe("aemet_paevad.csv"):
        paevad.setdefault(r[0], []).append([r[1]] + [x(v) for v in r[2:]])
    for r in loe("aemet_tunnid.csv"):
        if r[1] >= alates:
            tunnid.setdefault(r[0], []).append([r[1]] + [x(v) for v in r[2:]])
    viimane = max((t[-1][0] for t in tunnid.values()), default=None)
    j = [{"id": i, "nimi": info[i][5], "lat": x(info[i][2]), "lon": x(info[i][3]), "korgus": x(info[i][4]), "paevad": p, "tunnid": tunnid.get(i, [])}
         for i, p in sorted(paevad.items()) if i in info]
    s = "window.AEMET=" + json.dumps({"aeg": int(nyyd.timestamp() * 1000), "viimane": viimane, "jaamad": j}, ensure_ascii=False, separators=(",", ":")) + ";"
    (JUUR / "rakendus" / "aemet.js").write_text(s, encoding="utf-8")
    print(f"aemet.js: {len(j)} jaama, viimane mõõtmine {viimane}")
    return viimane


if __name__ == "__main__":
    ANDMED.mkdir(exist_ok=True)
    viga = 0
    try:
        pilvest()
    except Exception as e:
        print(f"HOIATUS Cloudflare: {type(e).__name__}: {e}")
    try:
        sajutoen()
    except Exception as e:
        print(f"HOIATUS sajutõenäosus: {type(e).__name__}: {e}")
    try:
        sajutoen_varu()
    except Exception as e:
        print(f"HOIATUS sajutõenäosuse varu: {type(e).__name__}: {e}")
    try:
        voti = os.environ.get("AEMET_KEY", "").strip()
        if not voti:
            raise RuntimeError("AEMET_KEY puudub")
        kogu(voti)
    except Exception as e:  # leht avaldatakse ka siis, kui AEMET ei vasta
        print(f"VIGA: {type(e).__name__}: {e}")
        viga = 1
    viimane = tee_fail()
    # üksik tõrge ei ole viga: mõõtmised tulevad Cloudflare'i kogujast, mis kasutab vajadusel AEMETi veebilehte
    vana = not viimane or viimane < (nyyd - dt.timedelta(hours=24)).strftime("%Y-%m-%dT%H")
    viimane_saju = max((r[1] for r in loe("sajutoen.csv")), default="")
    saju_vana = viimane_saju < (nyyd - dt.timedelta(days=2)).strftime("%Y-%m-%d")
    try:
        par = (nyyd.timestamp() - json.loads((ANDMED / "parandus.json").read_text(encoding="utf-8"))["aeg"] / 1000) / 3600
    except Exception:
        par = 999
    print(f"kontroll: mõõtmised {'VANAD' if vana else 'korras'} ({viimane}), sajutõenäosused {'VANAD' if saju_vana else 'korras'} ({viimane_saju}), parandus {'VANA' if par > 48 else 'korras'} ({par:.0f} h)")
    sys.exit(1 if vana or saju_vana or par > 48 else 0)