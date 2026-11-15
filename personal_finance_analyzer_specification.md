# Personal Finance Analyzer (PFA) - Planejamento Técnico e Arquitetural

Este documento detalha o planejamento completo, arquitetura, esquema de banco de dados e especificações de implementação para o **Personal Finance Analyzer**, sistema web local de controle e inteligência financeira pessoal.

---

## 1. Arquitetura do Sistema e Tecnologias

Para garantir portabilidade, funcionamento totalmente offline, persistência robusta e facilidade de execução com comando único, adotaremos uma arquitetura monolítica modular moderna:

* **Backend / Servidor:** **Python 3.11+** com **FastAPI** (alta performance, tipagem estática robusta com Pydantic, documentação automática via Swagger/OpenAPI).
* **Banco de Dados:** **SQLite** (armazenamento local em arquivo único `pfa_database.db`, suporte a transações ACID essenciais para precisão financeira).
* **Processamento de Dados & Relatórios:** **Pandas** (análises financeiras, comparações mensais) e **ReportLab** (geração de relatórios PDF profissionais customizados).
* **Frontend:** **HTML5, Tailwind CSS** (via CDN para carregamento rápido offline ou arquivo estático) e **Alpine.js** (reatividade leve no navegador sem complexidade de build tools como Webpack/Vite) integrado com **Chart.js** para gráficos interativos.
* **Importação/Exportação:** Bibliotecas nativas em Python (`csv`, `openpyxl` para XLSX, e parser personalizado para arquivos OFX).

### Estrutura de Diretórios do Projeto
```text
personal_finance_analyzer/
│
├── data/                  # Armazena o banco SQLite e backups automáticos
├── reports/               # Relatórios em PDF gerados (organizados por Ano/Mês)
├── static/                # Arquivos CSS/JS locais adicionais (se necessário)
├── templates/             # Arquivos HTML da interface web
├── modules/               # Módulos de negócio (Transações, Contas, Importação, IA)
│   ├── database.py        # Conexão e migrações SQLite
│   ├── calculations.py    # Motor de cálculo financeiro e regras anti-duplicidade
│   ├── importer.py        # Processador de arquivos CSV, OFX e XLSX
│   └── pdf_generator.py   # Gerador de relatórios em PDF com ReportLab
├── main.py                # Aplicação FastAPI principal e rotas da API
├── requirements.txt       # Dependências do projeto
├── run.bat / run.sh       # Script de inicialização em comando único
└── README.md              # Documentação de instalação e uso
```

---

## 2. Estrutura do Banco de Dados (SQLite)

O banco de dados foi projetado para garantir rastreabilidade total, separação rigorosa entre contas, cartões, faturas e lançamentos, evitando qualquer duplicidade em transferências.

### 2.1. Tabela: `accounts` (Contas e Carteiras)
Armazena contas correntes, poupanças, dinheiro em espécie, carteiras digitais e cartões de crédito.
* `id` (INTEGER, PK)
* `name` (TEXT, NOT NULL)
* `institution` (TEXT) - Ex: Banco do Brasil, Nubank, Espécie
* `type` (TEXT, NOT NULL) - `checking`, `savings`, `wallet`, `digital`, `credit_card`, `other`
* `initial_balance` (REAL, DEFAULT 0.0)
* `credit_limit` (REAL, NULL) - Específico para cartões de crédito
* `closing_day` (INTEGER, NULL) - Dia de fechamento da fatura
* `due_day` (INTEGER, NULL) - Dia de vencimento da fatura
* `created_at` (TIMESTAMP)

### 2.2. Tabela: `categories` e `subcategories`
Organização hierárquica das movimentações.
* `categories`: `id`, `name`, `type` (`expense`, `income`)
* `subcategories`: `id`, `category_id` (FK), `name`

### 2.3. Tabela: `transactions` (Lançamentos Financeiros)
O coração do sistema. Cada movimentação, seja receita, despesa ou transferência, passa por aqui.
* `id` (INTEGER, PK)
* `description` (TEXT, NOT NULL)
* `amount` (REAL, NOT NULL)
* `date` (DATE, NOT NULL) - Data da movimentação
* `due_date` (DATE, NULL) - Data de vencimento
* `type` (TEXT, NOT NULL) - `income` (receita), `expense` (despesa), `transfer` (transferência)
* `category_id` (INTEGER, FK, NULL)
* `subcategory_id` (INTEGER, FK, NULL)
* `account_id` (INTEGER, FK, NOT NULL)
* `destination_account_id` (INTEGER, FK, NULL) - Usado exclusivamente para transferências entre contas próprias
* `payment_method` (TEXT) - `pix`, `credit_card`, `debit_card`, `cash`, `boleto`, `transfer`
* `status` (TEXT, NOT NULL) - `paid`, `pending`, `received`, `overdue`
* `is_recurring` (BOOLEAN, DEFAULT 0)
* `installment_group_id` (TEXT, NULL) - Agrupa parcelas de compras parceladas (ex: UUID)
* `installment_current` (INTEGER, NULL) - Ex: Parcela 3 de 12
* `installment_total` (INTEGER, NULL)
* `establishment` (TEXT, NULL) - Nome do estabelecimento comercial
* `notes` (TEXT, NULL)
* `receipt_path` (TEXT, NULL) - Caminho local para o comprovante anexado
* `created_at` (TIMESTAMP)

### 2.4. Tabela: `receivables` (Valores a Receber)
Acompanhamento dedicado de empréstimos a terceiros, reembolsos e rendas pendentes.
* `id` (INTEGER, PK)
* `origin_or_person` (TEXT, NOT NULL)
* `amount` (REAL, NOT NULL)
* `expected_date` (DATE, NOT NULL)
* `effective_date` (DATE, NULL)
* `status` (TEXT, NOT NULL) - `pending`, `received`, `overdue`
* `description` (TEXT)
* `created_at` (TIMESTAMP)

### 2.5. Tabela: `budgets` (Planejamento e Orçamentos)
Limites de gastos por categoria e mês.
* `id` (INTEGER, PK)
* `category_id` (INTEGER, FK)
* `month_year` (TEXT, NOT NULL) - Formato `YYYY-MM`
* `limit_amount` (REAL, NOT NULL)

---

## 3. Regras de Negócio e Cálculos Financeiros

Para atender rigorosamente aos requisitos do projeto, estabelecemos as seguintes regras computacionais:

1. **Isolamento de Transferências:**
   * Quando uma transação do tipo `transfer` é registrada entre a Conta A e a Conta B, o motor financeiro debita da Conta A e credita na Conta B, porém **ignora** essa transação nos totalizadores de Receita e Despesa Mensal, evitando distorções no resultado operacional.
2. **Cálculo de Saldo das Contas:**
   * $SaldoAtual = SaldoInicial + \sum(Receitas) - \sum(Despesas) + \sum(TransferenciasEntrada) - \sum(TransferenciasSaida)$
3. **Gestão de Cartões de Crédito e Faturas:**
   * Compras parceladas geram registros individuais por parcela vinculados ao `installment_group_id`. O pagamento da fatura do cartão é uma liquidação global do período, impedindo que o lançamento individual da compra e o pagamento da fatura sejam somados em dobro como despesas.
4. **Tratamento Anti-Duplicidade na Importação:**
   * O módulo de importação (CSV/OFX/XLSX) gera uma assinatura única baseada em: `Data + Valor + Descrição Normalizada`. Antes de inserir na base, o sistema cruza essa assinatura com os lançamentos existentes, sinalizando duplicatas pendentes de confirmação manual pelo usuário.

---

## 4. Implementação do Código do Sistema

Abaixo encontra-se o código completo do sistema em arquivos estruturados.

### 4.1. Dependências do Projeto (`requirements.txt`)
```markdown:Dependências:requirements.txt
fastapi==0.110.0
uvicorn==0.28.0
pandas==2.2.1
openpyxl==3.1.2
reportlab==4.1.0
pydantic==2.6.4