# MONEI 1.0 — revisão integrada

Entrega de 15/11/2026. Esta revisão substitui as conclusões anteriores sobre as limitações corrigidas abaixo. O aplicativo continua local, sem login nem comunicação com bancos.

## O que mudou

### Proteção dos dados

- **Conflitos de gravação:** o servidor compara a impressão SHA-256 do arquivo com a versão conhecida pela interface. Se outra aba ou programa alterar o arquivo, retorna conflito e preserva o arquivo existente. A tela mantém o aviso e oferece salvar uma cópia separada.
- **Confirmação de destino:** escolher um arquivo existente exige confirmar sua substituição no próprio aplicativo. O arquivo anterior fica em `.json.bak`.
- **Gravação e backup:** ambos são preparados em arquivos temporários, sincronizados e substituídos no destino. Uma falha ao preparar o backup impede a substituição do documento.
- **Fila de gravação:** pedidos simultâneos da mesma interface aguardam a operação em andamento. Novas revisões são gravadas em seguida; respostas antigas não marcam outro documento como salvo.
- **Recuperação consistente:** documento, destino e impressão do arquivo ficam juntos no registro de recuperação do navegador. Uma recuperação antiga sem essa referência não ganha autorização implícita para sobrescrever um arquivo.
- **Exportação honesta:** baixar uma cópia não marca como gravado o arquivo configurado no salvamento automático.
- **Falhas visíveis:** timeout de requisição, conflito e erro de gravação aparecem no estado do arquivo; não apenas em uma mensagem temporária.

### Regras financeiras

- Nova validação dedicada no servidor: pessoas, contas, datas, vínculos, transferências, cartões, faturas, dívidas, recorrências e orçamentos.
- Grupos de parcelas precisam estar completos, numerados em sequência e em meses consecutivos, com comprador e cartão coerentes.
- Pagamentos superiores à fatura ou à dívida são rejeitados também pela API.
- Ocorrências de recorrência precisam corresponder ao intervalo, ao dia e ao tipo da regra cadastrada.
- Soma monetária absoluta do documento limitada a 9 trilhões de centavos, preservando margem segura para aritmética inteira em JavaScript. É um limite conservador sobre os campos monetários, não o patrimônio do usuário.
- Datas anteriores a 1900 são rejeitadas.
- Lançamentos com data futura não aparecem como dinheiro já recebido ou gasto realizado no relatório; continuam na projeção. Parcelas de cartão seguem sendo atribuídas ao mês da fatura.
- Categorias que coincidem com nomes de propriedades JavaScript, como `constructor`, são somadas corretamente.
- Importação de pessoas legadas não gera identificadores em colisão com perfis existentes.
- Valores como `R$ 1.234,56`, `1234,56` e `1234.56` são aceitos. Formatos ambíguos, como `1.234` sem centavos, continuam sendo rejeitados.

### Planejamento útil

**Orçamentos por categoria**, em Planejar o futuro:

1. Selecione mês e categoria.
2. Informe o limite desejado.
3. Veja gasto acumulado, valor disponível ou excedente e indicação de aproximação do limite.

O gasto combina despesas diretas e parcelas do mês. O pagamento da fatura não conta novamente. O orçamento não retira nem reserva dinheiro da conta. Nesta versão, o limite é da casa inteira, e precisa ser cadastrado por mês; não há repetição automática de orçamento nem limite por pessoa.

### Interface e uso diário

- Confirmações de exclusão, troca de documento e destino de gravação usam diálogo acessível dentro do aplicativo, com Cancelar como foco inicial.
- Botão para ocultar visualmente valores dos painéis e tabelas. Não é criptografia nem proteção contra inspeção do documento, exportação ou leitura dos campos de formulário.
- Lista de lançamentos com páginas de 50 linhas, mantendo os filtros sobre a lista completa.
- Busca com pequeno atraso de 160 ms e atualização somente da lista de lançamentos.
- Foco de teclado acompanha o título da seção ao navegar.
- Teclado decimal sugerido nos campos monetários de dispositivos móveis.
- Orçamentos e ações responsivos, com inspeção em desktop e viewport de 390 × 844.
- Mantidos os temas, atalhos, desfazer, separação do VR e atribuição por pessoa.

## Evidências de qualidade

**85 testes automatizados passaram: 45 JavaScript e 40 Python.** A suíte Python inclui os testes de regressão do backend legado existente; `pytest.ini` impede coletar por engano testes internos das bibliotecas embarcadas. Há um aviso de depreciação de Starlette/AnyIO, sem falha nos testes.

Testes de navegador com dados fictícios:

- Cadastro de conta, despesa e orçamento.
- Limite de R$ 100 com gasto de R$ 125,50 mostrou excedente de R$ 25,50; edição para R$ 200 mostrou R$ 74,50 disponíveis.
- Escolha de destino, confirmação, gravação real, atualização automática e backup verificados no disco.
- Recarregamento e recuperação do documento e do orçamento.
- Alteração externa controlada do JSON: tentativa de gravação foi bloqueada, com aviso persistente.
- Ocultação visual dos valores e layout responsivo inspecionados.
- 51 lançamentos: 50 linhas na primeira página, uma na segunda, busca retornando uma linha e todos os 51 presentes no JSON gravado.

Medição indicativa, uma execução local do núcleo com 10.000 lançamentos sintéticos: validação 45,93 ms; relatório 4,02 ms; projeção de 12 meses 1,42 ms. Não é benchmark de navegador nem garantia de desempenho em outras máquinas. Relatórios e compras ainda não têm paginação; não foi certificado comportamento com 100 mil itens.

## Como atualizar

1. Na versão antiga, salve uma cópia do seu JSON e confirme que o arquivo existe.
2. Extraia **MONEI-1.0-portatil.zip** em uma pasta nova. Não execute de dentro do ZIP.
3. Abra `run.bat` e mantenha a janela aberta durante o uso.
4. Clique em **Abrir arquivo** e selecione a cópia do seu JSON.
5. Confira saldos, faturas e compromissos. Em **Onde salvar**, escolha preferencialmente um novo arquivo para começar.

O pacote contém Python e dependências; não exige o comando `py` nem instalação de Python no Windows. Os dados de teste não estão incluídos. A versão anterior continua disponível no pacote entregue anteriormente.

Arquivos antigos bem formados continuam compatíveis. Documentos com parcelas incompletas, vínculos inválidos ou datas inconsistentes agora são rejeitados, em vez de gerar resultados potencialmente incorretos. Não houve tentativa de corrigir automaticamente ou reescrever dados financeiros reais.

## Limites e próximos investimentos

- Use uma execução do servidor por arquivo. A comparação de versão e a trava protegem as abas atendidas pelo mesmo processo; não são uma transação distribuída contra dois servidores ou um editor externo escrevendo exatamente durante a substituição. Para uso concorrente real, o próximo passo é um repositório transacional único.
- JSON e recuperação do navegador não são criptografados. O backup `.json.bak` contém somente a versão anterior; mantenha cópias históricas próprias.
- JavaScript e Python continuam tendo validadores separados. Há testes das invariantes adicionadas, mas não uma prova de equivalência de todo documento possível. A próxima evolução arquitetural é um contrato formal e um corpus compartilhado de casos de compatibilidade.
- Alterar uma regra recorrente já usada pode ser recusado se invalidar ocorrências históricas. Versionamento de regras é uma evolução futura.
- Metas com dinheiro reservado, estornos de cartão, importação CSV/OFX com conciliação e criptografia são trabalhos futuros, não funções desta entrega.
- O runtime portátil é fixo. Atualizações do Python e das dependências precisam de nova distribuição testada. Não foram feitas atualizações indiscriminadas de bibliotecas nesta revisão.
- Não houve validação com seus dados reais, certificação completa de acessibilidade nem conferência de impressão de todas as telas.

## Arquitetura e manutenção

`run.bat` → `start_monei.py` → `main.py`; regras do servidor em `app/json_validation.py`; cálculos em `static/core.js`; interface em `static/ui-source.js`; estilos em `static/style.css` e `static/redesign.css`.

Após editar JavaScript, execute `runtime\python.exe build_ui.py`. Para verificar: `runtime\python.exe -m pytest` e `node tests/test_json_core.mjs` (Node é necessário somente para os testes JavaScript, não para usar o aplicativo).

Os módulos SQLite e protótipos anteriores continuam preservados como histórico de código e regressão. Não são o ponto de entrada da versão atual. Os relatórios antigos são históricos; este documento descreve a entrega 1.0.
