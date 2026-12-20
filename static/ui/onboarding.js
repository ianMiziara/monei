// Primeiro uso em 4 passos: conta → cartão (opcional) → primeiro lançamento → onde salvar.
let onboarding = null;
const ONBOARDING_STEPS = ['Sua conta', 'Cartão', 'Primeiro lançamento', 'Onde salvar'];

function onboardingActive() {
  return Boolean(onboarding);
}

function startOnboarding(step) {
  onboarding = { step: step ?? (doc.accounts.length ? 1 : 0) };
  showOnboarding();
}

function showOnboarding() {
  if (!onboarding) return;
  const dialog = $('#onboarding');
  const steps = $('#onboarding-steps');
  steps.replaceChildren();
  ONBOARDING_STEPS.forEach((name, i) => {
    const li = el('li', name, i < onboarding.step ? 'done' : i === onboarding.step ? 'current' : '');
    if (i === onboarding.step) li.setAttribute('aria-current', 'step');
    steps.append(li);
  });
  const body = $('#onboarding-body');
  body.replaceChildren();
  const title = el('h2', '', 'onboarding-title');
  title.id = 'onboarding-title';
  const text = el('p');
  const actions = el('div', undefined, 'onboarding-actions');
  const go = fn => () => { dialog.close(); fn(); };
  if (onboarding.step === 0) {
    title.textContent = '1. Onde está seu dinheiro?';
    text.textContent = 'Cadastre a conta que você mais usa (banco, carteira digital ou dinheiro vivo) e quanto tem nela hoje. Depois você pode adicionar outras, inclusive o vale-refeição.';
    actions.append(button('Cadastrar minha primeira conta', go(() => edit('account')), 'primary'));
    const presets = el('div', undefined, 'account-presets');
    presets.append(el('span', 'Ou comece por:'));
    for (const [name, kind] of [['Nubank', 'bank'], ['Itaú', 'bank'], ['PicPay', 'bank'], ['Dinheiro vivo', 'cash']]) presets.append(button(name, go(() => edit('account', null, { name, kind })), 'quiet'));
    body.append(title, text, actions, presets);
  } else if (onboarding.step === 1) {
    title.textContent = '2. Você usa cartão de crédito?';
    text.textContent = 'Com o cartão cadastrado, o MONEI separa cada compra na fatura certa e avisa quando você chega perto do limite. Se não usa, pode pular.';
    actions.append(button('Cadastrar um cartão', go(() => edit('card')), 'primary'), button('Não uso cartão / pular', () => { onboarding.step = 2; showOnboarding(); }, 'quiet'));
    body.append(title, text, actions);
  } else if (onboarding.step === 2) {
    title.textContent = '3. Registre seu primeiro lançamento';
    text.textContent = 'Um gasto de hoje, o salário que entrou ou uma conta que vai vencer. Datas futuras ficam como “previsto” e não mexem no saldo de hoje.';
    actions.append(button('− Registrar um gasto', go(() => edit('entry', null, { type: 'expense' })), 'primary'), button('+ Registrar uma entrada', go(() => edit('entry', null, { type: 'income' })), 'quiet'));
    if (doc.cards.length) actions.append(button('▰ Compra no cartão', go(() => edit('purchase')), 'quiet'));
    actions.append(button('Pular', () => { onboarding.step = 3; showOnboarding(); }, 'text-btn'));
    body.append(title, text, actions);
  } else {
    title.textContent = '4. Onde guardar seus dados?';
    text.textContent = 'O mais seguro é salvar num arquivo do seu PC: cada alteração é gravada sozinha e uma cópia datada fica guardada a cada salvamento.';
    const warn = el('p', '⚠️ Se escolher “só neste navegador”, limpar o histórico ou trocar de navegador apaga tudo.', 'warn-text');
    actions.append(
      button('Salvar num arquivo do PC (recomendado)', go(openStorage), 'primary'),
      button('Por enquanto, só neste navegador', () => finishOnboarding(false), 'quiet')
    );
    body.append(title, text, actions, warn);
  }
  if (!dialog.open) dialog.showModal();
  queueMicrotask(() => body.querySelector('button')?.focus());
}

function finishOnboarding(saved) {
  onboarding = null;
  if ($('#onboarding').open) $('#onboarding').close();
  if (!doc.settings.onboarding_done) {
    try { change(() => { doc.settings.onboarding_done = true; }); } catch {}
  }
  view('overview');
  notify(saved ? 'Tudo pronto! Seus dados estão salvos no seu PC.' : 'Tudo pronto. Lembre-se: por enquanto os dados estão só neste navegador.');
}

function onboardingAfterEditor(kind) {
  if (!onboarding) return;
  if (onboarding.step === 0 && kind === 'account') onboarding.step = 1;
  else if (onboarding.step === 1 && kind === 'card') onboarding.step = 2;
  else if (onboarding.step === 2 && ['entry', 'purchase'].includes(kind)) onboarding.step = 3;
  showOnboarding();
}

function onboardingAfterSave() {
  if (onboarding && onboarding.step === 3) finishOnboarding(true);
}

// Se a pessoa fechar um formulário sem salvar no meio do passo a passo, volta para o passo atual.
for (const id of ['editor', 'settings']) {
  $('#' + id).addEventListener('close', () => {
    setTimeout(() => {
      if (onboarding && !$$('dialog').some(d => d.open)) showOnboarding();
    }, 0);
  });
}
$('#onboarding').addEventListener('cancel', () => {
  onboarding = null;
  if (!doc.accounts.length) notify('Quando quiser, clique em “+ Novo lançamento” para retomar o passo a passo.');
});
