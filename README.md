# PulsoSUS · Pressão hospitalar e perfis de atendimento

Quais hospitais têm padrões semelhantes de capacidade, demanda e permanência? O PulsoSUS combina internações do SIH/SUS, estabelecimentos do CNES e dados populacionais do IBGE. O painel permite explorar o recorte por período e localidade. O notebook compara hospitais por agrupamento estatístico.

## Explore o painel

Na raiz do projeto, execute `python -m http.server 8000 --bind 127.0.0.1 --directory painel` e abra [localhost:8000](http://localhost:8000). Experimente alternar entre seis e doze meses e observar como muda o ranking municipal.

O [painel](painel/) usa arquivos JSON locais. A aba Select AI demonstra perguntas predefinidas em JavaScript. Uma conexão real com Oracle exige configuração separada.

## Reproduza o agrupamento

Em um ambiente Python 3.12 isolado, execute os comandos abaixo e rode todas as células do [notebook](analise.ipynb).

```bash
python -m pip install -r requirements.txt
python -m jupyter lab analise.ipynb
```

O notebook trata valores ausentes, padroniza cinco variáveis e compara de dois a oito grupos por inércia e silhueta. O modelo final usa K-Means com três grupos. Na amostra filtrada, os **135 hospitais** se dividiram em grupos de **92, 22 e 21**. Os números dos grupos são arbitrários. Para interpretá-los, compare as médias de leitos SUS, leitos totais, internações, permanência e custo médio. A classificação é exploratória e não mede qualidade assistencial.

## Cobertura e privacidade

- A demonstração exclui grupos com menos de dez internações em cada agregação e hospitais abaixo desse limite no CSV. Essa seleção altera os resultados e favorece unidades de maior volume. Os rótulos originais foram substituídos por números para evitar interpretações indevidas após o novo ajuste.
- Antes desse filtro, os metadados registravam 295.156 internações e a série municipal somava 288.716. A causa da diferença não foi confirmada. Os totais das diferentes telas são parciais e não devem ser somados.
- A amostra se concentra em São Paulo e varia de cobertura ao longo do tempo. Comparações temporais exigem cautela.

## Engenharia de dados

[SQL](sql/) reúne definições de tabelas, carga externa, indicadores, Select AI e validações. Os [pipelines](pipelines/) tratam CNES, SIH e exportações locais. Para estudá-los, use as dependências de `pipelines/requirements.txt`. A execução depende de infraestrutura Oracle, fontes autorizadas e variáveis ORACLE_USER, ORACLE_PASSWORD e ORACLE_DSN. Mantenha a wallet e credenciais fora do Git.

O gerador lê exportações em `privado/` e grava em `privado/saida/`. A saída bruta não aplica a supressão da demonstração. Não a publique. Os exemplos de OCI e Select AI exigem revisão de privilégios, rede e provedor antes de executar. Nenhum serviço remoto é necessário para o notebook ou o painel.

## Créditos da Sprint 2

FIAP e Oracle · Enterprise Challenge · Grupo 37. Conforme a documentação da equipe, D. atuou em negócio e gestão, F. em banco e pipelines, G. em indicadores, Select AI e modelagem, e V. em painel, evidências visuais e apresentação.
