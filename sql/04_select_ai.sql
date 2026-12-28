-- =====================================================================
-- PulsoSUS · Sprint 2
-- 04: Configuração do Oracle Select AI e as perguntas de negócio
--
-- O Select AI converte pergunta em português para SQL sobre o schema do
-- PulsoSUS. É a evidência de inovação do projeto: o gestor de saúde
-- pergunta em linguagem natural, sem depender de um analista SQL.
-- Evidências das respostas: /evidencias/select-ai
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Permissões de rede para o endpoint do provedor de IA
-- ---------------------------------------------------------------------
BEGIN
    DBMS_NETWORK_ACL_ADMIN.APPEND_HOST_ACE(
        host => '*.openai.com',
        ace  => XS$ACE_TYPE(privilege_list => XS$NAME_LIST('http'),
                            principal_name => 'ADMIN',
                            principal_type => XS_ACL.PTYPE_DB)
    );
END;
/

-- ---------------------------------------------------------------------
-- 2. Credencial do provedor de IA
--    A API key não fica no repositório: é informada na execução.
-- ---------------------------------------------------------------------
BEGIN
    DBMS_CLOUD.CREATE_CREDENTIAL(
        credential_name => 'CRED_SELECT_AI',
        username        => 'PULSOSUS',
        password        => '<api-key-do-provedor>'
    );
END;
/

-- ---------------------------------------------------------------------
-- 3. Perfil do Select AI: quais tabelas o modelo pode enxergar
-- ---------------------------------------------------------------------
BEGIN
    DBMS_CLOUD_AI.CREATE_PROFILE(
        profile_name => 'PULSOSUS_AI',
        attributes   => '{"provider":       "openai",
                          "credential_name":"CRED_SELECT_AI",
                          "object_list":    [{"owner":"ADMIN","name":"TB_INTERNACAO"},
                                             {"owner":"ADMIN","name":"TB_HOSPITAL"},
                                             {"owner":"ADMIN","name":"TB_MUNICIPIO"},
                                             {"owner":"ADMIN","name":"TB_POPULACAO"},
                                             {"owner":"ADMIN","name":"TB_REGIAO_SAUDE"}]}'
    );
END;
/

BEGIN
    DBMS_CLOUD_AI.SET_PROFILE('PULSOSUS_AI');
END;
/

-- ---------------------------------------------------------------------
-- 4. As quatro perguntas de negócio homologadas
--    SHOWSQL exibe o SQL gerado; RUNSQL executa e devolve o resultado.
-- ---------------------------------------------------------------------

-- Pergunta 1: crescimento de demanda por município
SELECT AI SHOWSQL Quais municípios tiveram maior crescimento de internações nos últimos 6 meses;
SELECT AI RUNSQL  Quais municípios tiveram maior crescimento de internações nos últimos 6 meses;

-- Pergunta 2: hospitais no limite de capacidade
SELECT AI SHOWSQL Quais hospitais estão com taxa de ocupação acima de 90% neste mês;
SELECT AI RUNSQL  Quais hospitais estão com taxa de ocupação acima de 90% neste mês;

-- Pergunta 3: perfil assistencial em aceleração
SELECT AI SHOWSQL Qual perfil de atendimento mais cresceu no último trimestre no estado de SP;
SELECT AI RUNSQL  Qual perfil de atendimento mais cresceu no último trimestre no estado de SP;

-- Pergunta 4: desigualdade de capacidade instalada
SELECT AI SHOWSQL Quais regiões têm menor número de leitos por habitante versus a meta de 3 leitos por mil habitantes;
SELECT AI RUNSQL  Quais regiões têm menor número de leitos por habitante versus a meta de 3 leitos por mil habitantes;

-- ---------------------------------------------------------------------
-- 5. Modo narrativo: resposta explicada em texto, não em tabela
-- ---------------------------------------------------------------------
SELECT AI NARRATE Resuma a situação de pressão hospitalar das regiões de saúde de São Paulo;
