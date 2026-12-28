-- =====================================================================
-- PulsoSUS · Sprint 2
-- 02: External Table sobre o CSV auxiliar no OCI Object Storage
--
-- Terceira fonte obrigatória do desafio: arquivo CSV lido diretamente do
-- Object Storage pelo Oracle, sem carga intermediária, via DBMS_CLOUD.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Credencial de acesso ao bucket
--    O auth token NÃO fica no repositório: é gerado no console da OCI e
--    informado no momento da execução.
-- ---------------------------------------------------------------------
BEGIN
    DBMS_CLOUD.CREATE_CREDENTIAL(
        credential_name => 'CRED_OBJ_STORAGE',
        username        => '<usuario-oci>',
        password        => '<auth-token-gerado-no-console-oci>'
    );
END;
/

-- ---------------------------------------------------------------------
-- 2. External Table apontando para o CSV de municípios + população
-- ---------------------------------------------------------------------
BEGIN
    DBMS_CLOUD.CREATE_EXTERNAL_TABLE(
        table_name      => 'EXT_MUNICIPIOS_POPULACAO',
        credential_name => 'CRED_OBJ_STORAGE',
        file_uri_list   => 'https://objectstorage.sa-saopaulo-1.oraclecloud.com/n/<namespace>/b/pulsosus/o/municipios_populacao.csv',
        format          => JSON_OBJECT(
                               'type'          VALUE 'csv',
                               'skipheaders'   VALUE '1',
                               'delimiter'     VALUE ',',
                               'ignoremissingcolumns' VALUE 'true',
                               'characterset'  VALUE 'AL32UTF8'
                           ),
        column_list     => 'cod_ibge          NUMBER(7),
                            nome_municipio    VARCHAR2(120),
                            uf                CHAR(2),
                            cod_regiao_saude  NUMBER(6),
                            nome_regiao       VARCHAR2(120),
                            ano_referencia    NUMBER(4),
                            populacao         NUMBER(10)'
    );
END;
/

-- ---------------------------------------------------------------------
-- 3. Validação da leitura do arquivo externo
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS linhas_no_csv FROM ext_municipios_populacao;

SELECT * FROM ext_municipios_populacao FETCH FIRST 10 ROWS ONLY;

-- ---------------------------------------------------------------------
-- 4. Carga das tabelas finais a partir da External Table
-- ---------------------------------------------------------------------
INSERT INTO tb_regiao_saude (cod_regiao, nome_regiao, uf, qt_municipios)
SELECT cod_regiao_saude, MAX(nome_regiao), MAX(uf), COUNT(*)
  FROM ext_municipios_populacao
 WHERE cod_regiao_saude IS NOT NULL
 GROUP BY cod_regiao_saude;

INSERT INTO tb_municipio (cod_ibge, nome_municipio, uf, cod_regiao_saude)
SELECT cod_ibge, nome_municipio, uf, cod_regiao_saude
  FROM ext_municipios_populacao;

INSERT INTO tb_populacao (cod_municipio, ano_referencia, populacao)
SELECT cod_ibge, ano_referencia, populacao
  FROM ext_municipios_populacao
 WHERE populacao IS NOT NULL;

COMMIT;

-- ---------------------------------------------------------------------
-- 5. Conferência: a external table e as tabelas finais têm de bater
-- ---------------------------------------------------------------------
SELECT (SELECT COUNT(*) FROM ext_municipios_populacao) AS no_csv,
       (SELECT COUNT(*) FROM tb_municipio)             AS em_tb_municipio,
       (SELECT COUNT(*) FROM tb_regiao_saude)          AS em_tb_regiao_saude,
       (SELECT COUNT(*) FROM tb_populacao)             AS em_tb_populacao
  FROM dual;
