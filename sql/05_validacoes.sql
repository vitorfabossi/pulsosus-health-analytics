-- =====================================================================
-- PulsoSUS · Sprint 2
-- 05: Validações de carga e qualidade dos dados
--
-- Executadas após cada pipeline. As saídas destas consultas são as
-- evidências numeradas em /evidencias/banco.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Contagem por tabela: bate com o esperado?
--    Esperado após a carga completa da Sprint 2:
--    municipio 5571 · regiao_saude 439 · populacao 5570 · hospital 388 · internacao 39336
-- ---------------------------------------------------------------------
SELECT 'TB_MUNICIPIO'    AS tabela, COUNT(*) AS registros FROM tb_municipio
UNION ALL SELECT 'TB_REGIAO_SAUDE', COUNT(*) FROM tb_regiao_saude
UNION ALL SELECT 'TB_POPULACAO',    COUNT(*) FROM tb_populacao
UNION ALL SELECT 'TB_HOSPITAL',     COUNT(*) FROM tb_hospital
UNION ALL SELECT 'TB_INTERNACAO',   COUNT(*) FROM tb_internacao;

-- ---------------------------------------------------------------------
-- 2. Nulos nos campos que sustentam os KPIs
--    Todas as colunas devem retornar zero.
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS total,
       SUM(CASE WHEN cod_hospital     IS NULL THEN 1 ELSE 0 END) AS nulo_hospital,
       SUM(CASE WHEN cod_municipio    IS NULL THEN 1 ELSE 0 END) AS nulo_municipio,
       SUM(CASE WHEN dt_internacao    IS NULL THEN 1 ELSE 0 END) AS nulo_dt_internacao,
       SUM(CASE WHEN dt_saida         IS NULL THEN 1 ELSE 0 END) AS nulo_dt_saida,
       SUM(CASE WHEN dias_permanencia IS NULL THEN 1 ELSE 0 END) AS nulo_permanencia,
       SUM(CASE WHEN cod_procedimento IS NULL THEN 1 ELSE 0 END) AS nulo_procedimento,
       SUM(CASE WHEN valor_total      IS NULL THEN 1 ELSE 0 END) AS nulo_valor
  FROM tb_internacao;

-- ---------------------------------------------------------------------
-- 3. Integridade referencial: nenhuma internação órfã
--    As duas consultas devem retornar zero linhas.
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS internacoes_sem_hospital
  FROM tb_internacao i
 WHERE NOT EXISTS (SELECT 1 FROM tb_hospital h WHERE h.cod_cnes = i.cod_hospital);

SELECT COUNT(*) AS internacoes_sem_municipio
  FROM tb_internacao i
 WHERE NOT EXISTS (SELECT 1 FROM tb_municipio m WHERE m.cod_ibge = i.cod_municipio);

-- ---------------------------------------------------------------------
-- 4. Coerência de datas e permanência
--    dias_permanencia deve corresponder à diferença entre as datas.
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS registros_com_permanencia_divergente
  FROM tb_internacao
 WHERE dt_saida IS NOT NULL
   AND dias_permanencia <> (dt_saida - dt_internacao);

-- ---------------------------------------------------------------------
-- 5. Perfil estatístico da permanência e do valor
--    Base para a análise de outliers pelo método IQR no notebook.
-- ---------------------------------------------------------------------
SELECT ROUND(AVG(dias_permanencia), 2)                                       AS permanencia_media,
       MIN(dias_permanencia)                                                 AS permanencia_min,
       MAX(dias_permanencia)                                                 AS permanencia_max,
       ROUND(MEDIAN(dias_permanencia), 2)                                    AS permanencia_mediana,
       ROUND(PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY dias_permanencia), 2) AS q1_permanencia,
       ROUND(PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY dias_permanencia), 2) AS q3_permanencia,
       ROUND(AVG(valor_total), 2)                                            AS valor_medio,
       ROUND(MAX(valor_total), 2)                                            AS valor_max
  FROM tb_internacao;

-- ---------------------------------------------------------------------
-- 6. Cobertura temporal: expõe a densidade desigual da base
--    Documentada no painel: a leitura mês a mês reflete cobertura de
--    dados, não sazonalidade real do SUS.
-- ---------------------------------------------------------------------
SELECT TO_CHAR(dt_internacao, 'YYYY-MM') AS mes,
       COUNT(*)                          AS internacoes
  FROM tb_internacao
 GROUP BY TO_CHAR(dt_internacao, 'YYYY-MM')
 ORDER BY mes;

-- ---------------------------------------------------------------------
-- 7. Cobertura do dado de leitos no CNES
--    Hospitais sem leito cadastrado não entram no cálculo de ocupação.
-- ---------------------------------------------------------------------
SELECT COUNT(*)                                                      AS hospitais,
       SUM(CASE WHEN qt_leitos_total = 0  THEN 1 ELSE 0 END)         AS sem_leito_cadastrado,
       SUM(CASE WHEN qt_leitos_total BETWEEN 1 AND 9 THEN 1 ELSE 0 END) AS menos_de_10_leitos,
       SUM(CASE WHEN qt_leitos_total >= 10 THEN 1 ELSE 0 END)        AS aptos_ao_calculo_ocupacao,
       SUM(qt_leitos_sus)                                            AS leitos_sus_total,
       SUM(qt_leitos_total)                                          AS leitos_total
  FROM tb_hospital;

-- ---------------------------------------------------------------------
-- 8. Constraints e índices efetivamente criados
-- ---------------------------------------------------------------------
SELECT table_name, constraint_name, constraint_type
  FROM user_constraints
 WHERE table_name LIKE 'TB\_%' ESCAPE '\'
 ORDER BY table_name, constraint_type;

SELECT table_name, index_name, uniqueness
  FROM user_indexes
 WHERE table_name LIKE 'TB\_%' ESCAPE '\'
 ORDER BY table_name;
