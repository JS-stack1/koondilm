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
    sys.exit(1 if viga and vana else 0)