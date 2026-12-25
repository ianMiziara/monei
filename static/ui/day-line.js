// Linha do mês: o dinheiro livre no fim de cada dia, em degraus, com o ponto mais baixo marcado.
const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

const dayIndex = (from, to) => Math.round((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / 86400000);
const measure = document.createElement('canvas').getContext('2d');
function textWidth(text, bold) {
  measure.font = `${bold ? 650 : 400} 13px "Schibsted Grotesk", system-ui, sans-serif`;
  return measure.measureText(text).width;
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function eventLabel(e) {
  return e.source === 'invoice' ? `Fatura ${doc.cards.find(c => c.id === e.card_id)?.name || ''}` : e.description;
}

let dayLine = null;

function drawDayLine() {
  const root = $('#day-line');
  if (!dayLine) return;
  if (isPrivate()) return hiddenChart(root);
  const width = Math.floor(root.clientWidth);
  if (!width) return;
  const { outlook, start, end } = dayLine;
  const narrow = width < 560;
  const height = narrow ? 170 : 250, top = 18, floor = height - 28;
  const total = dayIndex(start, end);
  const steps = outlook.days.map(d => ({ ...d, i: dayIndex(start, d.date) }));
  const values = steps.map(d => d.balance);
  const hi = Math.max(0, ...values), lo = Math.min(0, ...values);
  const unit = niceStep((hi - lo) || 10000);
  const max = hi + (hi - lo || 10000) * 0.12, min = lo < 0 ? lo - (hi - lo) * 0.12 : 0;
  const x = i => Math.round(i / total * width);
  const y = v => Math.round(top + (max - v) / (max - min) * (floor - top));
  const short = outlook.low.balance < 0 ? ' short' : '';

  const chart = svg('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', tabindex: 0 });
  chart.setAttribute('aria-label', 'Dinheiro livre dia a dia: ' + steps.map(d => `${dateText(d.date)}, ${money(d.balance)}`).join('; ') + '. Use as setas para percorrer os dias.');

  // Tudo que já ocupa espaço no desenho; um texto só entra se não encostar em nada.
  const taken = [];
  const place = (text, cls, spots, bold) => {
    const w = textWidth(text, bold) + 4;
    for (const [px, py] of spots(w)) {
      const box = { x: px, y: py - 13, w, h: 17 };
      if (box.x < 0 || box.x + w > width || box.y < 0 || taken.some(t => overlaps(box, t))) continue;
      taken.push(box);
      chart.append(svg('text', { x: px, y: py, class: cls }, text));
      return true;
    }
    return false;
  };

  const areas = svg('g'), lines = svg('g');
  let path = '';
  steps.forEach((d, n) => {
    const from = x(d.i), to = n + 1 < steps.length ? x(steps[n + 1].i) : width, at = y(d.balance);
    areas.append(svg('rect', { x: from, y: Math.min(at, y(0)), width: Math.max(0, to - from), height: Math.abs(at - y(0)), class: 'area' + (d.balance < 0 ? ' neg' : '') }));
    path += `${n ? 'V' + at : `M${from} ${at}`}H${to}`;
    taken.push({ x: from, y: at - 4, w: to - from, h: 8 });
    if (n) {
      const before = y(steps[n - 1].balance);
      taken.push({ x: from - 3, y: Math.min(before, at), w: 6, h: Math.abs(before - at) });
    }
    taken.push({ x: from - 7, y: at - 7, w: 14, h: 14 });
  });
  chart.append(areas, lines);
  for (let v = Math.ceil(min / unit) * unit; v <= max; v += unit) {
    lines.append(svg('line', { x1: 0, x2: width, y1: y(v) + .5, y2: y(v) + .5, class: v === 0 ? 'zero' : 'grid' }));
  }
  chart.append(svg('path', { d: path, class: 'path' }));

  // Primeiro o ponto mais baixo, depois os dias que mais mexem no saldo.
  const around = (px, py) => w => [[px + 8, py + 22], [px - w / 2, py + 24], [px + 10, py - 10], [px - w - 6, py + 22], [px - w - 8, py - 10]];
  const lowAt = steps.find(d => d.date === outlook.low.date);
  place('Menor ponto: ' + money(lowAt.balance), 'mark low' + short, around(x(lowAt.i), y(lowAt.balance)), true);
  const byDay = Map.groupBy ? Map.groupBy(outlook.events, e => e.date) : outlook.events.reduce((m, e) => m.set(e.date, [...(m.get(e.date) || []), e]), new Map());
  const moves = steps.map((d, n) => ({ ...d, delta: n ? d.balance - steps[n - 1].balance : 0 })).filter(d => d.i && d.delta).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  if (!narrow) {
    for (const d of moves) {
      if (d.date === lowAt.date) continue;
      const names = (byDay.get(d.date) || []).filter(e => e.type !== 'transfer').sort((a, b) => b.amount_cents - a.amount_cents).map(eventLabel);
      if (!names.length) continue;
      const label = names[0].length > 24 ? names[0].slice(0, 23) + '…' : names[0];
      place(label + (names.length > 1 ? ` e mais ${names.length - 1}` : ''), 'mark', around(x(d.i), y(d.balance)), true);
    }
  }
  for (let v = Math.ceil(min / unit) * unit; v <= max; v += unit) {
    if (v) place(compactMoney(v), 'tick', w => [[width - w, y(v) - 5]]);
  }

  // Datas do eixo: hoje e o último dia sempre; as outras só onde couberem.
  const axis = height - 8;
  const date = (i, text, cls = '') => place(text, cls, w => [[Math.max(0, Math.min(width - w, x(i) - w / 2)), axis]], cls === 'mark');
  date(0, 'Hoje', 'mark');
  date(total, dayMonth(end));
  if (lowAt.i) date(lowAt.i, dayMonth(lowAt.date), 'mark low' + short);
  for (const d of moves) if (d.date !== lowAt.date && d.i !== total) {
    const before = taken.length;
    if (date(d.i, dayMonth(d.date))) Object.assign(taken[before], { x: taken[before].x - 6, w: taken[before].w + 12 });
  }

  for (const d of steps) {
    const isLow = d.date === lowAt.date;
    chart.append(svg('circle', { cx: Math.max(6, x(d.i)), cy: y(d.balance), r: isLow ? 6.5 : 5, class: 'dot' + (isLow ? ' low' + short : d.i ? '' : ' now') }));
  }

  // Passar o dedo, o mouse ou as setas mostra o saldo e o que acontece naquele dia.
  const cursor = svg('line', { y1: top, y2: floor, class: 'cursor', visibility: 'hidden' });
  const tip = el('div', undefined, 'day-tip');
  tip.hidden = true;
  chart.append(cursor);
  let current = 0;
  const show = i => {
    current = Math.max(0, Math.min(total, i));
    const day = addDays(start, current);
    const at = steps.filter(d => d.i <= current).at(-1);
    const events = byDay.get(day) || [];
    tip.replaceChildren(el('span', dayMonthLong(day)), el('b', money(at.balance)));
    for (const e of events.slice(0, 4)) {
      const line = el('span');
      line.append(el('i', eventLabel(e)), el('i', eventAmount(e)));
      tip.append(line);
    }
    if (events.length > 4) tip.append(el('span', `e mais ${events.length - 4}`));
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(width - 230, x(current) + (x(current) > width / 2 ? -242 : 12))) + 'px';
    cursor.setAttribute('x1', x(current));
    cursor.setAttribute('x2', x(current));
    cursor.setAttribute('visibility', 'visible');
  };
  const hide = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
  chart.onpointermove = chart.onpointerdown = e => show(Math.round((e.clientX - chart.getBoundingClientRect().left) / width * total));
  chart.onpointerleave = chart.onblur = hide;
  chart.onkeydown = e => {
    if (e.key === 'Escape') return hide();
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    show(current + (e.key === 'ArrowRight' ? 1 : -1));
  };
  root.replaceChildren(chart, tip);
}

function renderDayLine(outlook, start, end) {
  dayLine = { outlook, start, end };
  drawDayLine();
}

let drawnWidth = 0;
new ResizeObserver(([entry]) => {
  const width = Math.floor(entry.contentRect.width);
  if (width === drawnWidth) return;
  drawnWidth = width;
  drawDayLine();
}).observe($('#day-line'));
document.fonts?.ready.then(drawDayLine);
