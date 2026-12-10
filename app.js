(() => {
  'use strict';

  const STORE_KEY = 'ccarf-ox-v1';

  const app = document.getElementById('app');
  const btnHome = document.getElementById('btnHome');
  const appTitle = document.getElementById('appTitle');

  let certs = [];            // data/certs.json
  const examCache = {};      // code -> exams[]
  let session = null;        // { cert, exam, items, idx, answers: [{item, ok}], full }

  // ---------- storage ----------
  const load = () => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  };
  const save = (s) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } };
  const store = Object.assign({ wrong: {}, best: {}, streak: {}, prefs: {} }, load());
  // 旧形式（CCAR-F のみの頃。キーが回番号だけ）を移行
  ['wrong', 'best'].forEach((k) => {
    Object.keys(store[k]).forEach((key) => {
      if (/^\d+$/.test(key)) { store[k]['CCAR-F:' + key] = store[k][key]; delete store[k][key]; }
    });
  });
  save(store);
  const skey = (cert, exam) => `${cert.code}:${exam.id}`;

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 正解回数に応じた出題の重み：0回は1、1回で0.75、2回で1/2、以降は正解するたびに半分
  const weightOf = (count) => (count >= 2 ? Math.pow(0.5, count - 1) : count === 1 ? 0.75 : 1);
  // 重み付きシャッフル（Efraimidis–Spirakis）：重みが小さいほど後ろに来やすい
  const weightedShuffle = (items, counts) => items
    .map((it) => ({ it, k: Math.pow(Math.random(), 1 / weightOf(counts[it.id] || 0)) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.it);
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };
  const correctKeys = (q) => q.options.filter((o) => o.correct).map((o) => o.key).join('・');
  const domName = (k) => (session && session.cert.domains[k]) || '';
  const currentCert = () => certs.find((c) => c.code === store.prefs.cert) || certs[0];

  function loadExams(cert) {
    if (examCache[cert.code]) return Promise.resolve(examCache[cert.code]);
    return fetch(`data/${encodeURIComponent(cert.code)}.json`)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((data) => (examCache[cert.code] = data));
  }

  function buildItems(exam) {
    const items = [];
    exam.questions.forEach((q) => q.options.forEach((o) => {
      items.push({ id: `${exam.id}-${q.no}-${o.key}`, q, o });
    }));
    return items;
  }

  // ---------- views ----------
  function showHome() {
    session = null;
    btnHome.hidden = true;
    appTitle.textContent = 'Claude認定 ○×ドリル';
    app.innerHTML = '';
    app.appendChild(document.getElementById('tplHome').content.cloneNode(true));

    const cert = currentCert();

    const tabs = document.getElementById('certTabs');
    certs.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'cert-tab' + (c.code === cert.code ? ' active' : '');
      b.textContent = c.code;
      b.addEventListener('click', () => {
        if (c.code === store.prefs.cert) return;
        store.prefs.cert = c.code; store.prefs.optDomain = ''; save(store); showHome();
      });
      tabs.appendChild(b);
    });
    document.getElementById('certName').textContent = cert.name;

    const domSel = document.getElementById('optDomain');
    Object.keys(cert.domains).forEach((k) => {
      domSel.insertAdjacentHTML('beforeend', `<option value="${k}">${k} ${esc(cert.domains[k])}</option>`);
    });
    const p = store.prefs;
    ['optScope', 'optDomain', 'optOrder', 'optCount'].forEach((id) => {
      const el = document.getElementById(id);
      if (p[id] != null) el.value = p[id];
      if (el.selectedIndex < 0) el.selectedIndex = 0;
      el.addEventListener('change', () => { store.prefs[id] = el.value; save(store); });
    });

    const list = document.getElementById('examList');
    cert.exams.forEach((ex, i) => {
      const key = skey(cert, ex);
      const wrong = (store.wrong[key] || []).length;
      const best = store.best[key];
      const btn = document.createElement('button');
      btn.className = 'exam-btn';
      btn.innerHTML = `
        <span><span class="t">${esc(ex.title)}</span>
          <span class="tag">難易度${i + 1}・${esc(ex.level)}</span><br>
          <small>${ex.questions}問 → ○× ${ex.items}問</small></span>
        <span class="s">${best ? `前回 ${best.correct}/${best.total}<br>` : ''}${wrong ? `要復習 ${wrong}` : ''}</span>`;
      btn.addEventListener('click', () => {
        btn.disabled = true;
        loadExams(cert)
          .then((exams) => startExam(cert, exams.find((e) => e.id === ex.id)))
          .catch((e) => alert(`問題データを読み込めませんでした（${e.message}）`))
          .then(() => { btn.disabled = false; });
      });
      list.appendChild(btn);
    });

    document.getElementById('btnReset').addEventListener('click', () => {
      if (!confirm(`${cert.code} の成績と「間違えた問題」の記録を消去します。よろしいですか？`)) return;
      Object.keys(store.wrong).concat(Object.keys(store.best), Object.keys(store.streak)).forEach((k) => {
        if (k.indexOf(cert.code + ':') === 0) { delete store.wrong[k]; delete store.best[k]; delete store.streak[k]; }
      });
      save(store); showHome();
    });
    window.scrollTo(0, 0);
  }

  function startExam(cert, exam) {
    const scope = document.getElementById('optScope').value;
    const domain = document.getElementById('optDomain').value;
    const order = document.getElementById('optOrder').value;
    const count = Number(document.getElementById('optCount').value);

    let items = buildItems(exam);
    if (domain) items = items.filter((it) => it.q.domain === domain);
    if (scope === 'wrong') {
      const w = new Set(store.wrong[skey(cert, exam)] || []);
      items = items.filter((it) => w.has(it.id));
    }
    if (!items.length) {
      alert(scope === 'wrong' ? 'この条件で間違えた問題はありません。' : '該当する問題がありません。');
      return;
    }
    if (order === 'shuffle') items = weightedShuffle(items, store.streak[skey(cert, exam)] || {});
    if (count > 0) items = items.slice(0, count);

    session = { cert, exam, items, idx: 0, answers: [], full: scope === 'all' && !domain && !count };
    btnHome.hidden = false;
    appTitle.textContent = `${cert.code} ${exam.title} ○×`;
    showItem();
  }

  function headerHtml() {
    const { items, idx, answers } = session;
    const ok = answers.filter((a) => a.ok).length;
    return `
      <div class="meta"><span>${idx + 1} / ${items.length}</span><span>正解 ${ok} / ${answers.length}</span></div>
      <div class="progress"><div style="width:${(idx / items.length) * 100}%"></div></div>`;
  }

  function questionHtml(it) {
    const { q, o } = it;
    const sc = q.scenario;
    return `
      ${sc ? `<details class="card scenario"><summary>シナリオ：${esc(sc.title)}</summary><p>${esc(sc.body)}</p></details>` : ''}
      <section class="card">
        <span class="tag">${esc(q.no)}</span><span class="tag">${esc(q.domain)} ${esc(domName(q.domain))}</span>
        <p class="qtext">${esc(q.text)}</p>
      </section>
      <section class="card">
        <div class="option"><span class="k">${esc(o.key)}</span>${esc(o.text)}</div>
        <p class="ask">この選択肢は正解ですか？</p>
      </section>`;
  }

  function showItem() {
    const it = session.items[session.idx];
    app.innerHTML = `${headerHtml()}${questionHtml(it)}
      <div class="answer-bar"><div class="inner">
        <button class="ox o" data-v="1" aria-label="正解（○）">○</button>
        <button class="ox x" data-v="0" aria-label="不正解（×）">×</button>
      </div></div>`;
    app.querySelectorAll('.ox').forEach((b) =>
      b.addEventListener('click', () => answer(b.dataset.v === '1')));
    window.scrollTo(0, 0);
  }

  function answer(saidCorrect) {
    const it = session.items[session.idx];
    const ok = saidCorrect === it.o.correct;
    session.answers.push({ item: it, ok });

    const key = skey(session.cert, session.exam);
    const w = new Set(store.wrong[key] || []);
    if (ok) w.delete(it.id); else w.add(it.id);
    store.wrong[key] = Array.from(w);
    const st = store.streak[key] || (store.streak[key] = {});
    if (ok) st[it.id] = (st[it.id] || 0) + 1; else delete st[it.id];
    save(store);

    const { q, o } = it;
    const opts = q.options.map((x) => `
      <li class="${x.correct ? 'correct' : ''} ${x.key === o.key ? 'current' : ''}">
        <b>${x.correct ? '○' : '×'} ${esc(x.key)}</b> ${esc(x.text)}
        <span class="ex">${esc(x.explain)}</span>
      </li>`).join('');
    const last = session.idx + 1 >= session.items.length;

    app.innerHTML = `${headerHtml()}${questionHtml(it)}
      <div class="result ${ok ? 'ok' : 'ng'}">
        <div class="head">${ok ? '正解！' : '不正解'}</div>
        <p>選択肢 ${esc(o.key)} は <b>${o.correct ? '○（正解の選択肢）' : '×（不正解の選択肢）'}</b> です。</p>
        ${ok ? `<p class="streak">この問題の正解回数：${st[it.id]}回${st[it.id] === 1 ? '（シャッフル時の出題率を少し下げます）' : '（シャッフル時の出題率を下げます）'}</p>` : ''}
        <p>${esc(o.explain)}</p>
      </div>
      <details class="card"><summary><b>この問題のすべての選択肢</b>（正解：${esc(correctKeys(q))}${q.select > 1 ? `、${q.select}つ選択` : ''}）</summary>
        <ul class="opt-list" style="margin-top:10px">${opts}</ul>
      </details>
      <div class="answer-bar"><div class="inner">
        <button class="btn block" id="btnNext">${last ? '結果を見る' : '次へ'}</button>
      </div></div>`;
    app.querySelector('.result').scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('btnNext').addEventListener('click', () => {
      session.idx++;
      if (session.idx >= session.items.length) showScore(); else showItem();
    });
  }

  function showScore() {
    const { cert, exam, answers } = session;
    const ok = answers.filter((a) => a.ok).length;
    const total = answers.length;
    if (session.full) {
      store.best[skey(cert, exam)] = { correct: ok, total, date: new Date().toISOString() };
      save(store);
    }
    const byDom = {};
    answers.forEach((a) => {
      const k = a.item.q.domain;
      const d = byDom[k] || (byDom[k] = { ok: 0, n: 0 });
      d.n++; if (a.ok) d.ok++;
    });
    const domRows = Object.keys(byDom).sort().map((k) => {
      const d = byDom[k];
      return `<tr><td>${k} ${esc(domName(k))}</td><td>${d.ok}/${d.n}（${Math.round((d.ok / d.n) * 100)}%）</td></tr>`;
    }).join('');
    const wrongs = answers.filter((a) => !a.ok).map(({ item: { q, o } }) => `
      <div class="wrong-item">
        <b>${esc(q.no)}-${esc(o.key)}</b>（${o.correct ? '○' : '×'}）${esc(o.text)}
        <div class="ex">${esc(o.explain)}</div>
      </div>`).join('');

    app.innerHTML = `
      <section class="card score">
        <div>${esc(cert.code)} ${esc(exam.title)} 結果</div>
        <div class="big">${Math.round((ok / total) * 100)}%</div>
        <div>${ok} / ${total} 問正解</div>
      </section>
      <section class="card"><h2>分野別</h2><table class="dom">${domRows}</table></section>
      ${wrongs ? `<section class="card"><h2>間違えた問題（${total - ok}）</h2>${wrongs}</section>` : ''}
      <div class="btn-row">
        ${wrongs ? '<button class="btn" id="btnRetry">間違えた問題をもう一度</button>' : ''}
        <button class="btn ghost" id="btnBack">ホームへ</button>
      </div>`;
    document.getElementById('btnBack').addEventListener('click', showHome);
    const retry = document.getElementById('btnRetry');
    if (retry) retry.addEventListener('click', () => {
      const items = answers.filter((a) => !a.ok).map((a) => a.item);
      session = { cert, exam, items, idx: 0, answers: [], full: false };
      showItem();
    });
    window.scrollTo(0, 0);
  }

  btnHome.addEventListener('click', () => {
    if (session && session.answers.length && session.idx < session.items.length
        && !confirm('途中ですがホームに戻りますか？（間違えた問題の記録は保存済みです）')) return;
    showHome();
  });

  fetch('data/certs.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { certs = data; showHome(); })
    .catch((e) => {
      app.innerHTML = `<p class="loading">問題データを読み込めませんでした（${esc(e.message)}）。<br>
        ローカルで開く場合は HTTP サーバー経由で開いてください。</p>`;
    });
})();
