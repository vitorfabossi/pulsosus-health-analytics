"""
PulsoSUS · Sprint 2: Pipeline 2: SIH/SUS relacional -> TB_INTERNACAO

Primeira fonte obrigatória do desafio: base relacional de internações
hospitalares do SIH/SUS, baixada do DataSUS e carregada no Oracle.

NOTA SOBRE ESTE ARQUIVO
    Versão consolidada do pipeline para o repositório, escrita a partir do
    fluxo documentado em `docs/fluxo-de-dados-e-stack.md` e das evidências
    de execução em `evidencias/banco/` (prints 17 e 18).

USO
    python pipelines/02_carga_sih_internacoes.py --arquivo dados/tb_internacao.csv
"""

from __future__ import annotations

import argparse
import csv
import os
import sys
from datetime import datetime

import oracledb

INSERT = """
INSERT INTO tb_internacao (id_internacao, cod_hospital, cod_municipio,
                           dt_internacao, dt_saida, dias_permanencia,
                           cod_cid10, cod_procedimento, valor_total)
VALUES (:id_internacao:cod_hospital:cod_municipio:dt_internacao:dt_saida:dias_permanencia:cod_cid10:cod_procedimento:valor_total)
"""


def data(valor: str):
    return datetime.strptime(valor, "%Y-%m-%d").date() if valor else None


def limpar(linha: dict) -> dict | None:
    """Aplica as regras de qualidade antes da carga.

    Rejeita o registro quando faltam as chaves ou as datas obrigatórias, e
    quando a saída antecede a internação: casos que as CHECK constraints
    da tabela recusariam de qualquer forma.
    """
    try:
        dt_int = data(linha["dt_internacao"])
        dt_sai = data(linha["dt_saida"])
        if dt_int is None:
            return None
        if dt_sai and dt_sai < dt_int:
            return None

        dias = int(linha["dias_permanencia"] or 0)
        if dias < 0:
            return None
        # recalcula a permanência quando as datas discordam do campo
        if dt_sai and dias != (dt_sai - dt_int).days:
            dias = (dt_sai - dt_int).days

        valor = round(float(linha["valor_total"] or 0), 2)
        if valor < 0:
            return None

        return {
            "id_internacao": int(linha["id_internacao"]),
            "cod_hospital": int(linha["cod_hospital"]),
            "cod_municipio": int(linha["cod_municipio"]),
            "dt_internacao": dt_int,
            "dt_saida": dt_sai,
            "dias_permanencia": dias,
            "cod_cid10": (linha.get("cod_cid10") or "")[:5] or None,
            "cod_procedimento": (linha.get("cod_procedimento") or "")[:12] or None,
            "valor_total": valor,
        }
    except (KeyError, TypeError, ValueError):
        return None


def conectar() -> oracledb.Connection:
    return oracledb.connect(
        user=os.environ["ORACLE_USER"],
        password=os.environ["ORACLE_PASSWORD"],
        dsn=os.environ["ORACLE_DSN"],
        config_dir=os.environ.get("TNS_ADMIN"),
        wallet_location=os.environ.get("TNS_ADMIN"),
        wallet_password=os.environ.get("ORACLE_WALLET_PASSWORD"),
    )


def main() -> int:
    ap = argparse.ArgumentParser(description="Carga do SIH/SUS na TB_INTERNACAO")
    ap.add_argument("--arquivo", required=True, help="CSV do SIH/SUS já extraído")
    ap.add_argument("--lote", type=int, default=5000, help="tamanho do lote de insert")
    ap.add_argument("--truncar", action="store_true", help="limpa a tabela antes de carregar")
    args = ap.parse_args()

    with conectar() as con, con.cursor() as cur:
        if args.truncar:
            cur.execute("DELETE FROM tb_internacao")
            con.commit()
            print("TB_INTERNACAO esvaziada.")

        # as FKs exigem hospital e município existentes: valida em memória
        cur.execute("SELECT cod_cnes FROM tb_hospital")
        hospitais = {r[0] for r in cur}
        cur.execute("SELECT cod_ibge FROM tb_municipio")
        municipios = {r[0] for r in cur}
        print(f"Referências carregadas: {len(hospitais)} hospitais · {len(municipios)} municípios")

        lote, inseridos, rejeitados, orfaos = [], 0, 0, 0
        with open(args.arquivo, encoding="utf-8-sig", newline="") as fh:
            for bruta in csv.DictReader(fh):
                linha = limpar(bruta)
                if linha is None:
                    rejeitados += 1
                    continue
                if linha["cod_hospital"] not in hospitais or linha["cod_municipio"] not in municipios:
                    orfaos += 1
                    continue

                lote.append(linha)
                if len(lote) >= args.lote:
                    cur.executemany(INSERT, lote, batcherrors=True)
                    for erro in cur.getbatcherrors():
                        print(f"  erro: {erro.message}", file=sys.stderr)
                    con.commit()
                    inseridos += len(lote)
                    print(f"  {inseridos} registros carregados...")
                    lote = []

        if lote:
            cur.executemany(INSERT, lote, batcherrors=True)
            for erro in cur.getbatcherrors():
                print(f"  erro: {erro.message}", file=sys.stderr)
            con.commit()
            inseridos += len(lote)

        print(f"\nCarga concluída: {inseridos} inseridos · {rejeitados} rejeitados por qualidade "
              f"· {orfaos} descartados por referência ausente")

        cur.execute("""SELECT COUNT(*), ROUND(AVG(dias_permanencia), 2),
                              MIN(dt_internacao), MAX(dt_internacao)
                         FROM tb_internacao""")
        total, perm, ini, fim = cur.fetchone()
        print(f"TB_INTERNACAO: {total} registros · permanência média {perm} dias · {ini} a {fim}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
