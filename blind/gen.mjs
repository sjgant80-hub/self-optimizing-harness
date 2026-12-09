// Seeded generator of synthetic bank-reconciliation cases.
// Plain Node ESM, no imports, no network, no Math.random, no Date.now.
// Every value is drawn from one mulberry32 stream keyed only by the seed.

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const CUSTOMERS = ['ACME LTD', 'BRIGHTON FOODS', 'NORTHSTAR CONSULTING', 'HALLAM BUILDERS', 'PENNINE DIGITAL', 'ORCHARD RETAIL'];
const VENDORS = ['SOUTHERN WATER', 'BRITISH GAS', 'OFFICE SUPPLIES CO', 'METRO RENT', 'CLOUD HOSTING LTD', 'PAYROLL BUREAU'];
const STYLE_WEIGHTS = [['plain', 0.55], ['paren', 0.15], ['trail', 0.10], ['crdr', 0.10], ['eu', 0.10]];
const KINDS = [
  'transposed', 'missing-posting', 'duplicate-posting', 'wrong-sign',
  'off-by-pence', 'stale-outstanding', 'unknown-bank-line', 'statement-misfoot',
];
const CREDIT_HEAD = { FPI: 'FPI CREDIT', BGC: 'BGC CREDIT', TFR: 'TFR IN', CHQ: 'CHQ PAID IN' };

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function daysIn(y, m) {
  if (m === 2) return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28;
  return MONTH_DAYS[m - 1];
}

function isoDate(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Raw bank amount string in the statement's style; v is integer pence, signed.
function fmtRaw(v, style) {
  const neg = v < 0;
  const a = Math.abs(v);
  const pounds = Math.floor(a / 100);
  const pence = String(a % 100).padStart(2, '0');
  const sep = style === 'eu' ? '.' : ',';
  const dec = style === 'eu' ? ',' : '.';
  const num = String(pounds).replace(/\B(?=(\d{3})+(?!\d))/g, sep) + dec + pence;
  switch (style) {
    case 'paren': return neg ? `(${num})` : num;
    case 'trail': return neg ? `${num}-` : num;
    case 'crdr': return neg ? `${num} DR` : `${num} CR`;
    default: return neg ? `-${num}` : num; // plain and eu
  }
}

// Swap two adjacent unequal digits of a positive pence value; null if none works.
function swapDigits(v) {
  const s = String(v);
  for (let p = 0; p < s.length - 1; p++) {
    if (s[p] === s[p + 1]) continue;
    const n = Number(s.slice(0, p) + s[p + 1] + s[p] + s.slice(p + 2));
    if (n >= 100 && n <= 2500000 && n !== v) return n;
  }
  return null;
}

const seqOf = (id) => Number(id.slice(1));
const numSort = (ids) => ids.slice().sort((x, y) => seqOf(x) - seqOf(y));

function buildCase(rnd, seed, index) {
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const chance = (p) => rnd() < p;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let k = a.length - 1; k > 0; k--) {
      const j = int(0, k);
      const tmp = a[k]; a[k] = a[j]; a[j] = tmp;
    }
    return a;
  };
  const rndAmt = () => (chance(0.85) ? int(100, 299999) : int(300000, 2400000));
  const signedAmt = (pPositive) => (chance(pPositive) ? 1 : -1) * rndAmt();

  const year = int(2024, 2026);
  const month = int(1, 12);
  const dim = daysIn(year, month);

  let roll = rnd();
  let style = STYLE_WEIGHTS[STYLE_WEIGHTS.length - 1][0];
  for (const [name, w] of STYLE_WEIGHTS) {
    if (roll < w) { style = name; break; }
    roll -= w;
  }

  const opening = int(10000, 5000000);
  const bank = [];
  const book = [];
  const pairs = [];
  const bankOnly = [];
  const outstanding = [];
  const usedRefs = new Set();
  let bankSeq = 0;
  let bookSeq = 0;
  let misfootDelta = 0;

  const newBank = (day, text, code, amt) => {
    const o = { k: 'b' + (++bankSeq), day, text, code, amt };
    bank.push(o);
    return o;
  };
  const newBook = (day, ref, amt) => {
    const o = { k: 'l' + (++bookSeq), day, ref, amt };
    book.push(o);
    return o;
  };
  const freshRef = (prefix) => {
    let ref;
    do {
      ref = prefix + String(int(100, 9999)).padStart(4, '0');
    } while (usedRefs.has(ref));
    usedRefs.add(ref);
    return ref;
  };
  const bankText = (code, positive, ref) => {
    const party = positive ? pick(CUSTOMERS) : pick(VENDORS);
    const head = positive && CREDIT_HEAD[code] ? CREDIT_HEAD[code] : code;
    return ref ? `${head} ${party} ${ref}` : `${head} ${party}`;
  };

  // Matched single pair: book entry on bd, bank line on bd + lag.
  const addPair = (amt, bd, lag) => {
    const positive = amt > 0;
    const code = pick(positive ? ['FPI', 'BGC', 'TFR', 'CHQ'] : ['DD', 'FPO', 'CHQ', 'BGC', 'TFR']);
    const ref = freshRef(positive ? 'INV-' : pick(['PO-', 'PAY-']));
    const bk = newBook(bd, ref, amt);
    const bn = newBank(bd + lag, bankText(code, positive, chance(0.75) ? ref : null), code, amt);
    const pr = { bank: [bn], book: [bk], touched: false };
    pairs.push(pr);
    return pr;
  };

  // Outstanding: book entry with no bank line, k days before period end.
  const addOutstanding = (k) => {
    const pos = chance(0.5);
    const o = newBook(dim - k, freshRef(pos ? 'INV-' : pick(['PO-', 'PAY-'])), (pos ? 1 : -1) * rndAmt());
    outstanding.push(o);
  };

  // Core of ordinary matched pairs.
  const coreCount = int(6, 12);
  for (let n = 0; n < coreCount; n++) {
    addPair(signedAmt(0.6), int(1, dim - 5), int(0, 2));
  }
  // Lagged pairs (3 to 5 days).
  if (chance(0.20)) {
    const extra = int(1, 2);
    for (let n = 0; n < extra; n++) addPair(signedAmt(0.6), int(1, dim - 5), int(3, 5));
  }
  // Batched deposit: one bank line equal to the sum of 2 or 3 receipts.
  if (chance(0.15)) {
    const base = int(1, dim - 5);
    const members = [];
    const n = int(2, 3);
    for (let j = 0; j < n; j++) {
      members.push(newBook(base + int(0, 3), freshRef('INV-'), int(100, 800000)));
    }
    const total = members.reduce((s, x) => s + x.amt, 0);
    const bn = newBank(base + int(3, 4), bankText('FPI', true, null), 'FPI', total);
    pairs.push({ bank: [bn], book: members, touched: false });
  }
  // Unposted FEE (bank-only, legitimate).
  if (chance(0.35)) {
    bankOnly.push(newBank(int(1, dim), 'FEE BANK CHARGES', 'FEE', -int(100, 5000)));
  }
  // Unposted INT (bank-only, either sign, legitimate).
  if (chance(0.15)) {
    const pos = chance(0.7);
    bankOnly.push(newBank(int(1, dim), pos ? 'INT CREDIT INTEREST' : 'INT CHARGED', 'INT',
      (pos ? 1 : -1) * int(100, 20000)));
  }
  // Outstanding entries, legitimate windows.
  if (chance(0.30)) addOutstanding(int(0, 3));
  if (chance(0.10)) addOutstanding(int(4, 5));
  // Equal twins: two genuinely matched pairs with exactly equal amounts.
  if (chance(0.10)) {
    const amt = signedAmt(0.6);
    const d1 = int(1, dim - 6);
    const d2 = d1 + int(0, 2);
    addPair(amt, d1, int(0, 2));
    addPair(amt, d2, int(0, 2));
  }

  const singles = () => pairs.filter((p) => !p.touched && p.book.length === 1);
  const breakPair = (p) => {
    p.touched = true;
    pairs.splice(pairs.indexOf(p), 1);
  };

  // Plants one defect; returns the kind actually planted, or null.
  const applyDefect = (kind) => {
    if (kind === 'statement-misfoot') {
      const mag = chance(0.5) ? int(1, 99) : int(1, 500) * 100;
      misfootDelta = (chance(0.5) ? 1 : -1) * mag;
      return kind;
    }
    if (kind === 'missing-posting') {
      const code = pick(['FPI', 'DD', 'CHQ']);
      const amt = (code === 'FPI' ? 1 : -1) * rndAmt();
      newBank(int(1, dim), bankText(code, amt > 0, null), code, amt);
      return kind;
    }
    if (kind === 'unknown-bank-line') {
      const code = pick(['DD', 'CHQ', 'TFR']);
      const pos = code === 'TFR' ? chance(0.5) : false;
      let a = int(100, 300000);
      if (a % 2 === 0) a += 1; // odd pence
      newBank(int(1, dim), bankText(code, pos, null), code, pos ? a : -a);
      return kind;
    }
    if (kind === 'stale-outstanding') {
      const pos = chance(0.5);
      newBook(dim - int(6, dim - 1), freshRef(pos ? 'INV-' : 'PO-'), (pos ? 1 : -1) * rndAmt());
      return kind;
    }
    const cands = singles();
    if (cands.length === 0) return null;
    if (kind === 'duplicate-posting') {
      const p = pick(cands);
      p.touched = true;
      newBook(dim - int(6, dim - 1), p.book[0].ref, p.book[0].amt);
      return kind;
    }
    if (kind === 'transposed') {
      const hit = shuffle(cands).find((p) => swapDigits(Math.abs(p.bank[0].amt)) !== null);
      if (hit) {
        const sw = swapDigits(Math.abs(hit.bank[0].amt));
        breakPair(hit);
        hit.book[0].amt = Math.sign(hit.bank[0].amt) * sw;
        return kind;
      }
      kind = 'off-by-pence'; // no swappable digits: fall back, recorded as what was planted
    }
    const p = pick(cands);
    breakPair(p);
    const bkE = p.book[0];
    const bnE = p.bank[0];
    if (kind === 'wrong-sign') {
      bkE.amt = -bnE.amt;
      return kind;
    }
    // off-by-pence: book within 1 to 99 pence of the bank line, not equal
    bkE.amt = bnE.amt + (chance(0.5) ? 1 : -1) * int(1, 99);
    return 'off-by-pence';
  };

  const planted = [];
  if (chance(0.25)) {
    const nk = chance(0.5) ? 1 : 2;
    for (const kind of shuffle(KINDS).slice(0, nk)) {
      const applied = applyDefect(kind);
      if (applied) planted.push(applied);
    }
  }

  // Legitimate sets: anything else is an exception.
  const legitBank = new Set();
  const legitBook = new Set();
  for (const p of pairs) {
    for (const b of p.bank) legitBank.add(b.k);
    for (const b of p.book) legitBook.add(b.k);
  }
  for (const b of bankOnly) legitBank.add(b.k);
  for (const b of outstanding) legitBook.add(b.k);

  // Final ids follow the sorted order: by date, then creation order.
  const byDate = (a, b) => (a.day - b.day) || (seqOf(a.k) - seqOf(b.k));
  const sortedBank = bank.slice().sort(byDate);
  const sortedBook = book.slice().sort(byDate);
  const bankId = new Map(sortedBank.map((b, i) => [b.k, 'B' + (i + 1)]));
  const bookId = new Map(sortedBook.map((b, i) => [b.k, 'L' + (i + 1)]));

  const lines = sortedBank.map((b) => ({
    id: bankId.get(b.k),
    date: isoDate(year, month, b.day),
    text: b.text,
    amount: fmtRaw(b.amt, style),
    code: b.code,
  }));
  const entries = sortedBook.map((b) => ({
    id: bookId.get(b.k),
    date: isoDate(year, month, b.day),
    ref: b.ref,
    amount: b.amt,
  }));

  const bankClosing = opening + bank.reduce((s, b) => s + b.amt, 0) + misfootDelta;
  const bookClosing = opening + book.reduce((s, b) => s + b.amt, 0);

  const truth = {
    verdict: planted.length > 0 ? 'flawed' : 'clean',
    kinds: planted,
    pairs: pairs
      .map((p) => ({
        bank: numSort(p.bank.map((b) => bankId.get(b.k))),
        book: numSort(p.book.map((b) => bookId.get(b.k))),
      }))
      .sort((x, y) => seqOf(x.bank[0]) - seqOf(y.bank[0])),
    bankOnly: numSort(bankOnly.map((b) => bankId.get(b.k))),
    outstanding: numSort(outstanding.map((b) => bookId.get(b.k))),
    exceptions: [
      ...numSort(sortedBank.filter((b) => !legitBank.has(b.k)).map((b) => bankId.get(b.k))),
      ...numSort(sortedBook.filter((b) => !legitBook.has(b.k)).map((b) => bookId.get(b.k))),
    ],
  };

  return {
    case: {
      id: `${seed}-${index}`,
      period: { start: isoDate(year, month, 1), end: isoDate(year, month, dim) },
      bank: { opening, closing: bankClosing, lines },
      book: { opening, closing: bookClosing, entries },
    },
    truth,
  };
}

export function generate(seed, count) {
  const rnd = mulberry32(seed);
  const cases = [];
  const truth = [];
  for (let i = 0; i < count; i++) {
    const built = buildCase(rnd, seed, i);
    cases.push(built.case);
    truth.push(built.truth);
  }
  return { cases, truth };
}
