(()=>{
// MONEI — núcleo financeiro (sem DOM). Valores sempre em centavos inteiros.
// Formato do documento: versão 2. Documentos da versão 1 são migrados em normalize().
const FORMAT = 'personal-finance-json';
const VERSION = 2;

// [tipo, nome, ícone, cor]
const DEFAULT_CATEGORIES = [
  ['expense', 'Moradia', '🏠', '#8a6d3b'],
  ['expense', 'Mercado', '🛒', '#2f855a'],
  ['expense', 'Alimentação', '🍽️', '#c05621'],
  ['expense', 'Transporte', '🚌', '#2b6cb0'],
  ['expense', 'Saúde', '💊', '#c53030'],
  ['expense', 'Lazer', '🎉', '#805ad5'],
  ['expense', 'Assinaturas', '📺', '#b83280'],
  ['expense', 'Educação', '📚', '#2c7a7b'],
  ['expense', 'Compras', '🛍️', '#d69e2e'],
  ['expense', 'Viagem', '✈️', '#3182ce'],
  ['expense', 'Pagamento de dívida', '💳', '#718096'],
  ['expense', 'Outros', '•', '#a0aec0'],
  ['income', 'Salário', '💼', '#2f855a'],
  ['income', 'Vale-refeição', '🍽️', '#c05621'],
  ['income', 'Renda extra', '✨', '#805ad5'],
  ['income', 'Reembolso', '↩️', '#2b6cb0'],
  ['income', 'Outras entradas', '•', '#a0aec0']
];
const INCOME_HINTS = new Set(['salário', 'vale-refeição', 'renda extra', 'reembolso', 'outras entradas']);
// Mantido por compatibilidade: categorias padrão de saída.
const CATEGORIES = DEFAULT_CATEGORIES.filter(c => c[0] === 'expense').map(c => c[1]);

let privacy = false;
function setPrivacy(value) { privacy = Boolean(value); }
function isPrivate() { return privacy; }
const HIDDEN = 'R$ ••••';

function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function defaultCategories(){return DEFAULT_CATEGORIES.map(([type,name,icon,color],i)=>({id:'cat-'+type+'-'+i,name,type,icon,color}));}
function blank(){return {format:FORMAT,version:VERSION,updated_at:new Date().toISOString(),accounts:[],entries:[],rules:[],debts:[],cards:[],purchases:[],people:[{id:"self",name:"Eu",color:"#3c9274"}],budgets:[],categories:defaultCategories(),goals:[],settlements:[],settings:{household:false}};}
function cents(text){if(typeof text==='string'){text=text.trim().replace(/^R\$\s*/, '');if(/^[-+]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(text))text=text.replaceAll('.','');}if(typeof text!=='string'||!/^[-+]?\d+(?:[,.]\d{1,2})?$/.test(text.trim()))throw Error('Use um valor como 1250,50, sem ponto de milhar.');let s=text.trim().replace(',','.');const sign=s.startsWith('-')?-1n:1n;s=s.replace(/^[-+]/,'');const [whole,decimal='']=s.split('.');const n=sign*(BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0')));if(n>9000000000000n||n< -9000000000000n)throw Error('Valor acima do limite.');return Number(n);}
const BRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
// Com "Ocultar valores" ligado, o texto real nunca chega à página (nem a leitores de tela ou ao copiar/colar).
function money(n){if(privacy)return HIDDEN;return BRL.format(n/100);}
function signedMoney(n){const sign=n>0?'+\u00a0':n<0?'−\u00a0':'';if(privacy)return sign+HIDDEN;return sign+BRL.format(Math.abs(n)/100);}
function percentText(n){if(!Number.isFinite(n))return '—';const r=Math.round(n);return (r>0?'+':r<0?'−':'')+Math.abs(r)+'%';}
function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number(s.slice(0,4))>=1900&& Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
function monthDate(month,day){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();return `${month}-${String(Math.min(day,last)).padStart(2,'0')}`;}
function addMonths(value,n){const [y,m,d]=value.split('-').map(Number);const x=new Date(Date.UTC(y,m-1+n,1));return monthDate(`${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}`,d);}
function addDays(value,n){const d=new Date(value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function monthsBetween(a,b){return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7));}
function shiftMonth(month,delta){return addMonths(month+'-01',delta).slice(0,7);}
const isMonth=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&Number(s.slice(0,4))>=1900;
const lower=s=>String(s||'').trim().toLocaleLowerCase('pt-BR');
function ruleDay(r){return Number.isInteger(r.day)?r.day:Number(r.start_date.slice(8));}

// Divide um valor igualmente entre pessoas, sem perder centavos.
function splitEqual(amount,ids){const n=ids.length;const base=Math.floor(amount/n),rest=amount%n;return ids.map((id,i)=>[id,base+(i<rest?1:0)]);}
// Quem consumiu um gasto: a pessoa do lançamento ou a divisão entre pessoas da casa.
function shares(row){return Array.isArray(row.split_people)&&row.split_people.length>1?splitEqual(row.amount_cents,row.split_people):[[row.person_id,row.amount_cents]];}

function categoriesOf(doc,type){return (doc.categories||[]).filter(c=>c.type===type);}
function categoryInfo(doc,name,type){return (doc.categories||[]).find(c=>c.name===name&&(!type||c.type===type))||(doc.categories||[]).find(c=>c.name===name)||null;}
function ensureCategories(doc){
  if(!Array.isArray(doc.categories))doc.categories=defaultCategories();
  const known=new Set(doc.categories.map(c=>c.type+':'+lower(c.name)));
  const add=(name,type)=>{if(typeof name!=='string'||!name.trim())return;const key=type+':'+lower(name);if(known.has(key))return;known.add(key);let n=doc.categories.length;while(doc.categories.some(c=>c.id==='cat-legacy-'+n))n++;doc.categories.push({id:'cat-legacy-'+n,name:name.trim(),type,icon:'•',color:'#a0aec0'});};
  for(const e of doc.entries||[]){if(e.type==='income')add(e.category,'income');else if(e.type==='expense')add(e.category,'expense');}
  for(const r of doc.rules||[])add(r.category,r.type==='income'?'income':'expense');
  for(const p of doc.purchases||[])add(p.category||'Compras','expense');
  for(const b of doc.budgets||[])add(b.category,'expense');
  if((doc.debts||[]).length)add('Pagamento de dívida','expense');
}

// Migração automática v1 → v2 (não altera nenhum valor: só acrescenta campos novos).
function normalize(doc){
 if(!doc||typeof doc!=='object')return doc;
 if(doc.version===1){doc.version=VERSION;doc.settings??={};if(doc.settings&&typeof doc.settings==='object')doc.settings.migrated_from=1;if(Array.isArray(doc.accounts)&&doc.accounts.length&&doc.settings&&typeof doc.settings==='object')doc.settings.onboarding_done??=true;}
 doc.budgets??=[];doc.cards??=[];doc.purchases??=[];doc.goals??=[];doc.settlements??=[];doc.people??=[{id:'self',name:'Eu',color:'#3c9274'}];doc.settings??={household:false};
 if(!Array.isArray(doc.people))return doc;
 function ownerPerson(name){name=(name||'Eu').trim();let person=doc.people.find(p=>p.name?.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));if(!person){let n=doc.people.length;while(doc.people.some(p=>p.id==='legacy-person-'+n))n++;person={id:'legacy-person-'+n,name,color:'#3c9274'};doc.people.push(person);}return person.id;}
 for(const a of doc.accounts||[])a.kind??='bank';
 for(const a of [...(doc.accounts||[]),...(doc.cards||[])]){a.person_id??=ownerPerson(a.owner);const person=doc.people.find(p=>p.id===a.person_id);a.owner=person?.name||a.owner||'Eu';}
 for(const e of [...(doc.entries||[]),...(doc.rules||[])])e.person_id??=doc.accounts?.find(a=>a.id===e.account_id)?.person_id||doc.people[0]?.id;
 for(const p of doc.purchases||[])p.person_id??=doc.cards?.find(c=>c.id===p.card_id)?.person_id||doc.people[0]?.id;
 if(Array.isArray(doc.entries)&&Array.isArray(doc.rules)&&Array.isArray(doc.purchases)&&Array.isArray(doc.budgets))ensureCategories(doc);
 if(doc.people.length>1&&doc.settings&&typeof doc.settings==='object')doc.settings.household=true;
 return doc;
}
function personName(doc,id){return doc.people?.find(p=>p.id===id)?.name||'Não informado';}
function cardLabel(doc,card){return card.name+(card.last_four?' · •••• '+card.last_four:'')+' · '+personName(doc,card.person_id);}
const optText=(v,max)=>v===undefined||v===null||(typeof v==='string'&&v.length<=max);
const tagsOk=v=>v===undefined||(Array.isArray(v)&&v.length<=20&&v.every(t=>typeof t==='string'&&t.trim()&&t.length<=40));
function validate(doc){
 if(!doc||doc.format!==FORMAT||![1,2].includes(doc.version))throw Error('JSON incompatível. Importe um arquivo exportado por este app.');
 for(const key of ['accounts','entries','rules','debts','cards','purchases','people','budgets','categories','goals','settlements']){if(['cards','purchases','people','budgets','categories','goals','settlements'].includes(key)&&doc[key]===undefined)continue;if(!Array.isArray(doc[key])||doc[key].length>100000)throw Error('Lista inválida: '+key);const ids=new Set();for(const row of doc[key]){if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.id!=='string'||!row.id.trim()||row.id.length>500||ids.has(row.id))throw Error('Identificador inválido ou repetido.');ids.add(row.id);for(const [k,v] of Object.entries(row)){if(k.endsWith('_cents')&&(!Number.isSafeInteger(v)||Math.abs(v)>9000000000000))throw Error('Valor inválido no arquivo.');}}}
 if(doc.settings!==undefined&&(!doc.settings||typeof doc.settings!=='object'||Array.isArray(doc.settings)))throw Error('Configurações inválidas.');
 for(const row of [...doc.accounts,...doc.entries,...doc.rules,...doc.debts,...(doc.cards||[]),...(doc.purchases||[])]){for(const key of ['name','description','owner','category'])if(row[key]!==undefined&&(typeof row[key]!=='string'||row[key].length>500))throw Error('Texto inválido: '+key);}
 let gross=0;for(const key of ['accounts','entries','rules','debts','cards','purchases','budgets','goals','settlements'])for(const row of doc[key]||[])for(const [field,value] of Object.entries(row))if(field.endsWith('_cents'))gross+=Math.abs(value);
 if(gross>9000000000000)throw Error('A soma dos valores excede o limite seguro do documento.');
 normalize(doc);
 const personIds=new Set(doc.people.map(p=>p.id));if(!doc.people.length)throw Error('Mantenha pelo menos seu próprio perfil.');const names=new Set();for(const p of doc.people){if(typeof p.name!=='string'||!p.name.trim()||p.name.length>60||!/^#[0-9a-f]{6}$/i.test(p.color||''))throw Error('Confira o nome e a cor da pessoa.');const name=p.name.trim().toLocaleLowerCase('pt-BR');if(names.has(name))throw Error('Já existe uma pessoa com esse nome.');names.add(name);}for(const row of [...doc.accounts,...doc.cards,...doc.entries,...doc.rules,...doc.purchases])if(!personIds.has(row.person_id))throw Error('Selecione uma pessoa cadastrada.');
 const catKeys=new Set();for(const c of doc.categories){if(typeof c.name!=='string'||!c.name.trim()||c.name.length>40||!['expense','income'].includes(c.type)||(c.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(c.color))||!optText(c.icon,8))throw Error('Categoria inválida.');const key=c.type+':'+lower(c.name);if(catKeys.has(key))throw Error('Já existe uma categoria com esse nome.');catKeys.add(key);}
 for(const row of [...doc.entries,...doc.purchases,...doc.rules]){if(!optText(row.note,1000)||!tagsOk(row.tags))throw Error('Observação ou etiquetas inválidas.');if(row.split_people!==undefined&&row.split_people!==null){if(!Array.isArray(row.split_people)||row.split_people.length<2||new Set(row.split_people).size!==row.split_people.length||row.split_people.some(id=>!personIds.has(id)))throw Error('Escolha pelo menos duas pessoas diferentes para dividir.');}}
 const accounts=new Set(doc.accounts.map(a=>a.id)), debts=new Set(doc.debts.map(a=>a.id)), rules=new Set(doc.rules.map(a=>a.id)),cards=new Set(doc.cards.map(a=>a.id));
 for(const a of doc.accounts)if(!a.name||!Number.isSafeInteger(a.balance_cents)||!validDate(a.balance_date)||!['bank','cash','benefit'].includes(a.kind))throw Error('Conta inválida.');
 for(const e of doc.entries){if(!accounts.has(e.account_id)||!validDate(e.date)||!['income','expense','transfer','card_payment'].includes(e.type)||!['paid','planned'].includes(e.status)||(!Number.isSafeInteger(e.amount_cents)||e.amount_cents<=0)||!e.description)throw Error('Escolha explicitamente a conta de origem ou de recebimento e confira os dados.');if(e.type==='transfer'&&(!accounts.has(e.destination_id)||e.destination_id===e.account_id))throw Error('Escolha contas diferentes para a transferência.');if(e.debt_id&&!debts.has(e.debt_id))throw Error('Dívida não encontrada.');if(e.debt_month!==undefined&&e.debt_month!==null&&!isMonth(e.debt_month))throw Error('Mês da parcela da dívida inválido.');if(e.rule_id&&!rules.has(e.rule_id))throw Error('Recorrência não encontrada.');const a=doc.accounts.find(a=>a.id===e.account_id);if(e.date<a.balance_date)throw Error('Lançamento anterior à data do saldo inicial desta conta.');if(e.type==='transfer'&&e.date<doc.accounts.find(a=>a.id===e.destination_id).balance_date)throw Error('Transferência anterior ao saldo de destino.');if(e.type==='card_payment'&&(!cards.has(e.card_id)||!isMonth(e.invoice_month)||e.status!=='paid'||a.kind==='benefit'))throw Error('Pagamento de fatura exige cartão, mês e uma conta de dinheiro (VR não pode pagar fatura).');if(e.split_people&&e.type!=='expense')throw Error('Só gastos podem ser divididos entre pessoas.');}
 for(const r of doc.rules){if(!accounts.has(r.account_id)||!validDate(r.start_date)||(r.end_date&&(!validDate(r.end_date)||r.end_date<r.start_date))||r.start_date<doc.accounts.find(a=>a.id===r.account_id)?.balance_date||!['income','expense'].includes(r.type)||(!Number.isSafeInteger(r.amount_cents)||r.amount_cents<=0)||!r.name)throw Error('Gasto fixo / receita recorrente inválido.');if(r.day!==undefined&&r.day!==null&&(!Number.isInteger(r.day)||r.day<1||r.day>31))throw Error('Dia da recorrência inválido.');if(r.skip!==undefined&&(!Array.isArray(r.skip)||r.skip.some(s=>!validDate(s))))throw Error('Ocorrência pulada inválida.');}
 for(const d of doc.debts){if(!d.name||(!Number.isSafeInteger(d.principal_cents)||d.principal_cents<=0)||(!Number.isSafeInteger(d.monthly_cents)||d.monthly_cents<=0)||!validDate(d.due_date))throw Error('Dívida inválida.');if(d.interest_bp!==undefined&&d.interest_bp!==null&&(!Number.isInteger(d.interest_bp)||d.interest_bp<0||d.interest_bp>100000))throw Error('Juros da dívida inválidos.');const payments=doc.entries.filter(e=>e.debt_id===d.id);if(payments.some(e=>e.type!=='expense')||payments.reduce((s,e)=>s+e.amount_cents,0)>d.principal_cents)throw Error('Pagamentos incompatíveis com o valor da dívida.');}
 const occurrences=new Set();for(const e of doc.entries.filter(e=>e.rule_id)){if(!validDate(e.scheduled_date))throw Error('Data da recorrência inválida.');const key=e.rule_id+':'+e.scheduled_date;if(occurrences.has(key))throw Error('Ocorrência recorrente duplicada.');occurrences.add(key);}
 for(const c of doc.cards){if(c.last_four&&(typeof c.last_four!=='string'||!/^\d{4}$/.test(c.last_four)))throw Error('Informe somente os quatro últimos dígitos do cartão.');if(!c.name||!c.owner||!Number.isSafeInteger(c.opening_debt_cents)||c.opening_debt_cents<0||!isMonth(c.opening_month)||!Number.isInteger(c.closing_day)||c.closing_day<1||c.closing_day>31||!Number.isInteger(c.due_day)||c.due_day<1||c.due_day>31)throw Error('Confira os dados do cartão e o mês da fatura inicial.');if(c.limit_cents!==undefined&&c.limit_cents!==null&&(!Number.isSafeInteger(c.limit_cents)||c.limit_cents<0))throw Error('Limite do cartão inválido.');if(c.payment_account_id&&(!accounts.has(c.payment_account_id)||doc.accounts.find(a=>a.id===c.payment_account_id).kind==='benefit'))throw Error('Conta para fatura inválida.');}
 for(const p of doc.purchases)if(!cards.has(p.card_id)||!p.description||!validDate(p.date)||!isMonth(p.invoice_month)||(!Number.isSafeInteger(p.amount_cents)||p.amount_cents<=0)||!p.group_id||!Number.isInteger(p.installment)||!Number.isInteger(p.installments)||p.installment<1||p.installment>p.installments)throw Error('Compra no cartão inválida.');
 const groups=new Map();for(const p of doc.purchases){if(typeof p.group_id!=='string'||p.installments>120)throw Error('Grupo de parcelas inválido.');if(!groups.has(p.group_id))groups.set(p.group_id,[]);groups.get(p.group_id).push(p);}
 for(const rows of groups.values()){rows.sort((a,b)=>a.installment-b.installment);const first=rows[0];if(rows.length!==first.installments)throw Error('Compra com parcelas faltantes.');for(let i=0;i<rows.length;i++){const p=rows[i];if(p.installment!==i+1||['card_id','person_id','date','description','category','installments'].some(k=>p[k]!==first[k])||p.invoice_month!==addMonths(first.invoice_month+'-01',i).slice(0,7))throw Error('Grupo de parcelas inconsistente.');}}
 for(const e of doc.entries.filter(e=>e.rule_id)){const r=doc.rules.find(r=>r.id===e.rule_id);if(e.type!==r.type||e.scheduled_date<r.start_date||(r.end_date&&e.scheduled_date>r.end_date)||e.scheduled_date!==monthDate(e.scheduled_date.slice(0,7),ruleDay(r)))throw Error('Ocorrência fora da regra cadastrada.');}
 const budgetKeys=new Set();for(const b of doc.budgets){const key=JSON.stringify([b.month,b.category]);if(!isMonth(b.month)||typeof b.category!=='string'||!b.category.trim()||!Number.isSafeInteger(b.limit_cents)||b.limit_cents<=0||budgetKeys.has(key)||(b.rollover!==undefined&&typeof b.rollover!=='boolean'))throw Error('Confira mês, categoria e limite. Use um orçamento por categoria e mês.');budgetKeys.add(key);}
 for(const g of doc.goals){if(typeof g.name!=='string'||!g.name.trim()||g.name.length>80||!Number.isSafeInteger(g.target_cents)||g.target_cents<=0||(g.deadline&&!validDate(g.deadline))||(g.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(g.color))||!Array.isArray(g.contributions??[]))throw Error('Confira nome, valor-alvo e prazo da meta.');let saved=0;for(const c of g.contributions||[]){if(!c||typeof c.id!=='string'||!validDate(c.date)||!Number.isSafeInteger(c.amount_cents)||c.amount_cents===0||Math.abs(c.amount_cents)>9000000000000)throw Error('Movimento da meta inválido.');saved+=c.amount_cents;if(saved<0)throw Error('Não dá para retirar da meta mais do que foi guardado.');}}
 for(const s of doc.settlements){if(!personIds.has(s.from_id)||!personIds.has(s.to_id)||s.from_id===s.to_id||!Number.isSafeInteger(s.amount_cents)||s.amount_cents<=0||!validDate(s.date)||!optText(s.note,500))throw Error('Acerto entre pessoas inválido.');}
 for(const invoice of invoices(doc,'9999-12-31'))if(invoice.paid>invoice.total)throw Error('O pagamento excede o valor da fatura. Confira compras e pagamentos vinculados.');
 return doc;
}
function balance(doc,account,cutoff=today()){if(cutoff<account.balance_date)return 0;return account.balance_cents+doc.entries.filter(e=>e.status==='paid'&&e.date>=account.balance_date&&e.date<=cutoff).reduce((sum,e)=>sum+(e.type==='transfer'?(e.destination_id===account.id?e.amount_cents:0)-(e.account_id===account.id?e.amount_cents:0):e.account_id===account.id?(e.type==='income'?1:-1)*e.amount_cents:0),0);}
function total(doc,cutoff=today()){return doc.accounts.reduce((s,a)=>s+balance(doc,a,cutoff),0);}
function funds(doc,cutoff=today()){let cash=0,benefit=0;for(const a of doc.accounts){if(a.kind==='benefit')benefit+=balance(doc,a,cutoff);else cash+=balance(doc,a,cutoff);}return {cash,benefit};}
function debtRemaining(doc,debt,cutoff=today()){return Math.max(0,debt.principal_cents-doc.entries.filter(e=>e.debt_id===debt.id&&e.status==='paid'&&e.date<=cutoff).reduce((s,e)=>s+e.amount_cents,0));}

// ===== Cartão: fechamento e vencimento =====
// Regra única e reversível:
//  • compra ANTES do dia de fechamento entra no ciclo que fecha neste mês;
//    compra NO dia do fechamento ou depois entra no ciclo seguinte;
//  • se o dia de vencimento é maior que o de fechamento, a fatura vence no mesmo mês do fechamento;
//    caso contrário (vence dia 5 e fecha dia 25, por exemplo), vence no mês seguinte.
// Dias 29/30/31 viram o último dia de meses curtos (fevereiro, abril…).
function dueOffset(card){return card.due_day>card.closing_day?0:1;}
function invoiceMonth(card,date){const month=date.slice(0,7);const closingMonth=date<monthDate(month,card.closing_day)?month:shiftMonth(month,1);return shiftMonth(closingMonth,dueOffset(card));}
function closingDate(card,month){return monthDate(shiftMonth(month,-dueOffset(card)),card.closing_day);}
function dueDate(card,month){return monthDate(month,card.due_day);}
function cycleStart(card,month){return closingDate(card,shiftMonth(month,-1));}

function purchaseParts(p){if(!Number.isSafeInteger(p.amount_cents)||!Number.isInteger(p.installments)||p.installments<1||p.installments>120||p.amount_cents<p.installments||!isMonth(p.first_month))throw Error('Confira o valor total, a primeira fatura e as parcelas (1 a 120).');const base=Math.floor(p.amount_cents/p.installments),remainder=p.amount_cents%p.installments;return Array.from({length:p.installments},(_,i)=>{const part={id:p.group_id+'-'+(i+1),group_id:p.group_id,description:p.description,category:p.category,person_id:p.person_id,card_id:p.card_id,date:p.date,amount_cents:base+(i<remainder?1:0),invoice_month:addMonths(p.first_month+'-01',i).slice(0,7),installment:i+1,installments:p.installments};if(p.note)part.note=p.note;if(p.tags?.length)part.tags=p.tags;if(p.split_people?.length>1)part.split_people=p.split_people;return part;});}
function invoices(doc,cutoff=today()){
 const cardIndex=new Map((doc.cards||[]).map(c=>[c.id,c]));
 const map=new Map();function get(card,month){const key=card.id+':'+month;if(!map.has(key))map.set(key,{id:key,card_id:card.id,month,date:monthDate(month,card.due_day),closing_date:closingDate(card,month),description:`Fatura ${card.name}`,total:0,paid:0,items:[],account_id:card.payment_account_id||''});return map.get(key);}
 for(const c of doc.cards||[])if(c.opening_debt_cents)get(c,c.opening_month).total+=c.opening_debt_cents;
 for(const p of doc.purchases||[]){const c=cardIndex.get(p.card_id);if(!c)continue;const invoice=get(c,p.invoice_month);invoice.total+=p.amount_cents;invoice.items.push(p);}
 for(const e of doc.entries.filter(e=>e.type==='card_payment'&&e.status==='paid'&&e.date<=cutoff)){const c=cardIndex.get(e.card_id);if(c)get(c,e.invoice_month).paid+=e.amount_cents;}
 return [...map.values()].map(i=>({...i,remaining:Math.max(0,i.total-i.paid)})).sort((a,b)=>a.date.localeCompare(b.date));
}
// Limite usado = tudo que ainda não foi pago no cartão (faturas abertas + parcelas futuras).
function cardUsage(doc,card,extra=0){const used=invoices(doc).filter(i=>i.card_id===card.id).reduce((s,i)=>s+i.remaining,0)+extra;const limit=card.limit_cents||0;const pct=limit?used/limit*100:0;return {used,limit,available:limit-used,pct,level:!limit?'none':pct>=100?'over':pct>=80?'warn':'ok'};}
function cashEffect(doc,event){const cashAccount=id=>!id||doc.accounts.find(a=>a.id===id)?.kind!=='benefit';if(event.type==='transfer')return (cashAccount(event.destination_id)?event.amount_cents:0)-(cashAccount(event.account_id)?event.amount_cents:0);if(!cashAccount(event.account_id))return 0;return (event.type==='income'?1:-1)*event.amount_cents;}
// Cada pagamento registrado (em ordem de data) quita a próxima parcela: o 1º é a parcela do mês do
// primeiro vencimento, o 2º a do mês seguinte, e assim por diante. Assim o próximo vencimento sempre avança.
function debtPaymentMonths(doc,d){const list=doc.entries.filter(e=>e.debt_id===d.id).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));return new Map(list.map((e,i)=>[e.id,shiftMonth(d.due_date.slice(0,7),i)]));}
function ruleOccurrences(r,from,to){const out=[];const day=ruleDay(r);const skip=new Set(r.skip||[]);let cursor=r.start_date.slice(0,7)+'-01';while(cursor.slice(0,7)<=to.slice(0,7)){const when=monthDate(cursor.slice(0,7),day);if(when>=r.start_date&&when>=from&&when<=to&&(!r.end_date||when<=r.end_date)&&!skip.has(when))out.push(when);cursor=addMonths(cursor,1);}return out;}
// Parcelas previstas de uma dívida entre start e end.
// Reserva todo pagamento pendente já registrado (mesmo além do horizonte): a dívida nunca gera
// mais saída futura do que o principal ainda não pago. Cada pagamento "ocupa" o mês da parcela a que
// pertence (debt_month) ou, em registros antigos, o mês em que foi pago.
function debtEvents(doc,d,start,end){
 const list=[];
 const payments=doc.entries.filter(e=>e.debt_id===d.id);
 const pending=payments.filter(e=>e.status==='planned'||e.date>start);
 let remaining=debtRemaining(doc,d,start)-pending.reduce((s,e)=>s+e.amount_cents,0);
 let k=payments.length;
 const push=(date,original)=>{const amount=Math.min(d.monthly_cents,remaining);list.push({id:d.id+':'+(original||date),description:d.name,category:'Pagamento de dívida',type:'expense',amount_cents:amount,date,original_date:original,debt_month:(original||date).slice(0,7),source:'debt',source_id:d.id});remaining-=amount;};
 let when=addMonths(d.due_date,k);
 if(remaining>0&&when<start){
  // Parcelas atrasadas entram uma vez, a partir de hoje; depois o calendário segue normal.
  push(start,when);k++;
  while(addMonths(d.due_date,k)<=start&&k<2400)k++;
  when=addMonths(d.due_date,k);
 }
 for(let guard=0;remaining>0&&when<=end&&guard<1200;guard++){push(when);k++;when=addMonths(d.due_date,k);}
 return list;
}
function scheduled(doc,start,end){
 const recorded=new Set(doc.entries.filter(e=>e.rule_id).map(e=>e.rule_id+':'+e.scheduled_date));
 const list=doc.entries.filter(e=>e.date<=end&&(e.status==='planned'||(e.status==='paid'&&e.date>start))).map(e=>({...e,date:e.date<start?start:e.date,original_date:e.date<start?e.date:undefined,source:'entry',source_id:e.id}));
 for(const r of doc.rules){for(const when of ruleOccurrences(r,r.start_date,end)){if(recorded.has(r.id+':'+when))continue;list.push({id:r.id+':'+when,description:r.name,category:r.category,type:r.type,amount_cents:r.amount_cents,date:when<start?start:when,original_date:when,account_id:r.account_id,person_id:r.person_id,source:'rule',source_id:r.id,scheduled_date:when});}}
 for(const d of doc.debts)list.push(...debtEvents(doc,d,start,end));
 for(const i of invoices(doc,'9999-12-31'))if(i.remaining&&i.date<=end)list.push({...i,date:i.date<start?start:i.date,original_date:i.date<start?i.date:undefined,source:'invoice',source_id:i.card_id,invoice_month:i.month,type:'card_payment',amount_cents:i.remaining,category:'Fatura de cartão'});
 return list.sort((a,b)=>a.date.localeCompare(b.date));
}
// ===== Lançamentos: tudo o que acontece no período =====
// Junta lançamentos avulsos, ocorrências de recorrência ainda não registradas, parcelas de cartão
// (no mês da fatura, data = vencimento) e parcelas previstas de dívida. Pagamento de fatura aparece,
// mas não é gasto novo: as compras já contam pelas parcelas (sem contagem dupla).
function ledger(doc,from,to,ref=today(),repeatTo=to){
 // repeatTo limita só o que se repete sem fim (recorrências e dívidas); parcelas de cartão e lançamentos vão até `to`.
 const rows=[];const rTo=repeatTo<to?repeatTo:to;const opt=(src,dst)=>{for(const k of ['note','tags','split_people'])if(src[k]!==undefined)dst[k]=src[k];return dst;};
 for(const e of doc.entries){if(e.date<from||e.date>to)continue;rows.push({...e,kind:e.type==='card_payment'?'invoice_payment':e.rule_id?'rule':e.debt_id?'debt':'entry',source:'entry',source_id:e.id,done:e.status==='paid'&&e.date<=ref});}
 const recorded=new Set(doc.entries.filter(e=>e.rule_id).map(e=>e.rule_id+':'+e.scheduled_date));
 for(const r of doc.rules||[])for(const when of ruleOccurrences(r,from,rTo)){if(recorded.has(r.id+':'+when))continue;rows.push(opt(r,{id:r.id+':'+when,description:r.name,category:r.category,type:r.type,amount_cents:r.amount_cents,account_id:r.account_id,person_id:r.person_id,date:when,status:'planned',done:false,kind:'rule',virtual:true,source:'rule',source_id:r.id,rule_id:r.id,scheduled_date:when}));}
 for(const p of doc.purchases||[]){const card=(doc.cards||[]).find(c=>c.id===p.card_id);if(!card)continue;const date=dueDate(card,p.invoice_month);if(date<from||date>to)continue;const done=p.date<=ref;rows.push({...p,id:'card:'+p.id,part_id:p.id,type:'expense',category:p.category||'Compras',account_id:p.card_id,date,purchase_date:p.date,status:done?'paid':'planned',done,kind:'card',virtual:true,source:'card',source_id:p.card_id});}
 if(rTo>=ref)for(const d of doc.debts||[])for(const ev of debtEvents(doc,d,ref,rTo))if(ev.date>=from&&ev.date<=rTo)rows.push({...ev,person_id:d.person_id,status:'planned',done:false,kind:'debt',virtual:true});
 return rows.sort((a,b)=>b.date.localeCompare(a.date)||String(b.id).localeCompare(String(a.id)));
}
// Totais do que está listado. Transferência não entra; pagamento de fatura fica à parte (não é gasto novo).
function ledgerTotals(rows){const t={count:rows.length,income:0,expense:0,invoicePayments:0,transfers:0};for(const r of rows){if(r.type==='income')t.income+=r.amount_cents;else if(r.type==='expense')t.expense+=r.amount_cents;else if(r.type==='card_payment')t.invoicePayments+=r.amount_cents;else if(r.type==='transfer')t.transfers+=r.amount_cents;}t.result=t.income-t.expense;return t;}
function ledgerMatches(row,query){query=lower(query).trim();if(!query)return true;if(query.startsWith('#'))return (row.tags||[]).some(t=>lower(t).includes(query.slice(1)));return [row.description,row.category,row.note,...(row.tags||[])].some(v=>lower(v).includes(query));}
function projection(doc,count=6,start=today()){
 const end=addMonths(start.slice(0,7)+'-01',count);const events=scheduled(doc,start,end);let running=funds(doc,start).cash;const rows=[];
 for(let n=0;n<count;n++){const month=addMonths(start.slice(0,7)+'-01',n).slice(0,7);const items=events.filter(e=>e.date.startsWith(month));let income=0,expense=0;for(const e of items){const effect=cashEffect(doc,e);if(effect>0)income+=effect;else expense-=effect;}const incorporations=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date.startsWith(month)).reduce((s,a)=>s+a.balance_cents,0);running+=income-expense+incorporations;rows.push({month,income,expense,incorporations,balance:running,items});}return rows;
}
// Saldo no fim de cada dia em que algo muda. O primeiro item é o ponto de partida (hoje, já com o que vence hoje).
function dailyBalances(opening,movements,start){const byDay=new Map([[start,0]]);for(const [date,value] of movements)byDay.set(date,(byDay.get(date)||0)+value);let balance=opening;return [...byDay].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,delta])=>({date,balance:balance+=delta}));}
// low = dia mais apertado do período. O saldo final pode ser positivo e mesmo assim faltar dinheiro no meio do caminho.
function dayProjection(doc,day,start=today()){if(!validDate(day)||day<start)throw Error('Escolha uma data a partir de hoje.');const events=scheduled(doc,start,day);const opening=funds(doc,start).cash;const delta=events.reduce((s,e)=>s+cashEffect(doc,e),0);const opened=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date<=day);const incorporation=opened.reduce((s,a)=>s+a.balance_cents,0);const days=dailyBalances(opening,[...events.map(e=>[e.date,cashEffect(doc,e)]),...opened.map(a=>[a.balance_date,a.balance_cents])],start);const low=days.reduce((min,d)=>d.balance<min.balance?d:min);return {opening,days,low,income:events.reduce((s,e)=>s+Math.max(0,cashEffect(doc,e)),0),expense:events.reduce((s,e)=>s-Math.min(0,cashEffect(doc,e)),0),balance:opening+delta+incorporation,events};}
// Relatório do mês. Gastos divididos contam a parte de cada pessoa; sem divisão, tudo vai para a pessoa do lançamento.
function report(doc,month,personId=''){
 const personShare=row=>{if(!personId)return row.amount_cents;if(row.type==='expense'||row.credit)return shares(row).filter(([id])=>id===personId).reduce((s,[,v])=>s+v,0);return row.person_id===personId?row.amount_cents:0;};
 const bankAll=doc.entries.filter(e=>e.status==='paid'&&e.date<=today()&&e.date.startsWith(month));
 const purchasesAll=(doc.purchases||[]).filter(p=>p.invoice_month===month).map(p=>({...p,purchase_date:p.date,date:monthDate(p.invoice_month,(doc.cards||[]).find(c=>c.id===p.card_id)?.due_day||1),type:'expense',credit:true,account_id:p.card_id}));
 const scope=rows=>personId?rows.map(r=>({...r,full_amount_cents:r.amount_cents,amount_cents:personShare(r)})).filter(r=>r.amount_cents>0):rows;
 const bank=scope(bankAll),purchases=scope(purchasesAll);
 const entries=[...bank,...purchases];const income=bank.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount_cents,0),expense=entries.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount_cents,0);const cashExpense=bank.filter(e=>['expense','card_payment'].includes(e.type)).reduce((s,e)=>s+e.amount_cents,0);const cardPayments=bank.filter(e=>e.type==='card_payment').reduce((s,e)=>s+e.amount_cents,0);const categories=Object.create(null);for(const e of entries.filter(e=>e.type==='expense'))categories[e.category||'Outros']=(categories[e.category||'Outros']||0)+e.amount_cents;
 const byPerson=Object.create(null);for(const e of [...bankAll,...purchasesAll].filter(e=>e.type==='expense'))for(const [id,v] of shares(e)){if(personId&&id!==personId)continue;byPerson[id]=(byPerson[id]||0)+v;}
 const incomeCategories=Object.create(null);for(const e of bank.filter(e=>e.type==='income'))incomeCategories[e.category||'Outras entradas']=(incomeCategories[e.category||'Outras entradas']||0)+e.amount_cents;
 return {income,expense,cashExpense,cardPayments,byPerson:Object.entries(byPerson).sort((a,b)=>b[1]-a[1]),result:income-expense,categories:Object.entries(categories).sort((a,b)=>b[1]-a[1]),incomeCategories:Object.entries(incomeCategories).sort((a,b)=>b[1]-a[1]),entries};
}
// Comparativo mês a mês terminando em `month`.
function monthlyComparison(doc,month,count=6,personId=''){const rows=[];for(let i=count-1;i>=0;i--){const m=shiftMonth(month,-i);const r=report(doc,m,personId);rows.push({month:m,income:r.income,expense:r.expense,result:r.result});}for(let i=0;i<rows.length;i++){const prev=rows[i-1];rows[i].incomeChange=prev&&prev.income?(rows[i].income-prev.income)/prev.income*100:null;rows[i].expenseChange=prev&&prev.expense?(rows[i].expense-prev.expense)/prev.expense*100:null;rows[i].incomeDiff=prev?rows[i].income-prev.income:null;rows[i].expenseDiff=prev?rows[i].expense-prev.expense:null;}return rows;}

// ===== Orçamento =====
// Limite disponível = limite do mês + sobra do mês anterior (se "acumular sobra" estiver ligado).
function budgetAvailable(doc,budget,depth=0){const spent=Object.fromEntries(report(doc,budget.month).categories)[budget.category]||0;let carry=0;if(budget.rollover&&depth<24){const prev=(doc.budgets||[]).find(b=>b.month===shiftMonth(budget.month,-1)&&b.category===budget.category);if(prev){const p=budgetAvailable(doc,prev,depth+1);carry=Math.max(0,p.available-p.spent);}}return {spent,carry,available:budget.limit_cents+carry};}
function budgetLevel(spent,available){if(available<=0)return spent>0?'over':'ok';const pct=spent/available*100;return pct>=100?(spent>available?'over':'full'):pct>=80?'warn':'ok';}
function budgetSummary(doc,month){return (doc.budgets||[]).filter(b=>b.month===month).map(b=>{const {spent,carry,available}=budgetAvailable(doc,b);const pct=available?spent/available*100:0;return {...b,spent,carry,available,pct,level:budgetLevel(spent,available),remaining:available-spent};});}
// Simula o efeito de um gasto novo no orçamento da categoria (para avisar antes de salvar).
function budgetCheck(doc,category,month,extra){const b=(doc.budgets||[]).find(x=>x.month===month&&x.category===category);if(!b||extra<=0)return null;const {spent,available}=budgetAvailable(doc,b);const after=spent+extra;return {budget:b,spent,after,available,exceeds:after>available,over:after-available};}

function invoiceDetails(doc,cardId,month,cutoff='9999-12-31'){
 const card=(doc.cards||[]).find(c=>c.id===cardId);
 if(!card)return null;
 const opening_debt=card.opening_month===month?(card.opening_debt_cents||0):0;
 const purchases=(doc.purchases||[]).filter(p=>p.card_id===cardId&&p.invoice_month===month).sort((a,b)=>a.date.localeCompare(b.date)||a.description.localeCompare(b.description));
 const payments=(doc.entries||[]).filter(e=>e.type==='card_payment'&&e.card_id===cardId&&e.invoice_month===month&&e.status==='paid'&&e.date<=cutoff).sort((a,b)=>b.date.localeCompare(a.date));
 const purchases_total=purchases.reduce((s,p)=>s+p.amount_cents,0);
 const total=opening_debt+purchases_total;
 const paid=payments.reduce((s,e)=>s+e.amount_cents,0);
 return {card,month,due_date:dueDate(card,month),closing_date:closingDate(card,month),opening_debt,purchases_total,purchases,payments,total,paid,remaining:Math.max(0,total-paid)};
}
function purchaseGroups(doc){
 const groups=new Map();
 for(const p of doc.purchases||[]){
  if(!groups.has(p.group_id))groups.set(p.group_id,[]);
  groups.get(p.group_id).push(p);
 }
 return [...groups.values()].map(parts=>{
  parts.sort((a,b)=>a.installment-b.installment);
  const first=parts[0],last=parts[parts.length-1];
  return {group_id:first.group_id,card_id:first.card_id,person_id:first.person_id,description:first.description,category:first.category||'Compras',date:first.date,installments:first.installments,total_cents:parts.reduce((s,x)=>s+x.amount_cents,0),installment_cents:first.amount_cents,first_month:first.invoice_month,last_month:last.invoice_month,note:first.note,tags:first.tags,split_people:first.split_people,parts};
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.description.localeCompare(b.description));
}
function suggestionCatalog(doc){
 const map=new Map();
 for(const e of [...(doc.entries||[])].sort((a,b)=>a.date.localeCompare(b.date))){
  const key=(e.description||'').trim().toLocaleLowerCase('pt-BR');
  if(!key||e.type==='card_payment')continue;
  map.set(key,{description:e.description.trim(),category:e.category||'Outros',account_id:e.account_id,type:e.type,person_id:e.person_id});
 }
 for(const p of [...(doc.purchases||[])].sort((a,b)=>a.date.localeCompare(b.date))){
  const key=(p.description||'').trim().toLocaleLowerCase('pt-BR');
  if(!key)continue;
  const prev=map.get(key);
  map.set(key,{description:p.description.trim(),category:p.category||'Compras',account_id:prev?.account_id||'',card_id:p.card_id,type:prev?.type||'expense',person_id:p.person_id});
 }
 return [...map.values()].sort((a,b)=>a.description.localeCompare(b.description,'pt-BR'));
}

// ===== Recorrência: "esta e as próximas" =====
// Encerra a regra no dia anterior a `date` e cria uma regra nova a partir de `date` com as alterações.
// Ocorrências já registradas a partir de `date` passam para a regra nova. Retorna o id da regra nova.
function splitRule(doc,ruleId,date,changes,newId){
 const r=doc.rules.find(x=>x.id===ruleId);if(!r)throw Error('Recorrência não encontrada.');
 if(date<=r.start_date){Object.assign(r,changes);return r.id;}
 const day=ruleDay(r);
 const next={...r,...changes,id:newId,start_date:date,day:changes.day??day,skip:(r.skip||[]).filter(s=>s>=date)};
 if(r.end_date&&r.end_date<date)throw Error('Esta recorrência já terminou antes dessa data.');
 r.end_date=addDays(date,-1);r.skip=(r.skip||[]).filter(s=>s<date);
 doc.rules.push(next);
 for(const e of doc.entries)if(e.rule_id===r.id&&e.scheduled_date>=date){if(e.scheduled_date===monthDate(e.scheduled_date.slice(0,7),ruleDay(next))&&e.type===next.type){e.rule_id=next.id;}else{delete e.rule_id;delete e.scheduled_date;}}
 return next.id;
}

// ===== Dívidas =====
function debtInfo(doc,d,ref=today()){
 const payments=doc.entries.filter(e=>e.debt_id===d.id).sort((a,b)=>a.date.localeCompare(b.date));
 const paid=payments.filter(e=>e.status==='paid'&&e.date<=ref).reduce((s,e)=>s+e.amount_cents,0);
 const remaining=Math.max(0,d.principal_cents-paid);
 const horizon=Math.min(1200,Math.ceil(remaining/d.monthly_cents)+24);
 const events=remaining?debtEvents(doc,d,ref,addMonths(ref,horizon)):[];
 const planned=payments.filter(e=>e.status==='planned'||e.date>ref);
 const next=events[0]||null;
 const nextDue=next?next.date:null,nextMonth=next?next.debt_month:null;
 const installmentsLeft=events.length+planned.length;
 const lastDates=[...events.map(e=>e.date),...planned.map(e=>e.date)].sort();
 let payoff=remaining?lastDates.at(-1)||null:null,totalWithInterest=null,interestMonths=null,neverEnds=false;
 const rate=(d.interest_bp||0)/10000;
 if(remaining&&rate&&nextDue){let bal=remaining,months=0,paidSum=0;while(bal>0&&months<600){const interest=Math.round(bal*rate);if(d.monthly_cents<=interest){neverEnds=true;break;}bal+=interest;const pay=Math.min(bal,d.monthly_cents);bal-=pay;paidSum+=pay;months++;}if(bal>0)neverEnds=true;if(!neverEnds){interestMonths=months;totalWithInterest=paidSum;payoff=addMonths(nextDue,months-1);}else payoff=null;}
 const months=debtPaymentMonths(doc,d);
 return {payments:payments.map(e=>({...e,installment_month:months.get(e.id)})),paid,remaining,pct:d.principal_cents?Math.min(100,paid/d.principal_cents*100):0,nextMonth,nextDue,overdueSince:next?.original_date||null,installmentsLeft,payoff,totalWithInterest,interestMonths,neverEnds};
}

// ===== Metas / cofrinhos =====
function goalInfo(goal,ref=today()){
 const saved=(goal.contributions||[]).reduce((s,c)=>s+c.amount_cents,0);
 const missing=Math.max(0,goal.target_cents-saved);
 const pct=Math.min(100,saved/goal.target_cents*100);
 let monthsLeft=null,monthly=null,late=false,firstMonth=null,lastMonth=null;
 // Um aporte por mês, do mês atual até o mês ANTERIOR ao prazo (dez/2026 → dez/2027 = 12 aportes). Prazo neste mês = 1 aporte.
 if(goal.deadline&&missing>0){if(goal.deadline<ref)monthsLeft=0;else monthsLeft=Math.max(1,monthsBetween(ref.slice(0,7),goal.deadline.slice(0,7)));if(monthsLeft<=0){late=true;monthly=missing;}else{monthly=Math.ceil(missing/monthsLeft);firstMonth=ref.slice(0,7);lastMonth=shiftMonth(firstMonth,monthsLeft-1);}}
 return {saved,missing,pct,monthsLeft,monthly,late,firstMonth,lastMonth,done:missing===0};
}
function goalsReserved(doc){return (doc.goals||[]).reduce((s,g)=>s+goalInfo(g).saved,0);}

// ===== Quem deve pra quem =====
// Quem pagou = titular da conta (ou do cartão). Quem consumiu = pessoa do lançamento ou divisão.
// A diferença vira dívida entre pessoas; acertos registrados abatem esse valor.
function householdBalances(doc,cutoff=today()){
 const owed=new Map();const add=(from,to,v)=>{if(!from||!to||from===to||!v)return;const k=from+'>'+to;owed.set(k,(owed.get(k)||0)+v);};
 const accountPerson=id=>doc.accounts.find(a=>a.id===id)?.person_id;
 for(const e of doc.entries)if(e.type==='expense'&&e.status==='paid'&&e.date<=cutoff){const payer=accountPerson(e.account_id);for(const [id,v] of shares(e))add(id,payer,v);}
 for(const p of doc.purchases||[])if(p.date<=cutoff){const payer=doc.cards.find(c=>c.id===p.card_id)?.person_id;for(const [id,v] of shares(p))add(id,payer,v);}
 for(const s of doc.settlements||[])if(s.date<=cutoff)add(s.to_id,s.from_id,s.amount_cents);
 const pairs=[];const seen=new Set();
 for(const key of owed.keys()){const [a,b]=key.split('>');const pk=[a,b].sort().join('|');if(seen.has(pk))continue;seen.add(pk);const net=(owed.get(a+'>'+b)||0)-(owed.get(b+'>'+a)||0);if(net>0)pairs.push({from:a,to:b,amount:net});else if(net<0)pairs.push({from:b,to:a,amount:-net});}
 return pairs.sort((x,y)=>y.amount-x.amount);
}

// ===== Importação de extrato (OFX / CSV) =====
function parseBrDate(s){s=String(s||'').trim();let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return `${m[1]}-${m[2]}-${m[3]}`;m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);if(m){const y=m[3].length===2?'20'+m[3]:m[3];const d=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;return validDate(d)?d:null;}m=s.match(/^(\d{4})(\d{2})(\d{2})/);if(m){const d=`${m[1]}-${m[2]}-${m[3]}`;return validDate(d)?d:null;}return null;}
function parseAmount(s){s=String(s??'').trim().replace(/R\$\s*/,'').replace(/\s/g,'');if(!s)return null;let neg=false;if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1);}if(s.endsWith('-')){neg=true;s=s.slice(0,-1);}if(s.startsWith('-')){neg=!neg;s=s.slice(1);}else if(s.startsWith('+'))s=s.slice(1);
 const lastComma=s.lastIndexOf(','),lastDot=s.lastIndexOf('.');
 if(lastComma>lastDot)s=s.replace(/\./g,'').replace(',','.');else if(lastDot>lastComma&&lastComma>=0)s=s.replace(/,/g,'');else if(lastComma<0&&lastDot>=0&&/\.\d{3}$/.test(s)&&!/\.\d{1,2}$/.test(s))s=s.replace(/\./g,'');
 if(!/^\d+(\.\d{1,2})?$/.test(s)){if(/^\d+\.\d+$/.test(s))s=String(Math.round(Number(s)*100)/100);else return null;}
 const [w,f='']=s.split('.');const v=Number(w)*100+Number(f.padEnd(2,'0').slice(0,2));return neg?-v:v;}
function parseOFX(text){const rows=[];const blocks=String(text).split(/<STMTTRN>/i).slice(1);for(const raw of blocks){const block=raw.split(/<\/STMTTRN>/i)[0];const tag=name=>{const m=block.match(new RegExp('<'+name+'>([^<\\r\\n]*)','i'));return m?m[1].trim():'';};const date=parseBrDate(tag('DTPOSTED'));const amount=parseAmount(tag('TRNAMT'));if(!date||amount===null||amount===0)continue;const desc=[tag('NAME'),tag('MEMO')].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' — ')||'Lançamento importado';rows.push({date,amount_cents:amount,description:desc.slice(0,200),fitid:tag('FITID')||null});}return rows;}
function splitCsvLine(line,sep){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const ch=line[i];if(q){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}else if(ch==='"')q=true;else if(ch===sep){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out.map(s=>s.trim());}
function parseCSV(text){
 let lines=String(text).replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());if(!lines.length)return [];
 // Muitos bancos escrevem agência, conta e período antes da tabela: começa na linha que tem data E valor no título.
 const plain=l=>lower(l).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const start=lines.slice(0,40).findIndex(l=>/[;,\t]/.test(l)&&/\b(data|date)\b/.test(plain(l))&&/valor|amount|quantia|credito|debito|entrada|saida/.test(plain(l)));
 if(start>0)lines=lines.slice(start);
 const sep=[';','\t',','].map(s=>[s,splitCsvLine(lines[0],s).length]).sort((a,b)=>b[1]-a[1])[0][0];
 const rows=lines.map(l=>splitCsvLine(l,sep));
 const norm=s=>lower(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 let header=rows[0].map(norm);let hasHeader=header.some(h=>/data|date|descri|hist|valor|amount|memo|lancamento/.test(h));
 let iDate=-1,iDesc=-1,iAmount=-1,iCredit=-1,iDebit=-1;
 if(hasHeader){header.forEach((h,i)=>{if(iDate<0&&/^data|date/.test(h))iDate=i;else if(iDesc<0&&/descri|hist|memo|estabelec|lancamento|titulo|title/.test(h))iDesc=i;else if(/credit|entrada/.test(h))iCredit=i;else if(/debit|saida/.test(h))iDebit=i;else if(iAmount<0&&/valor|amount|quantia/.test(h))iAmount=i;});}
 const body=hasHeader?rows.slice(1):rows;
 if(iDate<0||(iAmount<0&&iCredit<0&&iDebit<0)){const sample=body[0]||[];iDate=sample.findIndex(v=>parseBrDate(v));iAmount=sample.findIndex((v,i)=>i!==iDate&&parseAmount(v)!==null&&/\d/.test(v)&&!parseBrDate(v));iDesc=sample.findIndex((v,i)=>i!==iDate&&i!==iAmount&&v&&parseAmount(v)===null);}
 const out=[];
 for(const r of body){const date=parseBrDate(r[iDate]);let amount=iAmount>=0?parseAmount(r[iAmount]):null;if(amount===null&&(iCredit>=0||iDebit>=0)){const c=iCredit>=0?parseAmount(r[iCredit]):null,d=iDebit>=0?parseAmount(r[iDebit]):null;if(c)amount=Math.abs(c);else if(d)amount=-Math.abs(d);}if(!date||amount===null||amount===0)continue;out.push({date,amount_cents:amount,description:(r[iDesc]||'Lançamento importado').slice(0,200),fitid:null});}
 return out;
}
function parseStatement(text,name=''){const isOfx=/\.ofx$/i.test(name)||/<OFX>|<STMTTRN>/i.test(text);const rows=isOfx?parseOFX(text):parseCSV(text);if(!rows.length)throw Error('Não encontrei lançamentos nesse arquivo. Use um extrato OFX ou um CSV com colunas de data, descrição e valor.');return rows;}
function importKey(accountId,row){return row.fitid?accountId+':ofx:'+row.fitid:accountId+':'+row.date+':'+row.amount_cents+':'+lower(row.description).replace(/\s+/g,' ').slice(0,60);}
// Duplicado = mesmo identificador de importação, ou mesma conta + mesmo valor + mesmo tipo + data até 2 dias de diferença.
function findDuplicate(doc,accountId,row){const key=importKey(accountId,row);const type=row.amount_cents>0?'income':'expense';const amount=Math.abs(row.amount_cents);return doc.entries.find(e=>e.import_id===key)||doc.entries.find(e=>e.account_id===accountId&&e.amount_cents===amount&&e.type===type&&Math.abs((new Date(e.date)-new Date(row.date))/86400000)<=2)||null;}
// A ordem importa: o primeiro que casar vence ("mercado livre" é compra, não mercado). \b evita acertos no meio da palavra (gasolina ≠ gás).
const KEYWORDS=[[/\b(uber ?eats|ifood|rappi|restaurante|lanchonete|padaria|pizza\w*|burger|hamburg\w*|bar)\b/,'Alimentação'],[/\b(mercado ?livre|mercadolivre|amazon|shopee|magalu|magazine luiza|americanas|loja|lojas)\b/,'Compras'],[/\b(uber|99 ?pop|99 ?app|99|taxi|onibus|metro|combust\w*|gasolina|etanol|posto|shell|ipiranga|estaciona\w*|pedagio)\b/,'Transporte'],[/\b(mercado|supermerc\w*|atacad\w*|assai|carrefour|hortifruti|acougue|feira)\b/,'Mercado'],[/\b(farmacia\w*|drogaria\w*|droga|drogasil|raia|pacheco|hospital|clinica|medic\w*|laborat\w*|dentista)\b/,'Saúde'],[/\b(netflix|spotify|prime video|disney\w*|hbo|youtube|apple\.com|google|assinatura)\b/,'Assinaturas'],[/\b(aluguel|condominio|luz|energia|enel|light|cemig|agua|sabesp|gas|internet|vivo|claro|tim|oi)\b/,'Moradia'],[/\b(escola|faculdade|curso|livraria|udemy)\b/,'Educação'],[/\b(cinema|show|ingresso\w*|steam|playstation|xbox)\b/,'Lazer'],[/\b(hotel|airbnb|passagem|latam|gol|azul)\b/,'Viagem']];
const INCOME_KEYWORDS=[[/salario|folha|pagto sal|provento/,'Salário'],[/vale|alelo|sodexo|ticket|vr |va /,'Vale-refeição'],[/reembolso|estorno|devolu/,'Reembolso']];
// Prévia da importação: para cada linha, tipo, categoria sugerida e se é duplicado
// (já existe no MONEI ou repete uma linha anterior do mesmo arquivo). Duplicados e linhas antes do saldo inicial vêm desmarcados.
function importPlan(doc,accountId,rows){
 const account=doc.accounts.find(a=>a.id===accountId);if(!account)throw Error('Escolha a conta do extrato.');
 const seen=new Map();
 return rows.map((row,index)=>{const type=row.amount_cents>0?'income':'expense';const key=importKey(accountId,row);const existing=findDuplicate(doc,accountId,row);const repeated=seen.has(key)?rows[seen.get(key)]:null;if(!seen.has(key))seen.set(key,index);const before=row.date<account.balance_date;
  return {row,index,type,key,category:suggestCategory(doc,row.description,type),duplicate:existing||null,repeatedInFile:repeated,before,checked:!existing&&!repeated&&!before};});
}
// Lançamentos criados a partir das linhas marcadas da prévia.
function importEntries(account,items,ref=today(),newId=()=>crypto.randomUUID()){
 return items.map(it=>({id:newId(),account_id:account.id,person_id:account.person_id,description:it.row.description,amount_cents:Math.abs(it.row.amount_cents),type:it.type,category:it.category,date:it.row.date,status:it.row.date>ref?'planned':'paid',destination_id:null,import_id:it.key}));
}
// ===== Importar fatura de cartão =====
// Na fatura, compra vem positiva em alguns bancos (Nubank) e negativa em outros. O sinal da maioria das linhas diz qual é o caso.
function cardImportPlan(doc,cardId,month,rows){
 if(!(doc.cards||[]).some(c=>c.id===cardId))throw Error('Escolha o cartão da fatura.');if(!isMonth(month))throw Error('Escolha em que mês a fatura vence.');
 const sign=rows.filter(r=>r.amount_cents>0).length*2>=rows.length?1:-1;
 // Cada compra já registrada só pode explicar uma linha do arquivo.
 const known=(doc.purchases||[]).filter(p=>p.card_id===cardId&&p.invoice_month===month);const used=new Set();
 return rows.map((row,index)=>{const amount=row.amount_cents*sign;const credit=amount<0;
  const existing=credit?null:known.find(p=>!used.has(p.id)&&p.amount_cents===amount);if(existing)used.add(existing.id);
  return {row,index,amount_cents:Math.abs(amount),credit,category:suggestCategory(doc,row.description,'expense'),duplicate:existing||null,checked:!credit&&!existing};});
}
function cardImportPurchases(card,month,items,newId=()=>crypto.randomUUID()){
 return items.filter(it=>!it.credit).flatMap(it=>purchaseParts({group_id:newId(),description:it.row.description,category:it.category,person_id:card.person_id,card_id:card.id,date:it.row.date,amount_cents:it.amount_cents,installments:1,first_month:month}));
}
function suggestCategory(doc,description,type){
 const key=lower(description);const names=new Set(categoriesOf(doc,type).map(c=>c.name));
 const exact=suggestionCatalog(doc).find(s=>lower(s.description)===key&&s.type===type&&names.has(s.category));if(exact)return exact.category;
 // Histórico parecido só vence as palavras conhecidas quando mais da metade do texto combina ("Uber Eats" não é "Uber").
 const words=key.split(/[^a-z0-9à-ú]+/).filter(w=>w.length>3);let similar=null,score=0;
 if(words.length)for(const e of [...doc.entries,...(doc.purchases||[]).map(p=>({...p,type:'expense'}))]){if(e.type!==type||!names.has(e.category))continue;const hits=words.filter(w=>lower(e.description).includes(w)).length;if(hits>score){score=hits;similar=e.category;}}
 if(similar&&score*2>words.length)return similar;
 const plain=key.normalize('NFD').replace(/[\u0300-\u036f]/g,'')+' ';
 for(const [re,cat] of type==='income'?INCOME_KEYWORDS:KEYWORDS)if(re.test(plain)&&names.has(cat))return cat;
 if(similar)return similar;
 const fallback=type==='income'?'Outras entradas':'Outros';return names.has(fallback)?fallback:([...names][0]||fallback);
}

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const KEY = 'pfa-json-recovery-v1';
const PATH = 'pfa-json-path-v1';
const STATE = KEY + '-state';
const THEME_KEY = 'pfa-theme';

let fileEtag = null;
let saveTask = null;
let saveError = '';
let entriesPage = 0;
let selectedCardId = '';
let doc = blank();
let path = '';
let revision = 0;
let savedRevision = -1;
let undo = [];
let editing = null;
let saveTimer = null;
let saving = false;
let active = false;
let documentEpoch = 0;
let recoveryAvailable = true;
let lastSavedAt = null;
let lastBackupDir = '';
let lastDownloadAt = null;

const THEMES = [
  ['light', 'Jardim', 'Claro e verde'],
  ['dark', 'Floresta', 'Escuro e verde'],
  ['navy', 'Oceano', 'Azul profundo'],
  ['plum', 'Ameixa', 'Escuro e violeta'],
  ['sand', 'Areia', 'Claro e quente'],
  ['rose', 'Rosa', 'Claro e rosado'],
  ['lavender', 'Lavanda', 'Claro e lilás'],
  ['sunset', 'Pôr do sol', 'Claro e terracota'],
  ['graphite', 'Grafite', 'Escuro e neutro'],
  ['midnight', 'Meia-noite', 'Escuro e índigo'],
  ['system', 'Automático', 'Acompanha o sistema']
];

let uiPrefs = { density: 'compact', showChart: true, reduceMotion: false, privacyDefault: false };
try {
  Object.assign(uiPrefs, JSON.parse(localStorage.getItem('monei-ui-preferences') || '{}'));
} catch {}

const titles = {
  overview: 'Visão geral',
  accounts: 'Contas e saldos',
  entries: 'Lançamentos',
  debts: 'Dívidas',
  cards: 'Cartões e faturas',
  people: 'Pessoas da casa',
  categories: 'Categorias',
  preferences: 'Configurações',
  future: 'Planejar',
  reports: 'Relatórios'
};

// Endereço de cada tela: F5, voltar e avançar do navegador mantêm a pessoa onde ela estava.
const SLUGS = {
  overview: 'inicio', entries: 'lancamentos', cards: 'cartoes', accounts: 'contas', future: 'planejar',
  debts: 'dividas', reports: 'relatorios', people: 'pessoas', categories: 'categorias', preferences: 'configuracoes'
};
const viewFromAddress = () => Object.keys(SLUGS).find(name => '#/' + SLUGS[name] === location.hash);

const dateText = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR');
const shortDate = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const monthText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + '/' + s.slice(2, 4);
const monthLongText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const timeText = iso => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? 'às ' + time : 'em ' + d.toLocaleDateString('pt-BR') + ' às ' + time;
};

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function button(text, fn, cls = 'text-btn') {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}

let notificationTimer;
function notify(text, error = false) {
  clearTimeout(notificationTimer);
  $('#message').textContent = text;
  $('#message').className = error ? 'error' : '';
  notificationTimer = setTimeout(() => {
    $('#message').textContent = '';
  }, error ? 8000 : 4000);
}

function empty(container, title, text) {
  container.replaceChildren();
  const box = el('div', undefined, 'empty');
  box.append(el('b', title), el('span', text));
  container.append(box);
}

function cache() {
  try {
    localStorage.setItem(STATE, JSON.stringify({ document: doc, path, etag: fileEtag, saved_at: lastSavedAt }));
    recoveryAvailable = true;
    return true;
  } catch {
    recoveryAvailable = false;
    return false;
  }
}

function dirty() {
  return revision !== savedRevision;
}

function fileNameOnly(fullPath) {
  return fullPath ? fullPath.split(/[\\/]/).pop() : '';
}

function folderOnly(fullPath) {
  return fullPath ? fullPath.replace(/[\\/][^\\/]*$/, '') : '';
}

// Faixa permanente que diz, sem rodeios, onde os dados estão e quando foram salvos.
function fileStatus() {
  const banner = $('#data-banner');
  if (!banner) return;
  banner.replaceChildren();
  const text = el('div', undefined, 'banner-text');
  const actions = el('div', undefined, 'banner-actions');
  const name = fileNameOnly(path);
  if (saveError) {
    banner.className = 'data-banner error';
    text.append(el('b', `⚠️ Não foi possível salvar no arquivo ${name}.`), el('small', saveError + ' Por enquanto suas alterações estão só neste navegador.'));
    actions.append(button('Tentar de novo', () => saveDisk().catch(() => {}), 'primary'), button('Baixar uma cópia', download, 'quiet'));
  } else if (path && (saving || dirty())) {
    banner.className = 'data-banner busy';
    text.append(el('b', `Salvando no arquivo ${name}…`), el('small', folderOnly(path)));
  } else if (path) {
    banner.className = 'data-banner ok';
    text.append(
      el('b', `✓ Salvo no arquivo ${name}${lastSavedAt ? ' ' + timeText(lastSavedAt) : ''}`),
      el('small', `${folderOnly(path)} · uma cópia datada fica em ${lastBackupDir ? fileNameOnly(lastBackupDir) : 'MONEI-backups'} a cada salvamento`)
    );
    actions.append(button('Trocar arquivo', openStorage, 'quiet'));
  } else {
    banner.className = 'data-banner warn';
    text.append(
      el('b', '⚠️ Só neste navegador — se limpar o navegador, perde tudo.'),
      el('small', (lastDownloadAt ? `Última cópia baixada ${timeText(lastDownloadAt)} (não atualiza sozinha). ` : '') +
        (recoveryAvailable ? 'Salve num arquivo do seu PC para guardar de verdade.' : 'O navegador também não conseguiu guardar. Salve num arquivo agora.'))
    );
    actions.append(button('Salvar em arquivo', openStorage, 'primary'));
  }
  banner.append(text, actions);
  $('#save-btn').textContent = path ? 'Salvar' : 'Salvar em arquivo';
  $('#undo-btn').disabled = !undo.length;
  const note = $('#preferences-file-note');
  if (note) note.textContent = path ? `Salvando em ${path}. Cópias datadas em MONEI-backups, na mesma pasta.` : 'Ainda não há arquivo escolhido: os dados estão só neste navegador.';
}

function change(fn) {
  const before = JSON.stringify(doc);
  try {
    fn();
    validate(doc);
  } catch (e) {
    doc = JSON.parse(before);
    throw e;
  }
  undo.push(before);
  if (undo.length > 30) undo.shift();
  revision++;
  doc.updated_at = new Date().toISOString();
  cache();
  render();
  fileStatus();
  if (path) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDisk().catch(() => {}), 600);
  }
}

async function saveDisk() {
  if (saveTask) {
    await saveTask;
    if (path && dirty()) return saveDisk();
    return;
  }
  if (!path) {
    openStorage();
    return;
  }
  const target = path;
  const epoch = documentEpoch;
  const rev = revision;
  const snap = JSON.parse(JSON.stringify(doc));
  saving = true;
  fileStatus();
  saveTask = (async () => {
    const response = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: target, document: snap, expected_etag: fileEtag }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.detail || 'Não foi possível salvar.');
    if (target === path && epoch === documentEpoch) {
      savedRevision = rev;
      fileEtag = result.etag;
      saveError = '';
      lastSavedAt = new Date().toISOString();
      lastBackupDir = result.backup_dir || '';
      cache();
    }
  })();
  try {
    await saveTask;
  } catch (e) {
    saveError = e.message;
    notify('Falha ao salvar: ' + e.message, true);
    throw e;
  } finally {
    saveTask = null;
    saving = false;
    fileStatus();
  }
  if (epoch === documentEpoch && path && dirty()) return saveDisk();
}

async function openDiskFile(targetPath) {
  const response = await fetch('/api/open-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: targetPath }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.detail || 'Não foi possível abrir o arquivo.');
  if (active && dirty() && !await askConfirm('Substituir o que está aberto agora pelo arquivo selecionado?')) return false;
  const oldFormat = result.document.version === 1;
  start(result.document, result.path, result.etag);
  lastSavedAt = new Date().toISOString();
  if (oldFormat) {
    // Grava no formato novo; o servidor guarda antes uma cópia do arquivo no formato antigo.
    revision++;
    saveDisk().then(() => notify('Arquivo atualizado para o formato novo. O original ficou guardado como ' + fileNameOnly(result.path).replace(/\.json$/i, '') + '.formato-antigo-v1.json.')).catch(() => {});
  } else {
    savedRevision = revision;
    notify('Arquivo aberto: ' + fileNameOnly(result.path) + '. Cada alteração é salva nele automaticamente.');
  }
  fileStatus();
  return true;
}

function dialogButtons(container, options) {
  container.replaceChildren();
  for (const option of options) {
    const b = el('button', option.label, option.cls || 'quiet');
    b.value = option.value;
    container.append(b);
  }
}

// Confirmação. Com danger:true, o botão de confirmar fica vermelho (excluir, substituir…).
function askConfirm(message, { title = 'Confirmar', cancel = 'Cancelar', confirm = 'Confirmar', danger = false } = {}) {
  return askChoice(title, message, [
    { value: 'cancel', label: cancel, cls: 'quiet' },
    { value: 'confirm', label: confirm, cls: danger ? 'danger' : 'primary' }
  ]).then(v => v === 'confirm');
}

function askChoice(title, message, options) {
  return new Promise(resolve => {
    const dialog = $('#confirmation');
    $('#confirmation-title').textContent = title;
    $('#confirmation-text').textContent = message;
    dialogButtons($('#confirmation-actions'), options);
    dialog.returnValue = 'cancel';
    dialog.onclose = () => resolve(dialog.returnValue && dialog.returnValue !== 'cancel' ? dialog.returnValue : null);
    dialog.showModal();
    $('#confirmation-actions button')?.focus();
  });
}

// "Alterações não salvas" só aparece quando a pessoa realmente digitou ou escolheu algo.
function rememberForm(dialog) {
  dialog.dataset.touched = '';
}
for (const type of ['input', 'change']) {
  document.addEventListener(type, event => {
    const dialog = event.target.closest?.('dialog');
    if (dialog && event.isTrusted && event.target.matches('input,select,textarea')) dialog.dataset.touched = '1';
  }, true);
}
function formChanged(dialog) {
  return Boolean(dialog?.open && dialog.dataset.touched === '1');
}

let discardPending = false;
async function closeForm(dialog, after) {
  if (discardPending) return;
  const focus = document.activeElement;
  discardPending = true;
  try {
    if (formChanged(dialog) && !await askConfirm('Você digitou informações que ainda não foram salvas. Deseja descartá-las?', {
      title: 'Descartar o que foi digitado?',
      cancel: 'Continuar preenchendo',
      confirm: 'Descartar',
      danger: true
    })) {
      if (focus?.isConnected) focus.focus();
      return;
    }
    dialog.close();
    if (after) after();
  } finally {
    discardPending = false;
  }
}

function downloadFile(content, name, type) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function download() {
  downloadFile(JSON.stringify(doc, null, 2), `monei-financas-${today()}.json`, 'application/json');
  lastDownloadAt = new Date().toISOString();
  fileStatus();
  notify('Cópia baixada. Ela não se atualiza sozinha: para salvar sempre, escolha um arquivo no PC.');
}

function view(name, remember = true) {
  const changed = $('#' + name).hidden;
  $$('.view').forEach(e => e.hidden = e.id !== name);
  $$('nav [data-view]').forEach(e => {
    e.classList.toggle('selected', e.dataset.view === name);
    e.setAttribute('aria-current', e.dataset.view === name ? 'page' : 'false');
  });
  $('#page-title').textContent = titles[name];
  $('#page-title').focus({ preventScroll: true });
  if (changed) window.scrollTo(0, 0);
  if (remember && viewFromAddress() !== name) history.pushState(null, '', '#/' + SLUGS[name]);
}

function start(data, newPath = '', etag = null) {
  fileEtag = etag;
  saveError = '';
  const checked = validate(data);
  clearTimeout(saveTimer);
  documentEpoch++;
  doc = checked;
  path = newPath;
  revision = 0;
  savedRevision = -1;
  undo = [];
  active = true;
  lastSavedAt = null;
  if (!doc.cards.some(c => c.id === selectedCardId)) {
    selectedCardId = doc.cards[0]?.id || '';
  }
  cache();
  try { localStorage.setItem(PATH, path); } catch {}
  $('#welcome').close();
  render();
  fileStatus();
}

function accountName(id) {
  const a = doc.accounts.find(a => a.id === id);
  const c = doc.cards.find(c => c.id === id);
  return a ? a.name + (doc.people.length > 1 ? ' · ' + a.owner : '') : c ? c.name : 'Escolha uma conta ao pagar';
}

function applyMonthStep(input, delta) {
  const current = input.value || today().slice(0, 7);
  input.value = shiftMonth(current, delta);
  input.dispatchEvent(new Event('change'));
}

function setPrivacyMode(hidden) {
  setPrivacy(hidden);
  document.documentElement.classList.toggle('privacy', hidden);
  $('#privacy-toggle').textContent = hidden ? 'Mostrar valores' : 'Ocultar valores';
  $('#privacy-toggle').setAttribute('aria-pressed', String(hidden));
  render();
}

function applyTheme(theme) {
  const allowed = THEMES.some(t => t[0] === theme);
  if (!allowed) theme = 'light';
  const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.mode = ['dark', 'navy', 'plum', 'graphite', 'midnight'].includes(resolved) ? 'dark' : 'light';
  document.documentElement.style.colorScheme = document.documentElement.dataset.mode;
  document.documentElement.dataset.themeChoice = theme;
  $$('[data-theme-select]').forEach(select => select.value = theme);
  $$('button[data-theme-choice]').forEach(b => b.classList.toggle('selected', b.dataset.themeChoice === theme));
}

function chooseTheme(theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    notify('Preferência válida nesta sessão.');
  }
}

function applyPreferences() {
  document.documentElement.dataset.density = uiPrefs.density === 'comfortable' ? 'comfortable' : 'compact';
  document.documentElement.dataset.motion = uiPrefs.reduceMotion ? 'reduced' : 'normal';
  $('#show-chart').checked = uiPrefs.showChart;
  $('#reduce-motion').checked = uiPrefs.reduceMotion;
  $('#privacy-default').checked = uiPrefs.privacyDefault;
  $$('button[data-density]').forEach(b => b.classList.toggle('selected', b.dataset.density === document.documentElement.dataset.density));
}

function savePreferences() {
  applyPreferences();
  try {
    localStorage.setItem('monei-ui-preferences', JSON.stringify(uiPrefs));
  } catch {}
  render();
}

// Ícone colorido da categoria, igual em todas as telas.
function categoryBadge(name, type) {
  const info = categoryInfo(doc, name, type);
  const badge = el('span', info?.icon || '•', 'cat-badge');
  badge.style.setProperty('--cat-color', info?.color || '#a0aec0');
  badge.setAttribute('aria-hidden', 'true');
  return badge;
}

function categoryOptions(type, current) {
  const list = categoriesOf(doc, type).map(c => [c.name, `${c.icon || '•'} ${c.name}`]);
  if (current && !list.some(([n]) => n === current)) list.push([current, current]);
  return list;
}

function tagsText(tags) {
  return (tags || []).map(t => '#' + t).join(' ');
}

function parseTags(text) {
  return [...new Set(String(text || '').split(/[,#]/).map(t => t.trim()).filter(Boolean).map(t => t.slice(0, 40)))].slice(0, 20);
}

const OPTIONAL_FIELDS = ['institution', 'end_date', 'last_four', 'note', 'tags', 'limit', 'interest', 'deadline', 'saved', 'repeat_until', 'payment_account_id', 'icon'];
const ICONS = ['•', '🏠', '🛒', '🍽️', '🚌', '🚗', '⛽', '💊', '🎉', '📺', '📚', '🛍️', '✈️', '💳', '👶', '🐶', '🎁', '💡', '📱', '💼', '✨', '↩️', '🏦', '💰', '🧾', '🏋️', '☕', '🍺', '🎮', '🔧'];

function field(name, label, type = 'text', value = '', options = null, full = false) {
  const box = el('label', label, full ? 'full' : '');
  let input;
  if (options) {
    input = el('select');
    for (const [v, text] of options) input.append(new Option(text, v));
    input.value = value ?? '';
  } else if (type === 'textarea') {
    input = el('textarea');
    input.rows = 2;
    input.value = value ?? '';
    input.maxLength = 1000;
  } else {
    input = el('input');
    input.type = type;
    if (type === 'checkbox') input.checked = Boolean(value);
    else input.value = value ?? '';
  }
  input.name = name;
  input.required = type !== 'checkbox' && !OPTIONAL_FIELDS.includes(name);
  if (['amount', 'balance', 'principal', 'monthly', 'opening_debt', 'limit', 'target', 'saved', 'interest'].includes(name)) {
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
  }
  if (type === 'text') input.maxLength = 200;
  if (type === 'checkbox') box.className = 'check-line' + (full ? ' full' : '');
  box.append(input);
  $('#fields').append(box);
  return input;
}

function hint(text, cls = 'note full') {
  const p = el('p', text, cls);
  $('#fields').append(p);
  return p;
}

function amountText(n) {
  if (n === undefined || n === null) return '';
  const value = BigInt(Math.abs(n || 0));
  return (n < 0 ? '-' : '') + (value / 100n).toString() + ',' + (value % 100n).toString().padStart(2, '0');
}

function accountOptions(cashOnly = false, optional = false, placeholder = '') {
  return [
    ['', placeholder || (optional ? 'Escolher só na hora de pagar' : cashOnly ? 'Escolha a conta ou o dinheiro vivo' : 'Escolha a conta')],
    ...doc.accounts
      .filter(a => !cashOnly || a.kind !== 'benefit')
      .map(a => [a.id, `${a.name}${doc.people.length > 1 ? ' · ' + a.owner : ''} · ${money(balance(doc, a))}${a.kind === 'benefit' ? ' (VR)' : a.kind === 'cash' ? ' (dinheiro vivo)' : ''}`])
  ];
}

function personOptions(placeholder = 'Escolha a pessoa') {
  return [['', placeholder], ...doc.people.map(p => [p.id, p.name])];
}

function personField(label, value) {
  if (doc.people.length === 1) {
    const input = el('input');
    input.type = 'hidden';
    input.name = 'person_id';
    input.value = doc.people[0].id;
    $('#fields').append(input);
    return null;
  }
  return field('person_id', label, 'text', value || '', personOptions());
}

// Divisão do gasto entre pessoas da casa (partes iguais).
function splitField(selected) {
  if (doc.people.length < 2) return;
  const wrap = el('div', undefined, 'split-box full');
  const toggle = el('label', undefined, 'check-line');
  const check = el('input');
  check.type = 'checkbox';
  check.name = 'split_on';
  check.checked = Array.isArray(selected) && selected.length > 1;
  toggle.append(check, document.createTextNode(' Dividir esse gasto entre pessoas da casa (partes iguais)'));
  const people = el('div', undefined, 'split-people');
  for (const p of doc.people) {
    const item = el('label', undefined, 'check-chip');
    const box = el('input');
    box.type = 'checkbox';
    box.name = 'split_person';
    box.value = p.id;
    box.checked = check.checked ? selected.includes(p.id) : true;
    item.append(box, document.createTextNode(' ' + p.name));
    people.append(item);
  }
  const preview = el('small', '', 'note');
  const sync = () => {
    people.hidden = !check.checked;
    preview.hidden = !check.checked;
    const ids = [...people.querySelectorAll('input:checked')].map(i => i.value);
    let total = 0;
    try { total = cents($('#fields [name=amount]')?.value || '0'); } catch {}
    preview.textContent = ids.length < 2 ? 'Marque pelo menos duas pessoas.' : total > 0
      ? 'Cada um fica com: ' + splitEqual(total, ids).map(([id, v]) => `${personName(doc, id)} ${money(v)}`).join(' · ')
      : `${ids.length} pessoas, partes iguais.`;
  };
  check.onchange = sync;
  people.onchange = sync;
  $('#fields [name=amount]')?.addEventListener('input', sync);
  wrap.append(toggle, people, preview);
  $('#fields').append(wrap);
  sync();
}

function readSplit() {
  if (!$('#fields [name=split_on]')?.checked) return null;
  const ids = $$('#fields [name=split_person]:checked').map(i => i.value);
  if (ids.length < 2) throw Error('Para dividir, marque pelo menos duas pessoas.');
  return ids;
}

function noteAndTags(p) {
  const details = el('details', undefined, 'extra-fields full');
  details.open = Boolean(p.note || p.tags?.length);
  details.append(el('summary', 'Observação e etiquetas (opcional)'));
  const grid = el('div', undefined, 'form-grid');
  details.append(grid);
  $('#fields').append(details);
  const holder = $('#fields');
  // Os campos são criados dentro do bloco recolhível.
  const note = field('note', 'Observação', 'textarea', p.note || '', null, true);
  const tags = field('tags', 'Etiquetas (separe por vírgula)', 'text', (p.tags || []).join(', '), null, true);
  tags.placeholder = 'ex.: viagem, presente';
  grid.append(note.parentElement, tags.parentElement);
  return holder;
}

function renderModeTabs(activeTab, p) {
  const bar = el('div', undefined, 'mode-tabs full');
  const tabs = [
    ['expense', '− Saída'],
    ['income', '+ Entrada'],
    ['purchase', '▰ Cartão'],
    ['transfer', '⇄ Transferência']
  ];
  for (const [mode, label] of tabs) {
    const btn = button(label, () => {
      const currentDesc = $('#editor-form [name=description]')?.value || p.description || '';
      const currentAmount = $('#editor-form [name=amount]')?.value || '';
      const draft = { ...p, description: currentDesc, category: undefined };
      try { if (currentAmount.trim()) draft.amount_cents = cents(currentAmount); } catch {}
      const touched = $('#editor').dataset.touched;
      if (mode === 'purchase') {
        if (!doc.cards.length) {
          notify('Cadastre um cartão primeiro para lançar compras no crédito.');
          closeForm($('#editor'), () => { view('cards'); edit('card'); });
          return;
        }
        buildEditor('purchase', null, draft, false);
      } else {
        buildEditor('entry', null, { ...draft, type: mode }, false);
      }
      $('#editor').dataset.touched = touched;
    }, 'mode-tab' + (activeTab === mode ? ' selected' : ''));
    bar.append(btn);
  }
  $('#fields').append(bar);
}

function wireDescriptionAutocomplete(kind) {
  const descInput = $('#fields [name=description]');
  if (!descInput) return;
  const catalog = suggestionCatalog(doc);
  if (!catalog.length) return;
  let datalist = $('#description-suggestions');
  if (!datalist) {
    datalist = el('datalist');
    datalist.id = 'description-suggestions';
    document.body.append(datalist);
  }
  datalist.replaceChildren();
  for (const item of catalog) {
    const opt = document.createElement('option');
    opt.value = item.description;
    datalist.append(opt);
  }
  descInput.setAttribute('list', 'description-suggestions');
  const categorySelect = $('#fields [name=category]');
  let categoryTouched = false;
  if (categorySelect) categorySelect.addEventListener('change', e => { if (e.isTrusted) categoryTouched = true; });
  descInput.addEventListener('change', () => {
    const key = descInput.value.trim().toLocaleLowerCase('pt-BR');
    const match = catalog.find(item => item.description.toLocaleLowerCase('pt-BR') === key);
    if (!match) return;
    if (categorySelect && !categoryTouched && match.category && [...categorySelect.options].some(o => o.value === match.category)) {
      categorySelect.value = match.category;
    }
    const accountSelect = $('#fields [name=account_id]');
    if (kind === 'entry' && accountSelect && !accountSelect.value && match.account_id) accountSelect.value = match.account_id;
    const cardSelect = $('#fields [name=card_id]');
    if (kind === 'purchase' && cardSelect && !cardSelect.value && match.card_id) {
      cardSelect.value = match.card_id;
      cardSelect.dispatchEvent(new Event('change'));
    }
  });
}

function edit(kind, id = null, defaults = {}) {
  buildEditor(kind, id, defaults, true);
}

function buildEditor(kind, id = null, defaults = {}, openModal = true) {
  // Sem conta cadastrada, nunca abre lançamento: começa pelo passo a passo.
  if (['entry', 'rule', 'settle', 'purchase', 'card', 'goal', 'settlement'].includes(kind) && !doc.accounts.length && !(kind === 'card' && onboardingActive())) {
    notify('Primeiro cadastre onde está seu dinheiro.');
    startOnboarding();
    return;
  }
  if (kind === 'purchase' && !doc.cards.length) {
    notify('Cadastre o cartão primeiro. Depois adicione a compra.');
    view('cards');
    buildEditor('card', null, {}, true);
    return;
  }

  const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', card: 'cards', person: 'people', budget: 'budgets', category: 'categories', goal: 'goals', settlement: 'settlements' }[kind];
  let original = collection && id ? doc[collection].find(x => x.id === id) : null;
  if (kind === 'purchase' && id) {
    const parts = doc.purchases.filter(p => p.group_id === id).sort((a, b) => a.installment - b.installment);
    if (parts.length) original = { ...parts[0], amount_cents: parts.reduce((s, p) => s + p.amount_cents, 0), first_month: parts[0].invoice_month };
  }

  const p = { ...original, ...(kind === 'rule' && defaults.split_from ? defaults : {}), ...(original ? {} : defaults) };
  editing = { kind, id, original, defaults };
  $('#fields').replaceChildren();
  $('#form-error').textContent = '';

  const titlesMap = {
    account: id ? 'Editar conta' : 'Onde está seu dinheiro?',
    entry: id ? 'Editar lançamento' : defaults.rule_id ? 'Alterar só esta ocorrência' : (p.type === 'income' ? 'Recebi dinheiro' : p.type === 'transfer' ? 'Transferir entre minhas contas' : p.status === 'planned' ? 'Gasto futuro' : 'Novo lançamento'),
    debt: id ? 'Editar dívida' : 'Adicionar empréstimo ou dívida',
    rule: defaults.split_from ? 'Alterar a partir de ' + dateText(defaults.split_from) : id ? 'Editar conta que se repete' : 'Conta que se repete todo mês',
    settle: defaults.source === 'invoice' ? 'Pagar fatura' : defaults.source === 'debt' ? 'Registrar pagamento da dívida' : defaults.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento',
    person: id ? 'Editar pessoa' : 'Adicionar pessoa da casa',
    card: id ? 'Editar cartão' : 'Cadastrar cartão',
    purchase: id ? 'Editar compra no cartão' : 'Comprei no cartão',
    budget: id ? 'Editar orçamento' : 'Orçamento da categoria',
    category: id ? 'Editar categoria' : 'Nova categoria',
    goal: id ? 'Editar meta' : 'Nova meta',
    goalmove: defaults.direction === 'out' ? 'Retirar da meta' : 'Guardar dinheiro na meta',
    settlement: 'Registrar acerto entre pessoas'
  };
  $('#editor-title').textContent = titlesMap[kind];

  if (!id && !defaults.rule_id && (kind === 'entry' || kind === 'purchase') && p.type !== 'card_payment') {
    renderModeTabs(kind === 'purchase' ? 'purchase' : (p.type || 'expense'), p);
  }

  let focusName = null;

  if (kind === 'budget') {
    field('month', 'Mês do orçamento', 'month', p.month || $('#budget-month').value || today().slice(0, 7));
    field('category', 'Categoria', 'text', p.category || categoriesOf(doc, 'expense')[0]?.name || '', categoryOptions('expense', p.category));
    field('limit', 'Limite para o mês (R$)', 'text', p.limit_cents === undefined ? '' : amountText(p.limit_cents)).placeholder = 'ex.: 800,00';
    field('rollover', 'Se sobrar, acumular para o mês seguinte', 'checkbox', p.rollover, null, true);
    hint('Gastos no débito, Pix, dinheiro e parcelas do cartão daquele mês contam no orçamento. Pagar a fatura não conta de novo.');
    focusName = 'limit';
  }

  if (kind === 'person') {
    field('name', 'Nome da pessoa', 'text', p.name);
    field('color', 'Cor para identificar', 'color', p.color || '#7771c4');
    hint('Não é um login. Serve para dizer para quem foi cada gasto e quem deve para quem.');
  }

  if (kind === 'category') {
    field('name', 'Nome da categoria', 'text', p.name).maxLength = 40;
    const used = id && categoryUsage(original) > 0;
    const type = field('type', 'É categoria de…', 'text', p.type || defaults.type || 'expense', [['expense', 'Saída (gasto)'], ['income', 'Entrada (dinheiro que entra)']]);
    if (used) { type.disabled = true; hint('O tipo não pode mudar porque já há lançamentos nesta categoria.'); }
    field('icon', 'Ícone', 'text', p.icon || '•', ICONS.map(i => [i, i]));
    field('color', 'Cor', 'color', p.color || '#3c9274');
  }

  if (kind === 'account') {
    field('name', 'Nome da conta (ex.: PicPay ou Dinheiro vivo)', 'text', p.name);
    personField('Quem é o dono dessa conta?', p.person_id || doc.people[0].id);
    field('kind', 'O que é esse saldo?', 'text', p.kind || 'bank', [
      ['bank', 'Conta bancária / carteira digital'],
      ['cash', 'Dinheiro vivo / em espécie'],
      ['benefit', 'Vale-refeição / alimentação (VR)']
    ]);
    field('balance', 'Quanto tem agora? (R$)', 'text', p.balance_cents === undefined ? '' : amountText(p.balance_cents)).placeholder = 'ex.: 1500,00';
    field('balance_date', 'Esse saldo é de qual data?', 'date', p.balance_date || today());
    hint('Esse é o ponto de partida: lançamentos a partir dessa data mexem no saldo. O VR fica separado do dinheiro livre.');
  }

  if (kind === 'card') {
    field('name', 'Nome / apelido (ex.: Nubank roxinho)', 'text', p.name);
    personField('Quem é o titular do cartão?', p.person_id || doc.people[0].id);
    const digits = field('last_four', 'Últimos 4 dígitos (opcional)', 'text', p.last_four || '');
    digits.maxLength = 4; digits.pattern = '[0-9]{4}'; digits.inputMode = 'numeric'; digits.placeholder = 'Ex.: 0427';
    field('limit', 'Limite do cartão (R$, opcional)', 'text', p.limit_cents ? amountText(p.limit_cents) : '').placeholder = 'ex.: 3000,00';
    const close = field('closing_day', 'Dia em que a fatura fecha', 'number', p.closing_day || 25);
    close.min = 1; close.max = 31;
    const due = field('due_day', 'Dia em que a fatura vence', 'number', p.due_day || 5);
    due.min = 1; due.max = 31;
    const datesHint = hint('', 'card-dates-hint full');
    field('opening_debt', 'Valor que já está na fatura atual (R$)', 'text', amountText(p.opening_debt_cents ?? 0));
    field('opening_month', 'Essa fatura atual vence em qual mês?', 'month', p.opening_month || $('#card-month')?.value || today().slice(0, 7));
    field('payment_account_id', 'Conta que costuma pagar a fatura (opcional)', 'text', p.payment_account_id || '', accountOptions(true, true));
    hint('Em “Valor que já está na fatura” coloque só o que já existia antes de usar o MONEI. Compras novas entram em “Comprei no cartão”.');
    const sync = () => {
      const c = { closing_day: Number(close.value), due_day: Number(due.value) };
      if (!(c.closing_day >= 1 && c.closing_day <= 31 && c.due_day >= 1 && c.due_day <= 31)) { datesHint.textContent = 'Informe dias entre 1 e 31.'; return; }
      const month = invoiceMonth(c, today());
      const lastDay = addDays(closingDate(c, month), -1);
      datesHint.textContent = `Exemplo com a data de hoje: compras até ${shortDate(lastDay)} entram na fatura que fecha em ${shortDate(closingDate(c, month))} e vence em ${shortDate(dueDate(c, month))}. Compras feitas no dia do fechamento já vão para a fatura seguinte.` +
        (c.due_day === c.closing_day ? ' Atenção: fechamento e vencimento no mesmo dia são incomuns; confira na fatura.' : '');
    };
    close.oninput = due.oninput = sync;
    sync();
  }

  if (kind === 'purchase') {
    field('description', 'O que comprou?', 'text', p.description || '', null, true);
    field('card_id', 'Em qual cartão?', 'text', p.card_id || selectedCardId || '', [['', 'Escolha o cartão'], ...doc.cards.map(c => [c.id, cardLabel(doc, c)])]);
    field('amount', 'Valor TOTAL da compra (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const count = field('installments', 'Em quantas parcelas?', 'number', p.installments || 1);
    count.min = 1; count.max = 120;
    field('category', 'Categoria', 'text', p.category || 'Compras', categoryOptions('expense', p.category));
    field('date', 'Data da compra', 'date', p.date || today());
    field('first_month', 'Primeira parcela cai na fatura que vence em', 'month', p.first_month || '');
    personField('Para quem foi essa compra?', p.person_id || doc.cards.find(c => c.id === (p.card_id || selectedCardId))?.person_id || doc.people[0].id);
    splitField(p.split_people);
    const preview = hint('Escolha o cartão e informe o valor total para ver em quais faturas vai cair.');
    preview.id = 'purchase-preview';
    noteAndTags(p);
    const update = (recalculate = false) => {
      const c = doc.cards.find(c => c.id === $('#fields [name=card_id]').value);
      const buyDate = $('#fields [name=date]').value;
      if (recalculate && c && buyDate) $('#fields [name=first_month]').value = invoiceMonth(c, buyDate);
      try {
        const total = cents($('#fields [name=amount]').value);
        const parts = purchaseParts({ group_id: 'preview', amount_cents: total, installments: Number(count.value), first_month: $('#fields [name=first_month]').value });
        const first = parts[0].invoice_month;
        const cardInfo = c ? ` Fatura de ${monthText(first)}: fecha ${shortDate(closingDate(c, first))}, vence ${shortDate(dueDate(c, first))}.` : '';
        const list = parts.length <= 4
          ? parts.map(x => `${x.installment}/${x.installments}: ${money(x.amount_cents)} em ${monthText(x.invoice_month)}`).join(' · ')
          : `${parts.length}x de ${money(parts[0].amount_cents)} · de ${monthText(parts[0].invoice_month)} até ${monthText(parts[parts.length - 1].invoice_month)}`;
        let limitText = '';
        if (c?.limit_cents) {
          const usage = cardUsage(doc, c, total - (editing.original && editing.original.card_id === c.id ? editing.original.amount_cents : 0));
          limitText = usage.level === 'over' ? ` ⚠️ Com essa compra o cartão passa do limite (${Math.round(usage.pct)}% usado).` : ` Limite usado depois da compra: ${Math.round(usage.pct)}%.`;
        }
        preview.textContent = `${list}.${cardInfo} Não sai dinheiro da conta agora: entra nas faturas.${limitText}`;
        preview.classList.toggle('warn-text', limitText.includes('⚠️'));
      } catch {
        preview.textContent = 'Informe valor total, cartão e primeira fatura. Ex.: R$ 1.000,00 em 4 parcelas de R$ 250,00.';
      }
    };
    for (const name of ['amount', 'installments', 'first_month']) $('#fields [name=' + name + ']').oninput = () => update();
    for (const name of ['card_id', 'date']) $('#fields [name=' + name + ']').onchange = () => update(true);
    update(!p.first_month);
    wireDescriptionAutocomplete('purchase');
  }

  if (kind === 'debt') {
    field('name', 'Nome da dívida / credor', 'text', p.name);
    field('principal', 'Quanto falta pagar no total (R$)', 'text', p.principal_cents === undefined ? '' : amountText(p.principal_cents));
    field('monthly', 'Quanto vai pagar por mês (R$)', 'text', p.monthly_cents === undefined ? '' : amountText(p.monthly_cents));
    field('due_date', 'Primeiro vencimento', 'date', p.due_date || today());
    field('interest', 'Juros ao mês (%, opcional)', 'text', p.interest_bp ? amountText(p.interest_bp) : '').placeholder = 'ex.: 2,5';
    hint('Os juros servem só para estimar quando a dívida termina. Se o valor mensal já inclui juros fixos (parcela fechada), deixe em branco.');
  }

  if (kind === 'rule') {
    field('name', 'Nome (ex.: aluguel, internet, salário)', 'text', p.name, null, true);
    const type = field('type', 'É uma…', 'text', p.type || 'expense', [['expense', 'Saída todo mês'], ['income', 'Entrada todo mês']]);
    field('amount', 'Valor por mês (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const cat = field('category', 'Categoria', 'text', p.category || 'Moradia', categoryOptions(p.type || 'expense', p.category));
    field('account_id', 'De qual conta sai / em qual conta entra?', 'text', p.account_id || '', accountOptions());
    personField('De quem é essa conta?', p.person_id || doc.people[0].id);
    if (defaults.split_from) {
      hint(`As ocorrências até ${dateText(addDays(defaults.split_from, -1))} continuam como estavam. A partir de ${dateText(defaults.split_from)} vale o que você salvar aqui.`);
    } else {
      field('start_date', 'Primeira vez que acontece', 'date', p.start_date || today());
    }
    field('end_date', 'Última vez (opcional)', 'date', p.end_date || '');
    type.onchange = () => {
      cat.replaceChildren(...categoryOptions(type.value).map(([v, t]) => new Option(t, v)));
    };
    if (!id) hint('Dica: você também pode marcar “Repetir todo mês” direto num lançamento. É a mesma coisa.');
  }

  if (kind === 'goal') {
    field('name', 'Nome da meta (ex.: Reserva de emergência)', 'text', p.name, null, true);
    field('target', 'Valor que quer juntar (R$)', 'text', p.target_cents ? amountText(p.target_cents) : '');
    field('deadline', 'Até quando? (opcional)', 'date', p.deadline || '');
    if (!id) field('saved', 'Já tem algum valor guardado? (R$, opcional)', 'text', '');
    field('color', 'Cor', 'color', p.color || '#3c9274');
    hint('A meta não tira dinheiro das contas: ela mostra quanto do seu saldo está reservado para esse objetivo.');
  }

  if (kind === 'goalmove') {
    const goal = doc.goals.find(g => g.id === defaults.goal_id);
    field('amount', defaults.direction === 'out' ? 'Quanto vai retirar? (R$)' : 'Quanto vai guardar? (R$)', 'text', defaults.amount_cents ? amountText(defaults.amount_cents) : '');
    field('date', 'Data', 'date', today());
    if (goal) hint(`${goal.name}: guardado ${money(goalInfo(goal).saved)} de ${money(goal.target_cents)}.`);
  }

  if (kind === 'settlement') {
    field('from_id', 'Quem pagou o acerto?', 'text', p.from_id || '', personOptions());
    field('to_id', 'Quem recebeu?', 'text', p.to_id || '', personOptions());
    field('amount', 'Valor (R$)', 'text', p.amount_cents ? amountText(p.amount_cents) : '');
    field('date', 'Data', 'date', p.date || today());
    field('note', 'Observação (opcional)', 'text', p.note || '', null, true);
    hint('O acerto só registra que uma pessoa devolveu dinheiro à outra. Ele não mexe no saldo das contas; se o dinheiro passou de uma conta para outra, registre também uma transferência.');
  }

  if (kind === 'entry' || kind === 'settle') buildEntryFields(kind, id, p, defaults);

  $('#save-another').hidden = !['entry', 'purchase'].includes(kind) || p.type === 'card_payment' || Boolean(id) || Boolean(defaults.rule_id);
  if (openModal) {
    rememberForm($('#editor'));
    $('#editor').showModal();
  }
  queueMicrotask(() => {
    const target = (focusName && $('#fields [name=' + focusName + ']')) || $('#fields input:not([type=hidden]):not([type=checkbox]),#fields select');
    target?.focus();
  });
}

function buildEntryFields(kind, id, p, defaults) {
  const invoice = defaults.source === 'invoice' || p.type === 'card_payment';
  const debtPayment = defaults.source === 'debt' || Boolean(p.debt_id);
  const type = invoice ? 'card_payment' : (p.type || 'expense');
  field('description', 'Descrição (ex.: Mercado, Salário, Uber)', 'text', p.description || '', null, true);
  field('amount', invoice ? 'Quanto vai pagar agora? (R$)' : 'Valor (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
  const dateInput = field('date', kind === 'settle' ? 'Data do pagamento / recebimento' : 'Data', 'date', kind === 'settle' ? today() : p.date || today());
  const typeInput = el('input');
  typeInput.type = 'hidden';
  typeInput.name = 'type';
  typeInput.value = type;
  $('#fields').append(typeInput);
  if (type === 'income' || type === 'expense') {
    field('category', 'Categoria', 'text', p.category || (type === 'income' ? 'Salário' : 'Outros'), categoryOptions(type, p.category));
  }
  field('account_id',
    invoice ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' : type === 'income' ? 'Em qual conta o dinheiro entrou?' : type === 'transfer' ? 'De qual conta sai?' : 'De qual conta sai esse dinheiro?',
    'text', p.account_id || '', accountOptions(invoice));
  if (type === 'transfer') field('destination_id', 'Para qual conta vai?', 'text', p.destination_id || '', accountOptions(false, false, 'Escolha para qual conta vai o dinheiro'));
  const status = field('status', 'Situação', 'text', kind === 'settle' || invoice ? 'paid' : p.status || (p.date > today() ? 'planned' : 'paid'), [['paid', 'Já aconteceu'], ['planned', 'Ainda vai acontecer (previsto)']]);
  if (kind === 'settle' || invoice || debtPayment) status.disabled = true;
  // Data futura nasce como "previsto", a menos que a pessoa escolha outra situação.
  let statusTouched = Boolean(id);
  status.addEventListener('change', e => { if (e.isTrusted) statusTouched = true; });
  dateInput.addEventListener('change', () => {
    if (!statusTouched && !status.disabled) status.value = dateInput.value > today() ? 'planned' : 'paid';
  });
  if (debtPayment && defaults.debt_month) {
    hint(`Este pagamento conta como a parcela de ${monthLongText(defaults.debt_month)}. Depois de salvar, o próximo vencimento passa para o mês seguinte.`, 'card-dates-hint full');
  }
  if (type === 'expense' || type === 'income') {
    const who = personField(type === 'income' ? 'Quem recebeu?' : 'Para quem foi esse gasto?', p.person_id || doc.accounts.find(a => a.id === p.account_id)?.person_id || doc.people[0].id);
    if (who && !id) {
      // Sem escolha manual, a pessoa acompanha o dono da conta escolhida.
      let whoTouched = Boolean(p.person_id);
      who.addEventListener('change', e => { if (e.isTrusted) whoTouched = true; });
      $('#fields [name=account_id]').addEventListener('change', e => {
        const owner = doc.accounts.find(a => a.id === e.target.value)?.person_id;
        if (!whoTouched && owner) who.value = owner;
      });
    }
    if (type === 'expense' && !debtPayment) splitField(p.split_people);
  } else if (!invoice) {
    personField('Quem fez?', p.person_id || doc.people[0].id);
  } else {
    personField('Quem está pagando?', p.person_id || doc.accounts.find(a => a.id === p.account_id)?.person_id || doc.people[0].id);
  }
  if (kind === 'entry' && !id && !defaults.rule_id && (type === 'income' || type === 'expense')) {
    const repeat = field('repeat', 'Repete?', 'text', defaults.repeat || 'none', [['none', 'Não, só esta vez'], ['monthly', 'Sim, todo mês neste dia']]);
    const until = field('repeat_until', 'Até quando? (opcional)', 'date', '');
    const syncRepeat = () => { until.parentElement.hidden = repeat.value !== 'monthly'; };
    repeat.onchange = syncRepeat;
    syncRepeat();
  }
  if (!invoice) noteAndTags(p);
  if (invoice) hint('Escolha a conta ou o dinheiro vivo usado. A fatura diminui e o saldo é debitado uma única vez. O gasto já foi contado quando você lançou as compras.');
  else if (type === 'transfer') hint('Transferência entre suas contas não é gasto: só muda o dinheiro de lugar.');
  else if (!debtPayment) wireDescriptionAutocomplete('entry');
}

function categoryUsage(category) {
  if (!category) return 0;
  const name = category.name;
  if (category.type === 'income') return doc.entries.filter(e => e.type === 'income' && e.category === name).length + doc.rules.filter(r => r.type === 'income' && r.category === name).length;
  return doc.entries.filter(e => e.type === 'expense' && e.category === name).length + doc.rules.filter(r => r.type === 'expense' && r.category === name).length +
    doc.purchases.filter(p => p.category === name).length + doc.budgets.filter(b => b.category === name).length;
}

// Nome + valor do item, para a confirmação de exclusão dizer exatamente o que será apagado.
function describeItem(collection, row) {
  if (!row) return 'este item';
  const label = row.description || row.name || 'item';
  const value = row.amount_cents ?? row.limit_cents ?? row.principal_cents ?? row.target_cents ?? row.balance_cents;
  return `“${label}”${value !== undefined ? ' ' + money(value) : ''}`;
}

async function remove(collection, id) {
  const row = doc[collection].find(x => x.id === id);
  if (collection === 'people') {
    if (doc.people.length === 1) { notify('Mantenha seu próprio perfil. Você pode renomeá-lo.', true); return; }
    if ([...doc.accounts, ...doc.cards, ...doc.entries, ...doc.rules, ...doc.purchases].some(x => x.person_id === id || x.split_people?.includes(id)) || doc.settlements.some(s => s.from_id === id || s.to_id === id)) {
      notify('Essa pessoa tem contas, lançamentos ou acertos. Troque a pessoa nesses itens antes de remover.', true);
      return;
    }
  }
  if (collection === 'cards' && (doc.purchases.some(p => p.card_id === id) || doc.entries.some(e => e.card_id === id))) {
    notify('Este cartão tem compras ou pagamentos. Remova esses itens antes de excluir o cartão.', true);
    return;
  }
  if (collection === 'accounts' && (doc.entries.some(e => e.account_id === id || e.destination_id === id) || doc.rules.some(r => r.account_id === id))) {
    notify('Esta conta tem lançamentos ou contas que se repetem. Remova ou mude esses itens antes.', true);
    return;
  }
  if (collection === 'debts' && doc.entries.some(e => e.debt_id === id)) {
    notify('Esta dívida tem pagamentos registrados. Exclua os pagamentos antes, se quiser apagar a dívida.', true);
    return;
  }
  if (collection === 'categories') return removeCategory(row);
  const extra = collection === 'rules' ? ' Os lançamentos que já aconteceram continuam no histórico.' : collection === 'entries' && row?.type === 'card_payment' ? ' A fatura volta a ficar em aberto nesse valor.' : '';
  if (!await askConfirm(`Excluir ${describeItem(collection, row)}?${extra} Você pode desfazer logo em seguida.`, { title: 'Excluir', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      if (collection === 'rules') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === id && e.status === 'planned'));
        for (const e of doc.entries) if (e.rule_id === id) { delete e.rule_id; delete e.scheduled_date; }
      }
      doc[collection] = doc[collection].filter(x => x.id !== id);
    });
    notify('Excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

async function removeCategory(category) {
  const used = categoryUsage(category);
  const others = categoriesOf(doc, category.type).filter(c => c.id !== category.id);
  if (!others.length) { notify('Mantenha pelo menos uma categoria de ' + (category.type === 'income' ? 'entrada.' : 'saída.'), true); return; }
  let target = null;
  if (used) {
    const fallback = others.find(c => ['Outros', 'Outras entradas'].includes(c.name)) || others[0];
    const choice = await askChoice('Excluir categoria', `“${category.name}” está em ${used} item(ns). Para onde eles vão?`, [
      { value: 'cancel', label: 'Cancelar' },
      { value: fallback.id, label: `Mover para “${fallback.name}” e excluir`, cls: 'danger' }
    ]);
    if (!choice) return;
    target = others.find(c => c.id === choice);
  } else if (!await askConfirm(`Excluir a categoria “${category.name}”?`, { title: 'Excluir categoria', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      if (target) renameCategoryRefs(category, target.name);
      doc.categories = doc.categories.filter(c => c.id !== category.id);
    });
    notify('Categoria excluída.');
  } catch (e) {
    notify(e.message, true);
  }
}

// Troca o nome da categoria em todos os lugares que a usam (lançamentos, compras, recorrências, orçamentos).
function renameCategoryRefs(category, newName) {
  const old = category.name;
  if (category.type === 'income') {
    for (const e of doc.entries) if (e.type === 'income' && e.category === old) e.category = newName;
    for (const r of doc.rules) if (r.type === 'income' && r.category === old) r.category = newName;
    return;
  }
  for (const e of doc.entries) if (e.type === 'expense' && e.category === old) e.category = newName;
  for (const r of doc.rules) if (r.type === 'expense' && r.category === old) r.category = newName;
  for (const p of doc.purchases) if (p.category === old) p.category = newName;
  const months = new Set(doc.budgets.filter(b => b.category === newName).map(b => b.month));
  doc.budgets = doc.budgets.filter(b => !(b.category === old && months.has(b.month)));
  for (const b of doc.budgets) if (b.category === old) b.category = newName;
}

function settle(event) {
  edit('settle', null, { ...event, ...(event.source === 'invoice' ? { account_id: '' } : {}) });
}

// ===== Recorrência: escolher o alcance da alteração =====
async function editOccurrence(occurrence) {
  const ruleId = occurrence.rule_id || occurrence.source_id;
  const rule = doc.rules.find(r => r.id === ruleId);
  if (!rule) return edit('entry', occurrence.id);
  const when = occurrence.scheduled_date;
  const choice = await askChoice('Alterar conta que se repete', `“${rule.name}” de ${dateText(when)}. O que você quer alterar?`, [
    { value: 'cancel', label: 'Cancelar' },
    { value: 'one', label: 'Só esta' },
    { value: 'next', label: 'Esta e as próximas' },
    { value: 'all', label: 'Todas', cls: 'primary' }
  ]);
  if (choice === 'one') {
    const existing = doc.entries.find(e => e.rule_id === rule.id && e.scheduled_date === when);
    if (existing) edit('entry', existing.id);
    else edit('entry', null, { description: rule.name, type: rule.type, category: rule.category, amount_cents: rule.amount_cents, account_id: rule.account_id, person_id: rule.person_id, date: when, status: when > today() ? 'planned' : 'paid', rule_id: rule.id, scheduled_date: when });
  } else if (choice === 'next') {
    edit('rule', rule.id, { split_from: when });
  } else if (choice === 'all') {
    edit('rule', rule.id);
  }
}

async function removeOccurrence(occurrence) {
  const ruleId = occurrence.rule_id || occurrence.source_id;
  const rule = doc.rules.find(r => r.id === ruleId);
  if (!rule) return remove('entries', occurrence.id);
  const when = occurrence.scheduled_date;
  const choice = await askChoice('Excluir conta que se repete', `Excluir “${rule.name}” ${money(rule.amount_cents)} de ${dateText(when)}?`, [
    { value: 'cancel', label: 'Cancelar' },
    { value: 'one', label: 'Só esta', cls: 'danger' },
    { value: 'next', label: 'Esta e as próximas', cls: 'danger' },
    { value: 'all', label: 'Todas', cls: 'danger' }
  ]);
  if (!choice) return;
  try {
    change(() => {
      const r = doc.rules.find(x => x.id === rule.id);
      if (choice === 'one') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && e.scheduled_date === when));
        r.skip = [...new Set([...(r.skip || []), when])].sort();
      } else if (choice === 'next') {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && e.scheduled_date >= when));
        if (when <= r.start_date) doc.rules = doc.rules.filter(x => x.id !== r.id);
        else { r.end_date = addDays(when, -1); r.skip = (r.skip || []).filter(s => s < when); }
        for (const e of doc.entries) if (e.rule_id === r.id && !doc.rules.includes(r)) { delete e.rule_id; delete e.scheduled_date; }
      } else {
        doc.entries = doc.entries.filter(e => !(e.rule_id === r.id && (e.status === 'planned' || e.scheduled_date === when)));
        for (const e of doc.entries) if (e.rule_id === r.id) { delete e.rule_id; delete e.scheduled_date; }
        doc.rules = doc.rules.filter(x => x.id !== r.id);
      }
    });
    notify('Excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

// ===== Onde salvar =====
function openStorage() {
  $('#save-path').value = path;
  $('#settings-error').textContent = '';
  $('#disable-save').hidden = !path;
  rememberForm($('#settings'));
  if (!$('#settings').open) $('#settings').showModal();
  loadStorageModal();
  loadBackups();
}

async function loadStorageModal() {
  const recentsEl = $('#storage-recents');
  const browseEl = $('#storage-browser');
  recentsEl.replaceChildren(el('p', 'Procurando pastas do computador…', 'note'));
  browseEl.replaceChildren();
  try {
    const info = await (await fetch('/api/storage-info')).json();
    recentsEl.replaceChildren();
    const quickBox = el('div', undefined, 'storage-quick-card');
    quickBox.append(
      el('b', 'Recomendado: ' + info.suggested_path),
      el('span', 'Um clique cria a pasta MONEI em Documentos e passa a salvar tudo lá automaticamente.')
    );
    quickBox.append(button('Salvar em Documentos › MONEI', async () => {
      try {
        await fetch('/api/ensure-dir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: info.default_dir }) });
        $('#save-path').value = info.suggested_path;
        await activateSavePath(info.suggested_path);
      } catch (err) {
        $('#settings-error').textContent = err.message;
      }
    }, 'primary'));
    recentsEl.append(quickBox);
    if (info.recent_files.length) {
      recentsEl.append(el('h3', 'Arquivos encontrados no seu computador', 'storage-subtitle'));
      const list = el('div', undefined, 'storage-file-list');
      for (const file of info.recent_files) {
        const row = el('div', undefined, 'storage-file-row');
        const meta = el('div');
        meta.append(el('b', file.name), el('small', file.path));
        const acts = el('div', undefined, 'actions');
        acts.append(
          button('Abrir', async () => {
            try { if (await openDiskFile(file.path)) $('#settings').close(); } catch (err) { $('#settings-error').textContent = err.message; }
          }, 'quiet'),
          button('Salvar por cima', () => { $('#save-path').value = file.path; activateSavePath(file.path); }, 'text-btn')
        );
        row.append(meta, acts);
        list.append(row);
      }
      recentsEl.append(list);
    }
    await browseFolder(info.quick_dirs[0]?.path || '');
  } catch {
    recentsEl.replaceChildren(el('p', 'Não foi possível listar as pastas. Digite o caminho abaixo ou use “Baixar uma cópia”.', 'note'));
  }
}

// Cópias datadas do arquivo atual. Voltar a uma delas é uma alteração comum: dá para desfazer.
async function loadBackups() {
  const box = $('#storage-backups');
  const list = $('#storage-backups-list');
  box.hidden = !path;
  list.replaceChildren();
  if (!path) return;
  try {
    const response = await fetch('/api/backups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail);
    if (!data.backups.length) list.append(el('p', 'Ainda não há cópias deste arquivo.', 'note'));
    for (const b of data.backups) {
      const row = el('div', undefined, 'storage-file-row');
      row.append(el('b', dateText(b.saved_at.slice(0, 10)) + ' às ' + b.saved_at.slice(11, 16)), button('Voltar a esta cópia', () => restoreBackup(b), 'quiet'));
      list.append(row);
    }
  } catch (err) {
    list.append(el('p', err.message, 'error'));
  }
}

async function restoreBackup(backup) {
  try {
    const response = await fetch('/api/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: backup.path }), signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail);
    const old = validate(data.document);
    const when = dateText(backup.saved_at.slice(0, 10)) + ' às ' + backup.saved_at.slice(11, 16);
    if (!await askConfirm(`A cópia de ${when} tem ${old.entries.length} lançamento(s), ${old.accounts.length} conta(s) e ${purchaseGroups(old).length} compra(s) no cartão. Hoje você tem ${doc.entries.length}, ${doc.accounts.length} e ${purchaseGroups(doc).length}. Voltar a essa cópia? O que está aberto agora também fica guardado nas cópias, e você pode desfazer.`, { title: 'Voltar a uma cópia anterior', confirm: 'Voltar a esta cópia' })) return;
    if (path && dirty()) await saveDisk();
    change(() => { doc = old; });
    $('#settings').close();
    notify(`Pronto: os dados voltaram para ${when}. Use “Desfazer” se não era isso.`);
  } catch (err) {
    $('#settings-error').textContent = err.message;
  }
}

async function browseFolder(dirPath = '') {
  const browseEl = $('#storage-browser');
  try {
    const res = await fetch('/api/browse-dir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: dirPath || null }) });
    const data = await res.json();
    if (!res.ok) throw Error(data.detail);
    browseEl.replaceChildren();
    const head = el('div', undefined, 'storage-browser-head');
    head.append(el('small', 'Pasta atual: ' + data.dir));
    if (data.parent) head.append(button('⬆ Subir pasta', () => browseFolder(data.parent), 'text-btn'));
    browseEl.append(head);
    const grid = el('div', undefined, 'storage-chips');
    for (const d of data.dirs.slice(0, 24)) grid.append(button('📁 ' + d.name, () => browseFolder(d.path), 'quiet'));
    for (const f of data.files.slice(0, 24)) grid.append(button('📄 ' + f.name, () => { $('#save-path').value = f.path; notify('Selecionado: ' + f.name + '.'); }, 'quiet'));
    if (!data.dirs.length && !data.files.length) grid.append(el('span', 'Pasta vazia.', 'note'));
    browseEl.append(grid);
    browseEl.append(button('Usar esta pasta (arquivo financas-da-casa.json)', () => {
      const sep = data.dir.includes('\\') ? '\\' : '/';
      $('#save-path').value = data.dir.replace(/[\\/]+$/, '') + sep + 'financas-da-casa.json';
    }, 'text-btn'));
  } catch (err) {
    browseEl.replaceChildren(el('p', err.message, 'error'));
  }
}

async function activateSavePath(next) {
  if (!next) { $('#settings-error').textContent = 'Informe o caminho completo do arquivo.'; return; }
  const control = $('#enable-save');
  control.disabled = true;
  $('#settings-error').textContent = '';
  try {
    if (saveTask) await saveTask;
    const response = await fetch('/api/file-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: next }), signal: AbortSignal.timeout(15000) });
    const status = await response.json();
    if (!response.ok) throw Error(status.detail);
    if (status.exists && !await askConfirm(`Já existe um arquivo do MONEI em ${next}. Salvar por cima dele? Uma cópia do conteúdo atual fica guardada em MONEI-backups.`, { title: 'Substituir arquivo', confirm: 'Salvar por cima', danger: true })) return;
    const old = { path, etag: fileEtag };
    path = next;
    fileEtag = status.etag;
    try {
      await saveDisk();
      cache();
      try { localStorage.setItem(PATH, path); } catch {}
      $('#settings').close();
      notify('Pronto! A partir de agora cada alteração é salva em ' + fileNameOnly(next) + '.');
      onboardingAfterSave();
    } catch (e) {
      path = old.path;
      fileEtag = old.etag;
      throw e;
    }
  } catch (e) {
    $('#settings-error').textContent = e.message;
    fileStatus();
  } finally {
    control.disabled = false;
  }
}

// Salvar o formulário do editor (todos os tipos de item).
function optionalCents(value) {
  const text = String(value || '').trim();
  return text ? cents(text) : null;
}

function setOptional(row, key, value) {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) delete row[key];
  else row[key] = value;
}

// Avisos antes de salvar: orçamento estourado e limite do cartão.
async function confirmWarnings(kind, p, original) {
  const warnings = [];
  if ((kind === 'entry' || kind === 'settle') && (p.type || editing.defaults.type) === 'expense') {
    const amount = cents(p.amount);
    const status = kind === 'settle' || original?.debt_id ? 'paid' : p.status;
    if (status === 'paid' && p.date <= today() && p.category) {
      const month = p.date.slice(0, 7);
      const sameBefore = original && original.type === 'expense' && original.status === 'paid' && original.category === p.category && original.date.slice(0, 7) === month && original.date <= today() ? original.amount_cents : 0;
      const check = budgetCheck(doc, p.category, month, amount - sameBefore);
      if (check?.exceeds) warnings.push(`Esse gasto passa o orçamento de ${p.category} em ${monthText(month)}: fica ${money(check.after)} de ${money(check.available)} (${money(check.over)} acima).`);
    }
  }
  if (kind === 'purchase') {
    const total = cents(p.amount);
    const card = doc.cards.find(c => c.id === p.card_id);
    const sameCard = original && original.card_id === p.card_id ? original.amount_cents : 0;
    if (card?.limit_cents) {
      const usage = cardUsage(doc, card, total - sameCard);
      if (usage.used > card.limit_cents) warnings.push(`Com essa compra o cartão ${card.name} passa do limite: ${money(usage.used)} usados de ${money(card.limit_cents)}.`);
    }
    try {
      const first = purchaseParts({ group_id: 'x', amount_cents: total, installments: Number(p.installments), first_month: p.first_month })[0];
      const sameBefore = original && original.category === p.category ? (doc.purchases.find(x => x.group_id === original.group_id && x.invoice_month === first.invoice_month)?.amount_cents || 0) : 0;
      const check = budgetCheck(doc, p.category, first.invoice_month, first.amount_cents - sameBefore);
      if (check?.exceeds) warnings.push(`A parcela de ${monthText(first.invoice_month)} passa o orçamento de ${p.category}: fica ${money(check.after)} de ${money(check.available)}.`);
    } catch {}
  }
  if (!warnings.length) return true;
  return askConfirm(warnings.join(' ') + ' Salvar mesmo assim?', { title: '⚠️ Atenção', confirm: 'Salvar mesmo assim', cancel: 'Voltar e revisar' });
}

$('#editor-form').onsubmit = async e => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(e.currentTarget));
  const again = e.submitter?.dataset.another === 'true';
  const { kind, id, original, defaults } = editing;
  try {
    const split = ['entry', 'settle', 'purchase'].includes(kind) ? readSplit() : null;
    if (!await confirmWarnings(kind, p, original)) return;
    let message = 'Registrado.';
    change(() => {
      const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', settle: 'entries', card: 'cards', person: 'people', budget: 'budgets', category: 'categories', goal: 'goals', settlement: 'settlements' }[kind];
      let row = { ...original, id: id || crypto.randomUUID() };
      if (kind === 'budget') Object.assign(row, { month: p.month, category: p.category, limit_cents: cents(p.limit), rollover: p.rollover === 'on' });
      if (kind === 'person') Object.assign(row, { name: p.name.trim(), color: p.color });
      if (kind === 'category') {
        const name = p.name.trim();
        const type = original && categoryUsage(original) ? original.type : p.type;
        if (original && original.name !== name) renameCategoryRefs(original, name);
        Object.assign(row, { name, type, icon: p.icon || '•', color: p.color });
      }
      if (kind === 'account') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), kind: p.kind, balance_cents: cents(p.balance), balance_date: p.balance_date });
      if (kind === 'card') {
        Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), last_four: p.last_four.trim(), opening_debt_cents: cents(p.opening_debt), opening_month: p.opening_month, closing_day: Number(p.closing_day), due_day: Number(p.due_day), payment_account_id: p.payment_account_id || null });
        const limit = optionalCents(p.limit);
        if (limit !== null && limit < 0) throw Error('O limite não pode ser negativo.');
        setOptional(row, 'limit_cents', limit);
      }
      if (kind === 'purchase') {
        const group = id || crypto.randomUUID();
        const parts = purchaseParts({
          group_id: group, description: p.description.trim(), person_id: p.person_id, card_id: p.card_id, category: p.category,
          date: p.date, amount_cents: cents(p.amount), installments: Number(p.installments), first_month: p.first_month,
          note: (p.note || '').trim(), tags: parseTags(p.tags), split_people: split
        });
        doc.purchases = doc.purchases.filter(x => x.group_id !== group).concat(parts);
        selectedCardId = p.card_id;
        return;
      }
      if (kind === 'debt') {
        const principal = cents(p.principal);
        const paid = doc.entries.filter(e => e.debt_id === id).reduce((s, e) => s + e.amount_cents, 0);
        if (principal < paid) throw Error('O valor não pode ser menor que os pagamentos já registrados.');
        Object.assign(row, { name: p.name.trim(), principal_cents: principal, monthly_cents: cents(p.monthly), due_date: p.due_date });
        const interest = optionalCents(p.interest);
        if (interest !== null && (interest < 0 || interest > 100000)) throw Error('Informe os juros ao mês entre 0 e 1000%.');
        setOptional(row, 'interest_bp', interest || null);
      }
      if (kind === 'rule') {
        const changes = { name: p.name.trim(), person_id: p.person_id, type: p.type, amount_cents: cents(p.amount), category: p.category, account_id: p.account_id, end_date: p.end_date || null };
        if (defaults.split_from) {
          splitRule(doc, id, defaults.split_from, changes, crypto.randomUUID());
          message = `Alterado a partir de ${dateText(defaults.split_from)}.`;
          return;
        }
        Object.assign(row, changes, { start_date: p.start_date });
        if (original && p.start_date !== original.start_date) delete row.day;
        if (original) {
          // Ocorrências já registradas que não batem mais com a regra viram lançamentos avulsos.
          for (const e of doc.entries) if (e.rule_id === row.id && (e.type !== row.type || e.scheduled_date < row.start_date || (row.end_date && e.scheduled_date > row.end_date) || e.scheduled_date !== monthDate(e.scheduled_date.slice(0, 7), ruleDay(row)))) { delete e.rule_id; delete e.scheduled_date; }
          row.skip = (row.skip || []).filter(s => s >= row.start_date);
        }
      }
      if (kind === 'goal') {
        Object.assign(row, { name: p.name.trim(), target_cents: cents(p.target), deadline: p.deadline || null, color: p.color, contributions: original?.contributions || [] });
        const saved = optionalCents(p.saved);
        if (!original && saved) row.contributions = [{ id: crypto.randomUUID(), date: today(), amount_cents: saved }];
      }
      if (kind === 'goalmove') {
        const goal = doc.goals.find(g => g.id === defaults.goal_id);
        const amount = cents(p.amount);
        if (amount <= 0) throw Error('Informe um valor maior que zero.');
        goal.contributions = [...(goal.contributions || []), { id: crypto.randomUUID(), date: p.date, amount_cents: defaults.direction === 'out' ? -amount : amount }];
        message = defaults.direction === 'out' ? 'Retirada registrada.' : 'Valor guardado na meta.';
        return;
      }
      if (kind === 'settlement') {
        if (p.from_id === p.to_id) throw Error('Escolha duas pessoas diferentes.');
        Object.assign(row, { from_id: p.from_id, to_id: p.to_id, amount_cents: cents(p.amount), date: p.date });
        setOptional(row, 'note', (p.note || '').trim());
      }
      if (kind === 'entry' || kind === 'settle') {
        const type = defaults.source === 'invoice' || original?.type === 'card_payment' ? 'card_payment' : kind === 'settle' ? (defaults.type || 'expense') : p.type;
        const debtPayment = defaults.source === 'debt' || Boolean(original?.debt_id);
        Object.assign(row, {
          description: p.description.trim(),
          person_id: p.person_id,
          amount_cents: cents(p.amount),
          type,
          category: type === 'transfer' ? '' : type === 'card_payment' ? 'Fatura de cartão' : p.category,
          account_id: p.account_id,
          destination_id: type === 'transfer' ? p.destination_id : null,
          date: p.date,
          status: kind === 'settle' || type === 'card_payment' || debtPayment ? 'paid' : p.status
        });
        setOptional(row, 'note', (p.note || '').trim());
        setOptional(row, 'tags', parseTags(p.tags));
        setOptional(row, 'split_people', type === 'expense' ? split : null);
        if (kind === 'entry' && defaults.rule_id && !id) {
          row.rule_id = defaults.rule_id;
          row.scheduled_date = defaults.scheduled_date;
        }
        if (kind === 'settle') {
          if (defaults.source === 'entry') row = { ...doc.entries.find(x => x.id === defaults.source_id), ...row, id: defaults.source_id };
          if (defaults.source === 'rule') {
            if (doc.entries.some(e => e.rule_id === defaults.source_id && e.scheduled_date === defaults.scheduled_date)) throw Error('Esta ocorrência já foi registrada.');
            row.rule_id = defaults.source_id;
            row.scheduled_date = defaults.scheduled_date;
          }
          if (defaults.source === 'debt') row.debt_id = defaults.source_id;
          if (defaults.source === 'invoice') {
            row.card_id = defaults.card_id || defaults.source_id;
            row.invoice_month = defaults.invoice_month;
          }
        }
        if (row.debt_id && (row.type !== 'expense' || row.status !== 'paid')) throw Error('Pagamento de dívida deve ser uma saída que já aconteceu.');
        if (kind === 'entry' && !id && p.repeat === 'monthly' && (type === 'income' || type === 'expense')) {
          // Recorrência única: "repetir todo mês" cria a mesma conta que se repete do Planejar.
          const rule = { id: crypto.randomUUID(), name: row.description, type, amount_cents: row.amount_cents, category: row.category, account_id: row.account_id, person_id: row.person_id, start_date: row.date, end_date: p.repeat_until || null };
          setOptional(rule, 'note', row.note);
          setOptional(rule, 'tags', row.tags);
          doc.rules.push(rule);
          message = 'Registrado. Vai se repetir todo mês' + (rule.end_date ? ' até ' + dateText(rule.end_date) : '') + ' (veja em Planejar).';
          if (row.status !== 'paid') return;
          row.rule_id = rule.id;
          row.scheduled_date = row.date;
        }
      }
      const index = doc[collection].findIndex(x => x.id === row.id);
      if (index >= 0) doc[collection][index] = row;
      else doc[collection].push(row);
    });
    $('#editor').close();
    notify(message);
    onboardingAfterEditor(kind);
    if (again && (kind === 'entry' || kind === 'purchase')) {
      edit(kind, null, kind === 'purchase' ? { card_id: p.card_id, category: p.category } : { type: p.type, status: p.status, category: p.category, account_id: p.account_id });
    }
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
};

function metric(title, value, note, hero = false, compareNote = '', signed = false) {
  const card = el('div', undefined, 'metric' + (hero ? ' hero' : ''));
  const shown = typeof value === 'string' ? value : signed ? signedMoney(value) : money(value);
  card.append(
    el('span', title, 'label'),
    el('strong', shown, typeof value === 'number' && !hero && value < 0 ? 'negative' : ''),
    el('small', compareNote ? `${note} · ${compareNote}` : note)
  );
  return card;
}

const COMPACT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
function compactMoney(n) {
  return isPrivate() ? '••••' : (n < 0 ? '−' : '') + COMPACT.format(Math.abs(n) / 100);
}

function hiddenChart(container) {
  container.replaceChildren(el('p', 'Gráfico oculto enquanto os valores estão ocultos. Clique em “Mostrar valores” no topo para ver.', 'note chart-hidden'));
}

function drawCategories(container, data, type = 'expense') {
  const rows = type === 'income' ? data.incomeCategories : data.categories;
  const totalValue = type === 'income' ? data.income : data.expense;
  if (!rows.length) {
    empty(container, type === 'income' ? 'Nenhuma entrada neste mês' : 'Nenhum gasto neste mês', 'Lance seus gastos e veja aqui quanto vai para cada categoria.');
    return;
  }
  container.replaceChildren();
  const max = rows[0][1];
  for (const [name, value] of rows) {
    const info = categoryInfo(doc, name, type);
    const row = el('div', undefined, 'category');
    const top = el('div', undefined, 'category-top');
    const label = el('span');
    label.append(categoryBadge(name, type), document.createTextNode(' ' + name));
    top.append(label, el('b', money(value)));
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = isPrivate() ? '0%' : (value / max * 100) + '%';
    if (info?.color) fill.style.background = info.color;
    track.append(fill);
    row.append(top, track, el('small', isPrivate() ? '' : Math.round(value / totalValue * 100) + '% do total'));
    container.append(row);
  }
}

function niceStep(range) {
  const raw = range / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const m = raw / power;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * power;
}

// Gráfico de barras com eixo: barras proporcionais a partir do zero, negativas para baixo.
function barChart(container, rows, { valueFn = r => r.balance, labelFn = r => monthText(r.month) } = {}) {
  if (isPrivate()) return hiddenChart(container);
  const values = rows.map(valueFn);
  let hi = Math.max(0, ...values), lo = Math.min(0, ...values);
  if (hi === lo) hi = 100;
  const step = niceStep(hi - lo);
  const top = Math.ceil(hi / step) * step, bottom = Math.floor(lo / step) * step, range = top - bottom;
  const pos = v => (top - v) / range * 100;
  const chartBox = el('div', undefined, 'axis-chart');
  chartBox.setAttribute('role', 'img');
  chartBox.setAttribute('aria-label', 'Gráfico: ' + rows.map(r => `${labelFn(r)} ${money(valueFn(r))}`).join('; '));
  const axis = el('div', undefined, 'axis-y');
  const plot = el('div', undefined, 'axis-plot');
  for (let v = bottom; v <= top + 1; v += step) {
    const tick = el('span', compactMoney(v), 'axis-tick');
    tick.style.top = pos(v) + '%';
    axis.append(tick);
    const line = el('div', undefined, 'axis-line' + (v === 0 ? ' zero' : ''));
    line.style.top = pos(v) + '%';
    plot.append(line);
  }
  const cols = el('div', undefined, 'axis-cols');
  for (const r of rows) {
    const v = valueFn(r);
    const col = el('div', undefined, 'axis-col');
    const bar = el('div', undefined, 'axis-bar' + (v < 0 ? ' bad' : ''));
    bar.style.top = pos(Math.max(v, 0)) + '%';
    bar.style.height = Math.max(0.6, Math.abs(v) / range * 100) + '%';
    const value = el('span', compactMoney(v), 'axis-value' + (v < 0 ? ' negative' : ''));
    value.style.top = v < 0 ? `calc(${pos(v)}% + 4px)` : `calc(${pos(v)}% - 20px)`;
    col.append(bar, value);
    cols.append(col);
  }
  plot.append(cols);
  const labels = el('div', undefined, 'axis-labels');
  for (const r of rows) labels.append(el('span', labelFn(r)));
  chartBox.append(axis, plot);
  container.append(chartBox, labels);
}

function chart(container, rows, table = false) {
  container.replaceChildren();
  barChart(container, rows);
  if (table) {
    const wrap = el('div', undefined, 'table-wrap projection-table');
    const t = el('table');
    const head = el('tr');
    for (const s of ['Mês', 'Entradas previstas', 'Saídas previstas', 'Dinheiro livre no fim do mês']) head.append(el('th', s));
    t.append(head);
    for (const r of rows) {
      const tr = el('tr');
      tr.append(el('td', monthLongText(r.month)), el('td', signedMoney(r.income), 'amount-pos'), el('td', signedMoney(-r.expense), 'amount-neg'), el('td', money(r.balance), r.balance < 0 ? 'negative' : ''));
      t.append(tr);
    }
    wrap.append(t);
    container.append(wrap);
  }
}

function eventSign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

function eventAmount(e) {
  const s = eventSign(e);
  return s === 0 ? '⇄ ' + money(e.amount_cents) : signedMoney(s * e.amount_cents);
}

// Lista de compromissos: sempre mostra data, valor e o que fazer.
function upcoming(container, events, { limit = 5, emptyTitle = 'Nada previsto por aqui', emptyText = 'Cadastre gastos futuros, contas que se repetem ou dívidas.' } = {}) {
  if (!events.length) {
    empty(container, emptyTitle, emptyText);
    return;
  }
  container.replaceChildren();
  for (const e of events.slice(0, limit)) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    const when = e.original_date || e.date;
    const late = when < today();
    const kindText = e.source === 'invoice' ? 'Fatura de cartão' : e.source === 'debt' ? 'Parcela de dívida' + (e.debt_month ? ' de ' + monthText(e.debt_month) : '') : e.source === 'rule' || e.rule_id ? 'Repete todo mês' : e.type === 'transfer' ? 'Transferência' : (e.category || '');
    detail.append(
      el('b', e.source === 'invoice' ? `Fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} · ${monthText(e.month)}` : e.description),
      el('small', `${late ? 'Atrasado desde ' + dateText(when) : dateText(when)} · ${kindText}`, late ? 'late' : '')
    );
    const actions = el('div', undefined, 'item-actions');
    if (e.source === 'invoice') {
      actions.append(button('Ver fatura', () => {
        selectedCardId = e.card_id;
        $('#card-month').value = e.invoice_month;
        view('cards');
        renderCards();
      }));
    }
    if (e.source === 'rule') {
      actions.append(button('Editar', () => editOccurrence(e)), button('Excluir', () => removeOccurrence(e)));
    } else if (e.source === 'entry') {
      actions.append(button('Editar', () => e.rule_id ? editOccurrence(e) : edit('entry', e.id)));
    }
    if (e.source !== 'entry' || e.status === 'planned') actions.append(button(e.type === 'income' ? 'Receber' : 'Pagar', () => settle(e), 'text-btn strong'));
    const icon = e.source === 'invoice' && e.card_id ? '▰' : e.type === 'income' ? '↙' : '↗';
    const amount = el('strong', eventAmount(e), 'event-amount ' + (eventSign(e) > 0 ? 'amount-pos' : eventSign(e) < 0 ? 'amount-neg' : 'amount-neutral'));
    row.append(el('div', icon, 'icon'), detail, amount, actions);
    container.append(row);
  }
  if (events.length > limit) container.append(el('p', `+ ${events.length - limit} outro(s) no período.`, 'note'));
}

// O dia mais apertado do período: o saldo final pode ser bom e ainda assim faltar no meio do caminho.
function tightestDay(outlook) {
  const { low } = outlook;
  const when = low.date === today() ? 'hoje' : dateText(low.date);
  if (low.balance < 0) return `Dia mais apertado: ${when}, com ${money(low.balance)}. Adie um pagamento ou garanta uma entrada antes dessa data.`;
  const reserved = goalsReserved(doc);
  return `Dia mais apertado: ${when}, com ${money(low.balance)}.` + (reserved > low.balance ? ` Isso é menos que os ${money(reserved)} guardados em metas.` : '');
}

function renderOutlook() {
  const end = addDays(today(), 30);
  const outlook = dayProjection(doc, end);
  const root = $('#cash-outlook');
  root.replaceChildren();
  const detail = el('div');
  detail.append(
    el('span', 'PRÓXIMOS 30 DIAS', 'eyebrow'),
    el('h2', outlook.low.balance < 0 ? `Vai faltar dinheiro em ${shortDate(outlook.low.date)}.` : 'Dá para pagar o que está previsto.'),
    el('p', tightestDay(outlook), 'tightest' + (outlook.low.balance < 0 ? ' negative' : '')),
    el('p', `De hoje até ${dateText(end)}: ${signedMoney(outlook.income)} de entradas e ${signedMoney(-outlook.expense)} de saídas previstas (faturas, contas que se repetem, dívidas e previstos). VR não entra.`)
  );
  const value = el('div', undefined, 'outlook-value');
  value.append(
    el('small', `Dinheiro livre previsto em ${shortDate(end)}`),
    el('strong', money(outlook.balance), outlook.balance < 0 ? 'negative' : ''),
    button('Ver planejamento →', () => view('future'))
  );
  root.append(detail, value);
}

function render() {
  for (const id of ['overview-month', 'report-month', 'card-month']) {
    if (!$('#' + id).value) $('#' + id).value = today().slice(0, 7);
  }
  const month = $('#overview-month').value;
  const prevMonth = shiftMonth(month, -1);
  const r = report(doc, month);
  const prevR = report(doc, prevMonth);
  const f = funds(doc);
  const unpaid = invoices(doc).filter(i => i.remaining);
  const due = unpaid.filter(i => i.month <= today().slice(0, 7)).reduce((n, i) => n + i.remaining, 0);
  const reserved = goalsReserved(doc);

  let diffText = '';
  if (prevR.expense > 0) {
    const pct = (r.expense - prevR.expense) / prevR.expense * 100;
    diffText = Math.round(pct) === 0 ? 'igual ao mês anterior' : `${percentText(pct)} vs ${monthText(prevMonth)}`;
  } else if (r.expense > 0) {
    diffText = `${signedMoney(r.expense)} vs ${monthText(prevMonth)} (zerado)`;
  }

  renderOutlook();
  $('#metrics').replaceChildren(
    metric('Dinheiro livre hoje', f.cash, reserved ? `Bancos + dinheiro vivo, sem VR · ${money(reserved)} guardados em metas` : 'Bancos + dinheiro vivo, sem VR', true),
    metric('Vale-refeição (VR)', f.benefit, 'Separado: só para alimentação'),
    metric('Faturas em aberto até este mês', due, 'Cartões ainda não pagos'),
    metric('Gastos em ' + monthText(month), r.expense, 'Débito, Pix, dinheiro e parcelas do cartão', false, diffText)
  );

  drawCategories($('#category-chart'), r);
  const end30 = addDays(today(), 30);
  const events30 = scheduled(doc, today(), end30);
  upcoming($('#overview-invoices'), events30.filter(e => e.source === 'invoice'), { limit: 4, emptyTitle: 'Nenhuma fatura vencendo', emptyText: 'Nenhuma fatura em aberto vence nos próximos 30 dias.' });
  upcoming($('#overview-rules'), events30.filter(e => e.source === 'rule' || (e.source === 'entry' && e.rule_id)), { limit: 4, emptyTitle: 'Nenhuma conta que se repete', emptyText: 'Aluguel, internet e salário aparecem aqui. Cadastre em Planejar.' });
  upcoming($('#overview-debts'), events30.filter(e => e.source === 'debt' || (e.source === 'entry' && e.debt_id)), { limit: 4, emptyTitle: 'Nenhuma parcela de dívida', emptyText: 'Nada de empréstimos ou acordos vencendo nos próximos 30 dias.' });
  upcoming($('#overview-planned'), events30.filter(e => e.source === 'entry' && !e.rule_id && !e.debt_id), { limit: 4, emptyTitle: 'Nenhum outro previsto', emptyText: 'Gastos ou entradas avulsas com data futura aparecem aqui.' });

  chart($('#overview-projection'), projection(doc));
  chart($('#future-projection'), projection(doc, Number($('#horizon').value)), true);
  upcoming($('#future-list'), scheduled(doc, today(), addMonths(today(), 6)), { limit: 40, emptyText: 'Cadastre gastos futuros, contas que se repetem ou dívidas para ver a agenda.' });

  const accountRoot = $('#overview-accounts');
  accountRoot.replaceChildren();
  for (const a of doc.accounts) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', a.name + (doc.people.length > 1 ? ' · ' + a.owner : '') + (a.kind === 'benefit' ? ' · VR' : a.kind === 'cash' ? ' · dinheiro vivo' : '')), el('b', money(balance(doc, a)), balance(doc, a) < 0 ? 'negative' : ''));
    accountRoot.append(row);
  }
  if (!doc.accounts.length) empty(accountRoot, 'Cadastre seus saldos', 'Itaú, Nubank, PicPay, dinheiro vivo e VR.');

  const day = $('#forecast-date').value >= today() ? $('#forecast-date').value : today();
  const forecast = dayProjection(doc, day);
  const result = $('#day-summary');
  result.replaceChildren();
  for (const [label, value, signedValue] of [
    ['Dinheiro livre hoje', forecast.opening, false],
    ['Entradas previstas', forecast.income, true],
    ['Saídas previstas', -forecast.expense, true],
    ['Dinheiro livre em ' + dateText(day), forecast.balance, false],
    ['Dia mais apertado: ' + dateText(forecast.low.date), forecast.low.balance, false]
  ]) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', label), el('b', signedValue ? signedMoney(value) : money(value), value < 0 ? 'negative' : ''));
    result.append(row);
  }

  renderGoals();
  renderBudgets();
  renderPeopleFilters();
  renderAccounts();
  renderEntries();
  renderDebts();
  renderRules();
  renderCards();
  renderReport();
  renderPeople();
  renderCategories();
  renderPreferences();

  $('#overview-people-panel').hidden = doc.people.length < 2;
  personSpending($('#overview-people'), r.byPerson);
  $('#overview-projection').closest('article').hidden = !uiPrefs.showChart;
  fileStatus();
}

function renderAccounts() {
  const root = $('#account-cards');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Onde você tem dinheiro hoje?', 'Use um dos atalhos acima e informe o saldo real.');
    return;
  }
  for (const a of doc.accounts) {
    const card = el('article', undefined, 'account-card');
    const value = balance(doc, a);
    card.append(
      el('h3', a.name),
      el('p', (doc.people.length > 1 ? a.owner + ' · ' : '') + ({ bank: 'Conta bancária', cash: 'Dinheiro em espécie', benefit: 'Vale-refeição (separado)' }[a.kind])),
      el('div', money(value), 'amount' + (value < 0 ? ' negative' : '')),
      el('p', `Ponto de partida: ${money(a.balance_cents)} em ${dateText(a.balance_date)}`)
    );
    const actions = el('div', undefined, 'actions');
    actions.append(
      button('− Saída', () => edit('entry', null, { type: 'expense', account_id: a.id })),
      button('+ Entrada', () => edit('entry', null, { type: 'income', account_id: a.id })),
      button('Ver extrato', () => {
        $('#entries-account-filter').value = a.id;
        $('#entries-month').value = '';
        view('entries');
        renderEntries();
      }),
      button('Editar', () => edit('account', a.id)),
      button('Excluir', () => remove('accounts', a.id), 'text-btn danger-text')
    );
    card.append(actions);
    root.append(card);
  }
}

function entrySign(e) {
  return e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
}

// Período: um mês, ou "Todos os meses" = todo o histórico, todas as parcelas de cartão, e recorrências/dívidas previstas até o fim do mês+2.
function entriesRange(monthVal) {
  if (monthVal) return [monthVal + '-01', monthDate(monthVal, 31), monthDate(monthVal, 31)];
  return ['1900-01-01', '9999-12-31', monthDate(shiftMonth(today().slice(0, 7), 2), 31)];
}

function openInvoice(cardId, month) {
  selectedCardId = cardId;
  $('#card-month').value = month;
  view('cards');
  renderCards();
}

const KIND_LABEL = { rule: '↻ Recorrente', card: '💳 Cartão', debt: 'Dívida', invoice_payment: 'Pagamento de fatura' };

function renderEntries() {
  const catFilter = $('#category-filter');
  const selectedCat = catFilter.value;
  catFilter.replaceChildren(new Option('Todas as categorias', ''));
  for (const [type, label] of [['expense', 'Saídas'], ['income', 'Entradas']]) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const c of categoriesOf(doc, type)) group.append(new Option(`${c.icon || '•'} ${c.name}`, type + ':' + c.name));
    catFilter.append(group);
  }
  catFilter.value = selectedCat;

  const accFilter = $('#entries-account-filter');
  const selectedAcc = accFilter.value;
  accFilter.replaceChildren(new Option('Todas as contas e cartões', ''));
  const accGroup = document.createElement('optgroup');
  accGroup.label = 'Contas';
  for (const a of doc.accounts) accGroup.append(new Option(a.name + (doc.people.length > 1 ? ` (${a.owner})` : ''), a.id));
  accFilter.append(accGroup);
  if (doc.cards.length) {
    const cardGroup = document.createElement('optgroup');
    cardGroup.label = 'Cartões';
    for (const c of doc.cards) cardGroup.append(new Option('💳 ' + c.name, c.id));
    accFilter.append(cardGroup);
  }
  accFilter.value = selectedAcc;

  const monthVal = $('#entries-month').value;
  const typeVal = $('#entries-type-filter').value;
  const statusVal = $('#status-filter').value;
  const personVal = $('#person-filter').value;
  const query = $('#search').value.trim();
  const [catType, catName] = selectedCat ? [selectedCat.slice(0, selectedCat.indexOf(':')), selectedCat.slice(selectedCat.indexOf(':') + 1)] : ['', ''];

  const currentM = today().slice(0, 7);
  const prevM = shiftMonth(currentM, -1);
  $$('[data-entries-period]').forEach(btn => {
    const mode = btn.dataset.entriesPeriod;
    btn.classList.toggle('selected', (mode === 'all' && !monthVal) || (mode === 'current' && monthVal === currentM) || (mode === 'prev' && monthVal === prevM));
  });

  // Tudo do período: avulsos, recorrências, parcelas de cartão e previstos. Os filtros valem para todos.
  const [from, to, repeatTo] = entriesRange(monthVal);
  const entries = ledger(doc, from, to, today(), repeatTo).filter(e =>
    (!personVal || e.person_id === personVal || e.split_people?.includes(personVal)) &&
    (!selectedCat || (e.type === catType && (e.category || '') === catName)) &&
    (!selectedAcc || e.account_id === selectedAcc || e.destination_id === selectedAcc || e.card_id === selectedAcc) &&
    (!typeVal || e.type === typeVal) &&
    (!statusVal || (statusVal === 'paid' ? e.done : !e.done)) &&
    ledgerMatches(e, query)
  );

  // Totais do que está listado: "já aconteceu" separado de "incluindo previstos".
  const done = entries.filter(e => e.done);
  const totals = [
    ['Já aconteceu', done, 'O que já entrou ou saiu (compra no cartão conta no mês da fatura)'],
    ['Incluindo previstos', entries, 'Já aconteceu + recorrências, parcelas e previstos']
  ];
  const summaryEl = $('#entries-summary');
  summaryEl.replaceChildren();
  for (const [label, list, note] of totals) {
    const t = ledgerTotals(list);
    const row = el('div', undefined, 'summary-row');
    const head = el('div', undefined, 'summary-head');
    head.append(el('b', label), el('small', `${t.count} item(ns) · ${note}`));
    const values = el('div', undefined, 'summary-values');
    for (const [name, value] of [['Entradas', t.income], ['Saídas (gastos + parcelas de cartão)', -t.expense], ['Saldo', t.result]]) {
      const cell = el('div');
      cell.append(el('small', name), el('strong', signedMoney(value), value > 0 ? 'amount-pos' : value < 0 ? 'amount-neg' : 'amount-neutral'));
      values.append(cell);
    }
    row.append(head, values);
    summaryEl.append(row);
  }
  const allTotals = ledgerTotals(entries);
  const notes = [(monthVal ? 'Período: ' + monthLongText(monthVal) : 'Todos os meses (contas que se repetem previstas até ' + monthText(repeatTo.slice(0, 7)) + ')') + '.', 'Transferências entre suas contas não entram nos totais.'];
  if (allTotals.invoicePayments) notes.push(`Faturas pagas neste período: ${money(allTotals.invoicePayments)} (conta pela data do pagamento). Não somam em Saídas porque as compras já contam pelas parcelas.`);
  summaryEl.append(el('p', notes.join(' '), 'note'));

  $('#entries-clear-filters').hidden = !(monthVal || selectedCat || selectedAcc || typeVal || statusVal || personVal || query);

  const root = $('#entry-rows');
  root.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(entries.length / 50));
  entriesPage = Math.min(entriesPage, pageCount - 1);

  for (const e of entries.slice(entriesPage * 50, (entriesPage + 1) * 50)) {
    const tr = el('tr');
    tr.dataset.kind = e.kind;
    const description = el('td');
    const title = el('b');
    if (e.type === 'income' || e.type === 'expense') title.append(categoryBadge(e.category, e.type), document.createTextNode(' '));
    title.append(document.createTextNode(e.type === 'card_payment' ? `Pagamento da fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} (${monthText(e.invoice_month)})` : e.description));
    if (KIND_LABEL[e.kind]) title.append(document.createTextNode(' '), el('span', KIND_LABEL[e.kind] + (e.kind === 'card' && e.installments > 1 ? ` ${e.installment}/${e.installments}` : ''), 'kind-badge kind-' + e.kind));
    const meta = [
      e.type === 'transfer' ? 'Transferência entre contas' : e.type === 'card_payment' ? 'Não é gasto novo: as compras já contam pelas parcelas' : (e.category || 'Outros'),
      e.kind === 'card' ? `compra em ${dateText(e.purchase_date)} · fatura de ${monthText(e.invoice_month)}` : '',
      doc.people.length > 1 && e.type !== 'transfer' && (e.person_id || e.split_people?.length) ? (e.split_people?.length > 1 ? 'dividido: ' + e.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, e.person_id)) : '',
      e.debt_id && e.kind !== 'debt' ? 'pagamento de dívida' : '',
      tagsText(e.tags)
    ].filter(Boolean).join(' · ');
    description.append(title, el('small', meta));
    if (e.note) description.append(el('small', '“' + e.note + '”', 'entry-note'));

    const account = el('td', e.kind === 'debt' ? '—' : e.kind === 'card' ? '💳 ' + accountName(e.card_id) : accountName(e.account_id));
    if (e.type === 'transfer') account.append(el('small', '→ ' + accountName(e.destination_id)));

    const sign = entrySign(e);
    const valCell = el('td', sign === 0 ? '⇄ ' + money(e.amount_cents) : signedMoney(sign * e.amount_cents));
    valCell.className = e.type === 'card_payment' || sign === 0 ? 'amount-neutral' : sign > 0 ? 'amount-pos' : 'amount-neg';

    const status = el('td');
    const late = !e.done && e.date < today();
    status.append(el('span', e.done ? (e.kind === 'card' ? 'Compra feita' : 'Já aconteceu') : late ? 'Previsto · atrasado' : 'Previsto', 'pill' + (e.done ? ' done' : ' planned')));

    const actions = el('td');
    if (e.kind === 'card') {
      // Parcela de cartão não se edita aqui (quebraria a fatura): leva para a fatura correspondente.
      actions.append(button('Ver fatura', () => openInvoice(e.card_id, e.invoice_month), 'text-btn strong'));
    } else if (e.virtual) {
      actions.append(button('Confirmar', () => settle(e), 'text-btn strong'));
      if (e.kind === 'rule') actions.append(button('Editar', () => editOccurrence(e)), button('Excluir', () => removeOccurrence(e), 'text-btn danger-text'));
      if (e.kind === 'debt') actions.append(button('Ver dívida', () => { view('debts'); render(); }));
    } else {
      if (e.status === 'planned') actions.append(button('Confirmar', () => settle({ ...e, source: 'entry', source_id: e.id }), 'text-btn strong'));
      if (e.type !== 'card_payment' && !e.debt_id) actions.append(button('Duplicar', () => edit('entry', null, { ...e, id: null, rule_id: undefined, scheduled_date: undefined, date: today(), status: 'paid' })));
      actions.append(
        button('Editar', () => e.rule_id ? editOccurrence(e) : edit('entry', e.id)),
        button('Excluir', () => e.rule_id ? removeOccurrence(e) : remove('entries', e.id), 'text-btn danger-text')
      );
    }
    tr.append(el('td', dateText(e.date)), description, account, valCell, status, actions);
    root.append(tr);
  }

  const pager = $('#entry-pagination');
  pager.replaceChildren();
  const previous = button('← Anterior', () => { entriesPage--; renderEntries(); }, 'quiet');
  const next = button('Próxima →', () => { entriesPage++; renderEntries(); }, 'quiet');
  previous.disabled = entriesPage === 0;
  next.disabled = entriesPage >= pageCount - 1;
  pager.append(previous, el('span', entries.length + ' item(ns) · página ' + (entriesPage + 1) + ' de ' + pageCount), next);
  pager.hidden = entries.length <= 50;

  $('#entry-empty').replaceChildren();
  if (!entries.length) empty($('#entry-empty'), 'Nenhum lançamento neste filtro', 'Limpe os filtros ou clique em “Todos os meses” para ver todo o histórico.');
}

function renderCards() {
  const root = $('#card-cards');
  const detailRoot = $('#card-invoice-detail');
  const month = $('#card-month').value || today().slice(0, 7);
  const all = invoices(doc);

  if (!doc.cards.length) {
    root.replaceChildren();
    detailRoot.hidden = true;
    empty(root, 'Cadastre os cartões da casa', 'Ex.: Nubank — Eu, PicPay — Mãe. Informe dia de fechamento, vencimento e quanto já consta na fatura inicial.');
    renderCardPurchasesTable();
    return;
  }

  if (!doc.cards.some(c => c.id === selectedCardId)) {
    selectedCardId = doc.cards[0].id;
  }

  // Monthly global totals across all cards
  const monthInvoices = doc.cards.map(c => invoiceDetails(doc, c.id, month));
  const sumTotal = monthInvoices.reduce((s, x) => s + x.total, 0);
  const sumPaid = monthInvoices.reduce((s, x) => s + x.paid, 0);
  const sumRemaining = monthInvoices.reduce((s, x) => s + x.remaining, 0);
  const barSummary = $('#cards-month-summary');
  barSummary.replaceChildren(
    el('span', `Faturas de ${monthLongText(month)}: Total ${money(sumTotal)} · Pago ${money(sumPaid)} · `),
    el('b', `Falta pagar ${money(sumRemaining)}`, sumRemaining > 0 ? 'negative' : '')
  );

  root.replaceChildren();
  for (const c of doc.cards) {
    const det = invoiceDetails(doc, c.id, month);
    const totalDebt = all.filter(i => i.card_id === c.id).reduce((s, i) => s + i.remaining, 0);
    const isSelected = c.id === selectedCardId;

    const card = el('article', undefined, 'account-card credit-card selectable-card' + (isSelected ? ' is-selected' : ''));
    card.onclick = e => {
      if (e.target.closest('button')) return;
      selectedCardId = c.id;
      renderCards();
    };

    const topRow = el('div', undefined, 'panel-heading');
    topRow.append(
      el('span', doc.people.length > 1 ? personName(doc, c.person_id) : (c.last_four ? '•••• ' + c.last_four : 'Cartão'), 'pill done'),
      el('span', isSelected ? 'Selecionado' : 'Clique para abrir', 'pill' + (isSelected ? ' done' : ''))
    );

    const progressPct = det.total > 0 ? Math.min(100, Math.round((det.paid / det.total) * 100)) : 0;
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = (isPrivate() ? 0 : progressPct) + '%';
    track.append(fill);
    const usage = cardUsage(doc, c);
    const limitBox = el('div', undefined, 'limit-box');
    if (usage.limit) {
      const lt = el('div', undefined, 'bar-track meter');
      const lf = el('div', undefined, 'bar-fill level-' + usage.level);
      lf.style.width = (isPrivate() ? 0 : Math.min(100, usage.pct)) + '%';
      lt.append(lf);
      lt.setAttribute('role', 'meter');
      lt.setAttribute('aria-valuemin', '0');
      lt.setAttribute('aria-valuemax', '100');
      if (!isPrivate()) lt.setAttribute('aria-valuenow', String(Math.round(usage.pct)));
      lt.setAttribute('aria-label', 'Limite usado');
      limitBox.append(
        el('small', `Limite usado: ${isPrivate() ? '' : Math.round(usage.pct) + '% · '}${money(usage.used)} de ${money(usage.limit)}`, usage.level === 'over' ? 'negative' : ''),
        lt,
        el('small', usage.available >= 0 ? `Disponível: ${money(usage.available)}` : `Acima do limite em ${money(-usage.available)}`, 'note-inline')
      );
    } else {
      limitBox.append(el('small', 'Comprometido no cartão (com parcelas futuras): ' + money(totalDebt), 'note-inline'), button('Informar limite', () => edit('card', c.id), 'text-btn'));
    }

    card.append(
      topRow,
      el('h3', c.name),
      el('span', c.last_four ? '•••• ' + c.last_four : 'Sem 4 dígitos', 'card-digits'),
      el('p', `Fatura de ${monthText(month)} · Fecha ${dateText(closingDate(c, month))} · Vence ${dateText(dueDate(c, month))}`),
      el('div', money(det.remaining), 'amount'),
      el('p', det.total > 0
        ? `Total da fatura: ${money(det.total)} · Já pago: ${money(det.paid)} ${isPrivate() ? '' : `(${progressPct}%)`}`
        : 'Nenhuma compra ou saldo nesta fatura.'),
      track,
      limitBox
    );

    const actions = el('div', undefined, 'actions');
    if (det.remaining > 0) {
      actions.append(button('Pagar fatura', () => settle({
        type: 'card_payment',
        source: 'invoice',
        source_id: c.id,
        card_id: c.id,
        invoice_month: month,
        description: `Fatura ${c.name} (${monthText(month)})`,
        amount_cents: det.remaining,
        account_id: '',
        category: 'Fatura de cartão'
      }), 'primary'));
    }
    actions.append(
      button('+ Compra', () => edit('purchase', null, { card_id: c.id })),
      button('Editar cartão', () => edit('card', c.id)),
      button('Excluir', () => remove('cards', c.id), 'text-btn danger-text')
    );
    card.append(actions);
    root.append(card);
  }

  renderInvoiceDetail(month);
  renderCardPurchasesTable();
  }

function renderInvoiceDetail(month) {
  const detailRoot = $('#card-invoice-detail');
  const det = invoiceDetails(doc, selectedCardId, month);
  if (!det) {
    detailRoot.hidden = true;
    return;
  }
  detailRoot.hidden = false;
  detailRoot.replaceChildren();

  const header = el('div', undefined, 'panel-heading');
  const titleWrap = el('div');
  titleWrap.append(
    el('span', 'DETALHAMENTO DA FATURA', 'eyebrow'),
    el('h2', `${det.card.name}${det.card.last_four ? ' •••• ' + det.card.last_four : ''} · ${monthLongText(month)}`),
    el('p', `${doc.people.length > 1 ? 'Titular: ' + personName(doc, det.card.person_id) + ' · ' : ''}Fecha ${dateText(det.closing_date)} · Vence ${dateText(det.due_date)} · Compras de ${dateText(cycleStart(det.card, month))} a ${dateText(addDays(det.closing_date, -1))}`)
  );
  const headActions = el('div', undefined, 'actions');
  headActions.append(
    button('+ Compra neste cartão', () => edit('purchase', null, { card_id: det.card.id }), 'quiet')
  );
  if (det.remaining > 0) {
    headActions.append(button('Pagar fatura (' + money(det.remaining) + ')', () => settle({
      type: 'card_payment',
      source: 'invoice',
      source_id: det.card.id,
      card_id: det.card.id,
      invoice_month: month,
      description: `Fatura ${det.card.name} (${monthText(month)})`,
      amount_cents: det.remaining,
      account_id: '',
      category: 'Fatura de cartão'
    }), 'primary'));
  }
  header.append(titleWrap, headActions);
  detailRoot.append(header);

  // 4-step Invoice Math Strip
  const mathGrid = el('div', undefined, 'invoice-math-grid');
  const boxes = [
    ['Saldo inicial nesta fatura', det.opening_debt, 'Valor pré-existente cadastrado no cartão'],
    ['+ Compras e parcelas do mês', det.purchases_total, `${det.purchases.length} lançamento(s) nesta fatura`],
    ['− Pagamentos já feitos', det.paid, `${det.payments.length} pagamento(s) registrados`],
    ['= Falta pagar', det.remaining, det.remaining === 0 && det.total > 0 ? 'Fatura quitada!' : `Total bruto: ${money(det.total)}`]
  ];
  for (const [label, val, hint] of boxes) {
    const box = el('div', undefined, 'invoice-math-box');
    box.append(el('span', label), el('strong', money(val), label.startsWith('=') && val > 0 ? 'negative' : ''), el('small', hint));
    mathGrid.append(box);
  }
  detailRoot.append(mathGrid);

  // Columns: Purchases in this invoice + Payments in this invoice
  const cols = el('div', undefined, 'columns invoice-columns');

  const itemsBox = el('div');
  itemsBox.append(el('h3', `Itens da fatura (${det.purchases.length + (det.opening_debt > 0 ? 1 : 0)})`));
  if (!det.purchases.length && det.opening_debt === 0) {
    empty(itemsBox, 'Fatura zerada neste mês', 'Nenhuma compra ou saldo inicial caiu nesta fatura.');
  } else {
    const list = el('div', undefined, 'invoice-items-list');
    if (det.opening_debt > 0) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', 'Saldo inicial informado no cartão'), el('small', 'Valor pré-existente · alterável em "Editar cartão"'));
      row.append(el('div', '●', 'icon'), d, el('strong', money(det.opening_debt)), button('Editar cartão', () => edit('card', det.card.id)));
      list.append(row);
    }
    for (const p of det.purchases) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(
        el('b', `${p.description} (${p.installment}/${p.installments})`),
        el('small', [`Compra em ${dateText(p.date)}`, p.category || 'Compras', doc.people.length > 1 ? (p.split_people?.length > 1 ? 'dividido: ' + p.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, p.person_id)) : '', tagsText(p.tags)].filter(Boolean).join(' · '))
      );
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id), 'text-btn danger-text')
      );
      row.append(categoryBadge(p.category || 'Compras', 'expense'), d, el('strong', money(p.amount_cents)), acts);
      list.append(row);
    }
    itemsBox.append(list);
  }

  const payBox = el('div');
  payBox.append(el('h3', `Pagamentos desta fatura (${det.payments.length})`));
  if (!det.payments.length) {
    empty(payBox, 'Nenhum pagamento registrado', det.remaining > 0 ? 'Use "Pagar fatura" para registrar de qual conta saiu o dinheiro.' : 'Sem saldo pendente para pagar.');
  } else {
    const list = el('div', undefined, 'invoice-items-list');
    for (const e of det.payments) {
      const row = el('div', undefined, 'item');
      const d = el('div', undefined, 'detail');
      d.append(el('b', 'Pagamento de ' + money(e.amount_cents)), el('small', `Pago em ${dateText(e.date)} · saiu de ${accountName(e.account_id)}`));
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('entry', e.id)),
        button('Desfazer pagamento', () => remove('entries', e.id), 'text-btn danger-text')
      );
      row.append(el('div', '✓', 'icon'), d, el('strong', money(e.amount_cents)), acts);
      list.append(row);
    }
    payBox.append(list);
  }

  cols.append(itemsBox, payBox);
  detailRoot.append(cols);
}

async function deletePurchaseGroup(groupId) {
  const parts = doc.purchases.filter(x => x.group_id === groupId);
  const total = parts.reduce((s, x) => s + x.amount_cents, 0);
  if (!await askConfirm(`Excluir “${parts[0]?.description}” ${money(total)}${parts.length > 1 ? ` e as ${parts.length} parcelas` : ''}?`, { title: 'Excluir compra', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      doc.purchases = doc.purchases.filter(x => x.group_id !== groupId);
    });
    notify('Compra excluída. Você pode desfazer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function renderCardPurchasesTable() {
  const cardFilter = $('#purchases-card-filter');
  const selectedFilterCard = cardFilter.value;
  cardFilter.replaceChildren(new Option('Todos os cartões', ''));
  for (const c of doc.cards) cardFilter.append(new Option(cardLabel(doc, c), c.id));
  cardFilter.value = selectedFilterCard;

  const monthFilter = $('#purchases-month-filter').value;
  const query = $('#purchases-search').value.trim().toLocaleLowerCase('pt-BR');
  const mode = $('#purchases-view-mode').value || 'grouped';

  const head = $('#purchases-table-head');
  const rows = $('#purchase-rows');
  rows.replaceChildren();

  if (mode === 'grouped') {
    head.replaceChildren();
    const trHead = el('tr');
    for (const h of ['Compra', 'Cartão / comprador', 'Parcelas', 'Período das faturas', 'Total da compra', '']) {
      trHead.append(el('th', h));
    }
    head.append(trHead);

    const groups = purchaseGroups(doc).filter(g =>
      (!selectedFilterCard || g.card_id === selectedFilterCard) &&
      (!monthFilter || g.parts.some(p => p.invoice_month === monthFilter)) &&
      (!query || g.description.toLocaleLowerCase('pt-BR').includes(query) || g.category.toLocaleLowerCase('pt-BR').includes(query))
    );

    if (!groups.length) {
      const tr = el('tr');
      const td = el('td', 'Nenhuma compra encontrada neste filtro.');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const g of groups) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === g.card_id);
      const desc = el('td');
      desc.append(el('b', g.description), el('small', `${dateText(g.date)} · ${g.category}`));
      const cardCol = el('td', c ? c.name : '—');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + (g.split_people?.length > 1 ? g.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, g.person_id))));
      const period = g.first_month === g.last_month
        ? monthText(g.first_month)
        : `${monthText(g.first_month)} → ${monthText(g.last_month)}`;
      const parcelInfo = g.installments === 1
        ? 'À vista'
        : `${g.installments}x de ${money(g.installment_cents)}`;
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', g.group_id)),
        button('Excluir', () => deletePurchaseGroup(g.group_id), 'text-btn danger-text')
      );
      tr.append(desc, cardCol, el('td', parcelInfo), el('td', period), el('td', money(g.total_cents)), action);
      rows.append(tr);
    }
  } else {
    head.replaceChildren();
    const trHead = el('tr');
    for (const h of ['Compra', 'Cartão / comprador', 'Parcela', 'Fatura', 'Valor', '']) {
      trHead.append(el('th', h));
    }
    head.append(trHead);

    const list = [...doc.purchases].filter(p =>
      (!selectedFilterCard || p.card_id === selectedFilterCard) &&
      (!monthFilter || p.invoice_month === monthFilter) &&
      (!query || p.description.toLocaleLowerCase('pt-BR').includes(query) || (p.category || '').toLocaleLowerCase('pt-BR').includes(query))
    ).sort((a, b) => a.invoice_month.localeCompare(b.invoice_month) || a.description.localeCompare(b.description));

    if (!list.length) {
      const tr = el('tr');
      const td = el('td', 'Nenhuma parcela encontrada neste filtro.');
      td.colSpan = 6;
      tr.append(td);
      rows.append(tr);
      return;
    }

    for (const p of list) {
      const tr = el('tr');
      const c = doc.cards.find(x => x.id === p.card_id);
      const desc = el('td');
      desc.append(el('b', p.description), el('small', `${dateText(p.date)} · ${p.category || 'Compras'}`));
      const cardCol = el('td', c ? c.name : '—');
      if (doc.people.length > 1) cardCol.append(el('small', 'Para ' + personName(doc, p.person_id)));
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id), 'text-btn danger-text')
      );
      tr.append(desc, cardCol, el('td', `${p.installment}/${p.installments}`), el('td', monthText(p.invoice_month)), el('td', money(p.amount_cents)), action);
      rows.append(tr);
    }
  }
}

function meter(pct, level, label) {
  const track = el('div', undefined, 'bar-track meter');
  const fill = el('div', undefined, 'bar-fill level-' + level);
  fill.style.width = (isPrivate() ? 0 : Math.max(0, Math.min(100, pct))) + '%';
  track.append(fill);
  track.setAttribute('role', 'meter');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  if (!isPrivate()) track.setAttribute('aria-valuenow', String(Math.round(Math.min(100, pct))));
  track.setAttribute('aria-label', label);
  return track;
}

function renderDebts() {
  const root = $('#debt-cards');
  root.replaceChildren();
  if (!doc.debts.length) {
    empty(root, 'Organize o que falta pagar', 'Adicione um empréstimo ou acordo. As parcelas entram na projeção e na agenda.');
    return;
  }
  for (const d of doc.debts) {
    const info = debtInfo(doc, d);
    const card = el('article', undefined, 'account-card debt-card');
    const head = el('div', undefined, 'panel-heading');
    head.append(el('h3', d.name), el('span', info.remaining ? `${Math.round(info.pct)}% quitado` : 'Quitada ✓', 'pill' + (info.remaining ? '' : ' done')));
    card.append(head, el('p', info.remaining ? 'Falta pagar' : 'Dívida quitada'), el('div', money(info.remaining), 'amount'));
    card.append(meter(info.pct, info.remaining ? 'ok' : 'done', 'Quanto da dívida já foi pago'));
    const facts = el('div', undefined, 'facts');
    const fact = (label, value, cls = '') => { const f = el('div', undefined, cls); f.append(el('small', label), el('b', value)); facts.append(f); };
    fact('Pago até agora', `${money(info.paid)} de ${money(d.principal_cents)}`);
    fact('Parcela mensal', money(d.monthly_cents));
    if (info.remaining) {
      fact('Próximo vencimento', info.nextDue ? (info.overdueSince ? `Atrasado desde ${dateText(info.overdueSince)} (parcela de ${monthText(info.nextMonth)})` : `${dateText(info.nextDue)} · parcela de ${monthText(info.nextMonth)}`) : 'Pagamentos já agendados', info.overdueSince ? 'late' : '');
      fact('Parcelas restantes', info.neverEnds ? '—' : String(info.interestMonths ?? info.installmentsLeft));
      fact('Termina em', info.neverEnds ? 'Não termina: a parcela não cobre os juros' : info.payoff ? monthLongText(info.payoff.slice(0, 7)) + (d.interest_bp ? ' (estimado com juros)' : '') : '—', info.neverEnds ? 'late' : '');
      if (d.interest_bp) fact('Juros', `${amountText(d.interest_bp)}% ao mês${info.totalWithInterest ? ' · total estimado ' + money(info.totalWithInterest) : ''}`);
    }
    card.append(facts);
    if (info.payments.length) {
      const list = el('details', undefined, 'debt-payments');
      list.append(el('summary', `Pagamentos registrados (${info.payments.length})`));
      for (const e of [...info.payments].reverse()) {
        const line = el('div', undefined, 'report-line');
        line.append(el('span', `${dateText(e.date)} · parcela de ${monthText(e.installment_month)}${e.status === 'planned' ? ' · previsto' : ''}`), el('b', money(e.amount_cents)));
        line.append(button('Editar', () => edit('entry', e.id)));
        list.append(line);
      }
      card.append(list);
    }
    const actions = el('div', undefined, 'actions');
    if (info.remaining) {
      actions.append(button('Registrar pagamento', () => settle({
        source: 'debt', source_id: d.id, description: d.name, type: 'expense', category: 'Pagamento de dívida',
        amount_cents: Math.min(info.remaining, d.monthly_cents), date: today(), debt_month: info.nextMonth
      }), 'primary'));
    }
    actions.append(button('Editar', () => edit('debt', d.id)), button('Excluir', () => remove('debts', d.id), 'text-btn danger-text'));
    card.append(actions);
    root.append(card);
  }
}

function renderRules() {
  const root = $('#rules-list');
  root.replaceChildren();
  const active = doc.rules.filter(r => !r.end_date || r.end_date >= today());
  const ended = doc.rules.filter(r => r.end_date && r.end_date < today());
  if (!doc.rules.length) {
    empty(root, 'Aluguel, internet, salário…', 'Cadastre uma vez e veja o impacto nos próximos meses. Ou marque “Repetir todo mês” num lançamento.');
    return;
  }
  const line = r => {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    const next = ruleOccurrences(r, today(), addMonths(today(), 13)).find(w => !doc.entries.some(e => e.rule_id === r.id && e.scheduled_date === w));
    detail.append(el('b', r.name), el('small', [`todo dia ${ruleDay(r)}`, r.category, accountName(r.account_id), r.end_date ? 'até ' + dateText(r.end_date) : '', next ? 'próxima: ' + dateText(next) : 'sem próximas'].filter(Boolean).join(' · ')));
    row.append(categoryBadge(r.category, r.type), detail, el('strong', signedMoney((r.type === 'income' ? 1 : -1) * r.amount_cents), r.type === 'income' ? 'amount-pos' : 'amount-neg'));
    const actions = el('div', undefined, 'item-actions');
    actions.append(button('Editar', () => edit('rule', r.id)), button('Excluir', () => remove('rules', r.id), 'text-btn danger-text'));
    row.append(actions);
    return row;
  };
  for (const r of active) root.append(line(r));
  if (ended.length) {
    const box = el('details', undefined, 'ended-rules');
    box.append(el('summary', `Encerradas (${ended.length})`));
    for (const r of ended) box.append(line(r));
    root.append(box);
  }
}

function renderBudgets() {
  const input = $('#budget-month');
  if (!input.value) input.value = today().slice(0, 7);
  const root = $('#budget-list');
  const rows = budgetSummary(doc, input.value);
  const prevMonth = shiftMonth(input.value, -1);
  const prevBudgets = (doc.budgets || []).filter(b => b.month === prevMonth);
  const copyBtn = $('#copy-budgets-btn');
  if (copyBtn) {
    copyBtn.hidden = !prevBudgets.length;
    copyBtn.textContent = `Copiar de ${monthText(prevMonth)}`;
  }
  root.replaceChildren();
  if (!rows.length) {
    empty(root, 'Dê um limite aos seus gastos', 'Defina quanto quer gastar em cada categoria neste mês.');
    return;
  }
  for (const row of rows) {
    const card = el('article', undefined, 'budget-card level-' + row.level);
    const heading = el('div', undefined, 'panel-heading');
    const title = el('h3');
    title.append(categoryBadge(row.category, 'expense'), document.createTextNode(' ' + row.category));
    const status = { ok: 'Dentro do limite', warn: 'Perto do limite', full: 'Limite atingido', over: 'Passou do limite' }[row.level];
    heading.append(title, el('span', status, 'pill level-' + row.level));
    const actions = el('div', undefined, 'actions');
    actions.append(button('Editar', () => edit('budget', row.id)), button('Excluir', () => remove('budgets', row.id), 'text-btn danger-text'));
    card.append(
      heading,
      el('p', `${money(row.spent)} de ${money(row.available)}${isPrivate() ? '' : ` (${Math.round(row.pct)}%)`}`),
      meter(row.pct, row.level, 'Uso do orçamento'),
      el('p', row.remaining >= 0 ? 'Ainda pode gastar: ' + money(row.remaining) : 'Passou em ' + money(-row.remaining), row.remaining < 0 ? 'negative' : ''),
      el('small', [row.carry ? `Inclui ${money(row.carry)} que sobrou do mês anterior` : '', row.rollover ? 'Sobra acumula para o próximo mês' : ''].filter(Boolean).join(' · '), 'note-inline'),
      actions
    );
    root.append(card);
  }
}

function copyPreviousBudgets() {
  const target = $('#budget-month').value || today().slice(0, 7);
  const source = shiftMonth(target, -1);
  const prev = (doc.budgets || []).filter(b => b.month === source);
  const existingCats = new Set((doc.budgets || []).filter(b => b.month === target).map(b => b.category));
  const toCopy = prev.filter(b => !existingCats.has(b.category));
  if (!toCopy.length) {
    notify(`Todas as categorias de ${monthText(source)} já estão em ${monthText(target)}.`);
    return;
  }
  change(() => {
    for (const b of toCopy) doc.budgets.push({ id: crypto.randomUUID(), month: target, category: b.category, limit_cents: b.limit_cents, rollover: Boolean(b.rollover) });
  });
  notify(`${toCopy.length} orçamento(s) copiado(s) de ${monthText(source)}.`);
}

// Histórico da meta: ver e corrigir o que foi guardado ou retirado.
function goalHistory(goal) {
  const box = el('details', undefined, 'debt-payments');
  box.append(el('summary', `Movimentos (${goal.contributions.length})`));
  for (const c of [...goal.contributions].sort((a, b) => b.date.localeCompare(a.date))) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', `${dateText(c.date)} · ${c.amount_cents > 0 ? 'guardado' : 'retirado'}`), el('b', signedMoney(c.amount_cents)), button('Excluir', () => removeGoalMove(goal.id, c.id), 'text-btn danger-text'));
    box.append(line);
  }
  return box;
}

async function removeGoalMove(goalId, moveId) {
  const move = doc.goals.find(g => g.id === goalId)?.contributions.find(c => c.id === moveId);
  if (!move || !await askConfirm(`Excluir o movimento de ${signedMoney(move.amount_cents)} em ${dateText(move.date)}?`, { title: 'Excluir movimento da meta', confirm: 'Excluir', danger: true })) return;
  try {
    change(() => {
      const goal = doc.goals.find(g => g.id === goalId);
      goal.contributions = goal.contributions.filter(c => c.id !== moveId);
    });
    notify('Movimento excluído. Use “Desfazer” se foi sem querer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function renderGoals() {
  const root = $('#goal-list');
  root.replaceChildren();
  if (!doc.goals.length) {
    empty(root, 'Qual é o seu próximo objetivo?', 'Reserva de emergência, viagem, troca de celular… Crie uma meta e veja quanto guardar por mês.');
    return;
  }
  for (const g of doc.goals) {
    const info = goalInfo(g);
    const card = el('article', undefined, 'goal-card');
    card.style.setProperty('--goal-color', g.color || 'var(--accent)');
    const head = el('div', undefined, 'panel-heading');
    head.append(el('h3', g.name), el('span', info.done ? 'Concluída 🎉' : `${Math.round(info.pct)}%`, 'pill' + (info.done ? ' done' : '')));
    const ring = meter(info.pct, info.done ? 'done' : 'goal', 'Progresso da meta');
    const lines = [
      `${money(info.saved)} guardados de ${money(g.target_cents)}`,
      info.done ? 'Meta alcançada!' : `Faltam ${money(info.missing)}`
    ];
    let suggestion = '';
    if (!info.done && g.deadline) suggestion = info.late ? `O prazo (${dateText(g.deadline)}) já chegou. Faltam ${money(info.missing)}.` : `Para chegar até ${monthLongText(g.deadline.slice(0, 7))}: guarde ${money(info.monthly)} por mês: ${info.monthsLeft} ${info.monthsLeft === 1 ? 'aporte mensal' : 'aportes mensais'} (${info.monthsLeft === 1 ? monthText(info.firstMonth) : 'de ' + monthText(info.firstMonth) + ' a ' + monthText(info.lastMonth)}).`;
    else if (!info.done) suggestion = 'Sem prazo definido. Edite a meta e escolha uma data para ver quanto guardar por mês.';
    const actions = el('div', undefined, 'actions');
    if (!info.done) actions.append(button('Guardar dinheiro', () => edit('goalmove', null, { goal_id: g.id, direction: 'in', amount_cents: info.monthly || undefined }), 'primary'));
    if (info.saved > 0) actions.append(button('Retirar', () => edit('goalmove', null, { goal_id: g.id, direction: 'out' })));
    actions.append(button('Editar', () => edit('goal', g.id)), button('Excluir', () => remove('goals', g.id), 'text-btn danger-text'));
    card.append(head, el('div', money(info.saved), 'amount'), ring, el('p', lines.join(' · ')), el('p', suggestion, 'goal-suggestion' + (info.late ? ' negative' : '')), actions);
    if (g.contributions?.length) card.append(goalHistory(g));
    root.append(card);
  }
  const reserved = goalsReserved(doc);
  if (reserved) root.append(el('p', `Somando as metas, ${money(reserved)} do seu dinheiro está reservado. Esse valor continua nas suas contas; a meta só ajuda a não gastar sem querer.`, 'note full-row'));
}

function entryTitle(e) {
  if (e.type === 'card_payment') return `Pagamento da fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''} (${monthText(e.invoice_month)})`;
  if (e.credit) return e.description + (e.installments > 1 ? ` (${e.installment}/${e.installments})` : '');
  return e.description;
}

function entryKind(e) {
  return e.credit ? 'Compra no cartão' : e.type === 'card_payment' ? 'Pagamento de fatura' : e.type === 'income' ? 'Entrada' : e.type === 'expense' ? 'Saída' : 'Transferência';
}

function renderReport() {
  const month = $('#report-month').value;
  const person = $('#report-person').value;
  const r = report(doc, month, person);
  const prevR = report(doc, shiftMonth(month, -1), person);
  const end = addDays(shiftMonth(month, 1) + '-01', -1);
  $('#print-period').textContent = monthLongText(month) + ' · gerado em ' + dateText(today());

  const compare = (now, before) => before > 0 ? percentText((now - before) / before * 100) + ' vs mês anterior' : now > 0 ? signedMoney(now - before) + ' vs mês anterior (que estava zerado)' : '';
  const accounts = person ? doc.accounts.filter(a => a.person_id === person) : doc.accounts;
  const endTotal = accounts.reduce((s, a) => s + balance(doc, a, end), 0);
  const endFree = accounts.filter(a => a.kind !== 'benefit').reduce((s, a) => s + balance(doc, a, end), 0);
  $('#report-metrics').replaceChildren(
    metric('Entradas', r.income, 'Dinheiro que entrou', false, compare(r.income, prevR.income), true),
    metric('Saídas', -r.expense, 'Gastos + parcelas do cartão', false, compare(r.expense, prevR.expense), true),
    metric('Resultado do mês', r.result, r.result >= 0 ? 'Sobrou dinheiro' : 'Gastou mais do que entrou', false, '', true),
    metric('Saldo no fim do mês', endTotal, `Todas as contas em ${shortDate(end)}, com VR`),
    metric('Dinheiro livre no fim do mês', endFree, 'Mesmo saldo, sem o VR')
  );

  // Comparativo mês a mês
  const rows = monthlyComparison(doc, month, 6, person);
  const compareRoot = $('#report-compare');
  compareRoot.replaceChildren();
  if (rows.every(x => !x.income && !x.expense)) {
    empty(compareRoot, 'Ainda sem histórico', 'Quando houver lançamentos em mais de um mês, o comparativo aparece aqui.');
  } else {
    const wrap = el('div', undefined, 'table-wrap');
    const t = el('table', undefined, 'compare-table');
    const head = el('tr');
    for (const h of ['Mês', 'Entradas', 'Saídas', 'Resultado', 'Variação das saídas', '']) head.append(el('th', h));
    t.append(head);
    const max = Math.max(1, ...rows.map(x => Math.max(x.income, x.expense)));
    for (const x of rows) {
      const tr = el('tr', undefined, x.month === month ? 'current' : '');
      // Com mês anterior zerado não existe porcentagem: mostra a diferença em reais (ex.: +R$ 330).
      const change = x.expenseChange;
      const diff = x.expenseDiff;
      const changeText = change !== null ? percentText(change) : diff ? signedMoney(diff) : '—';
      const changeTone = change !== null ? change : diff || 0;
      const changeCell = el('td', changeText, changeTone > 0 ? 'amount-neg' : changeTone < 0 ? 'amount-pos' : 'amount-neutral');
      const bars = el('td', undefined, 'mini-bars');
      if (!isPrivate()) {
        const inBar = el('span', '', 'mini in');
        inBar.style.width = (x.income / max * 100) + '%';
        const outBar = el('span', '', 'mini out');
        outBar.style.width = (x.expense / max * 100) + '%';
        bars.append(inBar, outBar);
      }
      const tone = v => v > 0 ? 'amount-pos' : v < 0 ? 'amount-neg' : 'amount-neutral';
      tr.append(el('td', monthLongText(x.month)), el('td', signedMoney(x.income), tone(x.income)), el('td', signedMoney(-x.expense), tone(-x.expense)), el('td', signedMoney(x.result), tone(x.result)), changeCell, bars);
      t.append(tr);
    }
    wrap.append(t);
    compareRoot.append(wrap, el('p', 'Variação das saídas: vermelho = gastou mais que no mês anterior; verde = gastou menos.', 'note'));
  }

  drawCategories($('#report-categories'), r);
  $('#report-people-panel').hidden = doc.people.length < 2;
  personSpending($('#report-people'), r.byPerson);

  $('#report-summary').replaceChildren();
  const biggest = r.entries.filter(e => e.type === 'expense').sort((a, b) => b.amount_cents - a.amount_cents)[0];
  for (const [label, value] of [
    ['Entradas', signedMoney(r.income)],
    ['Saídas (gastos + parcelas)', signedMoney(-r.expense)],
    ['Resultado', signedMoney(r.result)],
    ['Faturas pagas no mês (pela data do pagamento; as compras já contam nas parcelas)', money(r.cardPayments)],
    ['Maior categoria', r.categories[0]?.[0] || '—'],
    ['Maior gasto', biggest ? `${entryTitle(biggest)} · ${money(biggest.amount_cents)}` : '—'],
    ['Lançamentos no mês', String(r.entries.length)]
  ]) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', label), el('b', value));
    $('#report-summary').append(line);
  }

  const query = ($('#report-search')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const filteredEntries = r.entries
    .filter(e => !query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
    .sort((a, b) => a.date.localeCompare(b.date));
  const household = doc.people.length > 1;
  $$('.col-person').forEach(c => c.hidden = !household);
  $('#report-rows').replaceChildren();
  for (const e of filteredEntries) {
    const tr = el('tr');
    const sign = e.type === 'income' ? 1 : e.type === 'transfer' ? 0 : -1;
    const who = e.split_people?.length > 1 ? 'dividido: ' + e.split_people.map(id => personName(doc, id)).join(', ') : personName(doc, e.person_id);
    tr.append(el('td', dateText(e.date)), el('td', entryTitle(e)));
    if (household) tr.append(el('td', who));
    tr.append(
      el('td', e.type === 'income' || e.type === 'expense' ? e.category || '—' : '—'),
      el('td', entryKind(e)),
      el('td', sign === 0 ? '⇄ ' + money(e.amount_cents) : signedMoney(sign * e.amount_cents), sign > 0 ? 'amount-pos' : sign < 0 ? 'amount-neg' : 'amount-neutral')
    );
    $('#report-rows').append(tr);
  }
}

function renderPeopleFilters() {
  for (const selector of ['#person-filter', '#report-person']) {
    const select = $(selector);
    const selected = select.value;
    select.replaceChildren(new Option('Todas as pessoas', ''));
    for (const person of doc.people) select.append(new Option(person.name, person.id));
    select.value = selected;
    select.hidden = doc.people.length === 1;
    if (selector === '#person-filter') select.parentElement.hidden = doc.people.length === 1;
  }
}

function personSpending(container, rows) {
  container.replaceChildren();
  if (!rows.length) {
    empty(container, 'Nenhum gasto neste período', 'Cada gasto conta para a pessoa escolhida no lançamento (ou é dividido).');
    return;
  }
  const max = Math.max(...rows.map(r => r[1]));
  for (const [id, amount] of rows) {
    const person = doc.people.find(p => p.id === id);
    const row = el('div', undefined, 'person-spend');
    const avatar = el('span', person?.name.slice(0, 2).toUpperCase() || '?', 'avatar');
    avatar.style.setProperty('--person-color', person?.color || '#3c9274');
    const content = el('div', undefined, 'person-spend-detail');
    const line = el('div', undefined, 'category-top');
    line.append(el('span', personName(doc, id)), el('b', money(amount)));
    const track = el('div', undefined, 'bar-track');
    const bar = el('div', undefined, 'bar-fill');
    bar.style.width = isPrivate() ? '0%' : amount / max * 100 + '%';
    bar.style.background = person?.color || 'var(--green)';
    track.append(bar);
    content.append(line, track);
    row.append(avatar, content);
    container.append(row);
  }
}

function renderPeople() {
  const root = $('#people-cards');
  root.replaceChildren();
  const month = $('#overview-month').value;
  const r = report(doc, month);
  for (const person of doc.people) {
    const card = el('article', undefined, 'person-card');
    const avatar = el('div', person.name.slice(0, 2).toUpperCase(), 'avatar large');
    avatar.style.setProperty('--person-color', person.color);
    const info = el('div');
    info.append(el('h3', person.name), el('p', `${doc.accounts.filter(a => a.person_id === person.id).length} conta(s) · ${doc.cards.filter(c => c.person_id === person.id).length} cartão(ões)`));
    const amount = r.byPerson.find(p => p[0] === person.id)?.[1] || 0;
    const actions = el('div', undefined, 'actions');
    actions.append(
      button('Editar', () => edit('person', person.id)),
      button('Ver gastos', () => {
        $('#report-person').value = person.id;
        $('#report-month').value = $('#overview-month').value;
        view('reports');
        render();
      }),
      button('Excluir', () => remove('people', person.id), 'text-btn danger-text')
    );
    card.append(avatar, info, el('strong', money(amount), 'person-total'), el('small', 'Gastos em ' + monthText(month)), actions);
    root.append(card);
  }
  $('#household-mode').textContent = doc.people.length === 1
    ? 'Modo individual: só o seu perfil. Não precisa cadastrar mais ninguém.'
    : `Modo casa: ${doc.people.length} pessoas. Cada lançamento diz para quem foi o gasto e pode ser dividido.`;

  const panel = $('#household-panel');
  panel.hidden = doc.people.length < 2;
  if (panel.hidden) return;
  const balancesRoot = $('#household-balances');
  balancesRoot.replaceChildren();
  const pairs = householdBalances(doc);
  if (!pairs.length) empty(balancesRoot, 'Tudo acertado ✓', 'Ninguém deve nada para ninguém pelos lançamentos registrados.');
  for (const pair of pairs) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', `${personName(doc, pair.from)} deve para ${personName(doc, pair.to)}`), el('small', 'Pelos gastos pagos por um e consumidos pelo outro, já descontados os acertos.'));
    row.append(el('div', '⇄', 'icon'), detail, el('strong', money(pair.amount)), button('Registrar acerto', () => edit('settlement', null, { from_id: pair.from, to_id: pair.to, amount_cents: pair.amount }), 'text-btn strong'));
    balancesRoot.append(row);
  }
  const list = $('#settlement-list');
  list.replaceChildren();
  const settlements = [...doc.settlements].sort((a, b) => b.date.localeCompare(a.date));
  if (!settlements.length) list.append(el('p', 'Nenhum acerto registrado ainda.', 'note'));
  for (const s of settlements.slice(0, 20)) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', `${dateText(s.date)} · ${personName(doc, s.from_id)} pagou ${personName(doc, s.to_id)}${s.note ? ' · ' + s.note : ''}`), el('b', money(s.amount_cents)));
    row.append(button('Excluir', () => remove('settlements', s.id), 'text-btn danger-text'));
    list.append(row);
  }
}

function renderCategories() {
  for (const type of ['expense', 'income']) {
    const root = $('#category-' + type);
    root.replaceChildren();
    for (const c of categoriesOf(doc, type)) {
      const row = el('div', undefined, 'item');
      const detail = el('div', undefined, 'detail');
      const used = categoryUsage(c);
      detail.append(el('b', c.name), el('small', used ? `${used} item(ns) usando` : 'Ainda sem uso'));
      const actions = el('div', undefined, 'item-actions');
      actions.append(button('Editar', () => edit('category', c.id)), button('Excluir', () => remove('categories', c.id), 'text-btn danger-text'));
      row.append(categoryBadge(c.name, type), detail, actions);
      root.append(row);
    }
    root.append(button('+ Nova categoria de ' + (type === 'income' ? 'entrada' : 'saída'), () => edit('category', null, { type }), 'text-btn'));
  }
}

function renderPreferences() {
  const root = $('#theme-options');
  if (!root.children.length) {
    for (const [id, name, description] of THEMES) {
      const option = button('', () => chooseTheme(id), 'theme-option');
      option.dataset.themeChoice = id;
      const preview = el('span', undefined, 'theme-preview ' + id);
      preview.append(el('i'), el('i'), el('i'));
      option.append(preview, el('b', name), el('small', description));
      root.append(option);
    }
  }
  const chosen = document.documentElement.dataset.themeChoice || 'light';
  $$('button[data-theme-choice]').forEach(b => b.classList.toggle('selected', b.dataset.themeChoice === chosen));
  applyPreferences();
}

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

// Importar extrato OFX/CSV: prévia, detecção de duplicados e sugestão de categoria.
let statementRows = [];
let statementName = '';
let statementTarget = '';

// target: conta ou cartão que já vem escolhido na prévia.
function openStatement(target = '') {
  statementTarget = target;
  if (!doc.accounts.length) {
    notify('Cadastre a conta do banco antes de importar o extrato.');
    startOnboarding();
    return;
  }
  $('#statement-input').click();
}

async function readStatementFile(file) {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

$('#statement-input').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5000000) throw Error('Arquivo maior que 5 MB.');
    statementRows = parseStatement(await readStatementFile(file), file.name).slice(0, 2000);
    statementName = file.name;
    showStatement(statementTarget);
  } catch (error) {
    notify('Não foi possível ler o extrato: ' + error.message, true);
  }
};

// Mês da fatura sugerido: o ciclo em que cai a compra mais recente do arquivo.
function suggestedInvoiceMonth(card) {
  const sign = statementRows.filter(r => r.amount_cents > 0).length * 2 >= statementRows.length ? 1 : -1;
  const dates = statementRows.filter(r => r.amount_cents * sign > 0).map(r => r.date).sort();
  return invoiceMonth(card, dates.at(-1) || today());
}

function showStatement(targetId, month) {
  const body = $('#statement-body');
  body.replaceChildren();
  const card = doc.cards.find(c => c.id === targetId);
  const account = doc.accounts.find(a => a.id === targetId) || doc.accounts.find(a => a.kind === 'bank') || doc.accounts[0];
  const top = el('div', undefined, 'statement-top');
  const label = el('label', 'De onde é esse arquivo?');
  const select = el('select');
  select.id = 'statement-target';
  for (const [title, options] of [['Extrato da conta', doc.accounts.map(a => [a.name + (doc.people.length > 1 ? ' · ' + a.owner : ''), a.id])], ['Fatura do cartão', doc.cards.map(c => [cardLabel(doc, c), c.id])]]) {
    if (!options.length) continue;
    const group = document.createElement('optgroup');
    group.label = title;
    for (const [name, id] of options) group.append(new Option(name, id));
    select.append(group);
  }
  select.value = card ? card.id : account.id;
  select.onchange = () => showStatement(select.value);
  label.append(select);
  top.append(label);
  if (card) {
    month ||= suggestedInvoiceMonth(card);
    const monthLabel = el('label', 'Essa fatura vence em');
    const monthInput = el('input');
    monthInput.type = 'month';
    monthInput.id = 'statement-month';
    monthInput.value = month;
    monthInput.onchange = () => showStatement(card.id, monthInput.value);
    monthLabel.append(monthInput);
    top.append(monthLabel);
    if (card.opening_debt_cents && card.opening_month === month) top.append(el('p', `Atenção: você já informou ${money(card.opening_debt_cents)} como valor inicial desta fatura. Se importar as mesmas compras, elas contam duas vezes. Zere o valor inicial em “Editar cartão” antes.`, 'warn-text'));
  }
  top.append(el('p', `${statementName}: ${statementRows.length} lançamento(s) encontrados. Confira a categoria sugerida. Possíveis duplicados vêm desmarcados.`, 'note'));
  body.append(top);

  const wrap = el('div', undefined, 'table-wrap statement-table');
  const table = el('table');
  const head = el('tr');
  for (const h of ['', 'Data', 'Descrição', 'Valor', 'Categoria', 'Situação']) head.append(el('th', h));
  table.append(head);
  const controls = [];
  const plan = card ? cardImportPlan(doc, card.id, month, statementRows) : importPlan(doc, account.id, statementRows);
  for (const item of plan) {
    const { row, duplicate, repeatedInFile, before, credit } = item;
    const type = card ? 'expense' : item.type;
    const tr = el('tr', undefined, duplicate || repeatedInFile ? 'is-duplicate' : before || credit ? 'is-disabled' : '');
    const check = el('input');
    check.type = 'checkbox';
    check.checked = item.checked;
    check.disabled = Boolean(before || credit);
    check.setAttribute('aria-label', 'Importar ' + row.description);
    const cat = el('select');
    for (const [v, t] of categoryOptions(type)) cat.append(new Option(t, v));
    cat.value = item.category;
    const status = credit ? 'Pagamento ou estorno: não é compra, fica de fora'
      : before ? `Antes do saldo inicial (${dateText(account.balance_date)}) — já está no saldo`
      : duplicate ? `Possível duplicado: “${duplicate.description}” em ${dateText(duplicate.date)} já está no MONEI`
      : repeatedInFile ? 'Repetido no próprio arquivo (marque se forem mesmo dois gastos)' : 'Novo';
    const checkCell = el('td');
    checkCell.append(check);
    const catCell = el('td');
    catCell.append(cat);
    tr.append(checkCell, el('td', dateText(row.date)), el('td', row.description), el('td', signedMoney(card ? (credit ? 1 : -1) * item.amount_cents : row.amount_cents), type === 'income' || credit ? 'amount-pos' : 'amount-neg'), catCell, el('td', status, duplicate || repeatedInFile || before || credit ? 'warn-text' : 'note-inline'));
    table.append(tr);
    controls.push({ item, check, cat });
  }
  wrap.append(table);
  body.append(wrap);

  const actions = el('div', undefined, 'dialog-actions');
  const importBtn = button('', () => card ? importInvoice(card, month, controls) : importStatement(account, controls), 'primary');
  const sync = () => {
    const n = controls.filter(c => c.check.checked).length;
    importBtn.textContent = `Importar ${n} ${card ? 'compra(s)' : 'lançamento(s)'}`;
    importBtn.disabled = !n;
  };
  table.addEventListener('change', sync);
  sync();
  actions.append(button('Cancelar', () => $('#statement').close(), 'quiet'), importBtn);
  body.append(actions);
  if (!$('#statement').open) $('#statement').showModal();
}

function importStatement(account, controls) {
  const chosen = controls.filter(c => c.check.checked);
  try {
    change(() => {
      doc.entries.push(...importEntries(account, chosen.map(c => ({ ...c.item, category: c.cat.value }))));
    });
    $('#statement').close();
    notify(`${chosen.length} lançamento(s) importado(s) para ${account.name}. Use “Desfazer” se algo saiu errado.`);
    view('entries');
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
  }
}

// Cada linha vira uma compra à vista na fatura escolhida (a fatura do banco já traz só a parcela do mês).
function importInvoice(card, month, controls) {
  const chosen = controls.filter(c => c.check.checked);
  try {
    change(() => {
      doc.purchases.push(...cardImportPurchases(card, month, chosen.map(c => ({ ...c.item, category: c.cat.value }))));
    });
    $('#statement').close();
    notify(`${chosen.length} compra(s) importada(s) na fatura de ${monthText(month)} do ${card.name}. Use “Desfazer” se algo saiu errado.`);
    openInvoice(card.id, month);
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
  }
}

$('#statement-close').onclick = () => $('#statement').close();

for (const id of ['editor', 'settings']) {
  $('#' + id).addEventListener('cancel', event => {
    event.preventDefault();
    closeForm(event.currentTarget);
  });
}

$('#editor-close').onclick = $('#editor-cancel').onclick = () => closeForm($('#editor'));
$$('[data-view]').forEach(b => b.addEventListener('click', () => view(b.dataset.view)));
$('[data-filter-planned]').addEventListener('click', () => {
  $('#entries-month').value = '';
  $('#status-filter').value = 'planned';
  entriesPage = 0;
  renderEntries();
});
$$('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'entry-planned' ? edit('entry', null, { status: 'planned', date: addDays(today(), 7) }) : edit(b.dataset.new));

// Barra superior: no máximo 3 ações de arquivo visíveis (Salvar, Abrir, Mais).
$('#save-btn').onclick = () => path ? saveDisk().catch(() => {}) : openStorage();
$('#import-btn').onclick = () => $('#file-input').click();
const menu = $('#more-menu');
menu.addEventListener('click', e => { if (e.target.closest('.menu-list button')) menu.open = false; });
document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
$('#settings-btn').onclick = openStorage;
$('#download-btn').onclick = download;
$('#statement-btn').onclick = () => openStatement();
$('#entries-import-btn').onclick = () => openStatement();
$('#cards-import-btn').onclick = () => doc.cards.length ? openStatement(selectedCardId) : edit('card');
$('#settings-close').onclick = () => closeForm($('#settings'));
$('#enable-save').onclick = () => activateSavePath($('#save-path').value.trim());
$('#disable-save').onclick = async () => {
  if (!await askConfirm('Parar de salvar no arquivo? Os dados continuam neste navegador, mas sem a proteção do arquivo.', { title: 'Parar de salvar no arquivo', confirm: 'Parar de salvar', danger: true })) return;
  path = '';
  fileEtag = null;
  saveError = '';
  clearTimeout(saveTimer);
  cache();
  $('#settings').close();
  fileStatus();
  notify('O MONEI não está mais salvando em arquivo.');
};

$('#undo-btn').onclick = () => {
  if (!undo.length) return;
  doc = JSON.parse(undo.pop());
  revision++;
  cache();
  render();
  if (path) saveDisk().catch(() => {});
  notify('Última alteração desfeita.');
};

$('#finish-btn').onclick = async () => {
  if (path) {
    try {
      await saveDisk();
      if (!dirty()) notify('Tudo salvo no arquivo. Pode fechar esta aba com segurança.');
    } catch {}
  } else {
    openStorage();
    notify('Antes de fechar, escolha um arquivo no PC para não perder nada.');
  }
};

$('#welcome-import').onclick = () => $('#file-input').click();
$('#file-input').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 25000000) throw Error('Arquivo maior que 25 MB.');
    const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    const oldFormat = raw?.version === 1;
    const loaded = validate(raw);
    if (active && dirty() && !await askConfirm('Substituir o que está aberto agora pelo arquivo escolhido? O que não foi salvo será perdido.', { title: 'Abrir outro arquivo', confirm: 'Substituir', danger: true })) return;
    start(loaded);
    savedRevision = -1;
    fileStatus();
    notify(`Arquivo aberto: ${file.name}.${oldFormat ? ' Ele foi convertido para o formato novo; o arquivo original no seu PC não foi alterado.' : ''} Escolha onde salvar para gravar automaticamente.`);
  } catch (error) {
    notify('Não foi possível abrir: ' + error.message, true);
  } finally {
    e.target.value = '';
  }
};

async function newDocument() {
  if (active && !await askConfirm('Começar um arquivo vazio? O que está aberto agora só fica guardado se já estiver salvo em arquivo.', { title: 'Começar outro arquivo', confirm: 'Começar do zero', danger: true })) return;
  start(blank());
  view('overview');
  startOnboarding(0);
}
$('#welcome-new').onclick = $('#new-btn').onclick = newDocument;
$('#preferences-onboarding').onclick = () => startOnboarding(doc.accounts.length ? 1 : 0);

// Recuperação e arquivos encontrados
let recovery = null, recoveredPath = '', recoveredEtag = null, recoveredSavedAt = null;
try {
  const state = JSON.parse(localStorage.getItem(STATE));
  if (state) {
    recovery = validate(state.document);
    recoveredPath = state.path || '';
    recoveredEtag = state.etag || null;
    recoveredSavedAt = state.saved_at || null;
  } else {
    recovery = validate(JSON.parse(localStorage.getItem(KEY)));
  }
} catch {}

if (recovery) {
  $('#recover-btn').hidden = false;
  $('#recover-btn').textContent = recoveredPath ? `Continuar com ${fileNameOnly(recoveredPath)}` : 'Continuar de onde parei neste navegador';
  $('#recover-btn').onclick = resume;
}

function resume() {
  start(recovery, recoveredPath, recoveredEtag);
  lastSavedAt = recoveredSavedAt;
  if (recoveredPath) saveDisk().catch(() => {});
  fileStatus();
  if (!doc.accounts.length) startOnboarding(0);
}

// Quem já usa o MONEI entra direto onde parou. A tela de boas-vindas só aparece no primeiro uso
// ou quando o arquivo mudou (ou sumiu) fora deste navegador: aí a pessoa escolhe qual versão abrir.
async function openWhereLeft() {
  if (recovery?.accounts.length) {
    if (!recoveredPath) return resume();
    try {
      const response = await fetch('/api/file-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: recoveredPath }), signal: AbortSignal.timeout(8000) });
      const status = await response.json();
      if (response.ok && status.exists && status.etag === recoveredEtag) return resume();
      $('#welcome-note').textContent = response.ok && status.exists
        ? `O arquivo ${fileNameOnly(recoveredPath)} foi alterado fora deste navegador. Abra o arquivo para ver a versão mais nova.`
        : `Não encontrei o arquivo ${fileNameOnly(recoveredPath)} na pasta de sempre. A cópia deste navegador continua disponível.`;
      $('#welcome-note').hidden = false;
    } catch {}
  }
  $('#welcome').showModal();
}

fetch('/api/storage-info')
  .then(r => r.ok ? r.json() : null)
  .then(info => {
    if (!info || !info.recent_files?.length) return;
    const box = $('#welcome-recent');
    box.hidden = false;
    box.replaceChildren(el('small', 'Arquivos encontrados no seu PC:', 'note'));
    for (const f of info.recent_files.slice(0, 3)) {
      box.append(button('Abrir ' + f.name, () => openDiskFile(f.path).catch(err => notify(err.message, true)), 'quiet wide'));
    }
  })
  .catch(() => {});

// Filtros e meses
for (const id of ['overview-month', 'entries-month', 'report-month', 'card-month']) $('#' + id).value = today().slice(0, 7);
for (const selector of ['#overview-month', '#report-month', '#horizon', '#card-month', '#forecast-date', '#report-person']) $(selector).onchange = () => render();
for (const selector of ['#entries-month', '#category-filter', '#entries-account-filter', '#entries-type-filter', '#status-filter', '#person-filter']) {
  $(selector).onchange = () => { entriesPage = 0; renderEntries(); };
}
let searchTimer;
$('#search').oninput = () => {
  clearTimeout(searchTimer);
  entriesPage = 0;
  searchTimer = setTimeout(renderEntries, 140);
};
$('#report-search').oninput = () => renderReport();
for (const sel of ['#purchases-card-filter', '#purchases-month-filter', '#purchases-view-mode']) $(sel).onchange = () => renderCardPurchasesTable();
$('#purchases-search').oninput = () => renderCardPurchasesTable();

$$('[data-entries-period]').forEach(btn => {
  btn.onclick = () => {
    const mode = btn.dataset.entriesPeriod;
    $('#entries-month').value = mode === 'all' ? '' : mode === 'prev' ? shiftMonth(today().slice(0, 7), -1) : today().slice(0, 7);
    entriesPage = 0;
    renderEntries();
  };
});
$('#entries-clear-filters').onclick = () => {
  for (const id of ['entries-month', 'category-filter', 'entries-account-filter', 'entries-type-filter', 'status-filter', 'person-filter', 'search']) $('#' + id).value = '';
  entriesPage = 0;
  renderEntries();
};

$$('[data-month-step]').forEach(btn => {
  btn.onclick = () => applyMonthStep($('#' + btn.dataset.monthTarget), Number(btn.dataset.monthStep));
});
$('#card-current-month').onclick = () => {
  $('#card-month').value = today().slice(0, 7);
  renderCards();
};

$('#budget-month').onchange = renderBudgets;
$('#copy-budgets-btn').onclick = copyPreviousBudgets;

// Relatórios e CSV
$('#print-btn').onclick = () => { view('reports'); window.print(); };
$('#csv-btn').onclick = () => {
  const r = report(doc, $('#report-month').value, $('#report-person').value);
  const cell = s => '"' + (/^[\s]*[=+@-]/.test(String(s)) ? "'" : '') + String(s).replaceAll('"', '""') + '"';
  const value = n => (n / 100).toFixed(2).replace('.', ',');
  const rows = [['Data', 'Descrição', 'Pessoa', 'Categoria', 'Tipo', 'Valor (R$)'], ...r.entries.map(e => [e.date, entryTitle(e), personName(doc, e.person_id), e.category || '', entryKind(e), value((e.type === 'income' ? 1 : -1) * e.amount_cents)])];
  downloadFile('\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n'), 'relatorio-' + $('#report-month').value + '.csv', 'text/csv;charset=utf-8');
};

// Ciclo de vida
window.addEventListener('beforeunload', e => {
  // Sem arquivo, tudo já está guardado no navegador: só avisa se houver algo que realmente se perderia.
  if ((active && dirty() && (path || !recoveryAvailable)) || formChanged($('#editor')) || formChanged($('#settings'))) {
    if (active) cache();
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener('visibilitychange', () => {
  if (active && document.visibilityState === 'hidden') {
    cache();
    if (path && dirty()) saveDisk().catch(() => {});
  }
});

// Atalhos
$$('[data-quick]').forEach(b => b.onclick = () => {
  const action = b.dataset.quick;
  if (action === 'purchase') edit('purchase');
  else if (action === 'future') edit('entry', null, { type: 'expense', status: 'planned', date: addDays(today(), 7) });
  else edit('entry', null, { type: action });
});
$$('[data-preset]').forEach(b => b.onclick = () => {
  const name = b.dataset.preset;
  edit('account', null, { name, kind: name === 'Dinheiro vivo' ? 'cash' : name === 'Vale-refeição' ? 'benefit' : 'bank' });
});

// Preferências e tema
$$('button[data-density]').forEach(b => b.onclick = () => { uiPrefs.density = b.dataset.density; savePreferences(); });
$('#show-chart').onchange = e => { uiPrefs.showChart = e.target.checked; savePreferences(); };
$('#reduce-motion').onchange = e => { uiPrefs.reduceMotion = e.target.checked; savePreferences(); };
$('#privacy-default').onchange = e => { uiPrefs.privacyDefault = e.target.checked; savePreferences(); };
$('#preferences-save-location').onclick = openStorage;
$('#preferences-export').onclick = download;
$('#shortcuts-btn').onclick = () => $('#shortcuts').showModal();
$('#shortcuts-close').onclick = () => $('#shortcuts').close();
$('#privacy-toggle').onclick = () => setPrivacyMode(!isPrivate());

document.addEventListener('keydown', event => {
  const typing = event.target.closest('input,select,textarea,[contenteditable]');
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    $('#save-btn').click();
    return;
  }
  if (typing || document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key.toLowerCase() === 'n') { event.preventDefault(); edit('entry', null, { type: 'expense' }); }
  if (event.key === '/') { event.preventDefault(); view('entries'); $('#search').focus(); }
});

$$('[data-theme-select]').forEach(select => {
  for (const [id, name] of THEMES) select.append(new Option(name, id));
  select.onchange = () => chooseTheme(select.value);
});
let storedTheme = 'light';
try { storedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch {}
applyTheme(storedTheme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (document.documentElement.dataset.themeChoice === 'system') applyTheme('system');
});

$('#forecast-date').value = today().slice(0, 4) + '-12-31';
if ($('#forecast-date').value <= today()) $('#forecast-date').value = addMonths(today(), 3);
$('#forecast-date').min = today();
if (uiPrefs.privacyDefault) setPrivacy(true), document.documentElement.classList.add('privacy'), $('#privacy-toggle').textContent = 'Mostrar valores', $('#privacy-toggle').setAttribute('aria-pressed', 'true');
render();
window.addEventListener('popstate', () => { const name = viewFromAddress(); if (name) view(name, false); });
if (viewFromAddress()) view(viewFromAddress(), false);
openWhereLeft();

})();
