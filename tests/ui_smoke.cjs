// Teste de ponta a ponta no navegador, com dados fictícios e uma pasta temporária.
// Precisa do Playwright (opcional): npm i -g playwright && npx playwright install chromium
// Rode: node tests/ui_smoke.cjs   (usa "python" do PATH; mude com PYTHON=caminho)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'monei-teste-'));
const file = path.join(home, 'casa.json');
const PORT = 8123;
const URL = `http://127.0.0.1:${PORT}`;
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(URL + '/api/version')).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw Error('O servidor não abriu.');
}

(async () => {
  // HOME/USERPROFILE temporários: o teste nunca enxerga os arquivos reais da pessoa.
  const server = spawn(process.env.PYTHON || 'python', ['-m', 'uvicorn', 'main:app', '--port', String(PORT)], { cwd: root, env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'ignore' });
  let browser;
  let count = 0;
  const step = async (name, fn) => { await fn(); count++; console.log('PASS', name); };
  try {
    await waitForServer();
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const field = name => page.locator(`#fields [name=${name}]`);
    const save = () => page.click('#editor-save');
    const saved = () => page.waitForSelector('html[data-saved=ok]');
    const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8'));

    await step('primeiro uso: conta, pular cartão e lançamento, salvar em arquivo', async () => {
      await page.goto(URL);
      await page.click('#welcome-new');
      await page.click('text=Cadastrar minha primeira conta');
      await field('name').fill('Banco Teste');
      await field('balance').fill('1000,00');
      await save();
      await page.click('text=Não uso cartão');
      await page.click('#onboarding >> text=Pular');
      await page.click('text=Salvar num arquivo do PC');
      await page.fill('#save-path', file);
      await page.click('#enable-save');
      await saved();
      assert.equal(onDisk().accounts[0].balance_cents, 100000);
    });

    await step('aviso do dia mais apertado quando falta dinheiro antes da próxima entrada', async () => {
      for (const [type, amount, days, name] of [['expense', '1500,00', 5, 'Aluguel'], ['income', '3000,00', 12, 'Salário']]) {
        await page.click(`[data-quick=${type}]`);
        await field('description').fill(name);
        await field('amount').fill(amount);
        await field('date').fill(inDays(days));
        await field('date').dispatchEvent('change');
        await field('account_id').selectOption({ index: 1 });
        assert.equal(await field('status').inputValue(), 'planned');
        await save();
      }
      assert.match(await page.textContent('#cash-outlook'), /Vai faltar dinheiro\. O pior dia é/);
      assert.match((await page.textContent('#cash-outlook')).replace(/\s/g, ' '), /-R\$ 500,00/);
    });

    await step('F5 volta direto para a mesma tela, sem boas-vindas', async () => {
      await saved();
      await page.click('nav [data-view=entries]');
      assert.match(page.url(), /#\/lancamentos$/);
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll('#entry-rows tr').length > 0);
      assert.equal(await page.isVisible('#entries'), true);
      assert.equal(await page.isVisible('#welcome'), false);
      await page.click('nav [data-view=reports]');
      await page.goBack();
      assert.equal(await page.isVisible('#entries'), true);
    });

    await step('importar fatura do cartão em CSV', async () => {
      await page.click('nav [data-view=cards]');
      await page.click('#cards [data-new=card]');
      await field('name').fill('Cartão Teste');
      await save();
      await page.click('#cards-import-btn');
      await page.setInputFiles('#statement-input', { name: 'fatura.csv', mimeType: 'text/csv', buffer: Buffer.from(`date,title,amount\n${iso(new Date())},Uber Eats,42.90\n${iso(new Date())},Gasolina,150.00\n${iso(new Date())},Pagamento recebido,-300.00`) });
      await page.waitForSelector('#statement[open]');
      assert.match(await page.textContent('#statement-body .primary'), /Importar 2 compra/);
      await page.click('#statement-body .primary');
      assert.match(await page.textContent('#card-invoice-detail'), /192,90/);
      await saved();
      assert.deepEqual(onDisk().purchases.map(p => p.category), ['Alimentação', 'Transporte']);
    });

    await step('meta: excluir um movimento lançado errado', async () => {
      await page.click('nav [data-view=future]');
      await page.click('[data-new=goal]');
      await field('name').fill('Reserva');
      await field('target').fill('1000,00');
      await field('saved').fill('200,00');
      await save();
      await page.click('.goal-card summary');
      await page.click('.goal-card .debt-payments >> text=Excluir');
      await page.click('#confirmation .danger');
      await page.waitForFunction(() => /R\$\s0,00/.test(document.querySelector('.goal-card .amount').textContent), null, { timeout: 5000 });
    });

    await step('linha do mês: setas mostram o dia e o menor ponto fica marcado', async () => {
      await page.click('nav [data-view=overview]');
      assert.match(await page.textContent('#day-line .low'), /Menor ponto/);
      await page.focus('#day-line svg');
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
      assert.match(await page.textContent('.day-tip'), /Aluguel/);
    });

    await step('nenhuma tela passa da largura, no computador, no tablet e no celular', async () => {
      const views = await page.$$eval('.view', list => list.map(v => v.id));
      for (const width of [1366, 1024, 768, 390, 360]) {
        await page.setViewportSize({ width, height: 800 });
        for (const name of views) {
          await page.evaluate(v => document.querySelector(`nav [data-view=${v}]`).click(), name);
          const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          assert.ok(extra <= 0, `${name} em ${width}px passa ${extra}px da tela`);
        }
      }
    });

    await step('celular: menu Mais, menu da linha e novo lançamento', async () => {
      await page.click('#more-tab');
      await page.click('#nav-sheet [data-view=accounts]');
      assert.equal(await page.isVisible('#accounts'), true);
      await page.click('#account-list .more-btn');
      await page.click('#row-menu >> text=Lançar saída');
      assert.equal(await page.isVisible('#editor'), true);
      await page.click('#editor-cancel');
      await page.setViewportSize({ width: 1366, height: 800 });
    });

    await step('voltar a uma cópia anterior e desfazer', async () => {
      await saved();
      const folder = path.join(home, 'MONEI-backups');
      const old = { ...onDisk(), entries: [], purchases: [], goals: [] };
      fs.writeFileSync(path.join(folder, 'casa-2020-01-02_030405.json'), JSON.stringify(old));
      await page.click('#more-menu summary');
      await page.click('#settings-btn');
      await page.click('#storage-backups summary');
      await page.click('.storage-file-row:has-text("02/01/2020") button');
      await page.click('#confirmation .primary');
      await page.waitForFunction(() => !document.querySelector('#settings').open);
      await saved();
      assert.equal(onDisk().entries.length, 0);
      await page.click('#undo-btn');
      await page.waitForTimeout(300);
      await saved();
      assert.equal(onDisk().entries.length, 2);
    });

    await step('arquivo alterado por fora: não abre versão velha sem avisar', async () => {
      fs.writeFileSync(file, JSON.stringify({ ...onDisk(), updated_at: 'alterado por fora' }));
      await page.reload();
      await page.waitForSelector('#welcome[open]');
      assert.match(await page.textContent('#welcome-note'), /alterado fora deste navegador/);
    });

    assert.deepEqual(errors, []);
    console.log(count + ' fluxos no navegador passaram.');
  } finally {
    await browser?.close();
    server.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
