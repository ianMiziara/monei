// MONEI — núcleo financeiro (sem DOM). Valores sempre em centavos inteiros.
// Formato do documento: versão 2. Documentos da versão 1 são migrados em normalize().
export const FORMAT = 'personal-finance-json';
export const VERSION = 2;

// [tipo, nome, ícone, cor]
export const DEFAULT_CATEGORIES = [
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
export const CATEGORIES = DEFAULT_CATEGORIES.filter(c => c[0] === 'expense').map(c => c[1]);

let privacy = false;
export function setPrivacy(value) { privacy = Boolean(value); }
export function isPrivate() { return privacy; }
export const HIDDEN = 'R$ ••••';

export function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function defaultCategories(){return DEFAULT_CATEGORIES.map(([type,name,icon,color],i)=>({id:'cat-'+type+'-'+i,name,type,icon,color}));}
export function blank(){return {format:FORMAT,version:VERSION,updated_at:new Date().toISOString(),accounts:[],entries:[],rules:[],debts:[],cards:[],purchases:[],people:[{id:"self",name:"Eu",color:"#3c9274"}],budgets:[],categories:defaultCategories(),goals:[],settlements:[],settings:{household:false}};}
export function cents(text){if(typeof text==='string'){text=text.trim().replace(/^R\$\s*/, '');if(/^[-+]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(text))text=text.replaceAll('.','');}if(typeof text!=='string'||!/^[-+]?\d+(?:[,.]\d{1,2})?$/.test(text.trim()))throw Error('Use um valor como 1250,50, sem ponto de milhar.');let s=text.trim().replace(',','.');const sign=s.startsWith('-')?-1n:1n;s=s.replace(/^[-+]/,'');const [whole,decimal='']=s.split('.');const n=sign*(BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0')));if(n>9000000000000n||n< -9000000000000n)throw Error('Valor acima do limite.');return Number(n);}
const BRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
// Com "Ocultar valores" ligado, o texto real nunca chega à página (nem a leitores de tela ou ao copiar/colar).
export function money(n){if(privacy)return HIDDEN;return BRL.format(n/100);}
export function signedMoney(n){const sign=n>0?'+\u00a0':n<0?'−\u00a0':'';if(privacy)return sign+HIDDEN;return sign+BRL.format(Math.abs(n)/100);}
export function percentText(n){if(!Number.isFinite(n))return '—';const r=Math.round(n);return (r>0?'+':r<0?'−':'')+Math.abs(r)+'%';}
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number(s.slice(0,4))>=1900&& Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
export function monthDate(month,day){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();return `${month}-${String(Math.min(day,last)).padStart(2,'0')}`;}
export function addMonths(value,n){const [y,m,d]=value.split('-').map(Number);const x=new Date(Date.UTC(y,m-1+n,1));return monthDate(`${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}`,d);}
export function addDays(value,n){const d=new Date(value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function monthsBetween(a,b){return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7));}
export function shiftMonth(month,delta){return addMonths(month+'-01',delta).slice(0,7);}
const isMonth=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&Number(s.slice(0,4))>=1900;
const lower=s=>String(s||'').trim().toLocaleLowerCase('pt-BR');
export function ruleDay(r){return Number.isInteger(r.day)?r.day:Number(r.start_date.slice(8));}

// Divide um valor igualmente entre pessoas, sem perder centavos.
export function splitEqual(amount,ids){const n=ids.length;const base=Math.floor(amount/n),rest=amount%n;return ids.map((id,i)=>[id,base+(i<rest?1:0)]);}
// Quem consumiu um gasto: a pessoa do lançamento ou a divisão entre pessoas da casa.
export function shares(row){return Array.isArray(row.split_people)&&row.split_people.length>1?splitEqual(row.amount_cents,row.split_people):[[row.person_id,row.amount_cents]];}

export function categoriesOf(doc,type){return (doc.categories||[]).filter(c=>c.type===type);}
export function categoryInfo(doc,name,type){return (doc.categories||[]).find(c=>c.name===name&&(!type||c.type===type))||(doc.categories||[]).find(c=>c.name===name)||null;}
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
export function normalize(doc){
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
export function personName(doc,id){return doc.people?.find(p=>p.id===id)?.name||'Não informado';}
export function cardLabel(doc,card){return card.name+(card.last_four?' · •••• '+card.last_four:'')+' · '+personName(doc,card.person_id);}
const optText=(v,max)=>v===undefined||v===null||(typeof v==='string'&&v.length<=max);
const tagsOk=v=>v===undefined||(Array.isArray(v)&&v.length<=20&&v.every(t=>typeof t==='string'&&t.trim()&&t.length<=40));
export function validate(doc){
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
export function balance(doc,account,cutoff=today()){if(cutoff<account.balance_date)return 0;return account.balance_cents+doc.entries.filter(e=>e.status==='paid'&&e.date>=account.balance_date&&e.date<=cutoff).reduce((sum,e)=>sum+(e.type==='transfer'?(e.destination_id===account.id?e.amount_cents:0)-(e.account_id===account.id?e.amount_cents:0):e.account_id===account.id?(e.type==='income'?1:-1)*e.amount_cents:0),0);}
export function total(doc,cutoff=today()){return doc.accounts.reduce((s,a)=>s+balance(doc,a,cutoff),0);}
export function funds(doc,cutoff=today()){let cash=0,benefit=0;for(const a of doc.accounts){if(a.kind==='benefit')benefit+=balance(doc,a,cutoff);else cash+=balance(doc,a,cutoff);}return {cash,benefit};}
export function debtRemaining(doc,debt,cutoff=today()){return Math.max(0,debt.principal_cents-doc.entries.filter(e=>e.debt_id===debt.id&&e.status==='paid'&&e.date<=cutoff).reduce((s,e)=>s+e.amount_cents,0));}

// ===== Cartão: fechamento e vencimento =====
// Regra única e reversível:
//  • compra ANTES do dia de fechamento entra no ciclo que fecha neste mês;
//    compra NO dia do fechamento ou depois entra no ciclo seguinte;
//  • se o dia de vencimento é maior que o de fechamento, a fatura vence no mesmo mês do fechamento;
//    caso contrário (vence dia 5 e fecha dia 25, por exemplo), vence no mês seguinte.
// Dias 29/30/31 viram o último dia de meses curtos (fevereiro, abril…).
export function dueOffset(card){return card.due_day>card.closing_day?0:1;}
export function invoiceMonth(card,date){const month=date.slice(0,7);const closingMonth=date<monthDate(month,card.closing_day)?month:shiftMonth(month,1);return shiftMonth(closingMonth,dueOffset(card));}
export function closingDate(card,month){return monthDate(shiftMonth(month,-dueOffset(card)),card.closing_day);}
export function dueDate(card,month){return monthDate(month,card.due_day);}
export function cycleStart(card,month){return closingDate(card,shiftMonth(month,-1));}

export function purchaseParts(p){if(!Number.isSafeInteger(p.amount_cents)||!Number.isInteger(p.installments)||p.installments<1||p.installments>120||p.amount_cents<p.installments||!isMonth(p.first_month))throw Error('Confira o valor total, a primeira fatura e as parcelas (1 a 120).');const base=Math.floor(p.amount_cents/p.installments),remainder=p.amount_cents%p.installments;return Array.from({length:p.installments},(_,i)=>{const part={id:p.group_id+'-'+(i+1),group_id:p.group_id,description:p.description,category:p.category,person_id:p.person_id,card_id:p.card_id,date:p.date,amount_cents:base+(i<remainder?1:0),invoice_month:addMonths(p.first_month+'-01',i).slice(0,7),installment:i+1,installments:p.installments};if(p.note)part.note=p.note;if(p.tags?.length)part.tags=p.tags;if(p.split_people?.length>1)part.split_people=p.split_people;return part;});}
export function invoices(doc,cutoff=today()){
 const cardIndex=new Map((doc.cards||[]).map(c=>[c.id,c]));
 const map=new Map();function get(card,month){const key=card.id+':'+month;if(!map.has(key))map.set(key,{id:key,card_id:card.id,month,date:monthDate(month,card.due_day),closing_date:closingDate(card,month),description:`Fatura ${card.name}`,total:0,paid:0,items:[],account_id:card.payment_account_id||''});return map.get(key);}
 for(const c of doc.cards||[])if(c.opening_debt_cents)get(c,c.opening_month).total+=c.opening_debt_cents;
 for(const p of doc.purchases||[]){const c=cardIndex.get(p.card_id);if(!c)continue;const invoice=get(c,p.invoice_month);invoice.total+=p.amount_cents;invoice.items.push(p);}
 for(const e of doc.entries.filter(e=>e.type==='card_payment'&&e.status==='paid'&&e.date<=cutoff)){const c=cardIndex.get(e.card_id);if(c)get(c,e.invoice_month).paid+=e.amount_cents;}
 return [...map.values()].map(i=>({...i,remaining:Math.max(0,i.total-i.paid)})).sort((a,b)=>a.date.localeCompare(b.date));
}
// Limite usado = tudo que ainda não foi pago no cartão (faturas abertas + parcelas futuras).
export function cardUsage(doc,card,extra=0){const used=invoices(doc).filter(i=>i.card_id===card.id).reduce((s,i)=>s+i.remaining,0)+extra;const limit=card.limit_cents||0;const pct=limit?used/limit*100:0;return {used,limit,available:limit-used,pct,level:!limit?'none':pct>=100?'over':pct>=80?'warn':'ok'};}
export function cashEffect(doc,event){const cashAccount=id=>!id||doc.accounts.find(a=>a.id===id)?.kind!=='benefit';if(event.type==='transfer')return (cashAccount(event.destination_id)?event.amount_cents:0)-(cashAccount(event.account_id)?event.amount_cents:0);if(!cashAccount(event.account_id))return 0;return (event.type==='income'?1:-1)*event.amount_cents;}
// Cada pagamento registrado (em ordem de data) quita a próxima parcela: o 1º é a parcela do mês do
// primeiro vencimento, o 2º a do mês seguinte, e assim por diante. Assim o próximo vencimento sempre avança.
export function debtPaymentMonths(doc,d){const list=doc.entries.filter(e=>e.debt_id===d.id).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));return new Map(list.map((e,i)=>[e.id,shiftMonth(d.due_date.slice(0,7),i)]));}
export function ruleOccurrences(r,from,to){const out=[];const day=ruleDay(r);const skip=new Set(r.skip||[]);let cursor=r.start_date.slice(0,7)+'-01';while(cursor.slice(0,7)<=to.slice(0,7)){const when=monthDate(cursor.slice(0,7),day);if(when>=r.start_date&&when>=from&&when<=to&&(!r.end_date||when<=r.end_date)&&!skip.has(when))out.push(when);cursor=addMonths(cursor,1);}return out;}
// Parcelas previstas de uma dívida entre start e end.
// Reserva todo pagamento pendente já registrado (mesmo além do horizonte): a dívida nunca gera
// mais saída futura do que o principal ainda não pago. Cada pagamento "ocupa" o mês da parcela a que
// pertence (debt_month) ou, em registros antigos, o mês em que foi pago.
export function debtEvents(doc,d,start,end){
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
export function scheduled(doc,start,end){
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
export function ledger(doc,from,to,ref=today(),repeatTo=to){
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
export function ledgerTotals(rows){const t={count:rows.length,income:0,expense:0,invoicePayments:0,transfers:0};for(const r of rows){if(r.type==='income')t.income+=r.amount_cents;else if(r.type==='expense')t.expense+=r.amount_cents;else if(r.type==='card_payment')t.invoicePayments+=r.amount_cents;else if(r.type==='transfer')t.transfers+=r.amount_cents;}t.result=t.income-t.expense;return t;}
export function ledgerMatches(row,query){query=lower(query).trim();if(!query)return true;if(query.startsWith('#'))return (row.tags||[]).some(t=>lower(t).includes(query.slice(1)));return [row.description,row.category,row.note,...(row.tags||[])].some(v=>lower(v).includes(query));}
export function projection(doc,count=6,start=today()){
 const end=addMonths(start.slice(0,7)+'-01',count);const events=scheduled(doc,start,end);let running=funds(doc,start).cash;const rows=[];
 for(let n=0;n<count;n++){const month=addMonths(start.slice(0,7)+'-01',n).slice(0,7);const items=events.filter(e=>e.date.startsWith(month));let income=0,expense=0;for(const e of items){const effect=cashEffect(doc,e);if(effect>0)income+=effect;else expense-=effect;}const incorporations=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date.startsWith(month)).reduce((s,a)=>s+a.balance_cents,0);running+=income-expense+incorporations;rows.push({month,income,expense,incorporations,balance:running,items});}return rows;
}
// Saldo no fim de cada dia em que algo muda. O primeiro item é o ponto de partida (hoje, já com o que vence hoje).
function dailyBalances(opening,movements,start){const byDay=new Map([[start,0]]);for(const [date,value] of movements)byDay.set(date,(byDay.get(date)||0)+value);let balance=opening;return [...byDay].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,delta])=>({date,balance:balance+=delta}));}
// low = dia mais apertado do período. O saldo final pode ser positivo e mesmo assim faltar dinheiro no meio do caminho.
export function dayProjection(doc,day,start=today()){if(!validDate(day)||day<start)throw Error('Escolha uma data a partir de hoje.');const events=scheduled(doc,start,day);const opening=funds(doc,start).cash;const delta=events.reduce((s,e)=>s+cashEffect(doc,e),0);const opened=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date<=day);const incorporation=opened.reduce((s,a)=>s+a.balance_cents,0);const days=dailyBalances(opening,[...events.map(e=>[e.date,cashEffect(doc,e)]),...opened.map(a=>[a.balance_date,a.balance_cents])],start);const low=days.reduce((min,d)=>d.balance<min.balance?d:min);return {opening,days,low,income:events.reduce((s,e)=>s+Math.max(0,cashEffect(doc,e)),0),expense:events.reduce((s,e)=>s-Math.min(0,cashEffect(doc,e)),0),balance:opening+delta+incorporation,events};}
// Relatório do mês. Gastos divididos contam a parte de cada pessoa; sem divisão, tudo vai para a pessoa do lançamento.
export function report(doc,month,personId=''){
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
export function monthlyComparison(doc,month,count=6,personId=''){const rows=[];for(let i=count-1;i>=0;i--){const m=shiftMonth(month,-i);const r=report(doc,m,personId);rows.push({month:m,income:r.income,expense:r.expense,result:r.result});}for(let i=0;i<rows.length;i++){const prev=rows[i-1];rows[i].incomeChange=prev&&prev.income?(rows[i].income-prev.income)/prev.income*100:null;rows[i].expenseChange=prev&&prev.expense?(rows[i].expense-prev.expense)/prev.expense*100:null;rows[i].incomeDiff=prev?rows[i].income-prev.income:null;rows[i].expenseDiff=prev?rows[i].expense-prev.expense:null;}return rows;}

// ===== Orçamento =====
// Limite disponível = limite do mês + sobra do mês anterior (se "acumular sobra" estiver ligado).
export function budgetAvailable(doc,budget,depth=0){const spent=Object.fromEntries(report(doc,budget.month).categories)[budget.category]||0;let carry=0;if(budget.rollover&&depth<24){const prev=(doc.budgets||[]).find(b=>b.month===shiftMonth(budget.month,-1)&&b.category===budget.category);if(prev){const p=budgetAvailable(doc,prev,depth+1);carry=Math.max(0,p.available-p.spent);}}return {spent,carry,available:budget.limit_cents+carry};}
export function budgetLevel(spent,available){if(available<=0)return spent>0?'over':'ok';const pct=spent/available*100;return pct>=100?(spent>available?'over':'full'):pct>=80?'warn':'ok';}
export function budgetSummary(doc,month){return (doc.budgets||[]).filter(b=>b.month===month).map(b=>{const {spent,carry,available}=budgetAvailable(doc,b);const pct=available?spent/available*100:0;return {...b,spent,carry,available,pct,level:budgetLevel(spent,available),remaining:available-spent};});}
// Simula o efeito de um gasto novo no orçamento da categoria (para avisar antes de salvar).
export function budgetCheck(doc,category,month,extra){const b=(doc.budgets||[]).find(x=>x.month===month&&x.category===category);if(!b||extra<=0)return null;const {spent,available}=budgetAvailable(doc,b);const after=spent+extra;return {budget:b,spent,after,available,exceeds:after>available,over:after-available};}

export function invoiceDetails(doc,cardId,month,cutoff='9999-12-31'){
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
export function purchaseGroups(doc){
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
export function suggestionCatalog(doc){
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
export function splitRule(doc,ruleId,date,changes,newId){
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
export function debtInfo(doc,d,ref=today()){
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
export function goalInfo(goal,ref=today()){
 const saved=(goal.contributions||[]).reduce((s,c)=>s+c.amount_cents,0);
 const missing=Math.max(0,goal.target_cents-saved);
 const pct=Math.min(100,saved/goal.target_cents*100);
 let monthsLeft=null,monthly=null,late=false,firstMonth=null,lastMonth=null;
 // Um aporte por mês, do mês atual até o mês ANTERIOR ao prazo (dez/2026 → dez/2027 = 12 aportes). Prazo neste mês = 1 aporte.
 if(goal.deadline&&missing>0){if(goal.deadline<ref)monthsLeft=0;else monthsLeft=Math.max(1,monthsBetween(ref.slice(0,7),goal.deadline.slice(0,7)));if(monthsLeft<=0){late=true;monthly=missing;}else{monthly=Math.ceil(missing/monthsLeft);firstMonth=ref.slice(0,7);lastMonth=shiftMonth(firstMonth,monthsLeft-1);}}
 return {saved,missing,pct,monthsLeft,monthly,late,firstMonth,lastMonth,done:missing===0};
}
export function goalsReserved(doc){return (doc.goals||[]).reduce((s,g)=>s+goalInfo(g).saved,0);}

// ===== Quem deve pra quem =====
// Quem pagou = titular da conta (ou do cartão). Quem consumiu = pessoa do lançamento ou divisão.
// A diferença vira dívida entre pessoas; acertos registrados abatem esse valor.
export function householdBalances(doc,cutoff=today()){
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
export function parseOFX(text){const rows=[];const blocks=String(text).split(/<STMTTRN>/i).slice(1);for(const raw of blocks){const block=raw.split(/<\/STMTTRN>/i)[0];const tag=name=>{const m=block.match(new RegExp('<'+name+'>([^<\\r\\n]*)','i'));return m?m[1].trim():'';};const date=parseBrDate(tag('DTPOSTED'));const amount=parseAmount(tag('TRNAMT'));if(!date||amount===null||amount===0)continue;const desc=[tag('NAME'),tag('MEMO')].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' — ')||'Lançamento importado';rows.push({date,amount_cents:amount,description:desc.slice(0,200),fitid:tag('FITID')||null});}return rows;}
function splitCsvLine(line,sep){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const ch=line[i];if(q){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}else if(ch==='"')q=true;else if(ch===sep){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out.map(s=>s.trim());}
export function parseCSV(text){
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
export function parseStatement(text,name=''){const isOfx=/\.ofx$/i.test(name)||/<OFX>|<STMTTRN>/i.test(text);const rows=isOfx?parseOFX(text):parseCSV(text);if(!rows.length)throw Error('Não encontrei lançamentos nesse arquivo. Use um extrato OFX ou um CSV com colunas de data, descrição e valor.');return rows;}
export function importKey(accountId,row){return row.fitid?accountId+':ofx:'+row.fitid:accountId+':'+row.date+':'+row.amount_cents+':'+lower(row.description).replace(/\s+/g,' ').slice(0,60);}
// Duplicado = mesmo identificador de importação, ou mesma conta + mesmo valor + mesmo tipo + data até 2 dias de diferença.
export function findDuplicate(doc,accountId,row){const key=importKey(accountId,row);const type=row.amount_cents>0?'income':'expense';const amount=Math.abs(row.amount_cents);return doc.entries.find(e=>e.import_id===key)||doc.entries.find(e=>e.account_id===accountId&&e.amount_cents===amount&&e.type===type&&Math.abs((new Date(e.date)-new Date(row.date))/86400000)<=2)||null;}
// A ordem importa: o primeiro que casar vence ("mercado livre" é compra, não mercado). \b evita acertos no meio da palavra (gasolina ≠ gás).
const KEYWORDS=[[/\b(uber ?eats|ifood|rappi|restaurante|lanchonete|padaria|pizza\w*|burger|hamburg\w*|bar)\b/,'Alimentação'],[/\b(mercado ?livre|mercadolivre|amazon|shopee|magalu|magazine luiza|americanas|loja|lojas)\b/,'Compras'],[/\b(uber|99 ?pop|99 ?app|99|taxi|onibus|metro|combust\w*|gasolina|etanol|posto|shell|ipiranga|estaciona\w*|pedagio)\b/,'Transporte'],[/\b(mercado|supermerc\w*|atacad\w*|assai|carrefour|hortifruti|acougue|feira)\b/,'Mercado'],[/\b(farmacia\w*|drogaria\w*|droga|drogasil|raia|pacheco|hospital|clinica|medic\w*|laborat\w*|dentista)\b/,'Saúde'],[/\b(netflix|spotify|prime video|disney\w*|hbo|youtube|apple\.com|google|assinatura)\b/,'Assinaturas'],[/\b(aluguel|condominio|luz|energia|enel|light|cemig|agua|sabesp|gas|internet|vivo|claro|tim|oi)\b/,'Moradia'],[/\b(escola|faculdade|curso|livraria|udemy)\b/,'Educação'],[/\b(cinema|show|ingresso\w*|steam|playstation|xbox)\b/,'Lazer'],[/\b(hotel|airbnb|passagem|latam|gol|azul)\b/,'Viagem']];
const INCOME_KEYWORDS=[[/salario|folha|pagto sal|provento/,'Salário'],[/vale|alelo|sodexo|ticket|vr |va /,'Vale-refeição'],[/reembolso|estorno|devolu/,'Reembolso']];
// Prévia da importação: para cada linha, tipo, categoria sugerida e se é duplicado
// (já existe no MONEI ou repete uma linha anterior do mesmo arquivo). Duplicados e linhas antes do saldo inicial vêm desmarcados.
export function importPlan(doc,accountId,rows){
 const account=doc.accounts.find(a=>a.id===accountId);if(!account)throw Error('Escolha a conta do extrato.');
 const seen=new Map();
 return rows.map((row,index)=>{const type=row.amount_cents>0?'income':'expense';const key=importKey(accountId,row);const existing=findDuplicate(doc,accountId,row);const repeated=seen.has(key)?rows[seen.get(key)]:null;if(!seen.has(key))seen.set(key,index);const before=row.date<account.balance_date;
  return {row,index,type,key,category:suggestCategory(doc,row.description,type),duplicate:existing||null,repeatedInFile:repeated,before,checked:!existing&&!repeated&&!before};});
}
// Lançamentos criados a partir das linhas marcadas da prévia.
export function importEntries(account,items,ref=today(),newId=()=>crypto.randomUUID()){
 return items.map(it=>({id:newId(),account_id:account.id,person_id:account.person_id,description:it.row.description,amount_cents:Math.abs(it.row.amount_cents),type:it.type,category:it.category,date:it.row.date,status:it.row.date>ref?'planned':'paid',destination_id:null,import_id:it.key}));
}
// ===== Importar fatura de cartão =====
// Na fatura, compra vem positiva em alguns bancos (Nubank) e negativa em outros. O sinal da maioria das linhas diz qual é o caso.
export function cardImportPlan(doc,cardId,month,rows){
 if(!(doc.cards||[]).some(c=>c.id===cardId))throw Error('Escolha o cartão da fatura.');if(!isMonth(month))throw Error('Escolha em que mês a fatura vence.');
 const sign=rows.filter(r=>r.amount_cents>0).length*2>=rows.length?1:-1;
 // Cada compra já registrada só pode explicar uma linha do arquivo.
 const known=(doc.purchases||[]).filter(p=>p.card_id===cardId&&p.invoice_month===month);const used=new Set();
 return rows.map((row,index)=>{const amount=row.amount_cents*sign;const credit=amount<0;
  const existing=credit?null:known.find(p=>!used.has(p.id)&&p.amount_cents===amount);if(existing)used.add(existing.id);
  return {row,index,amount_cents:Math.abs(amount),credit,category:suggestCategory(doc,row.description,'expense'),duplicate:existing||null,checked:!credit&&!existing};});
}
export function cardImportPurchases(card,month,items,newId=()=>crypto.randomUUID()){
 return items.filter(it=>!it.credit).flatMap(it=>purchaseParts({group_id:newId(),description:it.row.description,category:it.category,person_id:card.person_id,card_id:card.id,date:it.row.date,amount_cents:it.amount_cents,installments:1,first_month:month}));
}
export function suggestCategory(doc,description,type){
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
