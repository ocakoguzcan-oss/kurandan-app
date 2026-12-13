#!/usr/bin/env python3
"""HadeethEnc.com'dan (IslamHouse / Islamic Content Service Association) "Günün Hadisi" verisini üretir.

Seçim: "Faziletler ve Adaplar" kategorisi; derecesi sahih/hasen; uygulamanın 6 dilinin hepsinde çevirisi olan;
kartta okunabilecek kadar kısa hadisler. Metinler değiştirilmeden alınır; kaynak HadeethEnc.com.

Çıktı:
  content/hadis/<dil>.json   (tr, en, de, fr, ru, ar)  her dil için tam liste
  content/hadis/ornek.json   uygulamaya gömülen küçük kopya (ilk 14 gün, tüm diller)
Çalıştır: python3 scripts/hadis-cek.py
"""
import json, os, re, sys, time, concurrent.futures as cf
import urllib.request, urllib.parse

API = "https://hadeethenc.com/api/v1"
DILLER = ["tr", "en", "de", "fr", "ru"]
KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CIKIS = os.path.join(KOK, "content", "hadis")
KATEGORI = 5  # Faziletler ve Adaplar
HEDEF = 366
MAKS_UZUNLUK = 360
HASSAS = re.compile(r"savaş|cihad|cihâd|düşman|öldür|katl|kılıç|kâfir|kafir|küfr|münafık|zina|recm|kısas|had cezası|içki|şarap|kölе|köle|cariye|lanet", re.I)  # tr metin (giriş hariç) karakter sınırı


def al(yol, **p):
    url = f"{API}{yol}?{urllib.parse.urlencode(p)}"
    for d in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Kurandan.ai/1.0"}), timeout=40) as r:
                return json.load(r)
        except Exception as e:  # noqa
            time.sleep(2 * (d + 1))
    raise SystemExit(f"alınamadı: {url}")


def temiz(s):
    return re.sub(r"\s+\n", "\n", (s or "").replace("\r", "")).strip()


def main():
    idler = []
    sayfa = 1
    while True:
        j = al("/hadeeths/list/", language="tr", category_id=KATEGORI, page=sayfa, per_page=100)
        for h in j["data"]:
            # Türkçe, İngilizce ve Arapça şart; Almanca/Fransızca/Rusça yoksa uygulama İngilizcesini gösterir
            if all(d in h["translations"] for d in ("tr", "en", "ar")):
                idler.append((h["id"], h["translations"]))
        if sayfa >= int(j["meta"]["last_page"]):
            break
        sayfa += 1
    print("aday", len(idler))

    diller_of = dict(idler)

    def tr_getir(i):
        return al("/hadeeths/one/", language="tr", id=i)

    with cf.ThreadPoolExecutor(6) as ex:
        trler = list(ex.map(tr_getir, [i for i, _ in idler]))

    secilen = []
    for h in trler:
        derece = (h.get("grade_ar") or "")
        if not ("صحيح" in derece or "حسن" in derece):
            continue
        metin = temiz(h["hadeeth"])
        govde = metin.replace(temiz(h.get("hadeeth_intro") or ""), "").strip()
        if len(govde) > MAKS_UZUNLUK or len(govde) < 25:
            continue
        # Bağlamı olmadan tek başına okunduğunda yanlış anlaşılabilecek konular günlük karta alınmaz
        if HASSAS.search(h["title"] + " " + metin):
            continue
        secilen.append(h)
    # Kısa ve öz olanlar önce; aynı başlıktan birini al
    secilen.sort(key=lambda h: len(h["hadeeth"]))
    gorulen, liste = set(), []
    for h in secilen:
        if h["title"] in gorulen:
            continue
        gorulen.add(h["title"])
        liste.append(h)
    liste = liste[:HEDEF]
    # Günlere yay: uzunlukları karıştır (aynı hafta hep kısa ya da hep uzun olmasın)
    liste.sort(key=lambda h: int(h["id"]) * 2654435761 % 4294967296)
    print("seçilen", len(liste))

    def kayit(h):
        return {
            "baslik": temiz(h["title"]),
            "metin": temiz(h["hadeeth"]),
            "aciklama": temiz(h.get("explanation")),
            "faydalar": [temiz(x) for x in (h.get("hints") or []) if temiz(x)],
            "kaynak": temiz(h.get("attribution")),
            "derece": temiz(h.get("grade")),
        }

    veri = {d: [] for d in DILLER}
    veri["ar"] = []
    for h in liste:
        veri["tr"].append({"id": h["id"], **kayit(h)})
        veri["ar"].append({"id": h["id"], "baslik": "", "metin": temiz(h["hadeeth_ar"]), "aciklama": temiz(h.get("explanation_ar")),
                           "faydalar": [temiz(x) for x in (h.get("hints_ar") or []) if temiz(x)],
                           "kaynak": temiz(h.get("attribution_ar")), "derece": temiz(h.get("grade_ar"))})

    for d in ["en", "de", "fr", "ru"]:
        def getir(i, d=d):
            if d not in diller_of[i]:
                return None
            return al("/hadeeths/one/", language=d, id=i)
        with cf.ThreadPoolExecutor(6) as ex:
            hs = list(ex.map(getir, [h["id"] for h in liste]))
        # Çevirisi olmayan hadis o dilin listesine girmez; o dilde günün hadisi çevrili olanlar arasından seçilir
        veri[d] = [{"id": h["id"], **kayit(h)} for h in hs if h]
        print(d, len(veri[d]))

    os.makedirs(CIKIS, exist_ok=True)
    ust = {"surum": int(time.strftime("%Y%m%d")), "kaynak": "HadeethEnc.com", "kaynakUrl": "https://hadeethenc.com"}
    for d, l in veri.items():
        with open(os.path.join(CIKIS, f"{d}.json"), "w", encoding="utf-8") as f:
            json.dump({**ust, "dil": d, "hadisler": l}, f, ensure_ascii=False, separators=(",", ":"))
    # Uygulamaya gömülen küçük kopya: ilk 14 kayıt, Arapça metin + her dilde başlık/metin/kaynak
    ornek = {}
    for d in DILLER:
        ornek[d] = [{x: h[x] for x in ("id", "baslik", "metin", "kaynak", "derece")} for h in veri[d][:14]]
    arm = {h["id"]: h["metin"] for h in veri["ar"]}
    ornek["ar"] = [{"id": h["id"], "baslik": "", "metin": arm[h["id"]], "kaynak": h["kaynak"], "derece": h["derece"]} for h in veri["ar"][:14]]
    ornek = {"ar_metin": {i: arm[i] for d in DILLER for i in [h["id"] for h in ornek[d]]}, **{d: ornek[d] for d in DILLER + ["ar"]}}
    with open(os.path.join(CIKIS, "ornek.json"), "w", encoding="utf-8") as f:
        json.dump({**ust, "hadisler": ornek}, f, ensure_ascii=False, separators=(",", ":"))
    for d in veri:
        print(d, os.path.getsize(os.path.join(CIKIS, f"{d}.json")) // 1024, "KB")


if __name__ == "__main__":
    main()
