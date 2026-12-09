(()=>{
const CATEGORIES=['Moradia','Mercado','Alimentação','Transporte','Saúde','Lazer','Assinaturas','Educação','Compras','Viagem','Pagamento de dívida','Outros'];
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function blank(){return {format:'personal-finance-json',version:1,updated_at:new Date().toISOString(),accounts:[],entries:[],rules:[],debts:[],cards:[],purchases:[],people:[{id:"self",name:"Eu",color:"#3c9274"}],budgets:[],settings:{household:false}};}
function cents(text){if(typeof text==='string'){text=text.trim().replace(/^R\$\s*/, '');if(/^[-+]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(text))text=text.replaceAll('.','');}if(typeof text!=='string'||!/^[-+]?\d+(?:[,.]\d{1,2})?$/.test(text.trim()))throw Error('Use um valor como 1250,50, sem ponto de milhar.');let s=text.trim().replace(',','.');const sign=s.startsWith('-')?-1n:1n;s=s.replace(/^[-+]/,'');const [whole,decimal='']=s.split('.');const n=sign*(BigInt(whole)*100n+BigInt(decimal.padEnd(2,'0')));if(n>9000000000000n||n< -9000000000000n)throw Error('Valor acima do limite.');return Number(n);}
function money(n){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);}
function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number(s.slice(0,4))>=1900&& Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
function monthDate(month,day){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();return `${month}-${String(Math.min(day,last)).padStart(2,'0')}`;}
function addMonths(value,n){const [y,m,d]=value.split('-').map(Number);const x=new Date(Date.UTC(y,m-1+n,1));return monthDate(`${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}`,d);}
const isMonth=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&Number(s.slice(0,4))>=1900;
function normalize(doc){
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
function personName(doc,id){return doc.people?.find(p=>p.id===id)?.name||'Não informado';}
function cardLabel(doc,card){return card.name+(card.last_four?' · •••• '+card.last_four:'')+' · '+personName(doc,card.person_id);}
function validate(doc){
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
function balance(doc,account,cutoff=today()){if(cutoff<account.balance_date)return 0;return account.balance_cents+doc.entries.filter(e=>e.status==='paid'&&e.date>=account.balance_date&&e.date<=cutoff).reduce((sum,e)=>sum+(e.type==='transfer'?(e.destination_id===account.id?e.amount_cents:0)-(e.account_id===account.id?e.amount_cents:0):e.account_id===account.id?(e.type==='income'?1:-1)*e.amount_cents:0),0);}
function total(doc,cutoff=today()){return doc.accounts.reduce((s,a)=>s+balance(doc,a,cutoff),0);}
function funds(doc,cutoff=today()){let cash=0,benefit=0;for(const a of doc.accounts){if(a.kind==='benefit')benefit+=balance(doc,a,cutoff);else cash+=balance(doc,a,cutoff);}return {cash,benefit};}
function debtRemaining(doc,debt,cutoff=today()){return Math.max(0,debt.principal_cents-doc.entries.filter(e=>e.debt_id===debt.id&&e.status==='paid'&&e.date<=cutoff).reduce((s,e)=>s+e.amount_cents,0));}
function invoiceMonth(card,date){let closing=monthDate(date.slice(0,7),card.closing_day);if(date>=closing)closing=monthDate(addMonths(closing.slice(0,7)+'-01',1).slice(0,7),card.closing_day);let due=monthDate(closing.slice(0,7),card.due_day);if(due<=closing)due=monthDate(addMonths(closing.slice(0,7)+'-01',1).slice(0,7),card.due_day);return due.slice(0,7);}
function purchaseParts(p){if(!Number.isSafeInteger(p.amount_cents)||!Number.isInteger(p.installments)||p.installments<1||p.installments>120||p.amount_cents<p.installments||!isMonth(p.first_month))throw Error('Confira o valor total, a primeira fatura e as parcelas (1 a 120).');const base=Math.floor(p.amount_cents/p.installments),remainder=p.amount_cents%p.installments;return Array.from({length:p.installments},(_,i)=>({id:p.group_id+'-'+(i+1),group_id:p.group_id,description:p.description,category:p.category,person_id:p.person_id,card_id:p.card_id,date:p.date,amount_cents:base+(i<remainder?1:0),invoice_month:addMonths(p.first_month+'-01',i).slice(0,7),installment:i+1,installments:p.installments}));}
function invoices(doc,cutoff=today()){
 const cardIndex=new Map((doc.cards||[]).map(c=>[c.id,c]));
 const map=new Map();function get(card,month){const key=card.id+':'+month;if(!map.has(key))map.set(key,{id:key,card_id:card.id,month,date:monthDate(month,card.due_day),description:`Fatura ${cardLabel(doc,card)}`,total:0,paid:0,items:[],account_id:card.payment_account_id||''});return map.get(key);}
 for(const c of doc.cards||[])if(c.opening_debt_cents)get(c,c.opening_month).total+=c.opening_debt_cents;
 for(const p of doc.purchases||[]){const c=cardIndex.get(p.card_id);if(!c)continue;const invoice=get(c,p.invoice_month);invoice.total+=p.amount_cents;invoice.items.push(p);}
 for(const e of doc.entries.filter(e=>e.type==='card_payment'&&e.status==='paid'&&e.date<=cutoff)){const c=cardIndex.get(e.card_id);if(c)get(c,e.invoice_month).paid+=e.amount_cents;}
 return [...map.values()].map(i=>({...i,remaining:Math.max(0,i.total-i.paid)})).sort((a,b)=>a.date.localeCompare(b.date));
}
function cashEffect(doc,event){const cashAccount=id=>!id||doc.accounts.find(a=>a.id===id)?.kind!=='benefit';if(event.type==='transfer')return (cashAccount(event.destination_id)?event.amount_cents:0)-(cashAccount(event.account_id)?event.amount_cents:0);if(!cashAccount(event.account_id))return 0;return (event.type==='income'?1:-1)*event.amount_cents;}
function scheduled(doc,start,end){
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
function projection(doc,count=6,start=today()){
 const end=addMonths(start.slice(0,7)+'-01',count);const events=scheduled(doc,start,end);let running=funds(doc,start).cash;const rows=[];
 for(let n=0;n<count;n++){const month=addMonths(start.slice(0,7)+'-01',n).slice(0,7);const items=events.filter(e=>e.date.startsWith(month));let income=0,expense=0;for(const e of items){const effect=cashEffect(doc,e);if(effect>0)income+=effect;else expense-=effect;}const incorporations=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date.startsWith(month)).reduce((s,a)=>s+a.balance_cents,0);running+=income-expense+incorporations;rows.push({month,income,expense,incorporations,balance:running,items});}return rows;
}
function dayProjection(doc,day,start=today()){if(!validDate(day)||day<start)throw Error('Escolha uma data a partir de hoje.');const events=scheduled(doc,start,day);const opening=funds(doc,start).cash;const delta=events.reduce((s,e)=>s+cashEffect(doc,e),0);const incorporation=doc.accounts.filter(a=>a.kind!=='benefit'&&a.balance_date>start&&a.balance_date<=day).reduce((s,a)=>s+a.balance_cents,0);return {opening,income:events.reduce((s,e)=>s+Math.max(0,cashEffect(doc,e)),0),expense:events.reduce((s,e)=>s-Math.min(0,cashEffect(doc,e)),0),balance:opening+delta+incorporation,events};}
function report(doc,month,personId=''){const bank=doc.entries.filter(e=>e.status==='paid'&&e.date<=today()&&e.date.startsWith(month)&&(!personId||e.person_id===personId));const purchases=(doc.purchases||[]).filter(p=>p.invoice_month===month&&(!personId||p.person_id===personId)).map(p=>({...p,purchase_date:p.date,date:monthDate(p.invoice_month,(doc.cards||[]).find(c=>c.id===p.card_id)?.due_day||1),type:'expense',credit:true,account_id:p.card_id}));const entries=[...bank,...purchases];const income=bank.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount_cents,0),expense=entries.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount_cents,0);const cashExpense=bank.filter(e=>['expense','card_payment'].includes(e.type)).reduce((s,e)=>s+e.amount_cents,0);const cardPayments=bank.filter(e=>e.type==='card_payment').reduce((s,e)=>s+e.amount_cents,0);const categories=Object.create(null);for(const e of entries.filter(e=>e.type==='expense'))categories[e.category||'Outros']=(categories[e.category||'Outros']||0)+e.amount_cents;const byPerson=Object.create(null);for(const e of entries.filter(e=>e.type==='expense'))byPerson[e.person_id]=(byPerson[e.person_id]||0)+e.amount_cents;return {income,expense,cashExpense,cardPayments,byPerson:Object.entries(byPerson).sort((a,b)=>b[1]-a[1]),result:income-expense,categories:Object.entries(categories).sort((a,b)=>b[1]-a[1]),entries};}

function budgetSummary(doc,month){const actual=Object.assign(Object.create(null),Object.fromEntries(report(doc,month).categories));return (doc.budgets||[]).filter(b=>b.month===month).map(b=>({...b,spent:actual[b.category]||0,remaining:b.limit_cents-(actual[b.category]||0)}));}
function shiftMonth(month,delta){return addMonths(month+'-01',delta).slice(0,7);}
function invoiceDetails(doc,cardId,month,cutoff='9999-12-31'){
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
function purchaseGroups(doc){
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
let purchaseViewMode = 'grouped';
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

let uiPrefs = { density: 'compact', showChart: true, reduceMotion: false };
try {
  Object.assign(uiPrefs, JSON.parse(localStorage.getItem('monei-ui-preferences') || '{}'));
} catch {}

const titles = {
  overview: 'Visão geral',
  accounts: 'Saldos e contas',
  entries: 'Meus lançamentos',
  debts: 'Outras dívidas',
  cards: 'Cartões e faturas',
  people: 'Pessoas da casa',
  preferences: 'Configurações',
  future: 'Planejar o futuro',
  reports: 'Relatórios'
};

const dateText = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR');
const monthText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
const monthLongText = s => new Date(s + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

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
  }, error ? 8000 : 3500);
}

function empty(container, title, text) {
  container.replaceChildren();
  const box = el('div', undefined, 'empty');
  box.append(el('b', title), el('span', text));
  container.append(box);
}

function cache() {
  try {
    localStorage.setItem(STATE, JSON.stringify({ document: doc, path, etag: fileEtag }));
    recoveryAvailable = true;
    return true;
  } catch {
    recoveryAvailable = false;
    notify('A recuperação no navegador não pôde ser atualizada. Salve seu JSON agora.', true);
    return false;
  }
}

function dirty() {
  return revision !== savedRevision;
}

function fileNameOnly(fullPath) {
  return fullPath ? fullPath.split(/[\\/]/).pop() : '';
}

function fileStatus() {
  const conflictBtn = $('#conflict-copy');
  if (conflictBtn) conflictBtn.hidden = !saveError;
  const status = $('#file-status');
  const pill = $('#save-state-pill');
  const shortName = fileNameOnly(path);

  if (saveError) {
    status.textContent = 'Gravação pendente: ' + saveError;
    if (pill) { pill.textContent = '⚠ Erro ao salvar'; pill.className = 'status-pill warn'; }
  } else if (!recoveryAvailable && !path) {
    status.textContent = 'Recuperação indisponível · salve uma cópia agora';
    if (pill) { pill.textContent = '⚠ Sem backup local'; pill.className = 'status-pill warn'; }
  } else if (saving) {
    status.textContent = 'Salvando no arquivo…';
    if (pill) { pill.textContent = 'Salvando…'; pill.className = 'status-pill'; }
  } else if (path) {
    status.textContent = `${dirty() ? 'Alterações pendentes' : 'Salvo automaticamente'} · ${path}`;
    if (pill) {
      pill.textContent = dirty() ? '● Pendente · ' + shortName : '✓ Salvo · ' + shortName;
      pill.className = 'status-pill' + (dirty() ? '' : ' ok');
    }
  } else {
    status.textContent = dirty()
      ? 'Salvo apenas neste navegador · clique em "Arquivo / Pasta" para escolher onde guardar no PC'
      : 'Cópia exportada · recuperação ativa neste navegador';
    if (pill) {
      pill.textContent = dirty() ? 'Só no navegador' : 'Cópia salva';
      pill.className = 'status-pill';
    }
  }
  $('#save-btn').textContent = path ? '✓ Salvar agora' : '↓ Salvar cópia';
  $('#undo-btn').disabled = !undo.length;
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
    download();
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
      cache();
    }
    notify('JSON salvo no seu computador.');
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
  if (active && dirty() && !await askConfirm('Substituir o documento atual pelo arquivo selecionado?')) return false;
  start(result.document, result.path, result.etag);
  savedRevision = revision;
  fileStatus();
  notify('Arquivo aberto e vinculado para salvamento automático: ' + fileNameOnly(result.path));
  return true;
}

function askConfirm(message, { title = 'Confirmar alteração', cancel = 'Cancelar', confirm = 'Confirmar' } = {}) {
  return new Promise(resolve => {
    const dialog = $('#confirmation');
    $('#confirmation-title').textContent = title;
    $('#confirmation-text').textContent = message;
    dialog.querySelector('[value=cancel]').textContent = cancel;
    dialog.querySelector('[value=confirm]').textContent = confirm;
    dialog.returnValue = 'cancel';
    dialog.onclose = () => resolve(dialog.returnValue === 'confirm');
    dialog.showModal();
  });
}

const formBaselines = new WeakMap();
let discardPending = false;

function formSnapshot(dialog) {
  return JSON.stringify([...dialog.querySelectorAll('input,select,textarea')].map(e => [
    e.name || e.id,
    e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value
  ]));
}

function rememberForm(dialog) {
  formBaselines.set(dialog, formSnapshot(dialog));
}

function formChanged(dialog) {
  return dialog.open && formBaselines.has(dialog) && formSnapshot(dialog) !== formBaselines.get(dialog);
}

async function closeForm(dialog, after) {
  if (discardPending) return;
  const focus = document.activeElement;
  discardPending = true;
  try {
    if (formChanged(dialog) && !await askConfirm('Você tem alterações que ainda não foram salvas. Deseja descartá-las?', {
      title: 'Descartar alterações?',
      cancel: 'Continuar preenchendo',
      confirm: 'Descartar alterações'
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
  if (!path) savedRevision = revision;
  fileStatus();
  notify('Download solicitado. Confira o JSON na pasta de downloads.');
}

function view(name) {
  $$('.view').forEach(e => e.hidden = e.id !== name);
  $$('nav [data-view]').forEach(e => {
    e.classList.toggle('selected', e.dataset.view === name);
    e.setAttribute('aria-current', e.dataset.view === name ? 'page' : 'false');
  });
  $('#page-title').textContent = titles[name];
  $('#page-title').focus({ preventScroll: true });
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
  return a ? a.name + ' · ' + a.owner : c ? cardLabel(doc, c) : 'Escolha uma conta ao pagar';
}

function applyMonthStep(input, delta) {
  const current = input.value || today().slice(0, 7);
  input.value = shiftMonth(current, delta);
  input.dispatchEvent(new Event('change'));
}

function markSensitive() {
  for (const e of document.querySelectorAll('main strong,main b,main td,main p,main small,main span,main .amount')) {
    e.toggleAttribute('data-sensitive', e.childElementCount === 0 && e.textContent.includes('R$'));
  }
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
  $$('button[data-density]').forEach(b => b.classList.toggle('selected', b.dataset.density === document.documentElement.dataset.density));
}

function savePreferences() {
  applyPreferences();
  try {
    localStorage.setItem('monei-ui-preferences', JSON.stringify(uiPrefs));
  } catch {}
  render();
}

function field(name, label, type = 'text', value = '', options = null, full = false) {
  const box = el('label', label, full ? 'full' : '');
  let input;
  if (options) {
    input = el('select');
    for (const [v, text] of options) input.append(new Option(text, v));
    input.value = value;
  } else {
    input = el('input');
    input.type = type;
    input.value = value ?? '';
  }
  input.name = name;
  input.required = !['institution', 'end_date', 'last_four'].includes(name);
  if (['amount', 'balance', 'principal', 'monthly', 'opening_debt', 'limit'].includes(name)) {
    input.inputMode = 'decimal';
  }
  if (type === 'text') input.maxLength = 200;
  box.append(input);
  $('#fields').append(box);
  return input;
}

function amountText(n) {
  if (n === undefined || n === null) return '';
  const value = BigInt(Math.abs(n || 0));
  return (n < 0 ? '-' : '') + (value / 100n).toString() + ',' + (value % 100n).toString().padStart(2, '0');
}

function accountOptions(cashOnly = false, optional = false) {
  return [
    ['', optional ? 'Escolher só no pagamento' : cashOnly ? 'Selecione conta ou dinheiro vivo — obrigatório' : 'Escolha de qual conta — obrigatório'],
    ...doc.accounts
      .filter(a => !cashOnly || a.kind !== 'benefit')
      .map(a => [a.id, `${a.name} · ${a.owner} · ${money(balance(doc, a))}${a.kind === 'benefit' ? ' (VR)' : a.kind === 'cash' ? ' (dinheiro vivo)' : ''}`])
  ];
}

function personField(label, value) {
  if (doc.people.length === 1) {
    const input = el('input');
    input.type = 'hidden';
    input.name = 'person_id';
    input.value = doc.people[0].id;
    $('#fields').append(input);
    return;
  }
  return field('person_id', label, 'text', value || '', [['', 'Escolha a pessoa'], ...doc.people.map(p => [p.id, p.name])]);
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
      const draft = { ...p, description: currentDesc };
      try { if (currentAmount.trim()) draft.amount_cents = cents(currentAmount); } catch {}
      if (mode === 'purchase') {
        if (!doc.cards.length) {
          notify('Cadastre um cartão primeiro para lançar compras no crédito.');
          closeForm($('#editor'), () => { view('cards'); edit('card'); });
          return;
        }
        buildEditor('purchase', null, draft, false);
      } else {
        buildEditor('entry', null, { ...draft, type: mode, status: p.status || 'paid' }, false);
      }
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
  if (categorySelect) categorySelect.addEventListener('change', () => { categoryTouched = true; });

  descInput.addEventListener('change', () => {
    const key = descInput.value.trim().toLocaleLowerCase('pt-BR');
    const match = catalog.find(item => item.description.toLocaleLowerCase('pt-BR') === key);
    if (!match) return;
    if (categorySelect && !categoryTouched && match.category) {
      if ([...categorySelect.options].some(o => o.value === match.category)) {
        categorySelect.value = match.category;
      }
    }
    const accountSelect = $('#fields [name=account_id]');
    if (kind === 'entry' && accountSelect && !accountSelect.value && match.account_id) {
      accountSelect.value = match.account_id;
    }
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
  if (kind === 'purchase' && !doc.cards.length) {
    notify('Cadastre o cartão primeiro. Depois adicione a compra.');
    view('cards');
    buildEditor('card', null, {}, true);
    return;
  }
  if (['entry', 'rule', 'settle'].includes(kind) && !doc.accounts.length) {
    notify('Adicione a conta de onde sai ou entra dinheiro primeiro.');
    view('accounts');
    buildEditor('account', null, {}, true);
    return;
  }

  const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', card: 'cards', person: 'people', budget: 'budgets' }[kind];
  let original = collection && id ? doc[collection].find(x => x.id === id) : null;
  if (kind === 'purchase' && id) {
    const parts = doc.purchases.filter(p => p.group_id === id).sort((a, b) => a.installment - b.installment);
    if (parts.length) {
      original = {
        ...parts[0],
        amount_cents: parts.reduce((s, p) => s + p.amount_cents, 0),
        first_month: parts[0].invoice_month
      };
    }
  }

  const p = { ...defaults, ...original };
  editing = { kind, id, original, defaults };
  $('#fields').replaceChildren();
  $('#form-error').textContent = '';

  const titlesMap = {
    account: id ? 'Editar conta e saldo inicial' : 'Onde está seu dinheiro?',
    entry: id ? 'Editar lançamento' : (p.type === 'income' ? 'Recebi dinheiro' : p.type === 'transfer' ? 'Transferir entre contas' : p.status === 'planned' ? 'Tenho um gasto futuro' : 'Novo lançamento'),
    debt: id ? 'Editar outra dívida' : 'Adicionar empréstimo / outra dívida',
    rule: id ? 'Editar compromisso mensal' : 'Conta fixa ou receita mensal',
    settle: defaults.source === 'invoice' ? 'Pagar fatura — escolha a origem do dinheiro' : 'Confirmar pagamento ou recebimento',
    person: id ? 'Editar pessoa' : 'Adicionar pessoa da casa',
    card: id ? 'Editar cartão' : 'Cadastrar cartão e fatura atual',
    purchase: id ? 'Editar compra no cartão' : 'Comprei no cartão',
    budget: id ? 'Editar orçamento' : 'Orçamento por categoria'
  };
  $('#editor-title').textContent = titlesMap[kind];

  const types = [
    ['expense', 'Saída / despesa'],
    ['income', 'Entrada / receita'],
    ['transfer', 'Transferir entre minhas contas']
  ];

  if (!id && (kind === 'entry' || kind === 'purchase') && p.type !== 'card_payment') {
    const activeTab = kind === 'purchase' ? 'purchase' : (p.type || 'expense');
    renderModeTabs(activeTab, p);
  }

  if (kind === 'budget') {
    field('month', 'Mês do orçamento', 'month', p.month || $('#budget-month').value || today().slice(0, 7));
    field('category', 'Categoria', 'text', p.category || 'Mercado', CATEGORIES.map(c => [c, c]));
    field('limit', 'Limite para o mês (R$)', 'text', p.limit_cents === undefined ? '' : amountText(p.limit_cents));
  }

  if (kind === 'person') {
    field('name', 'Nome da pessoa', 'text', p.name);
    field('color', 'Cor para identificar', 'color', p.color || '#7771c4');
    $('#fields').append(el('p', 'Não é um login. É apenas para organizar titulares e gastos. Você pode usar somente seu perfil ou adicionar quem quiser.', 'note full'));
  }

  if (kind === 'account') {
    field('name', 'Nome da conta (ex.: PicPay ou Dinheiro vivo)', 'text', p.name);
    personField('De quem é essa conta?', p.person_id);
    field('kind', 'O que é esse saldo?', 'text', p.kind || 'bank', [
      ['bank', 'Conta bancária / carteira digital'],
      ['cash', 'Dinheiro vivo / em espécie'],
      ['benefit', 'Vale-refeição / alimentação']
    ]);
    field('balance', 'Quanto tem agora? (R$)', 'text', p.balance_cents === undefined ? '' : amountText(p.balance_cents));
    field('balance_date', 'Esse saldo é de qual data?', 'date', p.balance_date || today());
    $('#fields').append(el('p', 'O saldo é a referência antes dos lançamentos da data informada. VR fica separado do dinheiro livre.', 'note full'));
  }

  if (kind === 'card') {
    field('name', 'Nome / apelido (ex.: PicPay principal)', 'text', p.name);
    personField('Titular do cartão', p.person_id);
    const digits = field('last_four', 'Últimos quatro dígitos (opcional)', 'text', p.last_four || '');
    digits.maxLength = 4;
    digits.pattern = '[0-9]{4}';
    digits.inputMode = 'numeric';
    digits.placeholder = 'Ex.: 0427';
    field('opening_debt', 'Saldo já existente na fatura inicial (R$)', 'text', amountText(p.opening_debt_cents ?? 0));
    field('opening_month', 'Mês de vencimento dessa fatura inicial', 'month', p.opening_month || $('#card-month')?.value || today().slice(0, 7));
    const close = field('closing_day', 'Dia de fechamento', 'number', p.closing_day || 10);
    close.min = 1; close.max = 31;
    const due = field('due_day', 'Dia do vencimento', 'number', p.due_day || 17);
    due.min = 1; due.max = 31;
    field('payment_account_id', 'Conta prevista para pagar (opcional)', 'text', p.payment_account_id || '', accountOptions(true, true));
    $('#fields [name=payment_account_id]').required = false;
    $('#fields').append(el('p', 'Dica: informe em "Saldo já existente" apenas o valor que já estava fechado/lançado antes de usar o MONEI. Novas compras devem ser lançadas em "Comprei no cartão".', 'note full'));
  }

  if (kind === 'purchase') {
    field('description', 'O que comprou?', 'text', p.description || '', null, true);
    personField('Quem fez essa compra?', p.person_id);
    field('card_id', 'Em qual cartão?', 'text', p.card_id || selectedCardId || '', [['', 'Escolha o cartão'], ...doc.cards.map(c => [c.id, cardLabel(doc, c)])]);
    field('amount', 'Valor TOTAL da compra (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    const count = field('installments', 'Em quantas parcelas?', 'number', p.installments || 1);
    count.min = 1; count.max = 120;
    field('category', 'Categoria', 'text', p.category || 'Compras', CATEGORIES.map(c => [c, c]));
    field('date', 'Data da compra', 'date', p.date || today());
    field('first_month', 'Primeira fatura (mês do vencimento)', 'month', p.first_month || '');
    const preview = el('p', 'Escolha o cartão e informe o valor total para ver em quais faturas vai cair.', 'note full');
    preview.id = 'purchase-preview';
    $('#fields').append(preview);

    const update = (recalculate = false) => {
      const c = doc.cards.find(c => c.id === $('#fields [name=card_id]').value);
      const buyDate = $('#fields [name=date]').value;
      if (recalculate && c && buyDate) {
        $('#fields [name=first_month]').value = invoiceMonth(c, buyDate);
      }
      try {
        const parts = purchaseParts({
          group_id: 'preview',
          amount_cents: cents($('#fields [name=amount]').value),
          installments: Number(count.value),
          first_month: $('#fields [name=first_month]').value
        });
        const cardInfo = c ? ` (${c.name} fecha dia ${c.closing_day}, vence dia ${c.due_day})` : '';
        const list = parts.length <= 4
          ? parts.map(x => `${x.installment}/${x.installments}: ${money(x.amount_cents)} em ${monthText(x.invoice_month)}`).join(' · ')
          : `${parts.length}x de ${money(parts[0].amount_cents)} · de ${monthText(parts[0].invoice_month)} até ${monthText(parts[parts.length - 1].invoice_month)}`;
        preview.textContent = `${list}${cardInfo}. Entra nas faturas sem debitar do banco agora.`;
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
    field('principal', 'Valor da dívida cadastrada (R$)', 'text', p.principal_cents === undefined ? '' : amountText(p.principal_cents));
    field('monthly', 'Quanto pretende pagar por mês (R$)', 'text', p.monthly_cents === undefined ? '' : amountText(p.monthly_cents));
    field('due_date', 'Primeiro / próximo vencimento', 'date', p.due_date || today());
  }

  if (kind === 'rule') {
    field('name', 'Nome (ex.: aluguel, salário)', 'text', p.name);
    personField('De quem é esse compromisso?', p.person_id);
    field('type', 'Tipo', 'text', p.type || 'expense', types.slice(0, 2));
    field('amount', 'Valor mensal (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    field('category', 'Categoria', 'text', p.category || 'Moradia', [...CATEGORIES, 'Salário', 'Vale-refeição'].map(c => [c, c]));
    field('account_id', 'De qual conta sai / em qual conta entra?', 'text', p.account_id || '', accountOptions());
    field('start_date', 'Primeira ocorrência', 'date', p.start_date || today());
    field('end_date', 'Última ocorrência (opcional)', 'date', p.end_date || '');
  }

  if (kind === 'entry' || kind === 'settle') {
    const invoice = defaults.source === 'invoice' || p.type === 'card_payment';
    field('description', 'Descrição (ex.: Mercado, Salário, Uber)', 'text', p.description || '', null, true);
    personField(invoice ? 'Quem está pagando?' : 'Quem gastou / recebeu?', p.person_id);
    field('amount', invoice ? 'Quanto vai pagar agora? (R$)' : 'Valor (R$)', 'text', p.amount_cents === undefined ? '' : amountText(p.amount_cents));
    field('type', 'O que aconteceu?', 'text', invoice ? 'card_payment' : p.type || 'expense', invoice ? [['card_payment', 'Pagamento de fatura']] : types);
    field('category', 'Categoria', 'text', p.category || (p.type === 'income' ? 'Salário' : 'Outros'), [...new Set([...CATEGORIES, 'Salário', 'Vale-refeição', 'Renda extra', ...doc.entries.map(e => e.category).filter(Boolean)])].map(c => [c, c]));
    field('account_id', invoice ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' : 'Conta', 'text', p.account_id || '', accountOptions(invoice));
    field('destination_id', 'Para qual conta vai?', 'text', p.destination_id || '', accountOptions());
    field('date', kind === 'settle' ? 'Data do pagamento / recebimento' : p.status === 'planned' ? 'Quando vai acontecer?' : 'Data', 'date', kind === 'settle' ? today() : p.date || today());
    field('status', 'Situação', 'text', kind === 'settle' ? 'paid' : p.status || 'paid', [['paid', 'Já aconteceu / realizado'], ['planned', 'Ainda vai acontecer / previsto']]);

    const sync = () => {
      const type = $('#editor-form [name=type]').value;
      $('#editor-form [name=account_id]').parentElement.firstChild.textContent =
        type === 'income' ? 'Em qual conta o dinheiro entrou?' :
        type === 'card_payment' ? 'De onde saiu o pagamento? (conta ou dinheiro vivo)' :
        type === 'transfer' ? 'De qual conta vai sair?' :
        'De qual conta sai esse dinheiro?';
      const destination = $('#editor-form [name=destination_id]');
      destination.parentElement.hidden = type !== 'transfer';
      destination.required = type === 'transfer';
      $('#editor-form [name=category]').parentElement.hidden = ['transfer', 'card_payment'].includes(type);
      $('#editor-form [name=category]').required = !['transfer', 'card_payment'].includes(type);
      if (type === 'income' && $('#editor-form [name=category]').value === 'Outros') {
        $('#editor-form [name=category]').value = 'Salário';
      } else if (type === 'expense' && $('#editor-form [name=category]').value === 'Salário') {
        $('#editor-form [name=category]').value = 'Outros';
      }
    };
    $('#editor-form [name=type]').onchange = sync;
    sync();
    if (kind === 'settle' || invoice) {
      for (const name of ['type', 'status']) $('#editor-form [name=' + name + ']').disabled = true;
    }
    $('#fields').append(el('p', invoice
      ? 'Selecione a conta ou a carteira de dinheiro vivo usada neste pagamento. A fatura diminui e o saldo escolhido é debitado uma única vez.'
      : 'Dica: comece a digitar a descrição para reutilizar categorias e contas de lançamentos parecidos.', 'note full'));
    if (!invoice) wireDescriptionAutocomplete('entry');
  }

  $('#save-another').hidden = !['entry', 'purchase'].includes(kind) || p.type === 'card_payment';
  if (openModal) {
    rememberForm($('#editor'));
    $('#editor').showModal();
    queueMicrotask(() => $('#fields input:not([type=hidden]),#fields select')?.focus());
  }
}

async function remove(collection, id) {
  if (collection === 'people') {
    if (doc.people.length === 1) {
      notify('Mantenha seu próprio perfil. Você pode renomeá-lo.', true);
      return;
    }
    if ([...doc.accounts, ...doc.cards, ...doc.entries, ...doc.rules, ...doc.purchases].some(x => x.person_id === id)) {
      notify('Essa pessoa tem contas ou lançamentos vinculados. Reatribua os itens antes de remover.', true);
      return;
    }
  }
  if (collection === 'cards' && (doc.purchases.some(p => p.card_id === id) || doc.entries.some(e => e.card_id === id))) {
    notify('Este cartão tem compras ou pagamentos. Remova esses vínculos antes de excluir o cartão.', true);
    return;
  }
  const text = collection === 'accounts'
    ? 'Só é possível remover contas sem lançamentos ou contas fixas vinculadas.'
    : collection === 'debts'
      ? 'Só é possível remover dívidas sem pagamentos registrados.'
      : 'Esta ação remove o item. Você pode desfazer enquanto estiver nesta sessão.';
  if (!await askConfirm('Remover este item? ' + text)) return;
  try {
    change(() => {
      if (collection === 'accounts' && (doc.entries.some(e => e.account_id === id || e.destination_id === id) || doc.rules.some(r => r.account_id === id))) {
        throw Error('Esta conta tem itens vinculados. Remova ou altere os vínculos primeiro.');
      }
      if (collection === 'debts' && doc.entries.some(e => e.debt_id === id)) {
        throw Error('Esta dívida tem pagamentos vinculados.');
      }
      if (collection === 'rules') {
        for (const e of doc.entries) if (e.rule_id === id) { delete e.rule_id; delete e.scheduled_date; }
      }
      doc[collection] = doc[collection].filter(x => x.id !== id);
    });
    notify('Item removido. Você pode desfazer.');
  } catch (e) {
    notify(e.message, true);
  }
}

function settle(event) {
  edit('settle', null, { ...event, ...(event.source === 'invoice' ? { account_id: '' } : {}) });
}

async function loadStorageModal() {
  const recentsEl = $('#storage-recents');
  const browseEl = $('#storage-browser');
  recentsEl.replaceChildren(el('p', 'Carregando pastas do computador…', 'note'));
  browseEl.replaceChildren();
  try {
    const info = await (await fetch('/api/storage-info')).json();
    recentsEl.replaceChildren();

    const quickBox = el('div', undefined, 'storage-quick-card');
    quickBox.append(
      el('b', 'Pasta recomendada: ' + info.default_dir),
      el('span', 'Clique abaixo para criar/usar o arquivo padrão com salvamento automático, sem digitar caminhos.')
    );
    const quickBtn = button('Usar arquivo padrão (financas-da-casa.json)', async () => {
      try {
        await fetch('/api/ensure-dir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dir: info.default_dir })
        });
        $('#save-path').value = info.suggested_path;
        await activateSavePath(info.suggested_path);
      } catch (err) {
        $('#settings-error').textContent = err.message;
      }
    }, 'primary');
    quickBox.append(quickBtn);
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
          button('Abrir este arquivo', async () => {
            try {
              if (await openDiskFile(file.path)) $('#settings').close();
            } catch (err) {
              $('#settings-error').textContent = err.message;
            }
          }, 'quiet'),
          button('Salvar aqui', () => {
            $('#save-path').value = file.path;
            activateSavePath(file.path);
          }, 'text-btn')
        );
        row.append(meta, acts);
        list.append(row);
      }
      recentsEl.append(list);
    }
    await browseFolder(info.quick_dirs[0]?.path || '');
  } catch {
    recentsEl.replaceChildren(el('p', 'Não foi possível listar pastas automaticamente. Use o campo de caminho abaixo ou Baixar JSON.', 'note'));
  }
}

async function browseFolder(dirPath = '') {
  const browseEl = $('#storage-browser');
  try {
    const res = await fetch('/api/browse-dir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: dirPath || null })
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.detail);
    browseEl.replaceChildren();

    const head = el('div', undefined, 'storage-browser-head');
    head.append(el('small', 'Pasta atual: ' + data.dir));
    if (data.parent) head.append(button('⬆ Subir pasta', () => browseFolder(data.parent), 'text-btn'));
    browseEl.append(head);

    const grid = el('div', undefined, 'storage-chips');
    for (const d of data.dirs.slice(0, 24)) {
      grid.append(button('📁 ' + d.name, () => browseFolder(d.path), 'quiet'));
    }
    for (const f of data.files.slice(0, 24)) {
      grid.append(button('📄 ' + f.name, () => {
        $('#save-path').value = f.path;
        notify('Selecionado: ' + f.name + '. Clique em Abrir ou Salvar aqui.');
      }, 'quiet'));
    }
    if (!data.dirs.length && !data.files.length) {
      grid.append(el('span', 'Pasta vazia.', 'note'));
    }
    browseEl.append(grid);

    const useDirBtn = button('Usar esta pasta com nome "financas-da-casa.json"', () => {
      const sep = data.dir.includes('\\') ? '\\' : '/';
      $('#save-path').value = data.dir.replace(/[\\/]+$/, '') + sep + 'financas-da-casa.json';
    }, 'text-btn');
    browseEl.append(useDirBtn);
  } catch (err) {
    browseEl.replaceChildren(el('p', err.message, 'error'));
  }
}

async function activateSavePath(next) {
  if (!next) {
    $('#settings-error').textContent = 'Informe o caminho completo.';
    return;
  }
  const control = $('#enable-save');
  control.disabled = true;
  $('#settings-error').textContent = '';
  try {
    if (saveTask) await saveTask;
    const response = await fetch('/api/file-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: next }),
      signal: AbortSignal.timeout(15000)
    });
    const status = await response.json();
    if (!response.ok) throw Error(status.detail);
    if (!await askConfirm((status.exists ? 'Substituir o documento financeiro existente' : 'Criar um arquivo') + ' em ' + next + ' e ativar o salvamento automático?' + (status.exists ? ' A versão anterior será mantida em .json.bak.' : ''))) return;
    const old = { path, etag: fileEtag };
    path = next;
    fileEtag = status.etag;
    try {
      await saveDisk();
      cache();
      $('#settings').close();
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

function metric(title, value, note, hero = false, compareNote = '') {
  const card = el('div', undefined, 'metric' + (hero ? ' hero' : ''));
  card.append(
    el('span', title, 'label'),
    el('strong', money(value), !hero && value < 0 ? 'negative' : ''),
    el('small', compareNote ? `${note} · ${compareNote}` : note)
  );
  return card;
}

function drawCategories(container, data) {
  if (!data.categories.length) {
    empty(container, 'Seu primeiro gasto começa aqui', 'Adicione despesas e veja automaticamente quanto gasta em cada categoria.');
    return;
  }
  container.replaceChildren();
  const max = data.categories[0][1];
  for (const [name, value] of data.categories) {
    const row = el('div', undefined, 'category');
    const top = el('div', undefined, 'category-top');
    top.append(el('span', name), el('b', money(value)));
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = (value / max * 100) + '%';
    track.append(fill);
    row.append(top, track, el('small', Math.round(value / data.expense * 100) + '% dos gastos'));
    container.append(row);
  }
}

function chart(container, rows, table = false) {
  container.replaceChildren();
  const graph = el('div', undefined, 'projection-chart');
  const max = Math.max(1, ...rows.map(r => Math.abs(r.balance)));
  for (const row of rows) {
    const col = el('div', undefined, 'chart-column');
    const bar = el('div', undefined, 'chart-bar' + (row.balance < 0 ? ' bad' : ''));
    bar.style.height = Math.max(3, Math.abs(row.balance) / max * 120) + 'px';
    col.append(el('strong', money(row.balance), row.balance < 0 ? 'negative' : ''), bar, el('small', monthText(row.month)));
    graph.append(col);
  }
  container.append(graph);
  if (table) {
    const wrap = el('div', undefined, 'table-wrap projection-table');
    const t = el('table');
    const head = el('tr');
    for (const s of ['Mês', 'Entradas previstas', 'Saídas previstas', 'Saldo projetado']) head.append(el('th', s));
    t.append(head);
    for (const r of rows) {
      const tr = el('tr');
      for (const v of [monthText(r.month), money(r.income), money(r.expense), money(r.balance)]) tr.append(el('td', v));
      t.append(tr);
    }
    wrap.append(t);
    container.append(wrap);
  }
}

function upcoming(container, events, limit = 5) {
  if (!events.length) {
    empty(container, 'Nada previsto por aqui', 'Cadastre gastos futuros, contas fixas ou dívidas para enxergar seus próximos compromissos.');
    return;
  }
  container.replaceChildren();
  for (const e of events.slice(0, limit)) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    detail.append(
      el('b', e.description),
      el('small', `${dateText(e.original_date || e.date)}${e.original_date && e.original_date < today() ? ' · Atrasado' : ''} · ${e.category || 'Transferência'}`)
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
    actions.append(button(e.type === 'income' ? 'Receber' : 'Pagar', () => settle(e)));
    row.append(el('div', e.type === 'income' ? '↙' : '↗', 'icon'), detail, el('strong', money(e.amount_cents)), actions);
    container.append(row);
  }
}

function renderOutlook() {
  const end = addMonths(today(), 1);
  const outlook = dayProjection(doc, end);
  const root = $('#cash-outlook');
  root.replaceChildren();
  const detail = el('div');
  detail.append(
    el('span', 'SEU PRÓXIMO MÊS', 'eyebrow'),
    el('h2', outlook.balance < 0 ? 'Há compromissos acima do seu saldo.' : 'Mais clareza para o próximo passo.'),
    el('p', 'Até ' + dateText(end) + ': ' + money(outlook.income) + ' de entradas e ' + money(outlook.expense) + ' de saídas previstas.')
  );
  const value = el('div', undefined, 'outlook-value');
  value.append(
    el('small', 'Saldo livre projetado'),
    el('strong', money(outlook.balance), outlook.balance < 0 ? 'negative' : ''),
    button('Ajustar planejamento →', () => view('future'))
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

  let diffText = '';
  if (prevR.expense > 0) {
    const pct = Math.round(((r.expense - prevR.expense) / prevR.expense) * 100);
    diffText = pct === 0 ? 'igual ao mês anterior' : `${pct > 0 ? '+' : ''}${pct}% vs ${monthText(prevMonth)}`;
  }

  renderOutlook();
  $('#metrics').replaceChildren(
    metric('Dinheiro livre hoje', f.cash, 'Bancos + dinheiro vivo (sem VR).', true),
    metric('Saldo de VR / alimentação', f.benefit, 'Separado para alimentação'),
    metric('Faturas abertas até este mês', due, 'Cartões da casa pendentes'),
    metric('Gastos no mês', r.expense, 'Débito + parcelas · ' + monthText(month), false, diffText)
  );

  drawCategories($('#category-chart'), r);
  const events = scheduled(doc, today(), addMonths(today(), 6));
  upcoming($('#upcoming'), events.filter(e => e.source !== 'invoice'));
  chart($('#overview-projection'), projection(doc));
  chart($('#future-projection'), projection(doc, Number($('#horizon').value)), true);
  upcoming($('#future-list'), events, 30);

  const accountRoot = $('#overview-accounts');
  accountRoot.replaceChildren();
  for (const a of doc.accounts) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', a.name + ' · ' + a.owner + (a.kind === 'benefit' ? ' · benefício' : '')), el('b', money(balance(doc, a))));
    accountRoot.append(row);
  }
  if (!doc.accounts.length) empty(accountRoot, 'Cadastre seus saldos', 'Itaú, Nubank, PicPay, dinheiro vivo e VR.');

  upcoming($('#overview-cards'), events.filter(e => e.source === 'invoice'), 4);

  const day = $('#forecast-date').value >= today() ? $('#forecast-date').value : today();
  const forecast = dayProjection(doc, day);
  const result = $('#day-summary');
  result.replaceChildren();
  for (const [label, value] of [
    ['Dinheiro livre hoje', forecast.opening],
    ['Entradas previstas', forecast.income],
    ['Saídas previstas', forecast.expense],
    ['Saldo previsto em ' + dateText(day), forecast.balance]
  ]) {
    const row = el('div', undefined, 'report-line');
    row.append(el('span', label), el('b', money(value), value < 0 ? 'negative' : ''));
    result.append(row);
  }

  renderBudgets();
  renderPeopleFilters();
  renderAccounts();
  renderEntries();
  renderDebts();
  renderRules();
  renderCards();
  renderReport();
  renderPeople();
  renderPreferences();

  $('#overview-people-panel').hidden = doc.people.length < 2;
  personSpending($('#overview-people'), r.byPerson);
  $('#overview-projection').closest('article').hidden = !uiPrefs.showChart;
  fileStatus();
  markSensitive();
}

function renderAccounts() {
  const root = $('#account-cards');
  root.replaceChildren();
  if (!doc.accounts.length) {
    empty(root, 'Onde você tem dinheiro hoje?', 'Use um dos atalhos acima e informe o saldo real. Nenhum valor é preenchido por você.');
    return;
  }
  for (const a of doc.accounts) {
    const card = el('article', undefined, 'account-card');
    card.append(
      el('h3', a.name),
      el('p', a.owner + ' · ' + ({ bank: 'Conta bancária', cash: 'Dinheiro em espécie', benefit: 'VR / alimentação' }[a.kind])),
      el('div', money(balance(doc, a)), 'amount'),
      el('p', `Saldo inicial: ${money(a.balance_cents)} em ${dateText(a.balance_date)}`)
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
      button('Remover', () => remove('accounts', a.id))
    );
    card.append(actions);
    root.append(card);
  }
}

function renderEntries() {
  const catFilter = $('#category-filter');
  const selectedCat = catFilter.value;
  catFilter.replaceChildren(new Option('Todas as categorias', ''));
  for (const category of [...new Set([...CATEGORIES, ...doc.entries.map(e => e.category).filter(Boolean)])]) {
    catFilter.append(new Option(category, category));
  }
  catFilter.value = selectedCat;

  const accFilter = $('#entries-account-filter');
  const selectedAcc = accFilter.value;
  accFilter.replaceChildren(new Option('Todas as contas', ''));
  for (const a of doc.accounts) {
    accFilter.append(new Option(`${a.name} (${a.owner})`, a.id));
  }
  accFilter.value = selectedAcc;

  const monthVal = $('#entries-month').value;
  const typeVal = $('#entries-type-filter').value;
  const statusVal = $('#status-filter').value;
  const personVal = $('#person-filter').value;
  const query = $('#search').value.trim().toLocaleLowerCase('pt-BR');

  // Sync quick period buttons state
  const currentM = today().slice(0, 7);
  const prevM = shiftMonth(currentM, -1);
  $$('[data-entries-period]').forEach(btn => {
    const mode = btn.dataset.entriesPeriod;
    const activeMode = (mode === 'all' && !monthVal) || (mode === 'current' && monthVal === currentM) || (mode === 'prev' && monthVal === prevM);
    btn.classList.toggle('selected', activeMode);
  });

  const entries = doc.entries.filter(e =>
    (!personVal || e.person_id === personVal) &&
    (!monthVal || e.date.startsWith(monthVal)) &&
    (!selectedCat || e.category === selectedCat) &&
    (!selectedAcc || e.account_id === selectedAcc || e.destination_id === selectedAcc) &&
    (!typeVal || e.type === typeVal) &&
    (!statusVal || e.status === statusVal) &&
    (!query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Filtered totals summary bar
  const summaryEl = $('#entries-summary');
  const totalIn = entries.filter(e => e.type === 'income').reduce((s, e) => s + e.amount_cents, 0);
  const totalOut = entries.filter(e => e.type === 'expense' || e.type === 'card_payment').reduce((s, e) => s + e.amount_cents, 0);
  const net = totalIn - totalOut;
  summaryEl.replaceChildren();
  summaryEl.append(
    metric('Registros filtrados', entries.length, monthVal ? 'Período: ' + monthText(monthVal) : 'Visão geral · todos os meses'),
    metric('Entradas no filtro', totalIn, 'Receitas encontradas'),
    metric('Saídas no filtro', totalOut, 'Despesas + faturas pagas'),
    metric('Saldo líquido', net, 'Entradas − Saídas')
  );
  // Adjust first card to show count cleanly (not R$)
  summaryEl.firstChild.querySelector('strong').textContent = String(entries.length);

  const hasFilters = Boolean(monthVal || selectedCat || selectedAcc || typeVal || statusVal || personVal || query);
  $('#entries-clear-filters').hidden = !hasFilters;

  const root = $('#entry-rows');
  root.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(entries.length / 50));
  entriesPage = Math.min(entriesPage, pageCount - 1);

  for (const e of entries.slice(entriesPage * 50, (entriesPage + 1) * 50)) {
    const tr = el('tr');
    const description = el('td');
    description.append(
      el('b', e.description),
      el('small', personName(doc, e.person_id) + ' · ' + (
        e.type === 'transfer' ? 'Transferência entre contas' :
        e.type === 'card_payment' ? 'Pagamento de fatura · não duplica gastos' :
        e.category || 'Outros'
      ))
    );

    const account = el('td', accountName(e.account_id));
    if (e.type === 'transfer') account.append(el('small', '→ ' + accountName(e.destination_id)));

    const valCell = el('td', (e.type === 'income' ? '+ ' : e.type === 'transfer' ? '⇄ ' : '− ') + money(e.amount_cents));
    valCell.className = e.type === 'income' ? 'amount-pos' : e.type === 'transfer' ? 'amount-neutral' : 'amount-neg';

    const status = el('td');
    status.append(el('span', e.status === 'paid' ? 'Realizado' : 'Previsto', 'pill' + (e.status === 'paid' ? ' done' : '')));

    const actions = el('td');
    if (e.status === 'planned') actions.append(button('Confirmar', () => settle({ ...e, source: 'entry', source_id: e.id })));
    if (e.type !== 'card_payment') {
      actions.append(button('Duplicar', () => edit('entry', null, { ...e, id: null, date: today(), status: 'paid' })));
    }
    actions.append(button('Editar', () => edit('entry', e.id)), button('Excluir', () => remove('entries', e.id)));

    tr.append(el('td', dateText(e.date)), description, account, valCell, status, actions);
    root.append(tr);
  }

  const pager = $('#entry-pagination');
  pager.replaceChildren();
  const previous = button('← Anterior', () => { entriesPage--; renderEntries(); }, 'quiet');
  const next = button('Próxima →', () => { entriesPage++; renderEntries(); }, 'quiet');
  previous.disabled = entriesPage === 0;
  next.disabled = entriesPage >= pageCount - 1;
  pager.append(previous, el('span', entries.length + ' lançamento(s) · página ' + (entriesPage + 1) + ' de ' + pageCount), next);
  pager.hidden = entries.length <= 50;

  $('#entry-empty').replaceChildren();
  if (!entries.length) {
    empty($('#entry-empty'), 'Nenhum lançamento neste filtro', 'Limpe os filtros ou clique em "Todos (Geral)" para enxergar todo o histórico.');
  }
  markSensitive();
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
      el('span', personName(doc, c.person_id), 'pill done'),
      el('span', isSelected ? 'Selecionado' : 'Clique para abrir', 'pill' + (isSelected ? ' done' : ''))
    );

    const progressPct = det.total > 0 ? Math.min(100, Math.round((det.paid / det.total) * 100)) : 0;
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = progressPct + '%';
    track.append(fill);

    card.append(
      topRow,
      el('h3', c.name),
      el('span', c.last_four ? '•••• ' + c.last_four : 'Sem 4 dígitos', 'card-digits'),
      el('p', `Fatura de ${monthText(month)} · vence dia ${c.due_day} (fecha dia ${c.closing_day})`),
      el('div', money(det.remaining), 'amount'),
      el('p', det.total > 0
        ? `Total da fatura: ${money(det.total)} · Já pago: ${money(det.paid)} (${progressPct}%)`
        : 'Nenhuma compra ou saldo nesta fatura.'),
      track,
      el('p', 'Comprometido total (com futuras): ' + money(totalDebt), 'note')
    );

    const actions = el('div', undefined, 'actions');
    if (det.remaining > 0) {
      actions.append(button('Pagar fatura', () => settle({
        type: 'card_payment',
        source: 'invoice',
        source_id: c.id,
        card_id: c.id,
        invoice_month: month,
        description: `Fatura ${cardLabel(doc, c)} (${monthText(month)})`,
        amount_cents: det.remaining,
        account_id: '',
        category: 'Fatura de cartão'
      }), 'primary'));
    }
    actions.append(
      button('+ Compra', () => edit('purchase', null, { card_id: c.id })),
      button('Editar cartão', () => edit('card', c.id)),
      button('Remover', () => remove('cards', c.id))
    );
    card.append(actions);
    root.append(card);
  }

  renderInvoiceDetail(month);
  renderCardPurchasesTable();
  markSensitive();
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
    el('p', `Titular: ${personName(doc, det.card.person_id)} · Fecha dia ${det.card.closing_day} (${dateText(det.closing_date)}) · Vence dia ${det.card.due_day} (${dateText(det.due_date)})`)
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
      description: `Fatura ${cardLabel(doc, det.card)} (${monthText(month)})`,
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
        el('small', `Compra em ${dateText(p.date)} · ${p.category || 'Compras'} · ${personName(doc, p.person_id)}`)
      );
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id))
      );
      row.append(el('div', '▰', 'icon'), d, el('strong', money(p.amount_cents)), acts);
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
      d.append(el('b', e.description), el('small', `Pago em ${dateText(e.date)} · saiu de ${accountName(e.account_id)}`));
      const acts = el('div', undefined, 'item-actions');
      acts.append(
        button('Editar', () => edit('entry', e.id)),
        button('Estornar', () => remove('entries', e.id))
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
  if (!await askConfirm('Excluir a compra inteira e todas as suas parcelas?')) return;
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
      cardCol.append(el('small', 'Compra de ' + personName(doc, g.person_id)));
      const period = g.first_month === g.last_month
        ? monthText(g.first_month)
        : `${monthText(g.first_month)} → ${monthText(g.last_month)}`;
      const parcelInfo = g.installments === 1
        ? 'À vista'
        : `${g.installments}x de ${money(g.installment_cents)}`;
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', g.group_id)),
        button('Excluir', () => deletePurchaseGroup(g.group_id))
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
      cardCol.append(el('small', 'Compra de ' + personName(doc, p.person_id)));
      const action = el('td');
      action.append(
        button('Editar', () => edit('purchase', p.group_id)),
        button('Excluir', () => deletePurchaseGroup(p.group_id))
      );
      tr.append(desc, cardCol, el('td', `${p.installment}/${p.installments}`), el('td', monthText(p.invoice_month)), el('td', money(p.amount_cents)), action);
      rows.append(tr);
    }
  }
}

function renderDebts() {
  const root = $('#debt-cards');
  root.replaceChildren();
  if (!doc.debts.length) {
    empty(root, 'Organize o que falta pagar', 'Adicione uma dívida e ela também aparecerá na projeção de gastos futuros.');
    return;
  }
  for (const d of doc.debts) {
    const remaining = debtRemaining(doc, d);
    const card = el('article', undefined, 'account-card');
    card.append(
      el('h3', d.name),
      el('p', remaining ? 'Saldo devedor restante' : 'Dívida quitada'),
      el('div', money(remaining), 'amount'),
      el('p', `${money(d.monthly_cents)} / mês · próximo vencimento ${dateText(d.due_date)}`)
    );
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = ((d.principal_cents - remaining) / d.principal_cents * 100) + '%';
    track.append(fill);
    card.append(track);
    const actions = el('div', undefined, 'actions');
    if (remaining) {
      actions.append(button('Registrar pagamento', () => settle({
        source: 'debt',
        source_id: d.id,
        description: d.name,
        type: 'expense',
        category: 'Pagamento de dívida',
        amount_cents: Math.min(remaining, d.monthly_cents),
        date: today()
      })));
    }
    actions.append(button('Editar', () => edit('debt', d.id)), button('Remover', () => remove('debts', d.id)));
    card.append(actions);
    root.append(card);
  }
}

function renderRules() {
  const root = $('#rules-list');
  root.replaceChildren();
  if (!doc.rules.length) {
    empty(root, 'Aluguel, internet, salário…', 'Cadastre os valores mensais uma vez e veja o impacto nos próximos meses.');
    return;
  }
  for (const r of doc.rules) {
    const row = el('div', undefined, 'item');
    const detail = el('div', undefined, 'detail');
    detail.append(el('b', r.name), el('small', `${r.category} · dia ${Number(r.start_date.slice(8))} · ${accountName(r.account_id)}`));
    row.append(
      el('div', r.type === 'income' ? '↙' : '↗', 'icon'),
      detail,
      el('strong', money(r.amount_cents)),
      button('Editar', () => edit('rule', r.id)),
      button('Excluir', () => remove('rules', r.id))
    );
    root.append(row);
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
    empty(root, 'Dê um limite aos seus gastos', 'Defina quanto quer gastar em cada categoria. Débito e parcelas do mês atualizam o orçamento; pagar a fatura não conta duas vezes.');
    return;
  }
  for (const row of rows) {
    const card = el('article', undefined, 'budget-card');
    const heading = el('div', undefined, 'panel-heading');
    heading.append(
      el('h3', row.category),
      el('span', row.remaining < 0 ? 'Acima do limite' : row.spent >= row.limit_cents * 0.8 ? 'Perto do limite' : 'Dentro do limite', 'pill' + (row.remaining < 0 ? ' negative' : ''))
    );
    const track = el('div', undefined, 'bar-track');
    const fill = el('div', undefined, 'bar-fill');
    fill.style.width = Math.min(100, row.spent / row.limit_cents * 100) + '%';
    if (row.remaining < 0) fill.style.background = 'var(--red)';
    track.append(fill);
    const actions = el('div', undefined, 'actions');
    actions.append(button('Editar', () => edit('budget', row.id)), button('Remover', () => remove('budgets', row.id)));
    card.append(
      heading,
      el('p', money(row.spent) + ' de ' + money(row.limit_cents)),
      track,
      el('p', row.remaining >= 0 ? 'Ainda disponível: ' + money(row.remaining) : 'Excedeu em ' + money(-row.remaining), row.remaining < 0 ? 'negative' : ''),
      actions
    );
    root.append(card);
  }
  markSensitive();
}

function copyPreviousBudgets() {
  const target = $('#budget-month').value || today().slice(0, 7);
  const source = shiftMonth(target, -1);
  const prev = (doc.budgets || []).filter(b => b.month === source);
  const existingCats = new Set((doc.budgets || []).filter(b => b.month === target).map(b => b.category));
  const toCopy = prev.filter(b => !existingCats.has(b.category));
  if (!toCopy.length) {
    notify(`Todas as categorias de ${monthText(source)} já estão cadastradas em ${monthText(target)}.`);
    return;
  }
  change(() => {
    for (const b of toCopy) {
      doc.budgets.push({ id: crypto.randomUUID(), month: target, category: b.category, limit_cents: b.limit_cents });
    }
  });
  notify(`${toCopy.length} orçamento(s) copiado(s) de ${monthText(source)}.`);
}

function renderReport() {
  const month = $('#report-month').value;
  const person = $('#report-person').value;
  const r = report(doc, month, person);
  const prevR = report(doc, shiftMonth(month, -1), person);
  const next = addMonths(month + '-01', 1);
  const end = new Date(new Date(next + 'T12:00:00').getTime() - 86400000).toISOString().slice(0, 10);

  $('#print-period').textContent = monthText(month) + ' · gerado em ' + dateText(today());
  let expenseCompare = '';
  if (prevR.expense > 0) {
    const diff = r.expense - prevR.expense;
    expenseCompare = diff === 0 ? 'igual ao mês anterior' : `${diff > 0 ? '+' : '−'}${money(Math.abs(diff))} vs mês anterior`;
  }

  $('#report-metrics').replaceChildren(
    metric('Receitas realizadas', r.income, monthText(month)),
    metric('Gastos do mês', r.expense, 'Saídas diretas + parcelas', false, expenseCompare),
    metric('Resultado do mês', r.result, 'Receitas menos despesas'),
    metric(person ? 'Saldo das contas desta pessoa' : 'Saldo ao fim do mês',
      person ? doc.accounts.filter(a => a.person_id === person).reduce((sum, a) => sum + balance(doc, a, end), 0) : total(doc, end),
      'Saldos das contas')
  );

  drawCategories($('#report-categories'), r);
  $('#report-people-panel').hidden = doc.people.length < 2;
  personSpending($('#report-people'), r.byPerson);

  $('#report-summary').replaceChildren();
  for (const [label, value] of [
    ['Entradas', money(r.income)],
    ['Saídas', money(r.expense)],
    ['Resultado', money(r.result)],
    ['Faturas pagas (já saíram do banco)', money(r.cardPayments)],
    ['Maior categoria', r.categories[0]?.[0] || '—'],
    ['Lançamentos realizados', String(r.entries.length)],
    ['Maior gasto', money(Math.max(0, ...r.entries.filter(e => e.type === 'expense').map(e => e.amount_cents)))]
  ]) {
    const line = el('div', undefined, 'report-line');
    line.append(el('span', label), el('b', value));
    $('#report-summary').append(line);
  }

  const query = ($('#report-search')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const filteredEntries = r.entries
    .filter(e => !query || e.description.toLocaleLowerCase('pt-BR').includes(query) || (e.category || '').toLocaleLowerCase('pt-BR').includes(query))
    .sort((a, b) => a.date.localeCompare(b.date));

  $('#report-rows').replaceChildren();
  for (const e of filteredEntries) {
    const tr = el('tr');
    for (const text of [
      dateText(e.date),
      e.description + ' · ' + personName(doc, e.person_id),
      e.category || '—',
      e.credit ? 'Compra no cartão' : e.type === 'card_payment' ? 'Pagamento de fatura' : e.type === 'income' ? 'Receita' : e.type === 'expense' ? 'Despesa' : 'Transferência',
      money(e.amount_cents)
    ]) tr.append(el('td', text));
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
    empty(container, 'Nenhum gasto neste período', 'Os gastos ficam atribuídos a quem você selecionar no lançamento.');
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
    bar.style.width = amount / max * 100 + '%';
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
    info.append(
      el('h3', person.name),
      el('p', `${doc.accounts.filter(a => a.person_id === person.id).length} conta(s) · ${doc.cards.filter(c => c.person_id === person.id).length} cartão(ões)`)
    );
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
      button('Remover', () => remove('people', person.id))
    );
    card.append(avatar, info, el('strong', money(amount), 'person-total'), el('small', 'Gastos em ' + monthText(month)), actions);
    root.append(card);
  }
  $('#household-mode').textContent = doc.people.length === 1
    ? 'Modo individual: só seu perfil. Não é preciso cadastrar mais ninguém.'
    : `Modo casa: ${doc.people.length} pessoas. Os gastos são atribuídos à pessoa escolhida.`;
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

for (const id of ['editor', 'settings']) {
  $('#' + id).addEventListener('cancel', event => {
    event.preventDefault();
    closeForm(event.currentTarget);
  });
}

$('#editor-form').onsubmit = e => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(e.currentTarget));
  try {
    const again = e.submitter?.dataset.another === 'true';
    const previousKind = editing.kind;
    change(() => {
      const { kind, id, original, defaults } = editing;
      const collection = { account: 'accounts', entry: 'entries', debt: 'debts', rule: 'rules', settle: 'entries', card: 'cards', person: 'people', budget: 'budgets' }[kind];
      let row = { ...original, id: id || crypto.randomUUID() };
      if (kind === 'budget') Object.assign(row, { month: p.month, category: p.category, limit_cents: cents(p.limit) });
      if (kind === 'person') Object.assign(row, { name: p.name.trim(), color: p.color });
      if (kind === 'account') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), kind: p.kind, balance_cents: cents(p.balance), balance_date: p.balance_date });
      if (kind === 'card') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, owner: personName(doc, p.person_id), last_four: p.last_four.trim(), opening_debt_cents: cents(p.opening_debt), opening_month: p.opening_month, closing_day: Number(p.closing_day), due_day: Number(p.due_day), payment_account_id: p.payment_account_id || null });
      if (kind === 'purchase') {
        const group = id || crypto.randomUUID();
        const parts = purchaseParts({
          group_id: group,
          description: p.description.trim(),
          person_id: p.person_id,
          card_id: p.card_id,
          category: p.category,
          date: p.date,
          amount_cents: cents(p.amount),
          installments: Number(p.installments),
          first_month: p.first_month
        });
        doc.purchases = doc.purchases.filter(x => x.group_id !== group).concat(parts);
        selectedCardId = p.card_id;
        return;
      }
      if (kind === 'debt') {
        const principal = cents(p.principal);
        const paid = doc.entries.filter(e => e.debt_id === id && e.status === 'paid').reduce((s, e) => s + e.amount_cents, 0);
        if (principal < paid) throw Error('O valor não pode ser menor que os pagamentos já registrados.');
        Object.assign(row, { name: p.name.trim(), principal_cents: principal, monthly_cents: cents(p.monthly), due_date: p.due_date });
      }
      if (kind === 'rule') Object.assign(row, { name: p.name.trim(), person_id: p.person_id, type: p.type, amount_cents: cents(p.amount), category: p.category, account_id: p.account_id, start_date: p.start_date, end_date: p.end_date || null });
      if (kind === 'entry' || kind === 'settle') {
        const type = defaults.source === 'invoice' || original?.type === 'card_payment' ? 'card_payment' : kind === 'settle' ? defaults.type : p.type;
        Object.assign(row, {
          description: p.description.trim(),
          person_id: p.person_id,
          amount_cents: cents(p.amount),
          type,
          category: type === 'transfer' ? '' : type === 'card_payment' ? 'Fatura de cartão' : p.category,
          account_id: p.account_id,
          destination_id: type === 'transfer' ? p.destination_id : null,
          date: p.date,
          status: kind === 'settle' || type === 'card_payment' ? 'paid' : p.status
        });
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
        if (row.debt_id && (row.type !== 'expense' || row.status !== 'paid')) throw Error('Pagamento de dívida deve ser uma despesa realizada.');
      }
      const index = doc[collection].findIndex(x => x.id === row.id);
      if (index >= 0) doc[collection][index] = row;
      else doc[collection].push(row);
    });
    $('#editor').close();
    notify('Registrado.');
    if (again && (previousKind === 'entry' || previousKind === 'purchase')) {
      edit(previousKind, null, previousKind === 'purchase' ? { card_id: p.card_id, category: p.category } : { type: p.type, status: p.status, category: p.category, account_id: p.account_id });
    }
  } catch (error) {
    $('#form-error').textContent = error.message;
  }
};

$('#editor-close').onclick = $('#editor-cancel').onclick = () => closeForm($('#editor'));
$$('[data-view]').forEach(b => b.onclick = () => view(b.dataset.view));
$$('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'entry-planned' ? edit('entry', null, { status: 'planned' }) : edit(b.dataset.new));

$('#save-btn').onclick = () => path ? saveDisk().catch(() => {}) : download();
$('#download-btn').onclick = download;
$('#settings-btn').onclick = () => {
  $('#save-path').value = path;
  $('#settings-error').textContent = '';
  rememberForm($('#settings'));
  $('#settings').showModal();
  loadStorageModal();
};
$('#settings-close').onclick = () => closeForm($('#settings'));
$('#enable-save').onclick = () => activateSavePath($('#save-path').value.trim());
$('#disable-save').onclick = () => {
  path = '';
  fileEtag = null;
  saveError = '';
  clearTimeout(saveTimer);
  cache();
  $('#settings').close();
  fileStatus();
  notify('Salvamento automático desativado.');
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
      if (!dirty()) notify('Tudo salvo no arquivo. Agora você pode fechar esta aba com segurança.');
    } catch {}
  } else {
    download();
    notify('Confira o download do JSON antes de fechar. Ao voltar, importe esse arquivo.');
  }
};

const importClick = () => $('#file-input').click();
$('#import-btn').onclick = $('#welcome-import').onclick = importClick;
$('#file-input').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 25000000) throw Error('Arquivo maior que 25 MB.');
    const loaded = validate(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
    if (active && dirty() && !await askConfirm('Substituir o documento atual pelo JSON importado? Salve o atual antes se quiser preservá-lo.')) return;
    start(loaded);
    savedRevision = revision;
    fileStatus();
    notify('JSON importado: ' + file.name + '. Use "Arquivo / Pasta" para ativar gravação automática.');
  } catch (error) {
    notify('Não foi possível importar: ' + error.message, true);
    if ($('#welcome').open) alert(error.message);
  } finally {
    e.target.value = '';
  }
};

async function newDocument() {
  if (active && !await askConfirm('Começar um arquivo vazio? Exporte o atual primeiro para preservá-lo.')) return;
  start(blank());
  view('accounts');
  notify('Comece adicionando o saldo das suas contas.');
}
$('#welcome-new').onclick = $('#new-btn').onclick = newDocument;

// Recovery & welcome quick files
let recovery = null, recoveredPath = '', recoveredEtag = null;
try {
  const state = JSON.parse(localStorage.getItem(STATE));
  if (state) {
    recovery = validate(state.document);
    recoveredPath = state.path || '';
    recoveredEtag = state.etag || null;
  } else {
    recovery = validate(JSON.parse(localStorage.getItem(KEY)));
  }
} catch {}

if (recovery) {
  $('#recover-btn').hidden = false;
  $('#recover-btn').onclick = () => {
    start(recovery, recoveredPath, recoveredEtag);
    notify('Recuperação carregada. Confira os dados e salve seu JSON.');
  };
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

// Month defaults & filter listeners
for (const id of ['overview-month', 'entries-month', 'report-month', 'card-month']) {
  $('#' + id).value = today().slice(0, 7);
}
for (const selector of ['#overview-month', '#report-month', '#horizon', '#card-month', '#forecast-date', '#report-person']) {
  $(selector).onchange = () => { render(); };
}
for (const selector of ['#entries-month', '#category-filter', '#entries-account-filter', '#entries-type-filter', '#status-filter', '#person-filter']) {
  $(selector).onchange = () => { entriesPage = 0; renderEntries(); };
}
let searchTimer;
$('#search').oninput = () => {
  clearTimeout(searchTimer);
  entriesPage = 0;
  searchTimer = setTimeout(renderEntries, 140);
};
if ($('#report-search')) {
  $('#report-search').oninput = () => renderReport();
}
for (const sel of ['#purchases-card-filter', '#purchases-month-filter', '#purchases-view-mode']) {
  $(sel).onchange = () => renderCardPurchasesTable();
}
$('#purchases-search').oninput = () => renderCardPurchasesTable();

// Entries quick period pills & clear filters
$$('[data-entries-period]').forEach(btn => {
  btn.onclick = () => {
    const mode = btn.dataset.entriesPeriod;
    $('#entries-month').value = mode === 'all' ? '' : mode === 'prev' ? shiftMonth(today().slice(0, 7), -1) : today().slice(0, 7);
    entriesPage = 0;
    renderEntries();
  };
});
$('#entries-clear-filters').onclick = () => {
  $('#entries-month').value = '';
  $('#category-filter').value = '';
  $('#entries-account-filter').value = '';
  $('#entries-type-filter').value = '';
  $('#status-filter').value = '';
  $('#person-filter').value = '';
  $('#search').value = '';
  entriesPage = 0;
  renderEntries();
};

// Month stepper arrows (◀ ▶)
$$('[data-month-step]').forEach(btn => {
  btn.onclick = () => applyMonthStep($('#' + btn.dataset.monthTarget), Number(btn.dataset.monthStep));
});
$('#card-current-month').onclick = () => {
  $('#card-month').value = today().slice(0, 7);
  renderCards();
};

// Budgets
$('#budget-month').onchange = renderBudgets;
$('#copy-budgets-btn').onclick = copyPreviousBudgets;

// Reports & CSV
$('#print-btn').onclick = () => { view('reports'); window.print(); };
$('#csv-btn').onclick = () => {
  const r = report(doc, $('#report-month').value, $('#report-person').value);
  const cell = s => '"' + (/^[\s]*[=+@-]/.test(String(s)) ? "'" : '') + String(s).replaceAll('"', '""') + '"';
  const rows = [['Data', 'Descrição', 'Pessoa', 'Categoria', 'Tipo', 'Valor em centavos'], ...r.entries.map(e => [e.date, e.description, personName(doc, e.person_id), e.category || '', e.type, e.amount_cents])];
  downloadFile('\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n'), 'relatorio-' + $('#report-month').value + '.csv', 'text/csv;charset=utf-8');
};

// Lifecycle
window.addEventListener('beforeunload', e => {
  if ((active && dirty()) || formChanged($('#editor')) || formChanged($('#settings'))) {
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

// Quick actions & presets
$$('[data-quick]').forEach(b => b.onclick = () => {
  const action = b.dataset.quick;
  if (action === 'purchase') edit('purchase');
  else if (action === 'future') { view('future'); edit('entry', null, { type: 'expense', status: 'planned', category: 'Viagem' }); }
  else edit('entry', null, { type: action, category: action === 'income' ? 'Salário' : 'Outros' });
});
$$('[data-preset]').forEach(b => b.onclick = () => {
  const name = b.dataset.preset;
  edit('account', null, { name, kind: name === 'Dinheiro vivo' ? 'cash' : name === 'Vale-refeição' ? 'benefit' : 'bank' });
});

// Preferences & Theme
$$('button[data-density]').forEach(b => b.onclick = () => { uiPrefs.density = b.dataset.density; savePreferences(); });
$('#show-chart').onchange = e => { uiPrefs.showChart = e.target.checked; savePreferences(); };
$('#reduce-motion').onchange = e => { uiPrefs.reduceMotion = e.target.checked; savePreferences(); };
$('#preferences-save-location').onclick = () => $('#settings-btn').click();
$('#preferences-export').onclick = () => $('#save-btn').click();
$('#preferences-import').onclick = () => $('#import-btn').click();
$('#shortcuts-btn').onclick = () => $('#shortcuts').showModal();
$('#shortcuts-close').onclick = () => $('#shortcuts').close();
$('#privacy-toggle').onclick = () => {
  const hidden = document.documentElement.classList.toggle('privacy');
  $('#privacy-toggle').textContent = hidden ? 'Mostrar valores' : 'Ocultar valores';
  $('#privacy-toggle').setAttribute('aria-pressed', String(hidden));
};
$('#conflict-copy').onclick = download;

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

$('#forecast-date').value = today().slice(0, 4) + '-12-30';
if ($('#forecast-date').value < today()) $('#forecast-date').value = addMonths(today(), 3);
$('#forecast-date').min = today();
render();
$('#welcome').showModal();

})();
