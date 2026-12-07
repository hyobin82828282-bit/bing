// 빙그레 작업료 집계 — 원본 매크로(데이터정리 + 빙그레저온_마감채우기) 기준
// 저온 송장 · 직영몰(도착보장)/일반만 (건기식 제외) · 그 달 송장만 · 출고등록일 00시대는 무조건 전날 · 송장부착 제외
export const KINDS = ['단포', '동종 합포', '이종 합포'];
const ALLK = ['단포', '동종 합포', '이종 합포', '송장부착'];
const NEED = ['송장번호', '상품코드', '상품명', '주문수량', '등록일시', '판매 채널명', '배송사 명'];

// 날짜 → Date (00시는 전날) — 매크로와 같은 기준
function toDay(v, noShift) {
  let y, mo, d, h;
  if (v instanceof Date && !isNaN(v)) { y = v.getFullYear(); mo = v.getMonth(); d = v.getDate(); h = v.getHours(); }
  else if (typeof v === 'number' && isFinite(v)) {
    const s = Math.floor(v), t = new Date((s - 25569) * 86400000);
    y = t.getUTCFullYear(); mo = t.getUTCMonth(); d = t.getUTCDate(); h = Math.floor((v - s) * 24 + 1e-7);
  } else {
    const t = String(v || '').trim(), m = t.match(/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/);
    if (!m) return null;
    y = +m[1]; mo = +m[2] - 1; d = +m[3];
    const tm = t.slice(m.index + m[0].length).match(/(\d{1,2}):(\d{2})/);
    h = tm ? +tm[1] : 0;
    if (tm && /오후|PM/i.test(t) && h < 12) h += 12;
    if (tm && /오전|AM/i.test(t) && h === 12) h = 0;
  }
  return new Date(Date.UTC(y, mo, d - (h === 0 && !noShift ? 1 : 0)));
}
export const dayKey = d => d ? d.toISOString().slice(0, 10) : '';
const str = v => (v == null ? '' : String(v)).trim();
const raw = v => (v == null ? '' : String(v));
const ns = v => str(v).replace(/\s+/g, '');
const numOf = v => { const t = str(v).replace(/,/g, ''); return t !== '' && isFinite(+t) ? +t : 0; };
const zoneOf = s => /냉동|냉장/.test(s) ? '저온' : s.includes('상온') ? '상온' : '미분류';
const centerZone = s => { const t = s.replace(/ /g, ''); return t.includes('오산3') ? '상온' : t.includes('오산') ? '저온' : '미분류'; };
const mergeZone = (cur, nw) => (nw === '미분류' || !nw) ? cur : (!cur || cur === '미분류' || nw === '저온') ? nw : cur;
function normBox(v) {
  const s = str(v); if (!s) return '';
  const t = s.replace(/[ _]/g, '');
  const fam = ['아이스박스', '종이박스', '빙그레'].find(f => t.startsWith(f));
  if (!fam) return s;
  let rest = t.slice(fam.length);
  if (rest.endsWith('호')) rest = rest.slice(0, -1);
  return /^\d+$/.test(rest) ? (fam === '종이박스' ? '빙그레' : fam) + ' ' + parseInt(rest, 10) + '호' : s;
}
// 박스가 전부 "송장부착"인지 (송장부착+송장부착 포함)
const allAttach = b => !!b && b.split('+').every(x => x === '송장부착');
// 매크로 GroupOf : 배송사 명에 "도착보장" → 건기식 채널이면 건기식(도착보장), 그 외 직영몰(도착보장) / 없으면 건기식·카카오 → 건기식(일반), 그 외 일반
const groupOf = (ch, dlv) => { const t = ns(ch); return dlv ? (t.includes('건기식') ? '건기식(도착보장)' : '직영몰(도착보장)') : (t.includes('건기식') || t.includes('카카오')) ? '건기식(일반)' : '일반'; };
// 매크로 ChannelGroup (채널이 섞인 송장의 대표 채널 고를 때만)
const chGroup = ch => { const t = ns(ch); return t.includes('도착보장') ? (t.includes('건기식') ? '건기식(도착보장)' : '직영몰(도착보장)') : (t.includes('건기식') || t.includes('카카오')) ? '건기식(일반)' : '일반'; };
const isHealthArrive = ch => { const t = ns(ch); return t.includes('도착보장') && t.includes('건기식'); };
// 구성규칙 상품군 (상품명 기준)
function famOf(nm) {
  const t = raw(nm).replace(/ /g, '');
  if (t.includes('키링')) return 'KEY';
  if (t.includes('우유미니')) return 'MILK';
  if (t.includes('워터')) return 'WATER';
  if (t.includes('더단백') && t.includes('250')) return 'D250';
  if (t.includes('더단백') && t.includes('330')) return 'D330';
  if (t.includes('더단백') && t.includes('350')) return 'D350';
  return '';
}
// 구성규칙 박스 (매크로 RuleBox) — 해당 없으면 ''
function ruleBox(parts, fam) {
  if (!parts.length) return '';
  let q250 = 0, q330 = 0, q350 = 0, qW = 0, qM = 0, nKey = 0;
  const s250 = new Map(), sW = new Set();
  for (const p of parts) {
    const f = fam.get(p.code) || '', q = p.q;
    if (f === 'D250') { q250 += q; s250.set(p.code, (s250.get(p.code) || 0) + q); }
    else if (f === 'D330') q330 += q;
    else if (f === 'D350') q350 += q;
    else if (f === 'WATER') { qW += q; sW.add(p.code); }
    else if (f === 'MILK') qM += q;
    else if (f === 'KEY') nKey++;
    else return '';
  }
  if (qM > 0) return q250 + q330 + q350 + qW > 0 ? '' : qM === 24 ? '빙그레 2호' : '';
  if (nKey > 0) return '';
  if (qW > 0) {
    if (q250 + q330 + q350 > 0) return '';
    if (qW === 24 && sW.size === 1) return '송장부착';
    if (qW === 24 || qW === 18) return '빙그레 4호+빙그레 4호';
    if (qW >= 6 && qW <= 12) return '빙그레 4호';
    return '';
  }
  if (q350 > 0) return q250 + q330 > 0 ? '' : q350 === 10 ? '빙그레 4호' : '';
  let b250 = '', b330 = '';
  if (q250 > 0) {
    const all6 = s250.size === 4 && [...s250.values()].every(v => v === 6);
    if (s250.size === 1 && q250 === 18) b250 = '송장부착';
    else if (s250.size === 1 && q250 === 36) b250 = '빙그레 4호';
    else if (q250 === 24 && all6) b250 = '빙그레 3호+빙그레 2호';
    else if (q250 >= 1 && q250 <= 2) b250 = '빙그레 1호';
    else if (q250 >= 3 && q250 <= 6) b250 = '빙그레 2호';
    else if (q250 >= 7 && q250 <= 21) b250 = '빙그레 3호';
    else if (q250 >= 30 && q250 <= 42) b250 = '빙그레 3호+빙그레 3호';
    else return '';
  }
  if (q330 > 0) {
    if (q330 === 12) b330 = '송장부착';
    else if (q330 === 18) b330 = '빙그레 4호';
    else return '';
  }
  return b250 && b330 ? b250 + '+' + b330 : b250 + b330;
}

export function compute(rows) {
  const hi = Math.max(0, rows.slice(0, 10).findIndex(r => (r || []).some(c => ns(c) === '송장번호')));
  const head = (rows[hi] || []).map(ns), col = {};
  const want = [...NEED, '출고등록일', '박스별 수량', '물류센터', '출고할당명', '스캔박스'];
  want.forEach(h => { const i = head.indexOf(ns(h)); if (i >= 0) col[h] = i; });
  const missing = NEED.filter(h => !(h in col));
  if (missing.length) throw new Error('필요한 열이 없습니다: ' + missing.join(', ') + ' · 출고내역서(통합관리 엑셀)인지 확인하세요');
  const g = (r, h) => (h in col ? r[col[h]] : '');
  const dtCol = '출고등록일' in col ? '출고등록일' : '등록일시';   // 날짜 기준 : 출고등록일 (없으면 등록일시)
  const qtyCol = '박스별 수량' in col ? '박스별 수량' : '주문수량'; // 수량 : 박스별 수량 (없으면 주문수량)
  const map = new Map(), all = [], fam = new Map();
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const inv = str(g(r, '송장번호'));
    if (!inv) continue; // 송장번호 없는 행 제외
    const dv = g(r, dtCol), day = toDay(dv), dk = dayKey(day), ch = str(g(r, '판매 채널명')), pname = raw(g(r, '상품명'));
    const key = dk + '\x1e' + inv; // 같은 날짜 + 같은 송장번호 = 1건
    let o = map.get(key);
    if (!o) { o = { inv, day, dlv: false, ch, kinds: new Set(), qty: 0, zc: '', za: '', zp: '', boxOut: false, scan: '', parts: [] }; map.set(key, o); all.push(o); }
    else if (isHealthArrive(ch)) o.ch = ch; // 채널이 섞이면 건기식 도착보장 우선
    if (ns(g(r, '배송사 명')).includes('도착보장')) o.dlv = true;
    const code = str(g(r, '상품코드')), pcode = code || pname.trim();
    if (pcode) o.kinds.add(pcode);
    const q = numOf(g(r, qtyCol)); o.qty += q;
    const alloc = raw(g(r, '출고할당명'));
    if ('물류센터' in col) o.zc = mergeZone(o.zc, centerZone(raw(g(r, '물류센터'))));
    o.za = mergeZone(o.za, zoneOf(alloc)); o.zp = mergeZone(o.zp, zoneOf(pname));
    if (pname.replace(/ /g, '').includes('박스출고')) o.boxOut = true;
    const sb = normBox(g(r, '스캔박스')); if (!o.scan && sb) o.scan = sb;
    o.parts.push({ code, q });
    if (!fam.has(code)) fam.set(code, famOf(pname));
  }
  if (!all.length) throw new Error('송장 데이터가 없습니다. 출고내역서 파일인지 확인해 주세요.');
  const okZ = z => z === '저온' || z === '상온';
  const mc = {}; all.forEach(o => { const k = dayKey(o.day).slice(0, 7); if (k) mc[k] = (mc[k] || 0) + 1; });
  const ym = Object.keys(mc).sort((a, b) => mc[b] - mc[a])[0] || '';
  let attach = 0;
  const out = [];
  for (const o of all) {
    const zone = okZ(o.zc) ? o.zc : okZ(o.za) ? o.za : okZ(o.zp) ? o.zp : o.scan.startsWith('아이스박스') ? '저온' : (o.scan.startsWith('빙그레') || o.scan.startsWith('종이박스')) ? '상온' : '미분류';
    let tag = zone === '상온' && o.boxOut;
    if (!tag && o.scan) tag = allAttach(o.scan);
    else if (!tag && zone === '상온') tag = allAttach(ruleBox(o.parts, fam));
    o.nsku = o.kinds.size;
    const grp = groupOf(o.ch, o.dlv), dk = dayKey(o.day);
    if (zone !== '저온' || (grp !== '일반' && grp !== '직영몰(도착보장)') || dk.slice(0, 7) !== ym) continue; // 출고등록일 00시대는 무조건 전날
    out.push(o);
    o.gub = grp === '일반' ? '일반' : '도착보장';
    o.carrier = o.ch;
    o.kind = tag ? '송장부착' : o.nsku > 1 ? '이종 합포' : o.qty > 1 ? '동종 합포' : '단포';
    o.type = '원송장'; o.orig = null;
    if (tag) attach++;
    delete o.kinds; delete o.parts; delete o.zc; delete o.za; delete o.zp; delete o.boxOut; delete o.scan; delete o.ch; delete o.dlv;
  }
  if (!out.length) throw new Error('집계할 저온 송장이 없습니다. 출고내역서 파일인지 확인해 주세요.');
  all.length = 0; out.forEach(o => all.push(o));
  const gubOrd = { '도착보장': 0, '일반': 1 };
  all.sort((a, b) => (dayKey(a.day) < dayKey(b.day) ? -1 : dayKey(a.day) > dayKey(b.day) ? 1 : 0)
    || gubOrd[a.gub] - gubOrd[b.gub] || (a.inv < b.inv ? -1 : a.inv > b.inv ? 1 : 0));
  return { invoices: all, rowCount: rows.length - hi - 1, addCount: attach, notFound: 0, v: 3 };
}

export function monthOf(res) {
  const cnt = {};
  res.invoices.forEach(o => { if (o.day) { const k = dayKey(o.day).slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; } });
  return Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0] || '';
}

export function pack(res) {
  const cs = [], ci = new Map();
  const lines = res.invoices.map(o => {
    let c = ci.get(o.carrier); if (c == null) { c = cs.length; cs.push(o.carrier); ci.set(o.carrier, c); }
    return [o.inv, dayKey(o.day), c, o.nsku, o.qty, ALLK.indexOf(o.kind), 0, '', o.gub === '도착보장' ? 1 : 0].join('\t');
  });
  return { v: 3, rowCount: res.rowCount, addCount: res.addCount, notFound: 0, carriers: cs, packed: lines.join('\n') };
}
export function unpack(rec) {
  const cs = rec.carriers || [];
  const invoices = String(rec.packed || '').split('\n').filter(Boolean).map(l => {
    const a = l.split('\t'), carrier = cs[+a[2]] || '';
    return { inv: a[0], day: a[1] ? new Date(a[1] + 'T00:00:00Z') : null, carrier, gub: a[8] === '1' ? '도착보장' : '일반',
      nsku: +a[3], qty: +a[4], kind: ALLK[+a[5]] || '단포', type: a[6] === '1' ? '추가송장' : '원송장', orig: a[7] || null };
  });
  return { invoices, rowCount: rec.rowCount || 0, addCount: rec.addCount || 0, notFound: rec.v === 3 ? 0 : rec.notFound || 0, v: rec.v || 1 };
}

export function summarize(res, price) {
  const out = {};
  for (const gub of ['일반', '도착보장']) {
    const list = res.invoices.filter(o => o.gub === gub);
    const s = { gub, add: 0, days: new Map() };
    KINDS.forEach(k => s[k] = 0);
    for (const o of list) {
      const k = dayKey(o.day);
      if (!s.days.has(k)) s.days.set(k, { day: o.day, '단포': 0, '동종 합포': 0, '이종 합포': 0, add: 0 });
      const d = s.days.get(k), tag = o.kind === '송장부착' || o.type === '추가송장';
      if (o.kind === '송장부착') { s.add++; d.add++; } else { s[o.kind]++; d[o.kind]++; if (o.type === '추가송장') { s.add++; d.add++; } }
    }
    s.total = KINDS.reduce((a, k) => a + s[k], 0);
    s.amount = KINDS.reduce((a, k) => a + s[k] * price[k], 0);
    s.days = [...s.days.values()].sort((a, b) => (a.day || 0) - (b.day || 0));
    s.vat = s.days.reduce((a, d) => a + Math.round(KINDS.reduce((x, k) => x + d[k] * price[k], 0) * 1.1), 0);
    out[gub] = s;
  }
  return out;
}

export async function buildWorkbook(ExcelJS, res, price) {
  const wb = new ExcelJS.Workbook();
  addSheets(wb, res, price);
  return await wb.xlsx.writeBuffer();
}

export function addSheets(wb, res, price) {
  const sum = summarize(res, price);
  const FN = '맑은 고딕', thin = { style: 'thin' }, B = { top: thin, left: thin, bottom: thin, right: thin };
  const GRAY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
  const YEL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  const NUM = '#,##0';
  const cell = (ws, r, c, v, o = {}) => {
    const x = ws.getCell(r, c); x.value = v;
    x.font = { name: FN, size: 10, bold: !!o.bold }; x.border = B;
    x.alignment = { horizontal: 'center', vertical: 'middle' };
    if (o.fmt) x.numFmt = o.fmt; if (o.fill) x.fill = o.fill;
    return x;
  };
  const L = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const F = (formula, result) => ({ formula, result });
  const S = wb.addWorksheet('요약', { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FFF79646' } } });
  const D1 = wb.addWorksheet('일반 (CJ대한통운)', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2, showGridLines: false }] });
  const D2 = wb.addWorksheet('도착보장', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2, showGridLines: false }] });
  const D = wb.addWorksheet('송장별 분류', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  const hd = ['송장번호', '출고일', '판매채널명', '구분', '상품 종수', '수량 합계', '분류'];
  hd.forEach((h, j) => cell(D, 1, j + 1, h, { bold: true, fill: GRAY }));
  res.invoices.forEach((o, i) => {
    [o.inv, o.day, o.carrier, o.gub, o.nsku, o.qty, o.kind]
      .forEach((v, j) => cell(D, i + 2, j + 1, v, j === 1 ? { fmt: 'yyyy-mm-dd' } : {}));
  });
  [16, 12, 30, 10, 9, 9, 11].forEach((w, j) => D.getColumn(j + 1).width = w);
  const n = res.invoices.length + 1;
  D.autoFilter = `A1:G${n}`;
  const rng = c => `'송장별 분류'!$${c}$2:$${c}$${n}`;
  S.getCell('A1').value = '일반 작업료 집계 (빙그레)';
  S.getCell('A1').font = { name: FN, size: 14, bold: true };
  cell(S, 3, 1, '구분', { bold: true, fill: GRAY }); cell(S, 3, 2, '단가 (vat 별도)', { bold: true, fill: GRAY });
  KINDS.forEach((k, i) => { cell(S, 4 + i, 1, k); cell(S, 4 + i, 2, price[k], { fmt: NUM, fill: YEL }); });
  ['* 단가는 견적서(2026-10-22) 기준. 노란 칸을 바꾸면 전체가 다시 계산됩니다.',
    '* 원본 매크로 기준: 저온 송장만, 직영몰(도착보장)·일반 채널만(건기식 제외). 같은 출고일 + 같은 송장번호 = 1건. 출고일=출고등록일, 00:00~00:59는 무조건 전날 (다음 달 1일 00시대 → 말일).',
    '* 상품 종류(상품코드) 1개·수량 1개 이하=단포 / 1종·2개 이상=동종 합포 / 2종 이상=이종 합포. 수량=박스별 수량(없으면 주문수량).',
    '* 박스가 전부 송장부착인 송장은 작업료에서 제외. 배송사 명에 도착보장이 있으면 도착보장(건기식 채널 제외), 없으면 일반(건기식·카카오 채널 제외).']
    .forEach((t, i) => { const c = S.getCell(8 + i, 1); c.value = t; c.font = { name: FN, size: 9 }; });
  const P = { '단포': '요약!$B$4', '동종 합포': '요약!$B$5', '이종 합포': '요약!$B$6' };
  const daily = (ws, gub) => {
    const s = sum[gub];
    const cols = ['일자', '단포', '동종 합포', '이종 합포', '합계 건수', '송장부착 (제외)', '단포 금액', '동종 합포 금액', '이종 합포 금액', '합계 (vat 별도)', '합계 (vat 포함)'];
    for (let c = 1; c <= 11; c++) cell(ws, 1, c, null, { fill: GRAY });
    ws.mergeCells('B1:F1'); ws.mergeCells('G1:K1');
    ws.getCell('B1').value = '건수'; ws.getCell('G1').value = '금액 (원)';
    ws.getCell('B1').font = ws.getCell('G1').font = { name: FN, size: 10, bold: true };
    cols.forEach((h, j) => cell(ws, 2, j + 1, h, { bold: true, fill: GRAY }));
    let r = 3;
    for (const d of s.days) {
      cell(ws, r, 1, d.day, { fmt: 'yyyy-mm-dd' });
      let amt = 0, cnt = 0;
      KINDS.forEach((k, j) => {
        cell(ws, r, j + 2, F(`COUNTIFS(${rng('B')},$A${r},${rng('D')},"${gub}",${rng('G')},"${k}")`, d[k]), { fmt: NUM });
        cell(ws, r, j + 7, F(`${L(j + 2)}${r}*${P[k]}`, d[k] * price[k]), { fmt: NUM });
        amt += d[k] * price[k]; cnt += d[k];
      });
      cell(ws, r, 5, F(`SUM(B${r}:D${r})`, cnt), { fmt: NUM });
      cell(ws, r, 6, F(`COUNTIFS(${rng('B')},$A${r},${rng('D')},"${gub}",${rng('G')},"송장부착")`, d.add), { fmt: NUM });
      cell(ws, r, 10, F(`SUM(G${r}:I${r})`, amt), { fmt: NUM });
      cell(ws, r, 11, F(`ROUND(J${r}*1.1,0)`, Math.round(amt * 1.1)), { fmt: NUM });
      r++;
    }
    const tot = [null, s['단포'], s['동종 합포'], s['이종 합포'], s.total, s.add,
      s['단포'] * price['단포'], s['동종 합포'] * price['동종 합포'], s['이종 합포'] * price['이종 합포'], s.amount, s.vat];
    cell(ws, r, 1, '합계', { bold: true, fill: GRAY });
    for (let c = 2; c <= 11; c++) cell(ws, r, c, F(`SUM(${L(c)}3:${L(c)}${r - 1})`, tot[c - 1]), { bold: true, fmt: NUM, fill: GRAY });
    [12, 8, 10, 10, 10, 12, 11, 14, 14, 15, 15].forEach((w, j) => ws.getColumn(j + 1).width = w);
    return { r };
  };
  const t1 = daily(D1, '일반'), t2 = daily(D2, '도착보장');
  ['구분', '단포', '동종 합포', '이종 합포', '합계 건수', '송장부착 (제외)', '합계 (vat 별도)', '합계 (vat 포함)']
    .forEach((h, j) => cell(S, 12, j + 1, h, { bold: true, fill: GRAY }));
  [['일반', D1, t1], ['도착보장', D2, t2]].forEach(([gub, ws, t], i) => {
    const r = 13 + i, s = sum[gub], q = `'${ws.name}'!`;
    cell(S, r, 1, gub);
    const vals = [s['단포'], s['동종 합포'], s['이종 합포'], s.total, s.add, s.amount, s.vat];
    ['B', 'C', 'D', 'E', 'F', 'J', 'K'].forEach((c, j) => cell(S, r, j + 2, F(`${q}${c}${t.r}`, vals[j]), { fmt: NUM }));
  });
  cell(S, 15, 1, '총계', { bold: true, fill: GRAY });
  for (let c = 2; c <= 8; c++) {
    const v = (S.getCell(13, c).value.result || 0) + (S.getCell(14, c).value.result || 0);
    cell(S, 15, c, F(`SUM(${L(c)}13:${L(c)}14)`, v), { bold: true, fmt: NUM, fill: GRAY });
  }
  [12, 14, 10, 10, 10, 13, 15, 15].forEach((w, j) => S.getColumn(j + 1).width = w);
  return wb;
}
