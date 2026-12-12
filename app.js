(() => {
  'use strict';

  const STORE_KEY = 'ccarf-ox-v1';

  const app = document.getElementById('app');
  const btnHome = document.getElementById('btnHome');
  const appTitle = document.getElementById('appTitle');

  let certs = [];            // data/certs.json
  const examCache = {};      // code -> exams[]
  const drillCache = {};     // code -> { glossary: [], keypoints: [], textbook: [] }
  // exam は模擬試験の回、または用語集・要点・教科書のドリル（id が文字列）
  // item は模擬試験なら { id, q, o }、ドリルなら { id, d }
  let session = null;        // { cert, exam, items, idx, answers: [{item, ok}], full }

  // ---------- storage ----------
  const load = () => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  };
  const save = (s) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } };
  const store = Object.assign({ wrong: {}, best: {}, streak: {}, review: {}, prefs: {} }, load());
  // 旧形式（CCAR-F のみの頃。キーが回番号だけ）を移行
  ['wrong', 'best'].forEach((k) => {
    Object.keys(store[k]).forEach((key) => {
      if (/^\d+$/.test(key)) { store[k]['CCAR-F:' + key] = store[k][key]; delete store[k][key]; }
    });
  });
  save(store);
  const skey = (cert, exam) => `${cert.code}:${exam.id}`;
  // 見直し：チェックした問題は、正解しても出題率を下げない（運で正解した場合に備える）
  const flagged = (key, id) => (store.review[key] || []).indexOf(id) >= 0;
  const setFlag = (key, id, on) => {
    const f = new Set(store.review[key] || []);
    if (on) f.add(id); else f.delete(id);
    if (f.size) store.review[key] = Array.from(f); else delete store.review[key];
  };

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 正解回数に応じた出題の重み：0回は1、1回で0.75、2回で1/2、以降は正解するたびに半分
  const weightOf = (count) => (count >= 2 ? Math.pow(0.5, count - 1) : count === 1 ? 0.75 : 1);
  // 重み付きシャッフル（Efraimidis–Spirakis）：重みが小さいほど後ろに来やすい
  // ドリルは重要度の重み（高3・中2・低1）も掛ける
  // 見直しにチェックした問題は、正解回数を数えず通常の出題率にする
  const weightedShuffle = (items, counts, flags) => items
    .map((it) => ({ it, k: Math.pow(Math.random(), 1 / (((it.d && it.d.w) || 1) * weightOf(flags.has(it.id) ? 0 : counts[it.id] || 0))) }))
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

  function loadDrills(cert) {
    if (drillCache[cert.code]) return Promise.resolve(drillCache[cert.code]);
    return fetch(`data/drill-${encodeURIComponent(cert.code)}.json`)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((data) => (drillCache[cert.code] = data));
  }

  const isDrill = (exam) => typeof exam.id === 'string';
  const answerOf = (it) => (it.d ? it.d.ans : it.o.correct);
  const catOf = (it) => (it.d ? it.d.cat : it.q.domain);
  const catLabel = (k) => (domName(k) ? `${k} ${domName(k)}` : k);

  function buildItems(exam) {
    if (isDrill(exam)) return exam.list.map((d) => ({ id: d.id, d }));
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

    const addButton = (list, ex, label, loader) => {
      const key = skey(cert, ex);
      const wrong = (store.wrong[key] || []).length;
      const best = store.best[key];
      const rev = (store.review[key] || []).length;
      const btn = document.createElement('button');
      btn.className = 'exam-btn';
      btn.innerHTML = `
        <span>${label}</span>
        <span class="s">${best ? `前回 ${best.correct}/${best.total}<br>` : ''}${wrong ? `要復習 ${wrong}` : ''}${rev ? `${wrong ? '<br>' : ''}見直し ${rev}` : ''}</span>`;
      btn.addEventListener('click', () => {
        btn.disabled = true;
        loader()
          .then((exam) => startExam(cert, exam))
          .catch((e) => alert(`問題データを読み込めませんでした（${e.message}）`))
          .then(() => { btn.disabled = false; });
      });
      list.appendChild(btn);
    };

    const list = document.getElementById('examList');
    cert.exams.forEach((ex, i) => addButton(list, ex, `<span class="t">${esc(ex.title)}</span>
          <span class="tag">難易度${i + 1}・${esc(ex.level)}</span><br>
          <small>${ex.questions}問 → ○× ${ex.items}問</small>`,
      () => loadExams(cert).then((exams) => exams.find((e) => e.id === ex.id))));

    const dlist = document.getElementById('drillList');
    (cert.drills || []).forEach((dr) => addButton(dlist, dr, `<span class="t">${esc(dr.title)} ○×</span>
          <span class="tag">${dr.items}問</span><br><small>${esc(dr.desc)}</small>`,
      () => loadDrills(cert).then((data) => Object.assign({}, dr, { list: data[dr.id] || [] }))));

    document.getElementById('btnReset').addEventListener('click', () => {
      if (!confirm(`${cert.code} の成績と「間違えた問題」「見直し」の記録を消去します。よろしいですか？`)) return;
      ['wrong', 'best', 'streak', 'review'].forEach((t) => Object.keys(store[t]).forEach((k) => {
        if (k.indexOf(cert.code + ':') === 0) delete store[t][k];
      }));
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
    const allCount = items.length;
    // 分野の絞り込みは模擬試験と教科書のみ（用語集・要点は資格の分野と対応しないため対象外）
    if (domain) items = items.filter((it) => (it.d ? it.d.dom == null || it.d.dom === domain : it.q.domain === domain));
    if (scope === 'wrong' || scope === 'review') {
      const w = new Set((scope === 'wrong' ? store.wrong : store.review)[skey(cert, exam)] || []);
      items = items.filter((it) => w.has(it.id));
    }
    if (!items.length) {
      alert(scope === 'wrong' ? 'この条件で間違えた問題はありません。'
        : scope === 'review' ? 'この条件で見直しにチェックした問題はありません。' : '該当する問題がありません。');
      return;
    }
    if (order === 'shuffle') {
      items = weightedShuffle(items, store.streak[skey(cert, exam)] || {}, new Set(store.review[skey(cert, exam)] || []));
    }
    if (count > 0) items = items.slice(0, count);

    session = { cert, exam, items, idx: 0, answers: [], full: items.length === allCount };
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

  function drillQuestionHtml(d) {
    return `
      <section class="card">
        <span class="tag">${esc(d.cat)}</span>${(d.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        <p class="qtext"><b>${esc(d.head)}</b></p>
      </section>
      <section class="card">
        <div class="option">${esc(d.text)}</div>
        <p class="ask">${esc(d.ask)}</p>
      </section>`;
  }

  function questionHtml(it) {
    if (it.d) return drillQuestionHtml(it.d);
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

  function reviewHtml(it) {
    const on = flagged(skey(session.cert, session.exam), it.id);
    return `
      <label class="review"><input type="checkbox" id="chkReview"${on ? ' checked' : ''}>
        <span><b>見直し</b><small>不安な問題にチェック。チェック中は、正解しても出題率を下げません</small></span></label>`;
  }

  function bindReview(it, onChange) {
    const chk = document.getElementById('chkReview');
    chk.addEventListener('change', () => {
      setFlag(skey(session.cert, session.exam), it.id, chk.checked);
      if (onChange) onChange(chk.checked);
      save(store);
    });
  }

  function showItem() {
    const it = session.items[session.idx];
    app.innerHTML = `${headerHtml()}${questionHtml(it)}${reviewHtml(it)}
      <div class="answer-bar"><div class="inner">
        <button class="ox o" data-v="1" aria-label="正解（○）">○</button>
        <button class="ox x" data-v="0" aria-label="不正解（×）">×</button>
      </div></div>`;
    app.querySelectorAll('.ox').forEach((b) =>
      b.addEventListener('click', () => answer(b.dataset.v === '1')));
    bindReview(it);
    window.scrollTo(0, 0);
  }

  function answer(saidCorrect) {
    const it = session.items[session.idx];
    const ok = saidCorrect === answerOf(it);
    session.answers.push({ item: it, ok });

    const key = skey(session.cert, session.exam);
    const w = new Set(store.wrong[key] || []);
    if (ok) w.delete(it.id); else w.add(it.id);
    store.wrong[key] = Array.from(w);
    const st = store.streak[key] || (store.streak[key] = {});
    // 見直しにチェック中なら、正解しても正解回数を増やさない
    let counted = false;
    const count = (on) => {
      if (on === counted) return;
      counted = on;
      st[it.id] = (st[it.id] || 0) + (on ? 1 : -1);
      if (!st[it.id]) delete st[it.id];
    };
    if (ok) count(!flagged(key, it.id)); else delete st[it.id];
    save(store);

    const streakMsg = () => {
      if (!ok) return '';
      if (!counted) return '見直しにチェック中のため、出題率は下げません';
      return `この問題の正解回数：${st[it.id]}回${st[it.id] === 1 ? '（シャッフル時の出題率を少し下げます）' : '（シャッフル時の出題率を下げます）'}`;
    };
    const streakHtml = ok ? `<p class="streak" id="streakMsg">${streakMsg()}</p>` : '';
    let body;
    if (it.d) {
      const d = it.d;
      const pts = (d.points || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
      body = `
      <div class="result ${ok ? 'ok' : 'ng'}">
        <div class="head">${ok ? '正解！' : '不正解'}</div>
        <p>この記述は <b>${d.ans ? '○（正しい）' : '×（誤り）'}</b> です。</p>
        ${streakHtml}
        <p><b>解説：</b>${esc(d.ex)}</p>
      </div>
      ${pts ? `<details class="card"${ok ? '' : ' open'}><summary><b>元の資料の内容</b></summary><dl class="points">${pts}</dl></details>` : ''}`;
    } else {
      const { q, o } = it;
      const opts = q.options.map((x) => `
      <li class="${x.correct ? 'correct' : ''} ${x.key === o.key ? 'current' : ''}">
        <b>${x.correct ? '○' : '×'} ${esc(x.key)}</b> ${esc(x.text)}
        <span class="ex">${esc(x.explain)}</span>
      </li>`).join('');
      body = `
      <div class="result ${ok ? 'ok' : 'ng'}">
        <div class="head">${ok ? '正解！' : '不正解'}</div>
        <p>選択肢 ${esc(o.key)} は <b>${o.correct ? '○（正解の選択肢）' : '×（不正解の選択肢）'}</b> です。</p>
        ${streakHtml}
        <p>${esc(o.explain)}</p>
      </div>
      <details class="card"><summary><b>この問題のすべての選択肢</b>（正解：${esc(correctKeys(q))}${q.select > 1 ? `、${q.select}つ選択` : ''}）</summary>
        <ul class="opt-list" style="margin-top:10px">${opts}</ul>
      </details>`;
    }
    const last = session.idx + 1 >= session.items.length;

    app.innerHTML = `${headerHtml()}${questionHtml(it)}${reviewHtml(it)}${body}
      <div class="answer-bar"><div class="inner">
        <button class="btn block" id="btnNext">${last ? '結果を見る' : '次へ'}</button>
      </div></div>`;
    // 回答後にチェックを付け外ししたときも、正解回数に反映する
    bindReview(it, (on) => {
      if (!ok) return;
      count(!on);
      document.getElementById('streakMsg').textContent = streakMsg();
    });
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
      const k = catOf(a.item);
      const d = byDom[k] || (byDom[k] = { ok: 0, n: 0 });
      d.n++; if (a.ok) d.ok++;
    });
    const domRows = Object.keys(byDom).sort().map((k) => {
      const d = byDom[k];
      return `<tr><td>${esc(catLabel(k))}</td><td>${d.ok}/${d.n}（${Math.round((d.ok / d.n) * 100)}%）</td></tr>`;
    }).join('');
    const wrongs = answers.filter((a) => !a.ok).map(({ item }) => (item.d ? `
      <div class="wrong-item">
        <b>${esc(item.d.head)}</b>（${item.d.ans ? '○' : '×'}）${esc(item.d.text)}
        <div class="ex">${esc(item.d.ex)}</div>
      </div>` : `
      <div class="wrong-item">
        <b>${esc(item.q.no)}-${esc(item.o.key)}</b>（${item.o.correct ? '○' : '×'}）${esc(item.o.text)}
        <div class="ex">${esc(item.o.explain)}</div>
      </div>`)).join('');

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
