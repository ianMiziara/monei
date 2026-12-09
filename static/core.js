export const CATEGORIES=['Moradia','Mercado','Alimentação','Transporte','Saúde','Lazer','Assinaturas','Educação','Compras','Viagem','Pagamento de dívida','Outros'];
export function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function blank(){return {format:'personal-finance-json',version:1,updated_at:new Date().toISOString(),accounts:[],entries:[],rules:[],debts:[],cards:[],purchases:[],people:[{id:"self",name:"Eu",color:"#3c9274"}],budgets:[],settings:{household:false}};}
export function cents(text){if(typeof text==='string'){text=text.trim().replace(/^R\$\s*/, '');if(/^[-+]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(text))text=text.replaceAll('.','');}if(typeof text!=='string'||!/^[-+]?\d+(?:[,.]\d{1,2})?$/.test(text.trim()))throw Error('Use um valor como 1250,50, sem ponto de milhar.');let s=text.trim().replace(',','.');const sign=s.startsWith('-')?-1n:1n;s=s.replace(/^[-+]/,'');const [whole,decimal='']=s.split('.');const n=sign*(BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0')));if(n>9000000000000n||n< -9000000000000n)throw Error('Valor acima do limite.');return Number(n);}
export function money(n){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);}
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number(s.slice(0,4))>=1900&& Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
export function monthDate(month,day){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();return `${month}-${String(Math.min(day,last)).padStart(2,'0')}`;}
export function addMonths(value,n){const [y,m,d]=value.split('-').map(Number);const x=new Date(Date.UTC(y,m-1+n,1));return monthDate(`${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}`,d);}
const isMonth=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&Number(s.slice(0,4))>=1900;
export function normalize(doc){
 if(!doc||typeof doc!=='object')return doc;doc.budgets??=[];doc.cards??=[];doc.purchases??=[];doc.people??=[{id:'self',name:'Eu',color:'#3c9274'}];doc.settings??={household:false};
 if(!Array.isArray(doc.people))return doc;
 function ownerPerson(name){name=(name||'Eu').trim();let person=doc.people.find(p=>p.name?.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));if(!person){let n=doc.people.length;while(doc.people.some(p=>p.id==='legacy-person-'+n))n++;person={id:'legacy-person-'+n,name,color:'#3c9274'};doc.people.push(person);}return person.id;}
 for(const a of doc.accounts||[])a.kind??='bank';
 for(const a of [...(doc.accounts||[]),...(doc.cards||[])]){a.person_id??=ownerPerson(a.owner);const person=doc.people.find(p=>p.id===a.person_id);a.owner=person?.name||a.owner||'Eu';}
 for(const e of [...(doc.entries||[]),...(doc.rules||[])])e.person_id??=doc.accounts?.find(a=>a.id===e.account_id)?.person_id||doc.people[0]?.id;
 for(const p of doc.purchases||[])p.person_id??=doc.cards?.find(c=>c.id===p.card_id)?.person_id||doc.people[0]?.id;
 if(doc.people.length>1)doc.settings.household=true;
 return doc;
}
export function personName(doc,id){return doc.people?.find(p=>p.id===id)?.name||'Não informado';}
export function cardLabel(doc,card){return card.name+(card.last_four?' · •••• '+card.last_four:'')+' · '+personName(doc,card.person_id);}
export function validate(doc){
 if(!doc||doc.format!=='personal-finance-json'||doc.version!==1)throw Error('JSON incompatível. Importe um arquivo exportado por este app.');
 for(const key of ['accounts','entries','rules','debts','cards','purchases','people','budgets']){if(['cards','purchases','people','budgets'].includes(key)&&doc[key]===undefined)continue;if(!Array.isArray(doc[key])||doc[key].length>100000)throw Error('Lista inválida: '+key);const ids=new Set();for(const row of doc[key]){if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.id!=='string'||!row.id.trim()||row.id.length>500||ids.has(row.id))throw Error('Identificador inválido ou repetido.');ids.add(row.id);for(const [k,v] of Object.entries(row)){if(k.endsWith('_cents')&&(!Number.isSafeInteger(v)||Math.abs(v)>9000000000000))throw Error('Valor inválido no arquivo.');}}}
 if(doc.settings!==undefined&&(!doc.settings||typeof doc.settings!=='object'||Array.isArray(doc.settings)))throw Error('Configurações inválidas.');
 for(const row of [...doc.accounts,...doc.entries,...doc.rules,...doc.debts,...(doc.cards||[]),...(doc.purchases||[])]){for(const key of ['name','description','owner','category'])if(row[key]!==undefined&&(typeof row[key]!=='string'||row[key].length>500))throw Error('Texto inválido: '+key);}
 let gross=0;for(const key of ['accounts','entries','rules','debts','cards','purchases','budgets'])for(const row of doc[key]||[])for(const [field,value] of Object.entries(row))if(field.endsWith('_cents'))gross+=Math.abs(value);
 if(gross>9000000000000)throw Error('A soma dos valores excede o limite seguro do documento.');
 normalize(doc);
 const personIds=new Set(doc.people.map(p=>p.id));if(!doc.people.length)throw Error('Mantenha pelo menos seu próprio perfil.');const names=new Set();for(const p of doc.people){if(typeof p.name!=='string'||!p.name.trim()||p.name.length>60||!/^#[0-9a-f]{6}$/i.test(p.color||''))throw Error('Confira o nome e a cor da pessoa.');const name=p.name.trim().toLocaleLowerCase('pt-BR');if(names.has(name))throw Error('Já existe uma pessoa com esse nome.');names.add(name);}for(const row of [...doc.accounts,...doc.cards,...doc.entries,...doc.rules,...doc.purchases])if(!personIds.has(row.person_id))throw Error('Selecione uma pessoa cadastrada.');
 const accounts=new Set(doc.accounts.map(a=>a.id)), debts=new Set(doc.debts.map(a=>a.id)), rules=new Set(doc.rules.map(a=>a.id)),cards=new Set(doc.cards.map(a=>a.id));
 for(const a of doc.accounts)if(!a.name||!Number.isSafeInteger(a.balance_cents)||!validDate(a.balance_date)||!['bank','cash','benefit'].includes(a.kind))throw Error('Conta inválida.');
 for(const e of doc.entries){if(!accounts.has(e.account_id)||!validDate(e.date)||!['income','expense','transfer','card_payment'].includes(e.type)||!['paid','planned'].includes(e.status)||(!Number.isSafeInteger(e.amount_cents)||e.amount_cents<=0)||!e.description)throw Error('Escolha explicitamente a conta de origem ou de recebimento e confira os dados.');if(e.type==='transfer'&&(!accounts.has(e.destination_id)||e.destination_id===e.account_id))throw Error('Escolha contas diferentes para a transferência.');if(e.debt_id&&!debts.has(e.debt_id))throw Error('Dívida não encontrada.');if(e.rule_id&&!rules.has(e.rule_id))throw Error('Recorrência não encontrada.');const a=doc.accounts.find(a=>a.id===e.account_id);if(e.date<a.balance_date)throw Error('Lançamento anterior à data do saldo inicial desta conta.');if(e.type==='transfer'&&e.date<doc.accounts.find(a=>a.id===e.destination_id).balance_date)throw Error('Transferência anterior ao saldo de destino.');if(e.type==='card_payment'&&(!cards.has(e.card_id)||!isMonth(e.invoice_month)||e.status!=='paid'||a.kind==='benefit'))throw Error('Pagamento de fatura exige cartão, mês e uma conta de dinheiro (VR não pode pagar fatura).');}
 for(const r of doc.rules)if(!accounts.has(r.account_id)||!validDate(r.start_date)||(r.end_date&&(!validDate(r.end_date)||r.end_date<r.start_date))||r.start_date<doc.accounts.find(a=>a.id===r.account_id)?.balance_date||!['income','expense'].includes(r.type)||(!Number.isSafeInteger(r.amount_cents)||r.amount_cents<=0)||!r.name)throw Error('Gasto fixo / receita recorrente inválido.');
 for(const d of doc.debts){if(!d.name||(!Number.isSafeInteger(d.principal_cents)||d.principal_cents<=0)||(!Number.isSafeInteger(d.monthly_cents)||d.monthly_cents<=0)||!validDate(d.due_date))throw Error('Dívida inválida.');const payments=doc.entries.filter(e=>e.debt_id===d.id);if(payments.some(e=>e.type!=='expense')||payments.reduce((s,e)=>s+e.amount_cents,0)>d.principal_cents)throw Error('Pagamentos incompatíveis com o valor da dívida.');}
 const occurrences=new Set();for(const e of doc.entries.filter(e=>e.rule_id)){if(!validDate(e.scheduled_date))throw Error('Data da recorrência inválida.');const key=e.rule_id+':'+e.scheduled_date;if(occurrences.has(key))throw Error('Ocorrência recorrente duplicada.');occurrences.add(key);}
 for(const c of doc.cards){if(c.last_four&&(typeof c.last_four!=='string'||!/^\d{4}$/.test(c.last_four)))throw Error('Informe somente os quatro últimos dígitos do cartão.');if(!c.name||!c.owner||!Number.isSafeInteger(c.opening_debt_cents)||c.opening_debt_cents<0||!isMonth(c.opening_month)||!Number.isInteger(c.closing_day)||c.closing_day<1||c.closing_day>31||!Number.isInteger(c.due_day)||c.due_day<1||c.due_day>31)throw Error('Confira os dados do cartão e o mês da fatura inicial.');if(c.payment_account_id&&(!accounts.has(c.payment_account_id)||doc.accounts.find(a=>a.id===c.payment_account_id).kind==='benefit'))throw Error('Conta para fatura inválida.');}
 for(const p of doc.purchases)if(!cards.has(p.card_id)||!p.description||!validDate(p.date)||!isMonth(p.invoice_month)||(!Number.isSafeInteger(p.amount_cents)||p.amount_cents<=0)||!p.group_id||!Number.isInteger(p.installment)||!Number.isInteger(p.installments)||p.installment<1||p.installment>p.installments)throw Error('Compra no cartão inválida.');
 const groups=new Map();for(const p of doc.purchases){if(typeof p.group_id!=='string'||p.installments>120)throw Error('Grupo de parcelas inválido.');if(!groups.has(p.group_id))groups.set(p.group_id,[]);groups.get(p.group_id).push(p);}
 for(const rows of groups.values()){rows.sort((a,b)=>a.installment-b.installment);const first=rows[0];if(rows.length!==first.installments)throw Error('Compra com parcelas faltantes.');for(let i=0;i<rows.length;i++){const p=rows[i];if(p.installment!==i+1||['card_id','person_id','date','description','category','installments'].some(k=>p[k]!==first[k])||p.invoice_month!==addMonths(first.invoice_month+'-01',i).slice(0,7))throw Error('Grupo de parcelas inconsistente.');}}
 for(const e of doc.entries.filter(e=>e.rule_id)){const r=doc.rules.find(r=>r.id===e.rule_id);if(e.type!==r.type||e.scheduled_date<r.start_date||(r.end_date&&e.scheduled_date>r.end_date)||e.scheduled_date!==monthDate(e.scheduled_date.slice(0,7),Number(r.start_date.slice(8))))throw Error('Ocorrência fora da regra cadastrada.');}
 const budgetKeys=new Set();for(const b of doc.budgets){const key=JSON.stringify([b.month,b.category]);if(!isMonth(b.month)||typeof b.category!=='string'||!b.category.trim()||!Number.isSafeInteger(b.limit_cents)||b.limit_cents<=0||budgetKeys.has(key))throw Error('Confira mês, categoria e limite. Use um orçamento por categoria e mês.');budgetKeys.add(key);}
 for(const invoice of invoices(doc,'9999-12-31'))if(invoice.paid>invoice.total)throw Error('O pagamento excede o valor da fatura. Confira compras e pagamentos vinculados.');
 return doc;
}
export function balance(doc,account,cutoff=today()){if(cutoff<account.balance_date)return 0;return account.balance_cents+doc.entries.filter(e=>e.status==='paid'&&e.date>=account.balance_date&&e.date<=cutoff).reduce((sum,e)=>sum+(e.type==='transfer'?(e.destination_id===account.id?e.amount_cents:0)-(e.account_id===account.id?e.amount_cents:0):e.account_id===account.id?(e.type==='income'?1:-1)*e.amount_cents:0),0);}
export function total(doc,cutoff=today()){return doc.accounts.reduce((s,a)=>s+balance(doc,a,cutoff),0);}
export function funds(doc,cutoff=today()){let cash=0,benefit=0;for(const a of doc.accounts){if(a.kind==='benefit')benefit+=balance(doc,a,cutoff);else cash+=balance(doc,a,cutoff);}return {cash,benefit};}
export function debtRemaining(doc,debt,cutoff=today()){return Math.max(0,debt.principal_cents-doc.entries.filter(e=>e.debt_id===debt.id&&e.status==='paid'&&e.date<=cutoff).reduce((s,e)=>s+e.amount_cents,0));}
export function invoiceMonth(card,date){let closing=monthDate(date.slice(0,7),card.closing_day);if(date>=closing)closing=monthDate(addMonths(closing.slice(0,7)+'-01',1).slice(0,7),card.closing_day);let due=monthDate(closing.slice(0,7),card.due_day);if(due<=closing)due=monthDate(addMonths(closing.slice(0,7)+'-01',1).slice(0,7),card.due_day);return due.slice(0,7);}
export function purchaseParts(p){if(!Number.isSafeInteger(p.amount_cents)||!Number.isInteger(p.installments)||p.installments<1||p.installments>120||p.amount_cents<p.installments||!isMonth(p.first_month))throw Error('Confira o valor total, a primeira fatura e as parcelas (1 a 120).');const base=Math.floor(p.amount_cents/p.installments),remainder=p.amount_cents%p.installments;return Array.from({length:p.installments},(_,i)=>({id:p.group_id+'-'+(i+1),group_id:p.group_id,description:p.description,category:p.category,person_id:p.person_id,card_id:p.card_id,date:p.date,amount_cents:base+(i<remainder?1:0),invoice_month:addMonths(p.first_month+'-01',i).slice(0,7),installment:i+1,installments:p.installments}));}
export function invoices(doc,cutoff=today()){
 const cardIndex=new Map((doc.cards||[]).map(c=>[c.id,c]));
 const map=new Map();function get(card,month){const key=card.id+':'+month;if(!map.has(key))map.set(key,{id:key,card_id:card.id,month,date:monthDate(month,card.due_day),description:`Fatura ${cardLabel(doc,card)}`,total:0,paid:0,items:[],account_id:card.payment_account_id||''});return map.get(key);}
 for(const c of doc.cards||[])if(c.opening_debt_cents)get(c,c.opening_month).total+=c.opening_debt_cents;
 for(const p of doc.purchases||[]){const c=cardIndex.get(p.card_id);if(!c)continue;const invoice=get(c,p.invoice_month);invoice.total+=p.amount_cents;invoice.items.push(p);}
 for(const e of doc.entries.filter(e=>e.type==='card_payment'&&e.status==='paid'&&e.date<=cutoff)){const c=cardIndex.get(e.card_id);if(c)get(c,e.invoice_month).paid+=e.amount_cents;}
 return [...map.values()].map(i=>({...i,remaining:Math.max(0,i.total-i.paid)})).sort((a,b)=>a.date.localeCompare(b.date));
}
export function cashEffect(doc,event){const cashAccount=id=>!id||doc.accounts.find(a=>a.id===id)?.kind!=='benefit';if(event.type==='transfer')return (cashAccount(event.destination_id)?event.amount_cents:0)-(cashAccount(event.account_id)?event.amount_cents:0);if(!cashAccount(event.account_id))return 0;return (event.type==='income'?1:-1)*event.amount_cents;}
export function scheduled(doc,start,end){
 const recorded=new Set(doc.entries.filter(e=>e.rule_id).map(e=>e.rule_id+':'+e.scheduled_date));
 const list=doc.entries.filter(e=>e.date<=end&&(e.status==='planned'||(e.status==='paid'&&e.date>start))).map(e=>({...e,date:e.date<start?start:e.date,source:'entry',source_id:e.id}));
 for(const r of doc.rules){const day=Number(r.start_date.slice(8));let cursor=r.start_date.slice(0,7)+'-01';while(cursor<=end){const when=monthDate(cursor.slice(0,7),day);if(when>=r.start_date&&when<=end&&(!r.end_date||when<=r.end_date)&&!recorded.has(r.id+':'+when)){list.push({id:r.id+':'+when,description:r.name,category:r.category,type:r.type,amount_cents:r.amount_cents,date:when<start?start:when,original_date:when,account_id:r.account_id,person_id:r.person_id,source:'rule',source_id:r.id,scheduled_date:when});}cursor=addMonths(cursor,1);}}
 // Reserve every explicit pending payment, including payments beyond the horizon.
 // A debt must never produce more future cash outflow than its unpaid principal.
 for(const d of doc.debts){
  const payments=doc.entries.filter(e=>e.debt_id===d.id);
  const pending=payments.filter(e=>e.status==='planned'||e.date>start);
  let remaining=debtRemaining(doc,d,start)-pending.reduce((s,e)=>s+e.amount_cents,0);
  let offset=0,when=d.due_date;
  if(when<start){offset=(Number(start.slice(0,4))-Number(when.slice(0,4)))*12+Number(start.slice(5,7))-Number(when.slice(5,7));while(addMonths(d.due_date,offset)<=start)offset++;when=start;}
  let overdue=d.due_date<start;
  for(let guard=0;remaining>0&&when<=end&&guard<1200;guard++){
   const occupied=payments.some(e=>e.date.slice(0,7)===when.slice(0,7));
   if(!occupied){const amount=Math.min(d.monthly_cents,remaining);list.push({id:d.id+':'+when,description:d.name,category:'Pagamento de dívida',type:'expense',amount_cents:amount,date:when,source:'debt',source_id:d.id});remaining-=amount;}
   if(overdue){overdue=false;when=addMonths(d.due_date,offset);}else{when=addMonths(d.due_date,++offset);}
  }
 }
 for(const i of invoices(doc,'9999-12-31'))if(i.remaining&&i.date<=end)list.push({...i,date:i.date<start?start:i.date,source:'invoice',source_id:i.card_id,invoice_month:i.month,type:'card_payment',amount_cents:i.remaining,category:'Fatura de cartão'});
 return list.sort((a,b)=>a.date.localeCompare(b.date));
}
export function projection(doc,count=6,start=today()){
 const end=addMonths(start.slice(0,7)+'-01',count);const events=scheduled(doc,start,end);let running=funds(doc,start).cash;const rows=[];
 for(let n=0;n<count;n++){const month=addMonths(start.slice(0,7)+'-01',n).slice(0,7);const items=events.filter(e=>e.date.startsWith(month));let income=0,expense=0;for(const e of items){const effect=cashEffect(doc,e);if(effect>0)income+=effect;else expense-=effect;}const incorporations=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date.startsWith(month)).reduce((s,a)=>s+a.balance_cents,0);running+=income-expense+incorporations;rows.push({month,income,expense,incorporations,balance:running,items});}return rows;
}
export function dayProjection(doc,day,start=today()){if(!validDate(day)||day<start)throw Error('Escolha uma data a partir de hoje.');const events=scheduled(doc,start,day);const opening=funds(doc,start).cash;const delta=events.reduce((s,e)=>s+cashEffect(doc,e),0);const incorporation=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date<=day).reduce((s,a)=>s+a.balance_cents,0);return {opening,income:events.reduce((s,e)=>s+Math.max(0,cashEffect(doc,e)),0),expense:events.reduce((s,e)=>s-Math.min(0,cashEffect(doc,e)),0),balance:opening+delta+incorporation,events};}
export function report(doc,month,personId=''){const bank=doc.entries.filter(e=>e.status==='paid'&&e.date<=today()&&e.date.startsWith(month)&&(!personId||e.person_id===personId));const purchases=(doc.purchases||[]).filter(p=>p.invoice_month===month&&(!personId||p.person_id===personId)).map(p=>({...p,purchase_date:p.date,date:monthDate(p.invoice_month,(doc.cards||[]).find(c=>c.id===p.card_id)?.due_day||1),type:'expense',credit:true,account_id:p.card_id}));const entries=[...bank,...purchases];const income=bank.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount_cents,0),expense=entries.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount_cents,0);const cashExpense=bank.filter(e=>['expense','card_payment'].includes(e.type)).reduce((s,e)=>s+e.amount_cents,0);const cardPayments=bank.filter(e=>e.type==='card_payment').reduce((s,e)=>s+e.amount_cents,0);const categories=Object.create(null);for(const e of entries.filter(e=>e.type==='expense'))categories[e.category||'Outros']=(categories[e.category||'Outros']||0)+e.amount_cents;const byPerson=Object.create(null);for(const e of entries.filter(e=>e.type==='expense'))byPerson[e.person_id]=(byPerson[e.person_id]||0)+e.amount_cents;return {income,expense,cashExpense,cardPayments,byPerson:Object.entries(byPerson).sort((a,b)=>b[1]-a[1]),result:income-expense,categories:Object.entries(categories).sort((a,b)=>b[1]-a[1]),entries};}

export function budgetSummary(doc,month){const actual=Object.assign(Object.create(null),Object.fromEntries(report(doc,month).categories));return (doc.budgets||[]).filter(b=>b.month===month).map(b=>({...b,spent:actual[b.category]||0,remaining:b.limit_cents-(actual[b.category]||0)}));}
export function shiftMonth(month,delta){return addMonths(month+'-01',delta).slice(0,7);}
export function invoiceDetails(doc,cardId,month,cutoff='9999-12-31'){
 const card=(doc.cards||[]).find(c=>c.id===cardId);
 if(!card)return null;
 const opening_debt=card.opening_month===month?(card.opening_debt_cents||0):0;
 const purchases=(doc.purchases||[]).filter(p=>p.card_id===cardId&&p.invoice_month===month).sort((a,b)=>a.date.localeCompare(b.date)||a.description.localeCompare(b.description));
 const payments=(doc.entries||[]).filter(e=>e.type==='card_payment'&&e.card_id===cardId&&e.invoice_month===month&&e.status==='paid'&&e.date<=cutoff).sort((a,b)=>b.date.localeCompare(a.date));
 const purchases_total=purchases.reduce((s,p)=>s+p.amount_cents,0);
 const total=opening_debt+purchases_total;
 const paid=payments.reduce((s,e)=>s+e.amount_cents,0);
 return {card,month,due_date:monthDate(month,card.due_day),closing_date:monthDate(month,card.closing_day),opening_debt,purchases_total,purchases,payments,total,paid,remaining:Math.max(0,total-paid)};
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
  return {group_id:first.group_id,card_id:first.card_id,person_id:first.person_id,description:first.description,category:first.category||'Compras',date:first.date,installments:first.installments,total_cents:parts.reduce((s,x)=>s+x.amount_cents,0),installment_cents:first.amount_cents,first_month:first.invoice_month,last_month:last.invoice_month,parts};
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
