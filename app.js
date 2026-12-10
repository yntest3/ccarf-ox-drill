(() => {
  'use strict';

  const DOMAINS = {
    D1: 'エージェント型アーキテクチャとオーケストレーション',
    D2: 'ツール設計とMCP統合',
    D3: 'Claude Codeの設定とワークフロー',
    D4: 'プロンプトエンジニアリングと構造化出力',
    D5: 'コンテキスト管理と信頼性',
  };
  const LEVELS = ['最も簡単', '簡単', '普通', 'やや難しい', '難しい'];
  const STORE_KEY = 'ccarf-ox-v1';

  const app = document.getElementById('app');
  const btnHome = document.getElementById('btnHome');
  const appTitle = document.getElementById('appTitle');

  let exams = [];
  let session = null; // { exam, items, idx, answers: [{item, ok}] }

  // ---------- storage ----------
  const load = () => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  };
  const save = (s) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } };
  const store = Object.assign({ wrong: {}, best: {}, prefs: {} }, load());

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const itemId = (examId, q, o) => `${examId}-${q.no}-${o.key}`;
  const correctKeys = (q) => q.options.filter((o) => o.correct).map((o) => o.key).join('・');

  function buildItems(exam) {
    const items = [];
    exam.questions.forEach((q) => q.options.forEach((o) => {
      items.push({ id: itemId(exam.id, q, o), q, o });
    }));
    return items;
  }

  // ---------- views ----------
  function showHome() {
    session = null;
    btnHome.hidden = true;
    appTitle.textContent = 'CCAR-F ○×ドリル';
    app.innerHTML = '';
    app.appendChild(document.getElementById('tplHome').content.cloneNode(true));

    const domSel = document.getElementById('optDomain');
    Object.entries(DOMAINS).forEach(([k, v]) => {
      domSel.insertAdjacentHTML('beforeend', `<option value="${k}">${k} ${esc(v)}</option>`);
    });
    const p = store.prefs;
    ['optScope', 'optDomain', 'optOrder', 'optCount'].forEach((id) => {
      const el = document.getElementById(id);
      if (p[id] != null) el.value = p[id];
      el.addEventListener('change', () => { store.prefs[id] = el.value; save(store); });
    });

    const list = document.getElementById('examList');
    exams.forEach((ex, i) => {
      const total = ex.questions.reduce((n, q) => n + q.options.length, 0);
      const wrong = (store.wrong[ex.id] || []).length;
      const best = store.best[ex.id];
      const btn = document.createElement('button');
      btn.className = 'exam-btn';
      btn.innerHTML = `
        <span><span class="t">${esc(ex.title)}</span>
          <span class="tag">難易度${i + 1}・${LEVELS[i] || ''}</span><br>
          <small>${ex.questions.length}問 → ○× ${total}問</small></span>
        <span class="s">${best ? `前回 ${best.correct}/${best.total}<br>` : ''}${wrong ? `要復習 ${wrong}` : ''}</span>`;
      btn.addEventListener('click', () => startExam(ex));
      list.appendChild(btn);
    });

    document.getElementById('btnReset').addEventListener('click', () => {
      if (!confirm('すべての成績と「間違えた問題」の記録を消去します。よろしいですか？')) return;
      store.wrong = {}; store.best = {}; save(store); showHome();
    });
    window.scrollTo(0, 0);
  }

  function startExam(exam) {
    const scope = document.getElementById('optScope').value;
    const domain = document.getElementById('optDomain').value;
    const order = document.getElementById('optOrder').value;
    const count = Number(document.getElementById('optCount').value);

    let items = buildItems(exam);
    if (domain) items = items.filter((it) => it.q.domain === domain);
    if (scope === 'wrong') {
      const w = new Set(store.wrong[exam.id] || []);
      items = items.filter((it) => w.has(it.id));
    }
    if (!items.length) {
      alert(scope === 'wrong' ? 'この条件で間違えた問題はありません。' : '該当する問題がありません。');
      return;
    }
    if (order === 'shuffle') shuffle(items);
    if (count > 0) items = items.slice(0, count);

    session = { exam, items, idx: 0, answers: [], full: scope === 'all' && !domain && !count };
    btnHome.hidden = false;
    appTitle.textContent = `${exam.title} ○×`;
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
        <span class="tag">${esc(q.no)}</span><span class="tag">${esc(q.domain)} ${esc(DOMAINS[q.domain] || '')}</span>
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

    const w = new Set(store.wrong[session.exam.id] || []);
    if (ok) w.delete(it.id); else w.add(it.id);
    store.wrong[session.exam.id] = [...w];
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
        <p>${esc(o.explain)}</p>
      </div>
      <details class="card"><summary><b>この問題のすべての選択肢</b>（正解：${esc(correctKeys(q))}）</summary>
        <ul class="opt-list" style="margin-top:10px">${opts}</ul>
      </details>
      <div class="answer-bar"><div class="inner">
        <button class="btn block" id="btnNext">${last ? '結果を見る' : '次へ'}</button>
      </div></div>`;
    // 回答直後に結果が見えるようスクロール
    app.querySelector('.result').scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('btnNext').addEventListener('click', () => {
      session.idx++;
      if (session.idx >= session.items.length) showScore(); else showItem();
    });
  }

  function showScore() {
    const { exam, answers } = session;
    const ok = answers.filter((a) => a.ok).length;
    const total = answers.length;
    if (session.full) {
      store.best[exam.id] = { correct: ok, total, date: new Date().toISOString() };
      save(store);
    }
    const byDom = {};
    answers.forEach((a) => {
      const d = byDom[a.item.q.domain] || (byDom[a.item.q.domain] = { ok: 0, n: 0 });
      d.n++; if (a.ok) d.ok++;
    });
    const domRows = Object.keys(byDom).sort().map((k) => {
      const d = byDom[k];
      return `<tr><td>${k} ${esc(DOMAINS[k] || '')}</td><td>${d.ok}/${d.n}（${Math.round((d.ok / d.n) * 100)}%）</td></tr>`;
    }).join('');
    const wrongs = answers.filter((a) => !a.ok).map(({ item: { q, o } }) => `
      <div class="wrong-item">
        <b>${esc(q.no)}-${esc(o.key)}</b>（${o.correct ? '○' : '×'}）${esc(o.text)}
        <div class="ex">${esc(o.explain)}</div>
      </div>`).join('');

    app.innerHTML = `
      <section class="card score">
        <div>${esc(exam.title)} 結果</div>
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
      session = { exam, items, idx: 0, answers: [], full: false };
      showItem();
    });
    window.scrollTo(0, 0);
  }

  btnHome.addEventListener('click', () => {
    if (session && session.answers.length && session.idx < session.items.length
        && !confirm('途中ですがホームに戻りますか？（間違えた問題の記録は保存済みです）')) return;
    showHome();
  });

  fetch('data/exams.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { exams = data; showHome(); })
    .catch((e) => {
      app.innerHTML = `<p class="loading">問題データを読み込めませんでした（${esc(e.message)}）。<br>
        ローカルで開く場合は HTTP サーバー経由で開いてください。</p>`;
    });
})();
