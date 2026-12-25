# MONEI 2.2: finanças da casa

## Abrir

1. Extraia o ZIP inteiro em uma pasta do Windows 64 bits.
2. Abra run.bat e mantenha a janela aberta durante o uso.
3. O navegador abrirá no endereço local mostrado no terminal.

Python e dependências já estão em runtime/. Não é preciso instalar Python.
Erros de inicialização ficam em inicializacao.log. Não execute de dentro do ZIP.

## Seus dados

O pé do menu lateral (no celular, o topo da tela) diz sempre onde os dados estão: "Salvo às HH:MM"
com o nome do arquivo, ou "Só neste navegador". Uma faixa grande só aparece quando é preciso agir:
sem arquivo escolhido ou falha ao salvar.
Cada salvamento grava também uma cópia datada em `MONEI-backups/`, ao lado do arquivo
(mantém as 30 mais recentes e uma por dia nos últimos 60 dias), além do `.json.bak`.
Arquivos do formato antigo (versão 1) são convertidos sozinhos para a versão 2; antes da
primeira gravação o original fica guardado como `<nome>.formato-antigo-v1.json`.
Se o arquivo for alterado por outra aba ou programa, a gravação será bloqueada.

Para voltar a uma dessas cópias: Arquivo → Escolher onde salvar → Voltar a uma cópia anterior.

## Novidades

- 2.2: visual novo em todas as telas, com a linha do mês no Início e versão para celular. Leia NOVIDADES-2.2.md.
- 2.1: aviso do dia mais apertado, importação de fatura do cartão, retorno a cópias anteriores. Leia NOVIDADES-2.1.md.
- 2.0: metas, limites, divisão entre pessoas, importação de extrato. Leia NOVIDADES-2.0.md.

## Novidades da versão 1.1

- Aviso antes de descartar formulários alterados por Esc, X ou Cancelar.
- Conta prevista do cartão opcional; origem obrigatória ao pagar, incluindo dinheiro vivo.
- Lista de temas no cabeçalho e na tela de boas-vindas, com cinco novas paletas.
- Leia NOVIDADES-1.1.md para detalhes e testes.

## Funcionalidades anteriores

- Orçamentos mensais por categoria em Planejar o futuro.
- Validação de parcelas, faturas, dívidas e vínculos também no servidor.
- Proteção contra gravação desatualizada e recuperação com referência de versão.
- Confirmações dentro do aplicativo, opção de ocultar valores e paginação.
- Valores monetários no formato R$ 1.234,56.

Leia MONEI-1.0-REVISAO.md para detalhes, testes e limitações.

## Desenvolvimento

runtime\python.exe build_ui.py
node tests/test_scenario.mjs
runtime\python.exe -m pytest
node tests/test_json_core.mjs

O ponto de entrada oficial é main.py. legacy_main.py, app/finance.py,
app/database.py e o protótipo aplica_o_principal.py são código histórico;
não iniciam a interface atual. Documentos anteriores à revisão 1.0 são históricos.

## Executar a partir do código-fonte

A pasta `runtime/` pertence à distribuição portátil e não é incluída no Git.
Para executar este repositório no Windows, instale Python 3.12 e, na pasta do projeto, rode:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe build_ui.py
.\run.bat
```

Para executar os testes Python:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

Os testes JavaScript requerem Node.js: `node tests/test_json_core.mjs` e `node tests/test_scenario.mjs` (cenário completo conferido à mão; rode antes do pytest).

`node tests/ui_smoke.cjs` abre o aplicativo num navegador e percorre os fluxos principais com dados
fictícios, numa pasta temporária. Precisa do Playwright, que é opcional.

Depois de editar qualquer arquivo em `static/ui/` ou `static/core.js`, rode `build_ui.py`: ele gera `static/app.js`.

O visual fica todo em `static/style.css`: as cores de cada tema são variáveis no começo do arquivo.
A linha do mês é desenhada por `static/ui/day-line.js`. A fonte Schibsted Grotesk vai junto em
`static/fonts/` (licença SIL OFL 1.1), então nada é baixado da internet.
