# Salvestab AEMETi mudeli (HARMONIE-AROME) välguprognoosi, et seda hiljem päris välguga (EUMETSAT MTG LI) võrrelda.
# Vanu prognoose AEMET ei paku, seega tuleb iga jooks kohe salvestada. Lehel neid andmeid ei kasutata. © AEMET, CC BY 4.0.
# Pildis on ainult värvid: salvestatakse värviklassi number (0 = alla 0,001 välku/km², 1 = 0,001–0,02, 2 = 0,02–0,04 … b = üle 0,2, - = puudub).
import ast, csv, io, pathlib, re, sys, tarfile, urllib.request

URL = "https://www.aemet.es/es/api-eltiempo/modelos/download/harmonie/PB"
ANDMED = pathlib.Path(__file__).resolve().parent / "andmed"
FAIL, SEIS = ANDMED / "valk_aemet.csv", ANDMED / "valk_seis.txt"
KOHAD = {  # lennujaamad üle Hispaania, et äikesepäevi koguneks kiiremini
    "Estepona": (36.46, -5.05), "Gibraltar": (36.15, -5.35), "Malaga": (36.67, -4.49), "Jerez": (36.74, -6.06), "Sevilla": (37.42, -5.89),
    "Granada": (37.19, -3.78), "Almeria": (36.84, -2.37), "Murcia": (37.80, -1.13), "Alicante": (38.28, -0.56), "Valencia": (39.49, -0.48),
    "Barcelona": (41.30, 2.08), "Girona": (41.90, 2.76), "Palma": (39.55, 2.74), "Menorca": (39.86, 4.22), "Ibiza": (38.87, 1.37),
    "Zaragoza": (41.67, -1.04), "Madrid": (40.47, -3.56), "Valladolid": (41.71, -4.85), "Bilbao": (43.30, -2.91), "Santiago": (42.90, -8.42)}


def klass(im, tabel, x, y):
    p = im.getpixel((x, y))
    if p[3] < 128:
        return "0"
    i = min(range(len(tabel)), key=lambda i: sum((int(a) - b) ** 2 for a, b in zip(tabel[i]["RGBA"], p[:3])))
    return "0123456789abcdef"[i + 1]


def loe_pakk(f):
    from PIL import Image
    tunnid = {1: {}, 3: {}}
    with tarfile.open(fileobj=f, mode="r|gz") as t:
        for m in t:
            k = re.search(r"down_(\d{4}-\d\d-\d\dT\d\d):00:00\+00:00_207(_3HH)?\.tif$", m.name)
            if not k or m.size > 5_000_000:
                continue
            im = Image.open(io.BytesIO(t.extractfile(m).read()))
            x0, y0, samm = im.tag_v2[33922][3], im.tag_v2[33922][4], im.tag_v2[33550][0]
            tabel = ast.literal_eval(re.search(r'"ESCALA">(\{.*?\})</Item>', im.tag_v2[42112], re.S)[1])["Lista RGBA"]
            tabel.sort(key=lambda r: r["Valores"][0])
            tunnid[3 if k[2] else 1][k[1]] = {n: klass(im, tabel, int((lon - x0) / samm), int((y0 - lat) / samm)) for n, (lat, lon) in KOHAD.items()}
    return tunnid


def main():
    paring = lambda viis: urllib.request.Request(URL, method=viis, headers={"User-Agent": "koondilm"})
    with urllib.request.urlopen(paring("HEAD"), timeout=40) as r:
        tunnus = re.search(r"descargas_(\d+)", r.headers.get("Content-Disposition") or "")[1]
    if SEIS.exists() and SEIS.read_text().split()[0] == tunnus:
        return print("välguprognoos: uut jooksu ei ole")
    if "--kontroll" in sys.argv:
        return print("välguprognoos: uus jooks")
    with urllib.request.urlopen(paring("GET"), timeout=90) as r:
        keha = r.read(150_000_000)
    salvesta(loe_pakk(io.BytesIO(keha)), tunnus)


def salvesta(t, tunnus):
    import datetime as dt
    if len(t[1]) < 40:
        raise SystemExit(f"välguprognoos: pakis ainult {len(t[1])} tundi, proovin järgmisel korral uuesti")
    algus = min(t[1])
    a = dt.datetime.strptime(algus, "%Y-%m-%dT%H")
    ajad = lambda samm, n: [(a + dt.timedelta(hours=samm - 1 + samm * i)).strftime("%Y-%m-%dT%H") for i in range(n)]
    read = {}
    if FAIL.exists():
        with FAIL.open(encoding="utf-8", newline="") as f:
            read = {(r[0], r[1]): r for r in list(csv.reader(f))[1:]}
    for n in KOHAD:
        read[algus, n] = [algus, n, "".join(t[1].get(h, {}).get(n, "-") for h in ajad(1, 48)), "".join(t[3].get(h, {}).get(n, "-") for h in ajad(3, 16))]
    with FAIL.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["esimene_tund_utc", "koht", "tunnid_1h", "tunnid_3h"])
        w.writerows(read[k] for k in sorted(read))
    SEIS.write_text(f"{tunnus} {algus}\n")
    print(f"välguprognoos: jooks {algus}, {len(t[1])} + {len(t[3])} pilti, välku lubatud {sum(any(c not in '0-' for c in read[algus, n][2] + read[algus, n][3]) for n in KOHAD)} kohas, kokku {len(read)} rida")


if __name__ == "__main__":
    main()
