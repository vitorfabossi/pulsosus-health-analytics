-- =====================================================================
-- PulsoSUS · Sprint 2
-- 03: Consultas SQL dos 6 KPIs do painel
--
-- Cada KPI traz a pergunta de negócio que responde e a leitura do
-- resultado. O KPI 5 tem duas consultas complementares (5A e 5B).
-- Evidências dos resultados: /evidencias/kpis
-- =====================================================================

-- ---------------------------------------------------------------------
-- KPI 01: Volume de internações por região
-- Pergunta: onde está concentrada a demanda hospitalar?
-- Leitura: ranking das regiões de saúde por volume absoluto de internações.
-- ---------------------------------------------------------------------
SELECT r.nome_regiao,
       r.uf,
       COUNT(*) AS total_internacoes
  FROM admin.tb_internacao i
  JOIN admin.tb_municipio m     ON i.cod_municipio = m.cod_ibge
  JOIN admin.tb_regiao_saude r  ON m.cod_regiao_saude = r.cod_regiao
 WHERE r.uf = 'SP'
 GROUP BY r.nome_regiao, r.uf
 ORDER BY total_internacoes DESC;

-- ---------------------------------------------------------------------
-- KPI 02: Crescimento de internações entre períodos
-- Pergunta: a demanda está subindo ou caindo?
-- Leitura: comparação anual de volume, hospitais ativos e dias de permanência.
-- ---------------------------------------------------------------------
SELECT EXTRACT(YEAR FROM i.dt_internacao)  AS ano,
       COUNT(*)                            AS total_internacoes,
       COUNT(DISTINCT i.cod_hospital)      AS hospitais,
       SUM(i.dias_permanencia)             AS total_dias_permanencia
  FROM admin.tb_internacao i
  JOIN admin.tb_hospital h ON i.cod_hospital = h.cod_cnes
 WHERE EXTRACT(YEAR FROM i.dt_internacao) IN (2023, 2024)
 GROUP BY EXTRACT(YEAR FROM i.dt_internacao)
 ORDER BY ano;

-- ---------------------------------------------------------------------
-- KPI 03: Taxa de ocupação de leitos
-- Pergunta: quais hospitais estão perto do limite de capacidade?
-- Leitura: leito-dias utilizados sobre leito-dias disponíveis no mês.
-- Nota metodológica: hospitais com pouquíssimos leitos cadastrados no CNES
-- distorcem o percentual, por isso o painel aplica piso de 10 leitos.
-- ---------------------------------------------------------------------
SELECT h.cod_cnes,
       h.nome_hospital,
       h.qt_leitos_sus,
       COUNT(*)                     AS internacoes_jan_2024,
       SUM(i.dias_permanencia)      AS dias_ocupados,
       h.qt_leitos_sus * 31         AS capacidade_leito_dia,
       ROUND(SUM(i.dias_permanencia)
             / NULLIF(h.qt_leitos_sus * 31, 0) * 100, 2) AS taxa_ocupacao_pct
  FROM admin.tb_internacao i
  JOIN admin.tb_hospital h ON i.cod_hospital = h.cod_cnes
 WHERE h.qt_leitos_sus > 0
   AND i.dt_internacao >= DATE '2024-01-01'
   AND i.dt_internacao <  DATE '2024-02-01'
 GROUP BY h.cod_cnes, h.nome_hospital, h.qt_leitos_sus
 ORDER BY taxa_ocupacao_pct DESC;

-- ---------------------------------------------------------------------
-- KPI 04: Permanência média por região
-- Pergunta: onde o paciente fica internado mais tempo?
-- Leitura: permanência média por região, com piso de 50 internações
-- para não ranquear região com amostra pequena.
-- ---------------------------------------------------------------------
SELECT r.nome_regiao,
       r.uf,
       COUNT(*)                            AS total_internacoes,
       ROUND(AVG(i.dias_permanencia), 2)   AS permanencia_media
  FROM admin.tb_internacao i
  JOIN admin.tb_municipio m     ON i.cod_municipio = m.cod_ibge
  JOIN admin.tb_regiao_saude r  ON m.cod_regiao_saude = r.cod_regiao
 WHERE i.dias_permanencia IS NOT NULL
   AND r.uf = 'SP'
 GROUP BY r.nome_regiao, r.uf
HAVING COUNT(*) >= 50
 ORDER BY permanencia_media DESC;

-- ---------------------------------------------------------------------
-- KPI 05A: Procedimentos com maior permanência
-- Pergunta: quais procedimentos mais ocupam leito por internação?
-- Leitura: procedimentos que prendem leito por mais tempo: onde ganhos
-- de eficiência liberam mais capacidade.
-- ---------------------------------------------------------------------
SELECT r.nome_regiao,
       i.cod_procedimento,
       COUNT(*)                            AS total_internacoes,
       ROUND(AVG(i.dias_permanencia), 2)   AS permanencia_media
  FROM admin.tb_internacao i
  JOIN admin.tb_municipio m     ON i.cod_municipio = m.cod_ibge
  JOIN admin.tb_regiao_saude r  ON m.cod_regiao_saude = r.cod_regiao
 WHERE i.dias_permanencia IS NOT NULL
   AND r.uf = 'SP'
   AND i.cod_procedimento IS NOT NULL
 GROUP BY r.nome_regiao, i.cod_procedimento
HAVING COUNT(*) >= 20
 ORDER BY permanencia_media DESC;

-- ---------------------------------------------------------------------
-- KPI 05B: Procedimentos com maior impacto financeiro
-- Pergunta: para onde vai o dinheiro da rede?
-- Leitura: procedimentos por custo total e custo médio.
-- ---------------------------------------------------------------------
SELECT i.cod_procedimento,
       COUNT(*)                            AS total_internacoes,
       ROUND(SUM(i.valor_total), 2)        AS custo_total,
       ROUND(AVG(i.valor_total), 2)        AS custo_medio
  FROM admin.tb_internacao i
 WHERE i.cod_procedimento IS NOT NULL
   AND i.valor_total IS NOT NULL
 GROUP BY i.cod_procedimento
HAVING COUNT(*) >= 20
 ORDER BY custo_total DESC;

-- ---------------------------------------------------------------------
-- KPI 06: Regiões sob pressão (score composto)
-- Pergunta: onde a capacidade instalada não acompanha a demanda?
-- Leitura: cruza as três fontes (SIH/SUS + CNES + CSV) para expor
-- internações por 1.000 hab, leitos por 1.000 hab e a cobertura do dado
-- de leitos: a última coluna é o alerta de qualidade: score baixo de
-- cobertura significa que a região pode estar melhor do que parece.
-- ---------------------------------------------------------------------
WITH populacao_regiao AS (
    SELECT r.nome_regiao, SUM(p.populacao) AS populacao_total
      FROM admin.tb_populacao p
      JOIN admin.tb_municipio m    ON p.cod_municipio = m.cod_ibge
      JOIN admin.tb_regiao_saude r ON m.cod_regiao_saude = r.cod_regiao
     WHERE r.uf = 'SP'
     GROUP BY r.nome_regiao
),
hospitais_regiao AS (
    SELECT r.nome_regiao,
           COUNT(*)                                              AS hospitais_total,
           SUM(CASE WHEN h.qt_leitos_sus > 0 THEN 1 ELSE 0 END)  AS hospitais_com_leitos_sus,
           SUM(NVL(h.qt_leitos_sus, 0))                          AS leitos_sus
      FROM admin.tb_hospital h
      JOIN admin.tb_municipio m    ON h.cod_municipio = m.cod_ibge
      JOIN admin.tb_regiao_saude r ON m.cod_regiao_saude = r.cod_regiao
     WHERE r.uf = 'SP'
     GROUP BY r.nome_regiao
),
demanda_regiao AS (
    SELECT r.nome_regiao,
           COUNT(*)                          AS internacoes,
           ROUND(AVG(i.dias_permanencia), 2) AS permanencia_media
      FROM admin.tb_internacao i
      JOIN admin.tb_municipio m    ON i.cod_municipio = m.cod_ibge
      JOIN admin.tb_regiao_saude r ON m.cod_regiao_saude = r.cod_regiao
     WHERE r.uf = 'SP'
       AND i.dt_internacao >= DATE '2024-01-01'
       AND i.dt_internacao <  DATE '2024-02-01'
     GROUP BY r.nome_regiao
)
SELECT p.nome_regiao,
       p.populacao_total,
       NVL(h.hospitais_total, 0)          AS hospitais_total,
       NVL(h.hospitais_com_leitos_sus, 0) AS hospitais_com_dado_sus,
       NVL(h.leitos_sus, 0)               AS leitos_sus,
       NVL(d.internacoes, 0)              AS internacoes,
       NVL(d.permanencia_media, 0)        AS permanencia_media,
       ROUND(NVL(d.internacoes, 0) / NULLIF(p.populacao_total, 0) * 1000, 2) AS internacoes_por_1000,
       ROUND(NVL(h.leitos_sus, 0)  / NULLIF(p.populacao_total, 0) * 1000, 2) AS leitos_por_1000,
       ROUND(NVL(h.hospitais_com_leitos_sus, 0)
             / NULLIF(h.hospitais_total, 0) * 100, 2) AS cobertura_dados_leitos_pct
  FROM populacao_regiao p
  LEFT JOIN hospitais_regiao h ON p.nome_regiao = h.nome_regiao
  LEFT JOIN demanda_regiao   d ON p.nome_regiao = d.nome_regiao
 ORDER BY internacoes_por_1000 DESC, permanencia_media DESC;
