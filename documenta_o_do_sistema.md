# Personal Finance Analyzer

Sistema web local e privado de controle e inteligência financeira pessoal.

## Requisitos
- Python 3.11 ou superior instalado na máquina.

## Como Executar
1. Descompacte o projeto em uma pasta na sua máquina.
2. Dê um duplo clique no arquivo `run.bat` (Windows) ou execute no terminal:
   ```bash
   pip install -r requirements.txt
   uvicorn main:app --reload
   ```
3. Acesse no seu navegador: `http://127.0.0.1:8000`

## Funcionalidades Principais
- **Banco de Dados SQLite Local:** Seus dados ficam armazenados exclusivamente na pasta `data/`.
- **Zero Dependência de Nuvem:** Funciona 100% offline sem envio de informações para terceiros.
- **Resumo Financeiro e Indicadores:** Saldo consolidado, receitas, despesas e taxa de economia.
- **Rastreabilidade Absoluta:** Cada centavo categorizado e vinculado à conta de origem.
- **Relatórios Automatizados:** Geração de relatórios mensais organizados em pastas locais.