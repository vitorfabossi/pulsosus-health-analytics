-- =====================================================================
-- PulsoSUS · Sprint 2 · Enterprise Challenge Oracle + FIAP · Grupo 37
-- 01: DDL das tabelas do modelo relacional (Oracle Autonomous Database)
--
-- Ordem de criação respeita as dependências de chave estrangeira:
--   TB_REGIAO_SAUDE -> TB_MUNICIPIO -> TB_POPULACAO / TB_HOSPITAL -> TB_INTERNACAO
-- =====================================================================

-- ---------------------------------------------------------------------
-- Região de saúde (agrupamento territorial do SUS, fonte: CSV auxiliar)
-- ---------------------------------------------------------------------
CREATE TABLE tb_regiao_saude (
    cod_regiao      NUMBER(6)      NOT NULL,
    nome_regiao     VARCHAR2(120)  NOT NULL,
    uf              CHAR(2)        NOT NULL,
    qt_municipios   NUMBER(4),
    CONSTRAINT pk_regiao_saude PRIMARY KEY (cod_regiao)
);

-- ---------------------------------------------------------------------
-- Município (fonte: IBGE via CSV / External Table)
-- ---------------------------------------------------------------------
CREATE TABLE tb_municipio (
    cod_ibge            NUMBER(7)      NOT NULL,
    nome_municipio      VARCHAR2(120)  NOT NULL,
    uf                  CHAR(2)        NOT NULL,
    cod_regiao_saude    NUMBER(6),
    CONSTRAINT pk_municipio PRIMARY KEY (cod_ibge),
    CONSTRAINT fk_municipio_regiao FOREIGN KEY (cod_regiao_saude)
        REFERENCES tb_regiao_saude (cod_regiao)
);

-- ---------------------------------------------------------------------
-- População municipal (fonte: IBGE via CSV / External Table)
-- ---------------------------------------------------------------------
CREATE TABLE tb_populacao (
    cod_municipio       NUMBER(7)   NOT NULL,
    ano_referencia      NUMBER(4)   NOT NULL,
    populacao           NUMBER(10)  NOT NULL,
    meta_leitos_1000    NUMBER(4,2),
    CONSTRAINT pk_populacao PRIMARY KEY (cod_municipio, ano_referencia),
    CONSTRAINT fk_populacao_municipio FOREIGN KEY (cod_municipio)
        REFERENCES tb_municipio (cod_ibge),
    CONSTRAINT ck_populacao_positiva CHECK (populacao > 0)
);

-- ---------------------------------------------------------------------
-- Estabelecimento hospitalar (fonte: CNES via API REST -> JSON)
-- ---------------------------------------------------------------------
CREATE TABLE tb_hospital (
    cod_cnes        NUMBER(7)      NOT NULL,
    cod_municipio   NUMBER(7)      NOT NULL,
    nome_hospital   VARCHAR2(200)  NOT NULL,
    tipo_unidade    NUMBER(3),
    qt_leitos_sus   NUMBER(6)      DEFAULT 0,
    qt_leitos_total NUMBER(6)      DEFAULT 0,
    CONSTRAINT pk_hospital PRIMARY KEY (cod_cnes),
    CONSTRAINT fk_hospital_municipio FOREIGN KEY (cod_municipio)
        REFERENCES tb_municipio (cod_ibge),
    CONSTRAINT ck_hospital_leitos CHECK (qt_leitos_sus >= 0 AND qt_leitos_total >= 0),
    CONSTRAINT ck_hospital_leitos_coerentes CHECK (qt_leitos_sus <= qt_leitos_total)
);

-- ---------------------------------------------------------------------
-- Internação hospitalar (fonte: SIH/SUS relacional, via DataSUS)
-- ---------------------------------------------------------------------
CREATE TABLE tb_internacao (
    id_internacao       NUMBER(12)    NOT NULL,
    cod_hospital        NUMBER(7)     NOT NULL,
    cod_municipio       NUMBER(7)     NOT NULL,
    dt_internacao       DATE          NOT NULL,
    dt_saida            DATE,
    dias_permanencia    NUMBER(5),
    cod_cid10           VARCHAR2(5),
    cod_procedimento    VARCHAR2(12),
    valor_total         NUMBER(12,2),
    CONSTRAINT pk_internacao PRIMARY KEY (id_internacao),
    CONSTRAINT fk_internacao_hospital FOREIGN KEY (cod_hospital)
        REFERENCES tb_hospital (cod_cnes),
    CONSTRAINT fk_internacao_municipio FOREIGN KEY (cod_municipio)
        REFERENCES tb_municipio (cod_ibge),
    CONSTRAINT ck_internacao_permanencia CHECK (dias_permanencia >= 0),
    CONSTRAINT ck_internacao_valor CHECK (valor_total >= 0),
    CONSTRAINT ck_internacao_datas CHECK (dt_saida IS NULL OR dt_saida >= dt_internacao)
);

-- ---------------------------------------------------------------------
-- Índices de apoio às consultas analíticas dos KPIs
-- ---------------------------------------------------------------------
CREATE INDEX ix_internacao_data      ON tb_internacao (dt_internacao);
CREATE INDEX ix_internacao_hospital  ON tb_internacao (cod_hospital);
CREATE INDEX ix_internacao_municipio ON tb_internacao (cod_municipio);
CREATE INDEX ix_internacao_proc      ON tb_internacao (cod_procedimento);
CREATE INDEX ix_hospital_municipio   ON tb_hospital (cod_municipio);
CREATE INDEX ix_municipio_regiao     ON tb_municipio (cod_regiao_saude);
