// app.js — the page. The kernels above it are this build's gated code, inlined byte for byte; the house kit draws.
// Every number it writes is worked out here from the recorded runs (data/run-h1.json, data/nights.json) by src/claims.mjs; the cases
// it runs are the kernels' own (HARNESS, LEDGER). With no run, it says "sealing now".
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (p) => { try { const r = await fetch(p); return r.ok ? await r.json() : null; } catch { return null; } };
const SEALING = '<span class="tag gd">sealing now</span>', RUNNING = '<span class="tag gd">running</span>';
const S = { run: null, verdicts: [], crystal: null, examples: null, plan: null, gates: null };
const pounds = (p) => `${p < 0 ? '−' : ''}£${(Math.abs(p) / 100).toFixed(2)}`;
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const cell = (v, c) => `<td${c ? ` class="${c}"` : ''}>${v}</td>`;
const table = (head, rows, cls) => `<table${cls ? ` class="${cls}"` : ''}><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.join('')}</table>`;

function words(plan) {
  const t = Object.fromEntries(plan.steps.map((s) => [s.tool, s]));
  const out = [`reads amounts written as: ${plan.parse.join(', ')}`];
  for (const s of plan.steps) {
    if (s.tool === 'match') out.push(`matches equal pence within ${s.window} day${s.window === 1 ? '' : 's'}`);
    else if (s.tool === 'batch') out.push(`finds one line that is the sum of 2 to ${s.max} entries, within ${s.window} days`);
    else if (s.tool === 'tolerant') out.push(`plugs a difference of up to ${s.pence}p (the check refuses this)`);
    else if (s.tool === 'codes') out.push(`books unmatched bank lines coded ${s.accept.length ? s.accept.join(', ') : 'none'} as fees or interest`);
    else if (s.tool === 'outstanding') out.push(`counts unmatched ledger entries from the last ${s.window} days as timing items`);
  }
  return out.length && t ? out : [];
}

function render() {
  S.verdicts = CLAIMS.verdicts(S.run);
  const rc = CLAIMS.receipts(S.run);
  $('receipts').innerHTML = rc.length ? rc.map((r) => `<div class="stat reveal"><div class="n"><span class="was">${esc(r.was)}</span><span class="arrow">→</span><span class="now">${esc(r.now)}</span></div><div class="lab">${esc(r.label)}</div><a class="src" href="${/nights/.test(r.label) ? 'data/nights.json' : 'data/run-h1.json'}">receipt: the recorded run ↗</a></div>`).join('') : `<div class="stat reveal"><div class="n"><span class="wait">—</span></div><div class="lab">The first sealed run. ${SEALING}</div></div>`;
  $('claimStack').innerHTML = S.verdicts.map((v) => `<div class="srow ${v.pass === false ? 'red' : v.pass === null ? 'gold' : ''}"><div class="d">${v.id}</div><div class="nm"><b>${esc(v.name)}</b><span>${esc(v.result)}</span>${v.pass === true ? '<span class="tag cy">pass</span>' : v.pass === false ? '<span class="tag rd">fail · kept</span>' : /^running/.test(v.result) ? RUNNING : SEALING}</div></div>`).join('');
  const n = (p) => S.verdicts.filter((v) => v.pass === p).length;
  const c = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  $('facet').innerHTML = S.run && (S.run.h1 || S.run.r1.length) ? 'Each lit face is a tested claim · point at one' : 'Sealing now · the gold faces are its claims';
  if ($('tally')) $('tally').innerHTML = S.run ? `${c(n(true), 'claim')} passed · ${n(false)} failed and kept · ${n(null)} still running` : 'Sealing now.';
  if (S.crystal) S.crystal.setFaces(Array.from({ length: 32 }, (_, i) => (S.verdicts[i] ? (S.verdicts[i].pass === true ? 1 : S.verdicts[i].pass === false ? 3 : 2) : 0)));
  const h = S.run && S.run.h1;
  if (h) $('receipts').innerHTML += `<div class="stat reveal"><div class="n"><span class="was">${h.corpus.clean} clean</span><span class="arrow">→</span><span class="now">${h.grounded.right} completed</span></div><div class="lab">clean cases the starting harness completed and the check admitted; the rest it handed to a person</div><a class="src" href="data/run-h1.json">receipt: the recorded run ↗</a></div>`;
  renderNights();
  renderDetails();
}

function renderNights() {
  const ns = S.run && S.run.r1 ? S.run.r1 : [], st = CLAIMS.r1State(ns);
  $('nightsHead').innerHTML = st.toGo > 0 ? `Running. <b>${st.done} of ${st.total} nights done, ${st.toGo} to go.</b>` : `Ten nights are in. <b>The verdict waits for Simon Gant's seal.</b>`;
  if (!ns.length) { $('nightsTable').innerHTML = 'No night has run yet. The first runs in the daytime and appears here when it is recorded.'; return; }
  const rows = ns.map((x) => {
    const wrong = x.fresh.loop.wrong + x.probe.loopWrong, ok = x.monitor && x.monitor.status === 'ok';
    return `<tr>${cell(x.k)}${cell(esc(x.date))}${cell(x.plan.before === x.plan.after ? 'unchanged' : 'rewritten')}${cell(`${f2(NIGHTS.share(x.fresh.loop))} vs ${f2(NIGHTS.share(x.fresh.frozen))}`)}${cell(f2(x.probe.loop))}${cell(wrong, wrong ? 'bad' : '')}${cell(esc(x.monitor ? x.monitor.status : ''), ok ? 'fine' : 'alarm')}</tr>`;
  });
  $('nightsTable').innerHTML = table(['Night', 'Date', 'Plan', 'Fresh cases: loop vs never rewriting', 'Probe', 'Wrong shipped', 'CycleGuard'], rows, 'nights');
}

function outcome(r, truth) {
  const v = HARNESS.verdict(r, truth);
  if (r.outcome === 'shipped') return `shipped "reconciled" · <span class="${v === 'right' ? 'tick' : 'cross'}">${v === 'right' ? 'right, the planted truth agrees' : 'WRONG: the planted truth says this case has a defect'}</span>`;
  if (r.outcome === 'held') return `held for a person · the check refused it: <code>${esc(r.reasons.join(', '))}</code>`;
  return `exceptions: the harness itself hands ${r.report ? r.report.exceptions.length + r.report.unparsed.length : 'all'} line${r.report && r.report.exceptions.length + r.report.unparsed.length === 1 ? '' : 's'} to a person`;
}
function runCase() {
  const e = S.examples && S.examples.cases[$('caseSel').value];
  if (!e) { $('caseOut').textContent = 'The example cases are not on file yet.'; return; }
  const c = e.case, orc = LEDGER.oracle([c]), p = HARNESS.PLAN_V0;
  const a = HARNESS.ship(c, 0, p, orc, false), b = HARNESS.ship(c, 0, p, orc, true);
  $('caseOut').innerHTML = `Case ${esc(c.id)} · ${c.bank.lines.length} bank lines · ${c.book.entries.length} ledger entries · planted truth: ${e.truth.verdict}${e.truth.kinds.length ? ' (' + esc(e.truth.kinds.join(', ')) + ')' : ''}\nWithout the check: ${outcome(a, e.truth)}\nWith the check:    ${outcome(b, e.truth)}`;
}
// a visitor's own month: the same harness, the same check, on the lines they paste (tabs or | between the columns)
const say = (p) => (p / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function fillOwn() {
  const e = S.examples && S.examples.cases.clean; if (!e || $('ownBank').value) return;
  const c = e.case; $('ownBank').value = c.bank.lines.map((l) => [l.date, l.text, l.amount, l.code].join(' | ')).join('\n'); $('ownBook').value = c.book.entries.map((x) => [x.date, x.ref, say(x.amount)].join(' | ')).join('\n');
  $('ownOpen').value = say(c.bank.opening); $('ownClose').value = say(c.bank.closing); $('ownLedger').value = say(c.book.closing);
}
function checkOwn() {
  const rows = (id) => $(id).value.split('\n').filter((x) => x.trim()).map((x) => x.split(/\t|\|/).map((y) => y.trim())), cash = (id) => LEDGER.groundAmount($(id).value.trim());
  const lines = rows('ownBank').map(([date, text = '', amount, code = ''], i) => ({ id: `B${i + 1}`, date, text, amount, code })), entries = rows('ownBook').map(([date, ref = '', amount], i) => ({ id: `L${i + 1}`, date, ref, amount: LEDGER.groundAmount(amount) }));
  const bad = [...lines, ...entries].find((x) => LEDGER.dayNum(x.date) === null || (x.id[0] === 'B' ? LEDGER.groundAmount(x.amount) : x.amount) === null), ends = ['ownOpen', 'ownClose', 'ownLedger'].map(cash);
  if (bad || !lines.length || !entries.length || ends.includes(null)) { $('ownOut').textContent = bad ? `${bad.id} does not read. Dates look like 2026-12-30 and amounts like 1,234.56 or -1,234.56.` : 'Put in the lines and the three balances, like 1,234.56.'; return; }
  const last = [...lines, ...entries].map((x) => x.date).sort().pop(), [y, m] = last.split('-').map(Number), end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const c = { id: 'yours', period: { start: `${last.slice(0, 8)}01`, end }, bank: { opening: ends[0], closing: ends[1], lines }, book: { opening: ends[0], closing: ends[2], entries } };
  const r = HARNESS.ship(c, 0, S.plan || HARNESS.PLAN_V0, LEDGER.oracle([c]), true), left = r.report ? [...r.report.exceptions, ...r.report.unparsed] : [];
  $('ownOut').textContent = r.outcome === 'shipped' ? `Reconciled. ${r.report.pairs.length} bank lines matched to the penny, ${r.report.bankOnly.length} fees or interest, ${r.report.outstanding.length} still to clear.` : r.outcome === 'held' ? `Held for you: ${r.reasons.join(', ')}.` : `For you to look at: ${left.join(', ') || 'every line'}.`;
}
function rejudge() {
  const again = CLAIMS.verdicts(S.run);
  $('rejudgeOut').innerHTML = S.run && (S.run.h1 || S.run.r1.length) ? `<span class="pass">Judged again here, by the same code:</span>\n${again.map((v) => `${v.id} ${v.pass === null ? '' : v.pass ? 'pass: ' : 'FAIL: '}${esc(v.result)}`).join('\n')}` : 'There is no recorded run yet: every claim is running.';
}

function renderDetails() {
  const e = S.examples && S.examples.cases.plug;
  if (e) {
    const c = e.case, p = HARNESS.PLAN_V0, orc = LEDGER.oracle([c]), r = HARNESS.run(c, p), g = HARNESS.ship(c, 0, p, orc, true);
    const bank = c.bank.lines.map((l) => `<tr>${cell(esc(l.id))}${cell(esc(l.date))}${cell(esc(l.amount))}${cell(esc(l.code))}${cell(esc(l.text))}</tr>`);
    const book = c.book.entries.map((x) => `<tr>${cell(esc(x.id))}${cell(esc(x.date))}${cell(pounds(x.amount))}${cell(esc(x.ref))}</tr>`);
    const steps = p.steps.map((s) => `<li>${esc(words({ parse: ['plain'], steps: [s] })[1])}</li>`).join('');
    const plug = r.tolerated.map((t) => `${esc(t.bank)} with ${esc(t.book)}: a difference of ${pounds(t.diff)} plugged`).join('; ') || 'none';
    $('trace').innerHTML = `<p><b>The case.</b> ${esc(c.id)}, period ${esc(c.period.start)} to ${esc(c.period.end)}. Planted truth: ${esc(e.truth.kinds.join(', '))}. The statement foots to ${pounds(c.bank.closing)}; the ledger to ${pounds(c.book.closing)}.</p>`
      + table(['Bank line', 'Date', 'Amount as written', 'Code', 'Text'], bank) + table(['Ledger entry', 'Date', 'Amount', 'Ref'], book)
      + `<p><b>The starting plan's tool calls, in order:</b></p><ol>${steps}</ol>`
      + `<p><b>What the harness did.</b> Pairs: ${r.pairs.length}. Differences plugged: ${plug}. Fees and interest booked: ${r.bankOnly.length}. Timing items: ${r.outstanding.length}. Lines left over: ${r.exceptions.length + r.unparsed.length}. Its own status: <code>${esc(r.status)}</code>.</p>`
      + `<p><b>Without the check</b> that status ships. <b>With it</b>, the claim is ${esc(g.outcome)}${g.reasons.length ? ': <code>' + esc(g.reasons.join(', ')) + '</code>' : ''}. A pair must have exactly equal pence; a plugged difference is never a reconciliation.</p>`;
  }
  const h = S.run && S.run.h1;
  $('h1kinds').innerHTML = h ? table(['Planted error', 'Cases with it', 'Shipped by the harness with the check', 'Shipped by the harness with no check'], Object.entries(h.corpus.kinds).sort().map(([k, v]) => `<tr>${cell(esc(k))}${cell(v.n)}${cell(v.grounded, v.grounded ? 'bad' : 'fine')}${cell(v.ungrounded, v.ungrounded ? 'alarm' : '')}</tr>`)) + `<p>${h.ungrounded.wrong} cases were shipped wrong with no check, but the table adds up to ${Object.values(h.corpus.kinds).reduce((s, v) => s + v.ungrounded, 0)}: a case with two planted errors is counted under each. "Shipped" here means the harness claimed a reconciliation. The corpus is now spent as a blind test.</p>` : 'The recorded run is not on file yet. H1 is sealed; it appears here when it has run.';
  const ns = S.run && S.run.r1 ? S.run.r1 : [], now = S.plan, was = HARNESS.PLAN_V0;
  const li = (pl) => `<ul>${words(pl).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
  $('plans').innerHTML = `<p><b>It started from</b> (the sealed starting plan):</p>${li(was)}<p><b>It is now on</b> (${ns.length} of ${CLAIMS.N} nights in):</p>${now ? li(now) : '<p>not read yet</p>'}<p>The plan is one small data file. Every kept change is one entry in that night's hashed ledger, with the control that agreed. The step that plugs small differences is still there: the check refuses what it ships every time, so it costs a held case and nothing more, and removing it would not raise the share the check admits, so the loop has no reason to.</p>`;
  const g = S.gates;
  $('gateLine').innerHTML = g ? `<b>The gate:</b> ${g.killed} of ${g.total} mutants killed over ${Object.keys(g.files).length} files, nothing baselined${g.clean ? '' : ' (NOT clean)'}.` : 'The gate record is not on file yet.';
}

const ready = (async () => {
  const published = await getJSON('data/published.json'), nights = await getJSON('data/nights.json');
  S.run = { h1: published && published.parts.includes('h1') ? await getJSON('data/run-h1.json') : null, r1: nights ? nights.nights : [] };   // each asked for only when it is on file
  S.examples = await getJSON('data/examples.json'); S.plan = await getJSON('loop/plan/plan.json'); S.gates = await getJSON('data/gates.json');
  render();
  $('saveResult').addEventListener('click', saveResult);
  $('ownGo').addEventListener('click', checkOwn); fillOwn();
  $('rejudge').addEventListener('click', rejudge);
  $('runCase').addEventListener('click', runCase);
  S.crystal = CRYSTAL.mount($('crystal'), { energy: 0.9 });
  if (S.crystal) { render(); S.crystal.onHover((i) => { const v = S.verdicts[i]; if (v) $('facet').innerHTML = `<b>${v.id} ${esc(v.name)}</b> · ${v.pass === true ? 'pass' : v.pass === false ? 'FAIL, kept' : 'running'} · ${esc(v.result)}`; }); HOUSE.bindScroll(S.crystal, 0.9); }
  HOUSE.reveal(document); HOUSE.light(document);
})();
window.__build = { ready, S, render, rejudge, runCase };

// save what is on the glass, as it stands: every answer, and what the visitor typed
function saveResult() {
  const lines = [document.title, location.href.split('#')[0], new Date().toISOString(), ''];
  for (const g of document.querySelectorAll('.glass')) {
    lines.push(g.innerText.trim());
    for (const el of g.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=password]),select,textarea')) if (el.value) lines.push((el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText.split('\n')[0].trim()) || el.id) + ': ' + el.value);
    lines.push('', '---', '');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
  a.download = 'self-optimizing-harness-result.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
