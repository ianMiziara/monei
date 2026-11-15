# MONEI 1.1

## Proteção dos formulários

Esc, X e Cancelar verificam se o formulário foi alterado. Havendo alterações não salvas, aparece **Continuar preenchendo** ou **Descartar alterações**. A primeira opção recebe o foco. Pressionar Esc no próprio aviso equivale a continuar, preservando os campos.

A proteção é compartilhada pelos cadastros de contas, pessoas, cartões, compras, lançamentos, dívidas, recorrências, orçamentos e pagamentos, além do campo de destino do arquivo. Trocar de um lançamento para compra no crédito também respeita a proteção. Formulários sem alterações fecham normalmente; salvar com sucesso não pede confirmação de descarte.

O fechamento da aba passa a considerar também formulários alterados, usando o aviso padrão permitido pelo navegador. Isso não é armazenamento permanente de rascunhos: descartar explicitamente ou encerrar o navegador à força pode perder um cadastro ainda não salvo.

## Cartões e pagamentos

- No cartão, **Conta prevista para pagar (opcional)** oferece **Escolher só no pagamento**, sem a antiga indicação contraditória de obrigatoriedade.
- Uma conta prevista serve ao planejamento. Abrir um novo pagamento exige escolher a origem, inclusive pelos atalhos da visão geral ou da agenda.
- A seleção obrigatória aceita conta bancária ou carteira de dinheiro vivo. Benefícios como VR continuam fora dessa seleção.
- Para usar dinheiro em espécie, cadastre a carteira pelo atalho **Dinheiro vivo**, em **Saldos e contas**. O pagamento reduz o saldo dessa carteira e abate a fatura uma única vez.

## Temas

O botão que apenas alternava claro/escuro foi substituído por uma lista no cabeçalho e na tela de boas-vindas. É possível ir de Oceano para Jardim e voltar sem abrir Configurações.

Novos temas: **Rosa**, **Lavanda**, **Pôr do sol**, **Grafite** e **Meia-noite**. Ao todo são dez paletas e a opção Automático. Todas aparecem também em Configurações, e a escolha é lembrada neste navegador.

## Verificação

- 47 testes do núcleo JavaScript e 40 testes Python passaram.
- Testes de navegador verificaram proteção por Esc, X e Cancelar, continuidade com os campos preservados e descarte explícito nos diferentes cadastros.
- Cartão salvo sem conta prevista; pagamento sem origem bloqueado; pagamento de R$ 50 em dinheiro vivo reduziu somente a carteira de R$ 200 para R$ 150.
- Atalho do dashboard abriu pagamento com origem vazia mesmo com uma conta prevista configurada.
- Troca Oceano → Jardim → Oceano, cinco novas paletas e persistência após recarregamento verificadas.
- Aviso de descarte inspecionado em desktop e viewport de 390 × 844 pixels.

## Atualizar

Salve uma cópia do JSON na versão atual. Extraia o novo ZIP em uma pasta nova, execute `run.bat` e use **Abrir arquivo** para importar seu JSON. Python continua incluído no pacote. Nenhum dado financeiro real foi modificado durante os testes.
