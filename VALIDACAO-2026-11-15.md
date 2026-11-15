# Validação complementar — 15/11/2026

Pacote: MONEI portátil corrigido. Teste em origem local isolada, usando somente dados fictícios.

## Fluxo integrado confirmado no navegador

1. Cadastro de conta com R$ 5.000,00.
2. Despesa de mercado de R$ 125,50: saldo passou a R$ 4.874,50.
3. Cadastro de cartão com final 0042, preservando zeros à esquerda.
4. Compra de R$ 1.000 em quatro parcelas, com primeira fatura em novembro de 2026.
5. Pagamento da primeira fatura de R$ 250 pela conta escolhida.
6. Dashboard: saldo R$ 4.624,50, gastos do mês R$ 375,50 e fatura do mês zerada.
7. Três faturas futuras de R$ 250 permaneceram na agenda; projeção terminou em R$ 3.874,50 após a última parcela.

O pagamento não duplicou a despesa: o relatório somou mercado e parcela, e o saldo bancário descontou mercado e pagamento uma única vez.

## Visual

- Dashboard claro inspecionado em desktop.
- Dashboard inspecionado em viewport de 390 × 844 pixels.
- Largura da página = largura do viewport = 390 px; sem transbordamento horizontal global.
- Navegação horizontal no celular e painéis reorganizados corretamente no trecho inspecionado.
- Capturas: MONEI-validacao-desktop.png e MONEI-validacao-celular.png.

## Limites da verificação

O teste de gravação via interface encontrou timeout da ferramenta de navegador ao abrir a confirmação nativa. Não foi considerado aprovado. A gravação e o backup são cobertos por testes da API. A revisão não afirma cobertura visual de todas as telas, impressão ou todos os tamanhos de dispositivo.

Nenhum dado financeiro real foi usado ou alterado. Não houve alteração de regras ou código nesta rodada, somente validação e atualização desta documentação.
