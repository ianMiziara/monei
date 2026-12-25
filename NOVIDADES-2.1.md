# MONEI 2.1: o que mudou

O formato do arquivo é o mesmo da 2.0. Nada é convertido e nenhuma conta mudou.

## Corrigido
- **"Dá para pagar" podia enganar.** A tela olhava só o saldo no fim dos 30 dias. Agora ela acompanha dia a dia e avisa quando o dinheiro falta no meio do caminho, com a data e o valor.
- **CSV de banco com linhas antes da tabela** (agência, conta, período) não importava nada.
- **CSV do Nubank** perdia o nome da compra (coluna `title`) e gravava "Lançamento importado".
- **Categoria sugerida errada**: "Gasolina" virava Moradia, "Mercado Livre" virava Mercado e "Uber Eats" virava Transporte.
- Trocar de tela mantinha a rolagem da tela anterior.
- Com "Ocultar valores" ligado, as barras e porcentagens dos cartões ainda apareciam.
- Parcela prevista de dívida mostrava "Não informado" no lugar da pessoa.

## Novo
- **Entra direto onde você parou.** F5, voltar e avançar funcionam. Se o arquivo mudou fora do navegador, o MONEI avisa antes de abrir.
- **Importar fatura do cartão (CSV ou OFX)** em Cartões. Pagamentos e estornos ficam de fora, e compras que já estão na fatura vêm desmarcadas.
- **Voltar a uma cópia anterior** em Mais → Escolher arquivo ou pasta. Mostra o que há na cópia antes de confirmar e dá para desfazer.
- **Movimentos da meta**: veja e exclua o que foi guardado ou retirado por engano.

## Limites conhecidos
- Estorno de cartão ainda não é registrado: a importação só o deixa de fora.
- Na fatura importada, cada linha vira uma compra à vista naquela fatura. As parcelas futuras de uma compra parcelada não são criadas.
