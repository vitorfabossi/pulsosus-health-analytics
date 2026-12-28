# Gera os JSONs agregados do painel PulsoSUS a partir dos CSVs exportados do Oracle.
# Só entra no pacote o que o painel realmente consulta: municípios com internação,
# hospitais da base e população já somada por região de saúde.
import csv, json, os
from collections import defaultdict

from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "privado"
OUT = ROOT / "privado" / "saida"
os.makedirs(OUT, exist_ok=True)

munis = {}
with open(BASE / "tb_municipio.csv", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        munis[r["cod_ibge"]] = {"nome": r["nome_municipio"], "uf": r["uf"], "regiao": r["cod_regiao_saude"]}

pop = {}
with open(BASE / "tb_populacao.csv", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        try:
            pop[r["cod_municipio"]] = int(r["populacao"])
        except ValueError:
            pass

regioes = {}
with open(BASE / "tb_regiao_saude.csv", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        regioes[r["cod_regiao"]] = {"nome": r["nome_regiao"], "uf": r["uf"]}

hosp = {}
with open(BASE / "tb_hospital.csv", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        hosp[r["cod_cnes"]] = {
            "nome": r["nome_hospital"].title(),
            "muni": r["cod_municipio"],
            "leitos_sus": int(float(r["qt_leitos_sus"] or 0)),
            "leitos_total": int(float(r["qt_leitos_total"] or 0)),
        }

MIN_MES = "2023-01"

fm = defaultdict(lambda: [0, 0.0, 0])
fh = defaultdict(lambda: [0, 0.0, 0])
fp = defaultdict(lambda: [0, 0.0, 0])
fc = defaultdict(lambda: [0, 0.0, 0])
proc_tot = defaultdict(lambda: [0, 0.0, 0])
total = [0, 0.0, 0]
perm_buckets = defaultdict(int)

CAPS = [
    ("AB", "Infecciosas e parasitárias"), ("C", "Neoplasias"), ("D", "Sangue e imunidade"),
    ("E", "Endócrinas e metabólicas"), ("F", "Transtornos mentais"), ("G", "Sistema nervoso"),
    ("H", "Olho e ouvido"), ("I", "Aparelho circulatório"), ("J", "Aparelho respiratório"),
    ("K", "Aparelho digestivo"), ("L", "Pele e subcutâneo"), ("M", "Osteomuscular"),
    ("N", "Geniturinário"), ("O", "Gravidez e parto"), ("P", "Período perinatal"),
    ("Q", "Malformações congênitas"), ("R", "Sintomas e sinais"), ("ST", "Lesões e envenenamentos"),
]

def cid_chapter(cid):
    if not cid:
        return "Outros"
    l = cid[0].upper()
    if l == "C":
        return "Neoplasias"
    if l == "D":
        try:
            return "Neoplasias" if int(cid[1:3]) <= 48 else "Sangue e imunidade"
        except ValueError:
            return "Sangue e imunidade"
    for letras, nome in CAPS:
        if l in letras:
            return nome
    return "Fatores externos e outros"

with open(BASE / "tb_internacao.csv", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        mes = r["dt_internacao"][:7]
        try:
            dias = int(r["dias_permanencia"]); valor = float(r["valor_total"] or 0)
        except ValueError:
            continue
        total[0] += 1; total[1] += valor; total[2] += dias
        if dias <= 3: perm_buckets["0-3"] += 1
        elif dias <= 7: perm_buckets["4-7"] += 1
        elif dias <= 12: perm_buckets["8-12"] += 1
        else: perm_buckets["13+"] += 1
        if mes < MIN_MES:
            continue
        m, h, p = r["cod_municipio"], r["cod_hospital"], r["cod_procedimento"]
        for d, k in ((fm, (mes, m)), (fh, (mes, h)), (fp, (mes, p))):
            d[k][0] += 1; d[k][1] += valor; d[k][2] += dias
        proc_tot[p][0] += 1; proc_tot[p][1] += valor; proc_tot[p][2] += dias
        ck = (mes, cid_chapter(r["cod_cid10"]), h)
        fc[ck][0] += 1; fc[ck][1] += valor; fc[ck][2] += dias

top_set = set(sorted(proc_tot, key=lambda p: -proc_tot[p][0])[:60])

def pack(d, keep=None):
    return [list(k) + [v[0], round(v[1], 2), v[2]]
            for k, v in sorted(d.items()) if not keep or k[1] in keep]

# --- dimensões enxutas -------------------------------------------------
munis_usados = {k[1] for k in fm} | {h["muni"] for h in hosp.values()}
dim_munis = {c: [munis[c]["nome"], munis[c]["uf"], munis[c]["regiao"]]
             for c in munis_usados if c in munis}
dim_pop = {c: pop[c] for c in munis_usados if c in pop}

# população total por região de saúde (some todos os municípios, não só os usados)
pop_regiao = defaultdict(int)
for c, mi in munis.items():
    pop_regiao[mi["regiao"]] += pop.get(c, 0)

regioes_com_hosp = {munis[h["muni"]]["regiao"] for h in hosp.values() if h["muni"] in munis}
dim_reg = {c: [regioes[c]["nome"], regioes[c]["uf"], pop_regiao[c]]
           for c in regioes_com_hosp if c in regioes}
dim_hosp = {c: [h["nome"], h["muni"], h["leitos_sus"], h["leitos_total"]] for c, h in hosp.items()}

json.dump({
    "gerado_em": "2026-08-30",
    "total": {"n": total[0], "valor": round(total[1], 2), "dias": total[2],
              "perm_media": round(total[2] / total[0], 2), "perm_buckets": dict(perm_buckets)},
    "min_mes": MIN_MES,
}, open(OUT / "meta.json", "w", encoding="utf-8"), ensure_ascii=False)

json.dump({"municipios": dim_munis, "populacao": dim_pop, "regioes": dim_reg, "hospitais": dim_hosp},
          open(OUT / "dim.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
json.dump({"muni": pack(fm), "hosp": pack(fh), "proc": pack(fp, top_set)},
          open(OUT / "fatos.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
# perfil: o painel só lê a contagem, e o capítulo vira índice numa lista de nomes
caps = sorted({k[1] for k in fc})
cap_ix = {c: i for i, c in enumerate(caps)}
json.dump({"capitulos": caps,
           "linhas": [[k[0], cap_ix[k[1]], k[2], v[0]] for k, v in sorted(fc.items())]},
          open(OUT / "perfil.json", "w", encoding="utf-8"),
          ensure_ascii=False, separators=(",", ":"))

tot = 0
for fn in ["meta.json", "dim.json", "fatos.json", "perfil.json"]:
    sz = os.path.getsize(os.path.join(OUT, fn)); tot += sz
    print(fn, round(sz / 1024), "KB")
print("TOTAL", round(tot / 1024), "KB | municipios:", len(dim_munis), "regioes:", len(dim_reg),
      "hospitais:", len(dim_hosp))
