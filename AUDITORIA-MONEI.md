# MONEI — auditoria técnica e transformação integrada

Data: 14/11/2026. Projeto analisado: `PersonalFinanceAnalyzer`.

## Resultado e escopo

A revisão entrega código executável em `outputs/PersonalFinanceAnalyzer`, com correções de projeção, validação e persistência, além de um novo sistema visual. A versão ativa é **FastAPI + JavaScript nativo + JSON**, iniciada por `run.bat` → `main.py`. Não é uma planilha nem depende de React, SQLite ou conexão bancária para funcionar.

O núcleo financeiro está em `static/core.js`; a interface, em `static/ui-source.js`; `build_ui.py` gera `static/app.js`. O navegador mantém recuperação em localStorage. O servidor salva o JSON escolhido pelo usuário, com substituição do arquivo e cópia anterior `.json.bak`.

Há três gerações de código: a atual, o backend SQLite em `legacy_main.py`/`app/`, e `aplica_o_principal.py`, que importa dependências ausentes dos requisitos atuais. A especificação antiga descreve funcionalidades que não estão conectadas ao aplicativo ativo. Esses arquivos foram preservados como histórico; não devem ser usados como ponto de entrada. Não houve migração nem alteração de dados financeiros reais.

## 1. Auditoria de código, lógica e bugs

| Prioridade | Evidência / problema | Correção entregue |
|---|---|---|
| Alta | A projeção de dívida usava apenas o primeiro pagamento encontrado no mês. Múltiplos previstos podiam gerar saídas superiores ao principal. | Reserva de todos os pagamentos explícitos pendentes antes de gerar parcelas automáticas. Pagamentos além do horizonte também reservam principal. |
| Alta | `scheduled()` começava as recorrências no mês atual, descartando ocorrências vencidas não confirmadas. | Recorrências são geradas desde o início cadastrado; pendências aparecem a partir de hoje, preservando a data original e o indicador de atraso. |
| Alta | Uma projeção iniciada no futuro incluía novamente realizados já incorporados ao saldo inicial. | Comparação dos realizados com a data inicial da projeção, em lugar de uma referência fixa a hoje. |
| Alta | Resposta de salvamento antigo podia marcar a revisão de outro documento como salva. | Identificador de geração do documento na confirmação de gravação; cancelamento do temporizador ao trocar documento. |
| Média | A normalização acessava listas e linhas antes de conferir sua estrutura. | Verificação estrutural antes da migração; rejeição de tipos monetários, textos e configurações inválidos. |
| Média | Recorrências admitiam fim anterior ao início ou início anterior ao saldo-base da conta. | Validação do intervalo e da data de abertura. |
| Média | Dívidas admitiam compromissos previstos acima do principal. | Limite considera todos os pagamentos vinculados, realizados e previstos. |
| Média | Limite de upload dependia de `Content-Length`. | Contagem real dos bytes recebidos; rejeição acima de 25 MB mesmo em envio por blocos. |
| Média | Corpo inválido e referências quebradas podiam chegar à gravação. | Validação de formato da requisição, identificadores, datas, contas, transferências, compras e vínculos. |
| Média | CSV neutralizava fórmulas removendo o primeiro caractere e não cobria espaços anteriores. | Prefixo de apóstrofo preservando o texto, inclusive quando há espaços antes de `=`, `+`, `-` ou `@`. |
| Média | Falha de localStorage ainda deixava a interface afirmar que havia recuperação. | Estado explícito de recuperação indisponível e orientação de salvar cópia. |
| Baixa | Busca repetida de cartões por compra e de ocorrências por recorrência. | Índice de cartões com `Map` e conjunto de ocorrências com `Set`. |

Exemplo de conservação de dívida: principal de R$ 300, dois pagamentos previstos de R$ 30 e R$ 70 no mesmo mês e outro de R$ 100 em mês posterior deixam somente R$ 100 para gerar automaticamente. A soma futura permanece R$ 300.

**Regra adotada para dívidas:** mês com pagamento explícito fica reservado aos lançamentos do usuário. O saldo residual pode ser distribuído nos próximos meses. O sistema não calcula multa, juros, amortização contratual ou parcelas vencidas do credor. O usuário informa o compromisso que deseja acompanhar.

**Atenção à recorrência após a atualização:** valores antigos não confirmados agora aparecem como atrasados. Isso pode reduzir a projeção exibida, por passar a considerar compromissos antes omitidos. Ajuste o início da regra ao período efetivamente acompanhado; não registre pagamentos anteriores ao saldo-base apenas para limpar a agenda.

### Verificação realizada

- **37 testes JavaScript passaram:** 28 existentes e 9 regressões novas. Cobrem centavos, transferências, VR, parcelamento, faturas, titular versus comprador, dívidas, recorrências e datas.
- **25 testes Python passaram:** 21 existentes e 4 novos, incluindo limite real do corpo, requisição malformada, vínculo inexistente e CSS servido. Parte da suíte existente cobre o backend SQLite legado.
- Bundle regenerado e sintaxe conferida com `node --check`.
- Navegador: abertura, cadastro de conta, saldo de R$ 5.000 no dashboard e inspeção visual do tema escuro; formulário de despesa abriu corretamente. A sessão de prévia ficou indisponível durante a continuação do teste. Não se afirma cobertura visual completa de todas as telas, celular, impressão ou fluxo de pagamento via navegador.
- Um aviso de depreciação vem da combinação instalada Starlette/AnyIO; nenhum teste falhou. Atualizar dependências deve ser uma tarefa separada com teste de compatibilidade.

## 2. Conectividade e integração

### Fluxo atual consolidado

```text
Formulário → change() → validate() → documento em memória
                                     ├─ recuperação no navegador
                                     ├─ renderização de saldos, faturas e relatórios
                                     └─ gravação automática opcional → API → JSON + backup

Compra no cartão → parcelas → faturas → previsão de caixa
Pagamento da fatura → saída na conta + redução da fatura
                    → não soma novamente nas categorias de despesas
Recorrência → agenda prevista → confirmação → lançamento vinculado
Dívida → saldo restante → reserva dos pagamentos explícitos → projeção
```

Os vínculos por identificador já existentes foram preservados. Compras de cartão permanecem fora do saldo bancário até o pagamento. VR continua separado do dinheiro livre. Pessoa que gastou continua independente do titular da conta. O relatório usa o mês da parcela, não necessariamente o mês da compra.

### Automatizações entregues

- Agenda mantém recorrências atrasadas e evita repetir ocorrências confirmadas.
- Previsão de dívida conserva principal mesmo com vários pagamentos cadastrados.
- Dashboard mostra o saldo livre projetado até a mesma data do próximo mês e alerta quando fica negativo.
- Atualização do painel e gravação automática continuam acionadas por cada alteração válida.

### Próximas evoluções recomendadas

| Ordem | Evolução | Critério de conclusão |
|---|---|---|
| 1 | Separar o código legado em uma pasta histórica e atualizar os documentos antigos | Um único comando oficial de execução e documentação sem promessa de funções ausentes. |
| 2 | Esquema versionado único e fixtures compartilhadas entre Python e JS | Mesmo documento aceito ou rejeitado nos dois lados; migração reversível. |
| 3 | Controle de concorrência por revisão/hash de arquivo | Duas abas não sobrescrevem silenciosamente alterações; conflito oferece cópia ou comparação. |
| 4 | Orçamento por categoria e mês | Gasto direto + parcelas atualizam orçamento; pagamento de fatura não duplica gasto. |
| 5 | Metas de economia vinculadas a contas | Reserva não vira despesa; mostrar saldo livre e reservado separadamente. |
| 6 | Importação CSV/OFX com conciliação | Prévia antes de confirmar, chave de duplicidade e classificação de transferência/cartão. |
| 7 | Estornos e ajustes de cartão | Referência à compra e regra explícita de abatimento ou crédito em próxima fatura. |
| 8 | Agregações e paginação | Medir desempenho em documentos grandes e renderizar só a tela ativa. |

Esses itens são planejamento, não funcionalidades entregues. Não foi criada conexão bancária nem automação que efetue pagamentos reais.

### Limitações que permanecem

- A API valida estrutura e diversos vínculos, mas ainda não replica todas as invariantes financeiras do JavaScript. Uso direto da API não equivale à validação completa do cliente.
- A trava de gravação é do processo atual; não resolve conflito lógico entre abas, processos distintos ou sincronização do OneDrive. A última gravação ainda pode vencer.
- JSON e recuperação do navegador não são criptografados. O servidor continua limitado ao computador local.
- Projeção é estimativa: pressupõe pagamento dos compromissos cadastrados. Não inclui despesas desconhecidas nem juros automáticos.
- Compras parceladas importadas ainda precisam de validação mais profunda de integridade de grupo. Valores individuais em centavos são validados, mas não há teto agregado global para documentos extremos.
- Não houve benchmark de 100 mil linhas. A interface ainda recalcula várias telas ao alterar dados.

## 3. Redesign de UI/UX e interatividade

### Identidade visual implementada

Direção: fintech sóbria, superfície limpa, hierarquia clara e verde associado ao MONEI. Fontes locais evitam dependência externa e continuam disponíveis offline.

| Token | Claro | Escuro |
|---|---|---|
| Fundo | `#F4F6F8` | `#0C1715` |
| Superfície | `#FFFFFF` | `#14231F` |
| Texto | `#182D2A` | `#EDF7F1` |
| Texto secundário | `#586D68` | `#ABC1B6` |
| Destaque | `#176B52` | `#A5E0BD` |
| Borda | `#DAE4E0` | `#30483E` |
| Despesa / alerta | `#B53440` | `#FFA6AD` |

- Tipografia: Segoe UI Variable → Segoe UI → system-ui. Corpo-base 14 px; títulos de página 32 px; valores principais 28–32 px; textos auxiliares predominantemente 11–13 px.
- Espaçamento: ritmo de 4/8 px; painéis de 24 px, intervalos de 16–24 px, raios de 10–22 px.
- Valores monetários com algarismos tabulares; melhor leitura de colunas e comparações.
- Os temas Oceano, Ameixa, Areia e Automático continuam disponíveis, usando as mesmas estruturas.

### Layout

1. Navegação lateral com indicação clara de seção ativa.
2. Cabeçalho e estado de arquivo, mantendo a persistência visível.
3. Resumo do próximo mês com saldo projetado e acesso ao planejamento.
4. Ações rápidas de saída, entrada, compra no cartão e compromisso futuro.
5. Indicadores separados de dinheiro, benefício, faturas e gastos.
6. Contas, faturas, categorias, compromissos e projeção em painéis.

No celular, a navegação torna-se horizontal e fixa no topo; os painéis reorganizam as colunas. Tabelas permitem rolagem horizontal. Esse comportamento está implementado, mas falta uma rodada visual em aparelhos/tamanhos reais.

### Microinterações e acessibilidade

- Elevação discreta nos atalhos e transições curtas em barras e controles.
- Fundo desfocado somente atrás de diálogos; conteúdo financeiro mantém superfície legível.
- Foco visível de teclado, link para pular navegação e `aria-current` na seção ativa.
- Preferência de redução de movimento do sistema respeitada, além da opção interna já existente.
- Botões principais com altura mínima de 42 px e formulários mais espaçosos.
- Erros e negativos continuam identificados por texto/valor, além da cor.

### Código pronto

- `static/redesign.css`: tokens, componentes, responsividade e acessibilidade.
- `static/index.html`: novo painel, link de navegação e carregamento do CSS.
- `static/ui-source.js`: resumo dinâmico, estado do arquivo e integração dos controles.
- `static/core.js`: regras financeiras corrigidas.
- `static/app.js`: distribuição já regenerada.

Não é necessário instalar uma biblioteca de UI ou migrar o projeto para usar a revisão.

## Aplicação e continuidade

Abra `PersonalFinanceAnalyzer/run.bat` na pasta entregue. Uma cópia nova sem `.venv` instala os requisitos na primeira execução; a pasta original já contém ambiente instalado. Importe uma cópia do seu JSON e confira conta, saldo-base, faturas e recorrências antes de ativar gravação automática nesse arquivo.

Para desenvolvimento, execute `build_ui.py` sempre que editar os fontes JavaScript. Depois, execute `node tests/test_json_core.mjs` e `python -m pytest -q` no ambiente do projeto. Os arquivos de dados não fazem parte desta entrega.
