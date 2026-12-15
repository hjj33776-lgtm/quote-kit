/* quote.js — freelance quote & scope calculator.
   No network calls, no storage, no cookies: every value lives in this tab. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var CURRENCY = { USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', CAD: 'en-CA', AUD: 'en-AU', KRW: 'ko-KR' };
  var state = { mode: 'hourly', tab: 'quote' };

  /* ---------- helpers ---------- */
  function num(id, fallback) {
    var el = $('#' + id);
    if (!el) return fallback || 0;
    var v = parseFloat(String(el.value).replace(/[^0-9.\-]/g, ''));
    return isFinite(v) ? v : (fallback || 0);
  }
  function val(id) { var el = $('#' + id); return el ? el.value.trim() : ''; }
  function checked(id) { var el = $('#' + id); return !!(el && el.checked); }
  function lines(id) {
    return val(id).split('\n').map(function (l) { return l.replace(/^[\-\u2022\s]+/, '').trim(); }).filter(Boolean);
  }
  function money(n) {
    var cur = val('currency') || 'USD';
    try {
      return new Intl.NumberFormat(CURRENCY[cur] || 'en-US', {
        style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' ? 0 : 2,
        minimumFractionDigits: 0
      }).format(n);
    } catch (e) {
      return (Math.round(n * 100) / 100).toLocaleString('en-US') + ' ' + cur;
    }
  }
  function pctNum(n) { return (Math.round(n * 100) / 100).toString().replace(/\.0+$/, '') + '%'; }
  function round2(n) { return Math.round(n * 100) / 100; }
  function curStep() { return (val('currency') || 'USD') === 'KRW' ? 1 : 1; }   // 화면 표시 최소 단위(원=1, 그 외 0.01은 표시에서 처리)
  function roundMoney(n) {
    var cur = val('currency') || 'USD';
    // 원화는 1원, 나머지는 1센트 단위로 맞춰 예치금+잔금이 총액과 정확히 일치하게 한다
    return cur === 'KRW' ? Math.round(n) : Math.round(n * 100) / 100;
  }
  function nonNeg(n) { return isFinite(n) && n > 0 ? n : 0; }
  function addDays(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  }
  function fmtDate(d) {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function nl2br(s) { return esc(s).replace(/\n/g, '<br>'); }
  function invoiceDate() {
    var v = val('invDate');
    var d = v ? new Date(v + 'T00:00:00') : new Date();
    return isNaN(d.getTime()) ? new Date() : d;
  }
  function invoiceNo() {
    var d = invoiceDate();
    var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    var initials = (val('client') || 'CL').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'CL';
    return 'INV-' + stamp + '-' + initials;
  }

  /* ---------- the maths ---------- */
  function compute() {
    var hourlyRate = num('rate', 0);
    var hours = num('hours', 0);
    var fixed = num('fixedPrice', 0);
    var mode = state.mode;

    var base = mode === 'hourly' ? nonNeg(hourlyRate) * nonNeg(hours) : nonNeg(fixed);
    var rushPct = Math.min(100, nonNeg(num('rush', 0)));
    var rush = roundMoney(base * rushPct / 100);
    var expenses = nonNeg(num('expenses', 0));
    var subtotal = roundMoney(base + rush + expenses);
    var taxPct = Math.min(100, nonNeg(num('tax', 0)));
    var tax = roundMoney(subtotal * taxPct / 100);
    var total = roundMoney(subtotal + tax);
    var depositPct = Math.min(100, Math.max(0, num('deposit', 0)));
    var deposit = roundMoney(total * depositPct / 100);
    var balance = roundMoney(total - deposit);   // 반올림 오차가 남지 않게 총액에서 뺀다

    var impliedHourly = hours > 0 ? (base / hours) : hourlyRate;
    // 추가 수정 단가: 직접 넣은 값이 우선. 비어 있으면 시간제에서만 자동 계산하고,
    // 고정가에서는 숨은 시간값으로 단가를 지어내지 않는다(견적서에는 '별도 견적'으로 표기).
    var manualExtra = val('extraPrice');
    var extraRevision = manualExtra !== ''
      ? roundMoney(nonNeg(parseFloat(manualExtra)))
      : (mode === 'hourly' ? roundMoney(impliedHourly * nonNeg(num('extraHours', 0))) : null);
    var latePct = Math.min(100, nonNeg(num('late', 0)));
    var lateOneMonth = roundMoney(balance * latePct / 100);

    return {
      mode: mode, hourlyRate: hourlyRate, hours: hours, base: base, rushPct: rushPct, rush: rush,
      expenses: expenses, subtotal: subtotal, taxPct: taxPct, tax: tax, total: total,
      depositPct: depositPct, deposit: deposit, balance: balance,
      impliedHourly: impliedHourly, extraRevision: extraRevision, latePct: latePct, lateOneMonth: lateOneMonth,
      late14: roundMoney(balance * latePct / 100 * 14 / 30),   // 14일 연체는 14/30개월치만
      late30: roundMoney(balance * latePct / 100 * 30 / 30)
    };
  }

  /* ---------- shared document pieces ---------- */
  function scopeList() {
    var s = lines('scope');
    if (!s.length) return '<li>The work described in the project title above.</li>';
    return s.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
  }

  function moneyTable(c) {
    var rows = '';
    if (c.mode === 'hourly') {
      rows += '<tr><td>Base fee — ' + (c.hours || 0) + ' h × ' + money(c.hourlyRate) + '</td><td class="num">' + money(c.base) + '</td></tr>';
    } else {
      rows += '<tr><td>Project fee (fixed price)</td><td class="num">' + money(c.base) + '</td></tr>';
    }
    if (c.rush > 0) rows += '<tr><td>Rush fee (' + pctNum(c.rushPct) + ')</td><td class="num">' + money(c.rush) + '</td></tr>';
    if (c.expenses > 0) rows += '<tr><td>Costs paid on your behalf (software, printing, travel)</td><td class="num">' + money(c.expenses) + '</td></tr>';
    if (c.tax > 0) rows += '<tr><td>Tax (' + pctNum(c.taxPct) + ')</td><td class="num">' + money(c.tax) + '</td></tr>';
    return '<table><thead><tr><th>Item</th><th class="num">Amount</th></tr></thead><tbody>' + rows +
      '<tr><td><b>Total</b></td><td class="num"><b>' + money(c.total) + '</b></td></tr></tbody></table>';
  }

  function termsList(c) {
    var out = [];
    var rev = num('revisions', 0);
    out.push('<li><b>What is included.</b> The deliverables listed above, with <b>' + rev + ' round' + (rev === 1 ? '' : 's') + ' of revisions</b> at no extra cost. A revision round means one collected set of comments, returned together.</li>');
    if (c.extraRevision !== null && c.extraRevision > 0) {
      out.push('<li><b>Anything else is new work.</b> Extra revision rounds are <b>' + money(c.extraRevision) + '</b> per round' + (c.mode === 'hourly' ? ' (' + num('extraHours', 0) + ' h at your hourly rate)' : '') + '. New pages, sections, features, formats or a changed direction are quoted separately before any work starts.</li>');
    } else {
      out.push('<li><b>Anything else is new work.</b> Extra revision rounds, new pages, sections, features, formats or a changed direction are quoted separately and agreed in writing before any work starts.</li>');
    }
    if (c.expenses > 0) out.push('<li><b>Costs.</b> The ' + money(c.expenses) + ' above covers software, printing and travel. Anything beyond that needs your approval in writing first.</li>');
    if (checked('killFee')) out.push('<li><b>If the client cancels without cause</b> after work has started, <b>25% of the design fee</b> (the base and rush lines above, before costs and tax) is payable for time held and work done. Any deposit already paid is credited against it, and only unrecoverable costs already committed are added on top.</li>');
    if (c.taxPct > 0) out.push('<li><b>Tax.</b> ' + pctNum(c.taxPct) + ' tax is included above and shown on the invoice.</li>');
    return '<ul>' + out.join('') + '</ul>';
  }

  function paymentTerms(c) {
    var days = val('terms') || '14';
    var bullets = [];
    bullets.push('<li><b>' + money(c.deposit) + ' (' + pctNum(c.depositPct) + ') is due before work starts.</b> The date the deposit clears is the start date.</li>');
    bullets.push('<li><b>' + money(c.balance) + '</b> is due within <b>' + days + ' days of delivery</b> of the final files.</li>');
    if (c.latePct > 0) bullets.push('<li><b>Late payment.</b> Overdue amounts carry <b>' + pctNum(c.latePct) + ' per month</b>, or the highest rate the law allows if that is lower. Work on other projects may pause while an invoice is overdue.</li>');
    var out = '<ul>' + bullets.join('') + '</ul>';
    if (checked('ipOnPayment')) out += '<p><b>Rights.</b> Copyright in the final work transfers to the client when the final invoice is paid in full. Until then the work is licensed for review only, not for publication.</p>';
    if (checked('portfolio')) out += '<p><b>Portfolio.</b> You may show the finished work in your portfolio and on social media, with a credit and a link.</p>';
    return out;
  }

  /* ---------- documents ---------- */
  function renderQuote(c) {
    var project = val('project') || 'Project';
    var client = val('client') || 'Client';
    var me = val('yourName') || 'Your name';
    var valid = fmtDate(addDays(14));
    var html = '';
    html += '<h3>Quote — ' + esc(project) + '</h3>';
    html += '<p class="docsub">Prepared for ' + esc(client) + ' by ' + esc(me) + ' · ' + fmtDate(new Date()) + ' · valid until ' + valid + '</p>';
    html += '<h4>What you get</h4><ul>' + scopeList() + '</ul>';
    html += '<h4>Price</h4>' + moneyTable(c);
    html += '<h4>Payment</h4>' + paymentTerms(c);
    html += '<h4>Terms</h4>' + termsList(c);
    html += '<p class="fine">This quote is valid for 14 days and is based on the scope above. To accept, reply "approved" to this quote; the deposit invoice follows the same day.<br>These terms are a plain-language starting point, not legal advice: late-payment interest, kill fees and copyright rules differ by country and may be capped or unenforceable, especially with consumer clients. For a large job, have a lawyer read them once.</p>';
    html += '<div class="sig"><div>' + esc(me) + ' — signature and date</div><div>' + esc(client) + ' — approved by</div></div>';
    return html;
  }

  function renderInvoice(c) {
    var project = val('project') || 'Project';
    var client = val('client') || 'Client';
    var me = val('yourName') || 'Your name';
    var days = parseInt(val('terms') || '14', 10);
    var issued = invoiceDate();
    var dueD = new Date(issued.getTime()); dueD.setDate(dueD.getDate() + days);
    var due = fmtDate(dueD);
    var pay = val('payTo');
    var depositPaid = checked('depositPaid');
    var dueNow = depositPaid ? c.balance : c.total;
    var html = '';
    html += '<h3>Invoice ' + invoiceNo() + '</h3>';
    html += '<p class="docsub">' + esc(me) + ' → ' + esc(client) + ' · issued ' + fmtDate(issued) + ' · due ' + due + '</p>';
    html += '<p class="fine" style="margin:-10px 0 14px">Set the invoice date to the day you actually sent it. The reminders below assume this invoice is already overdue.</p>';
    html += '<h4>For</h4><p>' + esc(project) + '</p>';
    html += '<h4>Amount</h4>';
    html += '<table><thead><tr><th>Item</th><th class="num">Amount</th></tr></thead><tbody>';
    if (c.tax > 0) {
      html += '<tr><td>Subtotal' + (c.rush > 0 || c.expenses > 0 ? ' (fee' + (c.rush > 0 ? ' + rush' : '') + (c.expenses > 0 ? ' + costs' : '') + ')' : '') + '</td><td class="num">' + money(c.subtotal) + '</td></tr>';
      html += '<tr><td>Tax (' + pctNum(c.taxPct) + ')</td><td class="num">' + money(c.tax) + '</td></tr>';
    }
    html += '<tr><td>Project total</td><td class="num">' + money(c.total) + '</td></tr>';
    if (depositPaid && c.deposit > 0) html += '<tr><td>Deposit received</td><td class="num">− ' + money(c.deposit) + '</td></tr>';
    html += '</tbody></table>';
    html += '<div class="big"><span>Due now</span><span>' + money(dueNow) + '</span></div>';
    if (!depositPaid && c.deposit > 0) html += '<p class="fine">The ' + money(c.deposit) + ' deposit is still outstanding; paying it starts the project.</p>';
    if (pay) html += '<h4>How to pay</h4><p class="mail">' + nl2br(pay) + '</p>';
    html += '<p class="fine">Payment due by ' + due + '. ';
    if (c.latePct > 0) html += 'Overdue amounts carry ' + pctNum(c.latePct) + ' per month, or the highest rate the law allows if that is lower. ';
    html += 'Please include the invoice number with your payment.' +
      (checked('ipOnPayment') ? ' Copyright in the work transfers on receipt of this payment.' : '') + '</p>';
    return html;
  }

  function renderChase(c) {
    var project = val('project') || 'project';
    var client = val('client') || 'there';
    var me = val('yourName') || 'Your name';
    var due = fmtDate(addDays(parseInt(val('terms') || '14', 10)));
    var late = c.latePct > 0 ? pctNum(c.latePct) + ' per month, or the highest rate the law allows if lower' : 'nothing extra';
    var html = '';
    html += '<h3>If they don\'t pay</h3>';
    html += '<p class="docsub">Three reminders, spaced out. Send each from the address on the invoice so the thread is in one place.</p>';
    html += '<div class="ladder">';

    html += '<h4>Day 3 — friendly (most invoices are paid here)</h4>';
    html += '<p class="mail"><b>Subject:</b> Quick check — invoice ' + invoiceNo() + ' (' + money(c.balance) + ')<br><br>' +
      'Hi ' + esc(client) + ',<br><br>Just checking that invoice ' + invoiceNo() + ' for ' + money(c.balance) +
      ' (due ' + due + ', for ' + esc(project) + ') landed with the right person for payment. Happy to resend it or add a PO number if your system needs one.<br><br>Thanks,<br>' + esc(me) + '</p>';

    html += '<h4>Day 14 — firm, still friendly</h4>';
    html += '<p class="mail"><b>Subject:</b> Overdue — invoice ' + invoiceNo() + ' (' + money(c.balance) + ')<br><br>' +
      'Hi ' + esc(client) + ',<br><br>Invoice ' + invoiceNo() + ' for ' + money(c.balance) +
      ' was due on ' + due + ' and is now two weeks overdue. ' +
      (c.latePct > 0 ? 'Under our terms, late payment adds ' + late + '; 14 days at that rate is ' + money(c.late14) + ', so the invoice total is now ' + money(roundMoney(c.balance + c.late14)) + '. ' : '') +
      'Could you confirm the payment date today? If something is holding it up on your side, tell me what it is and I will work with it.<br><br>' +
      'I have paused new work on this account until it clears.<br><br>Thanks,<br>' + esc(me) + '</p>';

    html += '<h4>Day 30 — final notice</h4>';
    html += '<p class="mail"><b>Subject:</b> Final notice — invoice ' + invoiceNo() + ' (' + money(roundMoney(c.balance + c.late30)) + ' with late fees)<br><br>' +
      'Hi ' + esc(client) + ',<br><br>Invoice ' + invoiceNo() + ' for ' + money(c.balance) + ' was due on ' + due +
      ' and remains unpaid after two reminders. With late fees under our terms the amount is ' + money(roundMoney(c.balance + c.late30)) + ' (' + late + ').<br><br>' +
      'Please pay within 7 days. After that date I will start the formal process available where you and I are based — for most freelancers that begins with a written demand and, if the amount justifies it, a small-claims or civil claim. I would much rather settle this directly with you this week.<br><br>' +
      'Regards,<br>' + esc(me) + '</p>';

    html += '</div>';
    html += '<h4>Before you send the last one</h4><ul>' +
      '<li>Keep every reminder in the same email thread, sent from the address on the invoice.</li>' +
      '<li>Check what your own country allows: interest caps, formal demand letters and small-claims limits differ, and a court can reduce a late fee that is out of proportion.</li>' +
      '<li>If the client has gone silent and the sum is large, a local lawyer or a collections service is cheaper than a year of chasing.</li>' +
      '</ul>';
    html += '<p class="fine">These are plain-language templates, not legal advice. Wording, deadlines and what you can claim depend on where you and your client are and on the contract you both agreed to.</p>';
    return html;
  }

  /* ---------- paint ---------- */
  function renderSummary(c) {
    $('#rBase').textContent = money(c.base);
    $('#rRush').textContent = money(c.rush);
    $('#rExp').textContent = money(c.expenses);
    $('#rSub').textContent = money(c.subtotal);
    $('#rTax').textContent = money(c.tax);
    $('#rTotal').textContent = money(c.total);
    if ($('#rTotalRow')) $('#rTotalRow').textContent = money(c.total);
    document.documentElement.style.setProperty('--dep', Math.max(0, Math.min(100, c.depositPct)) + '%');
    $('#rDeposit').textContent = money(c.deposit);
    $('#rBalance').textContent = money(c.balance);
    $('#depPct').textContent = String(c.depositPct);
    $('#rEffective').textContent = c.hours > 0
      ? money(c.base / c.hours) + ' on the fee alone (' + c.hours + ' h)' + (c.tax > 0 || c.expenses > 0 ? ' · ' + money(c.total / c.hours) + ' with costs and tax' : '')
      : money(c.impliedHourly) + ' assumed';
    $('#rExtra').textContent = money(c.extraRevision);
    $('#rLate').textContent = money(c.lateOneMonth);
    $('#flagTax') .classList.toggle('hidden', !(c.taxPct === 0 && (c.subtotal > 0)));
    $('#flagDeposit').classList.toggle('hidden', !(c.depositPct < 30 && c.total > 0));
    $('#modeTag').textContent = c.mode === 'hourly' ? 'Hourly' : 'Fixed price';
  }

  function renderDocs(c) {
    $('#docQuote').innerHTML = renderQuote(c);
    $('#docInvoice').innerHTML = renderInvoice(c);
    $('#docChase').innerHTML = renderChase(c);
  }

  function render() {
    var c = compute();
    renderSummary(c);
    renderDocs(c);
  }

  /* ---------- tabs ---------- */
  var HINTS = {
    quote: 'Send this with the first email, before any work starts.',
    invoice: 'Send this the day you hand over the files.',
    chase: 'Three reminders, spaced out — copy the one that fits how late it is.'
  };
  function showTab(name) {
    state.tab = name;
    $$('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === name)); });
    ['quote', 'invoice', 'chase'].forEach(function (k) {
      var el = $('#doc' + k.charAt(0).toUpperCase() + k.slice(1));
      if (el) el.classList.toggle('hidden', k !== name);
    });
    $('#docHint').textContent = HINTS[name] || '';
  }

  function activeDocEl() {
    return $('#doc' + state.tab.charAt(0).toUpperCase() + state.tab.slice(1));
  }

  /* ---------- toast / copy ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function docText() {
    var el = activeDocEl();
    if (!el) return '';
    // innerText는 화면에 올라간 요소에서만 줄바꿈을 계산하므로, 복제본을 화면 밖에 잠깐 붙여 읽는다
    var clone = el.cloneNode(true);
    clone.style.cssText = 'position:fixed;left:-20000px;top:0;width:760px;';
    document.body.appendChild(clone);
    var txt = clone.innerText || clone.textContent || '';
    document.body.removeChild(clone);
    return txt.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function copyText() {
    var txt = docText();
    function done() { toast('Copied — paste it into your email'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, fallback);
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.top = '-1000px';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Copy was blocked — select the text and copy it'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- sample / reset ---------- */
  var SAMPLE = {
    project: 'Brand refresh — website copy', client: 'Acme Studio', yourName: 'Alex Kim · Studio Nine',
    mode: 'fixed', fixedPrice: '1800', rate: '75', hours: '24', expenses: '120', rush: '0', tax: '0',
    deposit: '50', revisions: '2', extraHours: '2', terms: '14', late: '1.5',
    scope: 'Home page copy, up to 900 words\n3 product page drafts\nKeyword research sheet\nOne 30-minute handover call'
  };

  function setMode(m) {
    state.mode = m;
    $$('.seg button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === m)); });
    $('#fRate').classList.toggle('hidden', m !== 'hourly');
    $('#fHours').classList.toggle('hidden', m !== 'hourly');
    $('#fFixed').classList.toggle('hidden', m !== 'fixed');
    render();
  }

  function bind() {
    $$('.seg button').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
    });
    $$('input, select, textarea', $('.layout')).forEach(function (el) {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    $$('.tabs button').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
    });
    var auto = $('#extraPrice');
    $$('#rate, #hours, #extraHours').forEach(function (el) {
      el.addEventListener('input', function () {
        if (auto && auto.value === '') auto.placeholder = '';
      });
    });
    var inv = $('#invDate');
    if (inv && !inv.value) {
      var t = new Date();
      inv.value = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    }
    $('#btnCopy').addEventListener('click', copyText);
    $('#btnPrintDoc').addEventListener('click', function () { window.print(); });
    $('#btnPrintQuote').addEventListener('click', function () { showTab('quote'); window.print(); });
    $('#btnHelp').addEventListener('click', function () { $('#modal').classList.add('show'); });
    $('#modalClose').addEventListener('click', function () { $('#modal').classList.remove('show'); });
    $('#modalBg').addEventListener('click', function () { $('#modal').classList.remove('show'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('#modal').classList.remove('show'); });
    $('#btnSample').addEventListener('click', function () {
      Object.keys(SAMPLE).forEach(function (k) {
        var el = $('#' + k);
        if (el) el.value = SAMPLE[k];
      });
      setMode(SAMPLE.mode);
      render();
      toast('Example filled in — change the names and numbers');
    });
    $('#btnReset').addEventListener('click', function () {
      ['project', 'client', 'yourName'].forEach(function (k) { var el = $('#' + k); if (el) el.value = ''; });
      $('#project').value = '';
      $('#client').value = '';
      $('#yourName').value = '';
      $('#rate').value = '75'; $('#hours').value = '24'; $('#fixedPrice').value = '1800';
      $('#expenses').value = '0'; $('#rush').value = '0'; $('#tax').value = '0'; $('#deposit').value = '50';
      $('#revisions').value = '2'; $('#extraHours').value = '2'; $('#terms').value = '14'; $('#late').value = '1.5';
      $('#scope').value = '- Home page copy, up to 900 words\n- 3 product page drafts\n- Keyword research sheet';
      $('#payTo').value = 'Bank transfer — account name, IBAN/account number\nPayPal — your@email.com';
      setMode('hourly');
      render();
      toast('Cleared');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { bind(); setMode(state.mode); showTab('quote'); render(); });
  else { bind(); setMode(state.mode); showTab('quote'); render(); }

  window.__QUOTE = { compute: compute, render: render };   // 테스트가 계산을 직접 확인한다
})();
