# MONEI 2.0 — o que mudou

A matemática central foi preservada (transferência não é gasto, VR separado do dinheiro livre,
cartão parcelado sem contagem dupla, projeção). Os 47 testes antigos continuam passando sem alteração.

## Confiança
1. **Datas da fatura**: regra única — compra antes do dia de fechamento entra no ciclo que fecha naquele mês; no dia do fechamento ou depois, no seguinte. Se o vencimento é maior que o fechamento, vence no mesmo mês; senão, no mês seguinte. Dias 29/30/31 viram o último dia de meses curtos. Todas as telas mostram “Fecha 25/10 · Vence 05/11” e o período de compras da fatura. (Também corrige um caso em que dois ciclos caíam na mesma fatura, ex.: fecha 28 e vence 30 em fevereiro.)
2. **Estado dos dados**: faixa permanente “✓ Salvo no arquivo X às HH:MM” ou “⚠️ Só neste navegador — se limpar o navegador, perde tudo” com botão para salvar. Cópia datada em `MONEI-backups/` a cada salvamento. Barra superior: Salvar, Abrir e “Mais”.
3. **Ocultar valores**: o texto vira “R$ ••••” de verdade (página, leitor de tela, copiar/colar, listas de contas). Gráficos ficam ocultos.
4. **Primeiro uso** em 4 passos: conta → cartão (opcional) → primeiro lançamento → onde salvar. Sem conta, nenhum formulário de lançamento abre.

## Organização
5. Categorias de saída e de entrada separadas, com tela própria (criar, editar, excluir movendo os itens, ícone e cor). Renomear atualiza lançamentos, compras, recorrências e orçamentos. Lançamento ganha observação e etiquetas (busca por `#etiqueta`).
6. “Próximos 30 dias” no lugar de “Seu próximo mês”. Totais dos lançamentos em “Já aconteceu” e “Incluindo previstos”. Data futura nasce como previsto. A visão geral separa Faturas, Contas que se repetem, Parcelas de dívidas e Outros previstos.
7. Recorrência única: “Repetir todo mês” no lançamento cria a mesma “conta que se repete” do Planejar. Editar/excluir oferece “Só esta”, “Esta e as próximas” ou “Todas”.
8. Pessoa no lançamento (“Para quem foi esse gasto?”), divisão em partes iguais e “Quem deve pra quem” com registro de acertos.

## Valor
9. Metas/cofrinhos com valor-alvo, prazo, barra de progresso e quanto guardar por mês.
10. Limite do cartão com barra verde → âmbar (80%) → vermelho (100%) e aviso antes de salvar compra que estoura.
11. Relatórios: comparativo dos últimos 6 meses (entradas, saídas, resultado, variação %), gastos por categoria com cores, explicação de “saldo no fim do mês” (com VR) × “dinheiro livre” (sem VR), valores com +/−, sem descrição duplicada.
12. Dívidas: % quitado, parcelas restantes, data de quitação, juros opcionais. Cada pagamento quita a próxima parcela e o vencimento avança; a lista mostra a qual mês cada pagamento pertence.
13. Orçamento: barra âmbar em 80% e vermelha acima de 100%, aviso ao lançar gasto que estoura, opção de acumular a sobra para o mês seguinte.

## Acabamento
14. Exclusões dizem o item e o valor (“Excluir “Mercado” R$ 800,00?”) com botão vermelho.
15. Gráfico com eixo, linha do zero e barras proporcionais (negativas para baixo). Textos auxiliares mais escuros e maiores.
16. “Para qual conta vai o dinheiro”, foco no limite ao criar orçamento, aviso de “não salvo” só quando algo foi digitado.
17. A agenda mostra o valor com sinal em todos os compromissos.
18. Importar extrato OFX ou CSV (Mais → Importar extrato): prévia, duplicados desmarcados, linhas antes do saldo inicial bloqueadas, categoria sugerida.

## Formato do arquivo
Versão 2. Arquivos da versão 1 são convertidos automaticamente sem alterar valores; o original fica em `<nome>.formato-antigo-v1.json` antes da primeira gravação.

## Testes
- `node tests/test_scenario.mjs` — cenário completo conferido à mão (conta, salário, gasto, transferência, VR, cartão parcelado, pagamento parcial de fatura, orçamento, conta fixa, dívida, divisão, meta, importação, migração).
- `node tests/test_json_core.mjs` e `python -m pytest`.

## Correções da revisão (antes do merge)

- **Lançamentos mostra tudo do período**: lançamentos avulsos, ocorrências de recorrência, parcelas de cartão (no mês da fatura) e previstos (inclusive parcelas de dívida), cada um com selo do tipo. Totais, busca (descrição, observação, #etiqueta) e filtros (período, categoria, conta/cartão, pessoa, situação) valem para todos. Pagamento de fatura aparece na lista, mas não soma em Saídas (as compras já contam pelas parcelas). Editar uma recorrência pela lista pergunta "só esta / esta e as próximas / todas"; parcela de cartão leva para a fatura, sem edição ali.
- **Relatórios**: variação contra mês anterior zerado mostra a diferença em reais (ex.: "+R$ 330,00").
- **Metas**: um aporte por mês, do mês atual até o mês anterior ao prazo (dez/2026 → dez/2027 = 12 aportes de R$ 100). A tela mostra "12 aportes mensais (de dez/26 a nov/27)".
- **Faturas pagas no mês**: a tela diz que conta pela data do pagamento.
- **Importação**: linhas repetidas dentro do próprio arquivo também vêm desmarcadas. Teste com um CSV fictício (`tests/fixtures/extrato-ficticio.csv`).
