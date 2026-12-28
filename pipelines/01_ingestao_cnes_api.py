"""
PulsoSUS · Sprint 2: Pipeline 1: CNES via API REST (JSON) -> Oracle

Segunda fonte obrigatória do desafio: dados de estabelecimentos e leitos
consumidos de uma API REST em JSON e carregados na TB_HOSPITAL.

NOTA SOBRE ESTE ARQUIVO
    Esta é a versão consolidada do pipeline para o repositório, escrita a
    partir do fluxo documentado em `docs/fluxo-de-dados-e-stack.md` e das
    evidências de execução em `evidencias/banco/` (prints 04 e 15 a 16).
    As credenciais nunca ficam no código: são lidas do ambiente.

USO
    set ORACLE_USER=ADMIN
    set ORACLE_PASSWORD=...
    set ORACLE_DSN=pulsosus_high
    set TNS_ADMIN=C:\\caminho\\para\\wallet
    python pipelines/01_ingestao_cnes_api.py --uf SP
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from typing import Iterator

import oracledb
import requests

API_BASE = "https://apidadosabertos.saude.gov.br/cnes/estabelecimentos"
TIMEOUT = 30
PAGE_SIZE = 20
RETRIES = 3


def buscar_estabelecimentos(uf: str, limite: int | None = None) -> Iterator[dict]:
    """Pagina a API do CNES e devolve cada estabelecimento como dicionário."""
    offset, enviados = 0, 0
    while True:
        params = {"uf": uf, "limit": PAGE_SIZE, "offset": offset}
        for tentativa in range(1, RETRIES + 1):
            try:
                resp = requests.get(API_BASE, params=params, timeout=TIMEOUT)
                resp.raise_for_status()
                break
            except requests.RequestException as err:
                if tentativa == RETRIES:
                    raise
                espera = 2 ** tentativa
                print(f"  falha ({err}); nova tentativa em {espera}s", file=sys.stderr)
                time.sleep(espera)

        pagina = resp.json()
        registros = pagina.get("estabelecimentos", pagina if isinstance(pagina, list) else [])
        if not registros:
            return

        for reg in registros:
            yield reg
            enviados += 1
            if limite and enviados >= limite:
                return

        offset += PAGE_SIZE
        time.sleep(0.2)   # cortesia com a API pública


def normalizar(reg: dict) -> dict | None:
    """Converte o JSON da API no formato da TB_HOSPITAL.

    Descarta registros sem CNES ou sem município: sem essas duas chaves o
    registro não se liga a nada no modelo e quebraria a integridade
    referencial da TB_INTERNACAO.
    """
    try:
        cnes = int(reg["codigo_cnes"])
        municipio = int(reg["codigo_municipio"])
    except (KeyError, TypeError, ValueError):
        return None

    leitos_sus = int(reg.get("quantidade_leitos_sus") or 0)
    leitos_total = int(reg.get("quantidade_leitos") or 0)
    # a constraint ck_hospital_leitos_coerentes exige SUS <= total
    leitos_total = max(leitos_total, leitos_sus)

    return {
        "cod_cnes": cnes,
        "cod_municipio": municipio,
        "nome_hospital": (reg.get("nome_fantasia") or reg.get("nome_razao_social") or "")[:200],
        "tipo_unidade": int(reg.get("codigo_tipo_unidade") or 0),
        "qt_leitos_sus": leitos_sus,
        "qt_leitos_total": leitos_total,
    }


def conectar() -> oracledb.Connection:
    return oracledb.connect(
        user=os.environ["ORACLE_USER"],
        password=os.environ["ORACLE_PASSWORD"],
        dsn=os.environ["ORACLE_DSN"],
        config_dir=os.environ.get("TNS_ADMIN"),
        wallet_location=os.environ.get("TNS_ADMIN"),
        wallet_password=os.environ.get("ORACLE_WALLET_PASSWORD"),
    )


MERGE = """
MERGE INTO tb_hospital d
USING (SELECT :cod_cnes AS cod_cnes:cod_municipio AS cod_municipio:nome_hospital AS nome_hospital:tipo_unidade AS tipo_unidade:qt_leitos_sus AS qt_leitos_sus:qt_leitos_total AS qt_leitos_total
         FROM dual) o
   ON (d.cod_cnes = o.cod_cnes)
 WHEN MATCHED THEN UPDATE SET d.nome_hospital   = o.nome_hospital,
                              d.qt_leitos_sus   = o.qt_leitos_sus,
                              d.qt_leitos_total = o.qt_leitos_total
 WHEN NOT MATCHED THEN INSERT (cod_cnes, cod_municipio, nome_hospital,
                               tipo_unidade, qt_leitos_sus, qt_leitos_total)
                       VALUES (o.cod_cnes, o.cod_municipio, o.nome_hospital,
                               o.tipo_unidade, o.qt_leitos_sus, o.qt_leitos_total)
"""


def main() -> int:
    ap = argparse.ArgumentParser(description="Ingestão CNES (API REST/JSON) para o Oracle")
    ap.add_argument("--uf", default="SP", help="sigla da UF a carregar")
    ap.add_argument("--limite", type=int, help="máximo de registros (teste)")
    ap.add_argument("--salvar-json", help="grava o JSON bruto neste caminho")
    args = ap.parse_args()

    print(f"Consultando CNES para UF={args.uf}...")
    brutos, linhas, descartados = [], [], 0
    for reg in buscar_estabelecimentos(args.uf, args.limite):
        brutos.append(reg)
        norm = normalizar(reg)
        if norm:
            linhas.append(norm)
        else:
            descartados += 1

    print(f"  recebidos {len(brutos)} · válidos {len(linhas)} · descartados {descartados}")

    if args.salvar_json:
        with open(args.salvar_json, "w", encoding="utf-8") as fh:
            json.dump(brutos, fh, ensure_ascii=False, indent=2)
        print(f"  JSON bruto salvo em {args.salvar_json}")

    if not linhas:
        print("Nada a carregar.")
        return 1

    with conectar() as con, con.cursor() as cur:
        # municípios ausentes violariam a FK: filtra antes de gravar
        cur.execute("SELECT cod_ibge FROM tb_municipio")
        validos = {row[0] for row in cur}
        antes = len(linhas)
        linhas = [l for l in linhas if l["cod_municipio"] in validos]
        if antes != len(linhas):
            print(f"  {antes - len(linhas)} descartados por município inexistente na TB_MUNICIPIO")

        cur.executemany(MERGE, linhas, batcherrors=True)
        for erro in cur.getbatcherrors():
            print(f"  erro na linha {erro.offset}: {erro.message}", file=sys.stderr)
        con.commit()

        cur.execute("SELECT COUNT(*), SUM(qt_leitos_sus), SUM(qt_leitos_total) FROM tb_hospital")
        total, sus, tot = cur.fetchone()
        print(f"TB_HOSPITAL: {total} hospitais · {sus} leitos SUS · {tot} leitos totais")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
