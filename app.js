/* ledgerly — 動く版
 * データは localStorage に保存。支出・固定費の追加/削除、月次集計、価格比較、税込/税抜換算が動きます。
 */
(function () {
  'use strict';

  var KEY = 'ledgerly:v1';
  var DEFAULT_CATEGORIES = ['食費', '日用品', '固定費', 'その他'];

  /* ---------------- helpers ---------------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function yen(n) { return '¥' + Math.round(Number(n) || 0).toLocaleString('ja-JP'); }
  function iso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function monthOf(dateStr) { return String(dateStr).slice(0, 7); }
  function uid() { return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function sum(arr) { return arr.reduce(function (a, b) { return a + (Number(b) || 0); }, 0); }

  function monthList(count, base) {
    var out = [], y = base.getFullYear(), m = base.getMonth();
    for (var i = count - 1; i >= 0; i--) {
      var d = new Date(y, m - i, 1);
      out.push(d.getFullYear() + '-' + pad2(d.getMonth() + 1));
    }
    return out;
  }
  function monthLabel(key) { return Number(key.slice(5, 7)) + '月'; }
  function daysInMonth(key) {
    var p = key.split('-');
    return new Date(Number(p[0]), Number(p[1]), 0).getDate();
  }

  // 入力金額 → 税込 / 税抜
  function toIncluded(amount, mode, rate) {
    var a = Number(amount) || 0, r = Number(rate) || 0;
    return mode === 'excl' ? Math.round(a * (1 + r / 100)) : Math.round(a);
  }
  function toNet(amount, mode, rate) {
    var a = Number(amount) || 0, r = Number(rate) || 0;
    return mode === 'excl' ? Math.round(a) : Math.round(a / (1 + r / 100));
  }

  var CAT_STYLE = {
    '食費': { color: '#e9b949', icon: '🛒' },
    '日用品': { color: '#8ba8bd', icon: '＋' },
    '固定費': { color: '#7b9d82', icon: '↻' },
    'その他': { color: '#ddd9ce', icon: '◦' }
  };
  var PALETTE = ['#e9b949', '#8ba8bd', '#7b9d82', '#ddd9ce', '#a59bc9', '#d9a3a0', '#b9c9a1'];
  function catColor(tag, index) {
    if (CAT_STYLE[tag]) return CAT_STYLE[tag].color;
    return PALETTE[(index || 0) % PALETTE.length];
  }
  function catIcon(tag) {
    if (CAT_STYLE[tag]) return CAT_STYLE[tag].icon;
    return '◦';
  }

  /* ---------------- state / seed ---------------- */
  function createEmpty(now) {
    return {
      version: 1,
      createdAt: iso(now),
      expenses: [],
      subscriptions: [],
      categories: DEFAULT_CATEGORIES.slice(),
      settings: { budget: 1200000 }
    };
  }

  function createSeed(now) {
    var state = createEmpty(now);
    state.subscriptions = [
      { id: 's-google', name: 'Google One', plan: '200GB ストレージ', amount: 380, day: 1, icon: 'G', demo: true },
      { id: 's-photo', name: '写真共有アプリ', plan: 'プレミアムプラン', amount: 980, day: 12, icon: '▣', demo: true },
      { id: 's-video', name: '動画サービス', plan: 'スタンダードプラン', amount: 1490, day: 20, icon: '▶', demo: true }
    ];
    var months = monthList(6, now);
    months.forEach(function (m, idx) {
      function d(n) { return m + '-' + pad2(Math.min(n, daysInMonth(m))); }
      function add(date, store, item, gross, tag, quantity, unit) {
        state.expenses.push({
          id: 'seed-' + state.expenses.length, demo: true, date: date, store: store,
          item: item, gross: gross, net: Math.round(gross / 1.1), taxRate: 10, tag: tag,
          quantity: quantity == null ? 1 : quantity, unit: unit || ''
        });
      }
      add(d(28), 'スーパーA', '食料品まとめ買い', 4860 + (idx % 3) * 340, '食費');
      add(d(26), 'ドラッグストアB', '洗剤・ティッシュ', 2380, '日用品');
      add(d(25), 'コンビニC', '昼食・飲み物', 820 + (idx % 2) * 130, '食費');
      add(d(14), 'スーパーA', '卵', 238, '食費', 10, '個');
      add(d(13), 'スーパーB', '卵', 168, '食費', 6, '個');
      add(d(12), 'スーパーC', '卵', 248, '食費', 10, '個');
      add(d(11), 'スーパーA', '牛乳', 198, '食費', 1000, 'ml');
      add(d(10), 'スーパーB', '牛乳', 188, '食費', 1, 'L');
      add(d(9), 'スーパーC', '牛乳', 108, '食費', 500, 'ml');
      add(d(8), 'スーパーA', 'コーヒー', 680, '食費', 200, 'g');
      add(d(7), 'スーパーB', 'コーヒー', 720, '食費', 200, 'g');
      add(d(6), 'スーパーC', 'コーヒー', 348, '食費', 100, 'g');
    });
    autoPost(state, now);
    return state;
  }

  function normalize(raw, now) {
    var s = raw;
    if (!s || typeof s !== 'object' || !Array.isArray(s.expenses)) s = createSeed(now);
    s.version = 1;
    s.expenses = (Array.isArray(s.expenses) ? s.expenses : []).filter(function (e) {
      return e && e.date && typeof e.gross === 'number' && isFinite(e.gross);
    });
    s.expenses.forEach(function (e) {
      if (!(Number(e.quantity) > 0)) e.quantity = 1;
      if (typeof e.unit !== 'string') e.unit = '';
    });
    s.subscriptions = Array.isArray(s.subscriptions) ? s.subscriptions : [];
    s.categories = (Array.isArray(s.categories) && s.categories.length) ? s.categories : DEFAULT_CATEGORIES.slice();
    s.settings = Object.assign({ budget: 1200000 }, s.settings || {});
    return s;
  }

  // 当月の固定費を自動計上（引き落とし日を過ぎたものだけ）。冪等。
  function autoPost(state, now) {
    var key = monthOf(iso(now));
    var today = iso(now);
    var added = 0;
    state.subscriptions.forEach(function (sub) {
      var id = 'sub:' + sub.id + ':' + key;
      if (state.expenses.some(function (e) { return e.id === id; })) return;
      var day = Math.min(Number(sub.day) || 1, daysInMonth(key));
      var date = key + '-' + pad2(day);
      if (date > today) return; // まだ引き落とし前
      state.expenses.push({
        id: id, date: date, store: sub.name, item: sub.plan || '月額利用料',
        gross: Number(sub.amount) || 0, net: Math.round((Number(sub.amount) || 0) / 1.1),
        taxRate: 10, tag: '固定費', subId: sub.id, auto: true, demo: !!sub.demo, quantity: 1, unit: ''
      });
      added++;
    });
    return added;
  }

  /* ---------------- store ---------------- */
  function memoryBackend() {
    var mem = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = v; },
      removeItem: function (k) { delete mem[k]; }
    };
  }

  function createStore(backend, now) {
    var b = backend || memoryBackend();
    var state;
    try {
      state = normalize(JSON.parse(b.getItem(KEY)), now);
    } catch (err) {
      state = normalize(null, now);
    }
    var changed = autoPost(state, now) > 0;
    var store = {
      get state() { return state; },
      save: function () {
        try { b.setItem(KEY, JSON.stringify(state)); } catch (err) { /* 容量超過などは無視 */ }
        return state;
      },
      addExpense: function (input) {
        var tag = String(input.tag || '').trim() || 'その他';
        if (state.categories.indexOf(tag) === -1) state.categories.push(tag);
        var rate = Number(input.taxRate) || 0;
        var entry = {
          id: uid(),
          date: input.date || iso(now),
          store: String(input.store || '').trim(),
          item: String(input.item || '').trim(),
          gross: toIncluded(input.amount, input.taxMode, rate),
          net: toNet(input.amount, input.taxMode, rate),
          taxRate: rate,
          tag: tag,
          quantity: Number(input.quantity) > 0 ? Number(input.quantity) : 1,
          unit: String(input.unit || '').trim()
        };
        state.expenses.push(entry);
        store.save();
        return entry;
      },
      removeExpense: function (id) {
        state.expenses = state.expenses.filter(function (e) { return e.id !== id; });
        store.save();
      },
      addSubscription: function (input) {
        var sub = {
          id: uid(),
          name: String(input.name || '').trim(),
          plan: String(input.plan || '').trim(),
          amount: Number(input.amount) || 0,
          day: Math.min(Math.max(Number(input.day) || 1, 1), 31),
          icon: String(input.name || '?').trim().charAt(0).toUpperCase()
        };
        state.subscriptions.push(sub);
        autoPost(state, now);
        store.save();
        return sub;
      },
      removeSubscription: function (id) {
        state.subscriptions = state.subscriptions.filter(function (s) { return s.id !== id; });
        store.save();
      },
      setBudget: function (v) {
        state.settings.budget = Math.max(0, Number(v) || 0);
        store.save();
      },
      clearDemo: function () {
        state.expenses = state.expenses.filter(function (e) { return !e.demo; });
        state.subscriptions = state.subscriptions.filter(function (s) { return !s.demo; });
        store.save();
      },
      reset: function () {
        state = createEmpty(now);
        store.save();
      },
      importJSON: function (text) {
        var incoming = JSON.parse(text);
        if (!incoming || !Array.isArray(incoming.expenses)) throw new Error('形式が違います');
        state = normalize(incoming, now);
        autoPost(state, now);
        store.save();
      }
    };
    if (changed) store.save();
    return store;
  }

  /* ---------------- calc ---------------- */
  var calc = {
    monthExpenses: function (state, key) {
      return state.expenses.filter(function (e) { return monthOf(e.date) === key; });
    },
    monthTotal: function (state, key) {
      return sum(calc.monthExpenses(state, key).map(function (e) { return e.gross; }));
    },
    totalBy: function (state, key, filter) {
      return sum(calc.monthExpenses(state, key).filter(filter).map(function (e) { return e.gross; }));
    },
    yearTotal: function (state, year) {
      return sum(state.expenses.filter(function (e) {
        return Number(String(e.date).slice(0, 4)) === year;
      }).map(function (e) { return e.gross; }));
    },
    byCategory: function (state, key) {
      var map = {};
      calc.monthExpenses(state, key).forEach(function (e) {
        map[e.tag] = (map[e.tag] || 0) + e.gross;
      });
      return Object.keys(map).map(function (tag) { return { tag: tag, amount: map[tag] }; })
        .sort(function (a, b) { return b.amount - a.amount; });
    },
    monthlySeries: function (state, count, base, filterTag) {
      return monthList(count, base).map(function (k) {
        var total = filterTag && filterTag !== 'all'
          ? calc.totalBy(state, k, function (e) { return e.tag === filterTag; })
          : calc.monthTotal(state, k);
        return { key: k, label: monthLabel(k), total: total };
      });
    },
    fixedSummary: function (state, now) {
      var list = state.subscriptions.slice().sort(function (a, b) { return a.day - b.day; });
      var today = now.getDate();
      var next = list.filter(function (s) { return Number(s.day) >= today; })[0];
      return {
        count: list.length,
        total: sum(list.map(function (s) { return s.amount; })),
        names: list.slice(0, 2).map(function (s) { return s.name; }),
        nextName: next ? next.name : (list[0] ? list[0].name : ''),
        nextDay: next ? Number(next.day) : (list[0] ? Number(list[0].day) : null),
        nextIsNextMonth: !next
      };
    },
    // 単位をそろえる（kg→g、L→ml）。同じ品目・同じ基準単位どうしだけを比較する
    unitFactor: function (unit) {
      var u = String(unit || '').trim();
      if (u === 'kg' || u === 'Kg' || u === 'KG') return { base: 'g', factor: 1000 };
      if (u === 'L' || u === 'l' || u === 'ℓ' || u === 'リットル') return { base: 'ml', factor: 1000 };
      if (u === 'm' || u === 'M') return { base: 'm', factor: 1 };
      return { base: u || '個', factor: 1 };
    },
    // 1基準単位あたりの価格（税込 / 税抜）
    unitPrice: function (e, net) {
      var amount = net ? (e.net != null ? e.net : e.gross) : (Number(e.gross) || 0);
      var q = Number(e.quantity) > 0 ? Number(e.quantity) : 1;
      var f = calc.unitFactor(e.unit).factor;
      var base = q * f;
      return base > 0 ? amount / base : amount;
    },
    // 品目×基準単位ごとに、店舗別の「単価」を集計。2店舗以上あるものだけ比較対象
    priceCompare: function (state) {
      var groups = {};
      state.expenses.forEach(function (e) {
        var item = String(e.item || '').trim();
        if (!item) return;
        var uf = calc.unitFactor(e.unit);
        var key = item + '|' + uf.base;
        if (!groups[key]) groups[key] = { item: item, unit: uf.base, offers: {} };
        var cur = groups[key].offers[e.store];
        // 同じ店ではいちばん新しい記録を採用
        if (!cur || String(e.date) > String(cur.date)) groups[key].offers[e.store] = e;
      });
      var rows = [];
      Object.keys(groups).forEach(function (k) {
        var g = groups[k];
        var offers = Object.keys(g.offers).map(function (store) {
          var e = g.offers[store];
          var uf = calc.unitFactor(e.unit); // 元の単位で換算（kg→g, L→ml）
          var qty = Number(e.quantity) > 0 ? Number(e.quantity) : 1;
          var baseQty = qty * uf.factor;
          return {
            store: store, date: e.date, gross: e.gross, net: e.net,
            quantity: qty, unit: e.unit || g.unit, baseQty: baseQty,
            unitGross: baseQty > 0 ? e.gross / baseQty : e.gross,
            unitNet: baseQty > 0 ? (e.net != null ? e.net : e.gross) / baseQty : e.gross
          };
        }).filter(function (o) { return o.baseQty > 0; })
          .sort(function (a, b) { return a.unitGross - b.unitGross; });
        if (offers.length < 2) return;
        var best = offers[0], worst = offers[offers.length - 1];
        rows.push({
          item: g.item,
          unit: g.unit,
          offers: offers,
          best: best,
          worst: worst,
          saving: (worst.unitGross - best.unitGross) * best.baseQty,
          savingRate: worst.unitGross > 0 ? Math.round((1 - best.unitGross / worst.unitGross) * 100) : 0
        });
      });
      return rows.sort(function (a, b) { return b.savingRate - a.savingRate || b.saving - a.saving; });
    }
  };

  /* ---------------- UI ---------------- */
  function initUI() {
    var store = createStore(window.localStorage, new Date());
    var now = new Date();
    var view = 'dashboard';
    var ui = { monthFilter: 'all', search: '', chartFilter: 'all', compareFilter: 'all', netView: false };

    function $(sel) { return document.querySelector(sel); }
    function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

    var els = {
      today: $('#today-label'), overview: $('#overview-label'),
      monthTotal: $('#month-total'), monthTrend: $('#month-trend'), monthCompare: $('#month-compare'),
      yearLabel: $('#year-label'), yearTotal: $('#year-total'), budgetPercent: $('#budget-percent'), budgetBar: $('#budget-bar'),
      fixedCount: $('#fixed-count'), fixedTotal: $('#fixed-total'), fixedNext: $('#fixed-next'), subBadges: $('#sub-badges'),
      sparkline: $('#sparkline'), yAxis: $('#y-axis'), chartBars: $('#chart-bars'),
      donut: $('#donut'), donutTotal: $('#donut-total'), legend: $('#legend'),
      recent: $('#recent-list'), insightTitle: $('#insight-title'), insightBody: $('#insight-body'),
      receipts: $('#all-receipts'), monthFilter: $('#month-filter'), search: $('#receipt-search'),
      subs: $('#subscription-list'), compare: $('#compare-list'), compareFilter: $('#compare-filter'),
      demoBanner: $('#demo-banner'), sync: $('#sync-label'), toast: $('#toast'),
      catOptions: $('#category-options'), taxPreview: $('#tax-preview')
    };

    var WEEK = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
    els.today.textContent = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + WEEK[now.getDay()];
    els.overview.textContent = 'OVERVIEW / ' + now.getFullYear() + '年' + (now.getMonth() + 1) + '月';
    els.yearLabel.textContent = now.getFullYear() + '年';

    var currentKey = monthOf(iso(now));
    var prevKey = monthList(2, now)[0];

    /* ---- 画面切り替え ---- */
    var TITLES = { dashboard: 'おかえりなさい、なおひろさん。', receipts: 'レシートを確認する', subscriptions: '固定費を管理する', compare: 'おトクな買い物を探す' };
    function setView(next) {
      view = next;
      $$('.view').forEach(function (v) { v.classList.remove('active-view'); });
      var target = document.getElementById(next + '-view');
      if (target) target.classList.add('active-view');
      $$('.nav-item[data-view]').forEach(function (n) {
        n.classList.toggle('active', n.getAttribute('data-view') === next);
      });
      $('#page-title').textContent = TITLES[next] || TITLES.dashboard;
      window.scrollTo(0, 0);
    }
    $$('.nav-item[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.getAttribute('data-view')); });
    });
    $$('[data-view-link]').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.getAttribute('data-view-link')); });
    });

    function toast(msg) {
      els.toast.textContent = msg;
      els.toast.classList.add('show');
      clearTimeout(toast._t);
      toast._t = setTimeout(function () { els.toast.classList.remove('show'); }, 2600);
    }

    /* ---- ダッシュボード ---- */
    function renderStats() {
      var state = store.state;
      var cur = calc.monthTotal(state, currentKey);
      var prev = calc.monthTotal(state, prevKey);
      els.monthTotal.textContent = yen(cur);
      var diff = cur - prev;
      var pct = prev > 0 ? Math.round(Math.abs(diff) / prev * 100) : (cur > 0 ? 100 : 0);
      if (diff === 0) {
        els.monthTrend.textContent = '→ 0%';
        els.monthTrend.className = 'trend neutral';
        els.monthCompare.textContent = '先月と同じ金額です';
      } else if (diff > 0) {
        els.monthTrend.textContent = '↗ ' + pct + '%';
        els.monthTrend.className = 'trend up';
        els.monthCompare.textContent = '先月より ' + yen(diff) + ' 多い';
      } else {
        els.monthTrend.textContent = '↘ ' + pct + '%';
        els.monthTrend.className = 'trend down';
        els.monthCompare.textContent = '先月より ' + yen(-diff) + ' 少ない';
      }

      var year = calc.yearTotal(state, now.getFullYear());
      var budget = Number(state.settings.budget) || 0;
      var ratio = budget > 0 ? Math.round(year / budget * 100) : 0;
      els.yearTotal.textContent = yen(year);
      els.budgetPercent.textContent = ratio + '%';
      els.budgetBar.style.width = Math.min(ratio, 100) + '%';

      var fixed = calc.fixedSummary(state, now);
      els.fixedCount.textContent = fixed.count + '件';
      els.fixedTotal.textContent = yen(fixed.total);
      els.fixedNext.textContent = fixed.nextDay
        ? (fixed.nextIsNextMonth ? '来月' : '') + fixed.nextDay + '日' + (fixed.nextName ? '（' + fixed.nextName + '）' : '')
        : '未登録';
      els.subBadges.innerHTML = fixed.names.map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') || '<span>固定費なし</span>';

      // スパークライン（直近12か月）
      var series = calc.monthlySeries(state, 12, now, 'all');
      var max = Math.max.apply(null, series.map(function (s) { return s.total; }).concat([1]));
      els.sparkline.innerHTML = series.map(function (s) {
        var h = Math.max(6, Math.round(s.total / max * 100));
        return '<i style="height:' + h + '%"></i>';
      }).join('');
    }

    function renderChart() {
      var series = calc.monthlySeries(store.state, 6, now, ui.chartFilter);
      var max = Math.max.apply(null, series.map(function (s) { return s.total; }));
      var step = max > 0 ? Math.pow(10, Math.floor(Math.log10(max))) : 10000;
      var niceMax = Math.max(step, Math.ceil(max / step) * step);
      if (niceMax < 1000) niceMax = 1000;
      els.yAxis.innerHTML = [niceMax, Math.round(niceMax * 2 / 3), Math.round(niceMax / 3), 0]
        .map(function (v) { return '<span>' + (v >= 1000 ? '¥' + Math.round(v / 1000) + 'k' : '¥' + v) + '</span>'; }).join('');
      els.chartBars.innerHTML = series.map(function (s) {
        var h = niceMax > 0 ? Math.round(s.total / niceMax * 100) : 0;
        var cls = s.key === currentKey ? 'bar-col current' : 'bar-col';
        return '<div class="' + cls + '" title="' + yen(s.total) + '"><i style="height:' + Math.max(h, s.total > 0 ? 3 : 0) + '%"></i><b>' + s.label + '</b></div>';
      }).join('');
    }

    function renderDonut() {
      var state = store.state;
      var rows = calc.byCategory(state, currentKey);
      var total = sum(rows.map(function (r) { return r.amount; }));
      els.donutTotal.innerHTML = yen(total) + '<small>合計</small>';
      if (!total) {
        els.donut.style.background = 'conic-gradient(#eeeeeb 0 100%)';
        els.legend.innerHTML = '<div><span>今月の記録はまだありません</span></div>';
        return;
      }
      var stops = [], acc = 0;
      rows.forEach(function (r, i) {
        var from = acc / total * 100;
        acc += r.amount;
        var to = acc / total * 100;
        stops.push(catColor(r.tag, i) + ' ' + from.toFixed(2) + '% ' + to.toFixed(2) + '%');
      });
      els.donut.style.background = 'conic-gradient(' + stops.join(',') + ')';
      els.legend.innerHTML = rows.map(function (r, i) {
        return '<div><i class="dot" style="background:' + catColor(r.tag, i) + '"></i><span>' + esc(r.tag) + '</span><b>' + yen(r.amount) + '</b></div>';
      }).join('');
    }

    function renderRecent() {
      var list = store.state.expenses.slice().sort(byDateDesc).slice(0, 4);
      if (!list.length) {
        els.recent.innerHTML = '<p class="empty"><strong>まだ支出がありません</strong>右上の「＋ レシートを追加」から1件目を記録できます。</p>';
        return;
      }
      els.recent.innerHTML = list.map(function (e) {
        return '<div class="expense-row"><span class="expense-icon">' + catIcon(e.tag) + '</span><div><strong>' + esc(e.store) + '</strong><small>' + esc(e.item) + ' ・ ' + dateLabel(e.date) + '</small></div><span class="expense-price">' + yen(e.gross) + '</span></div>';
      }).join('');
    }

    function renderInsight() {
      var state = store.state;
      var foodCur = calc.totalBy(state, currentKey, function (e) { return e.tag === '食費'; });
      var foodPrev = calc.totalBy(state, prevKey, function (e) { return e.tag === '食費'; });
      var diff = foodCur - foodPrev;
      if (!foodCur && !foodPrev) {
        els.insightTitle.textContent = 'まだ記録がありません';
        els.insightBody.textContent = 'レシートを追加すると、先月との比較や買い物の傾向が出ます。';
        return;
      }
      if (diff < 0) {
        els.insightTitle.innerHTML = '先月より食費が<br><em>' + yen(-diff) + ' 少ない</em>です';
        els.insightBody.textContent = 'この調子だと今月の食費は ' + yen(foodCur) + ' で着地しそうです。価格比較で買う店を選ぶと、さらに抑えられます。';
      } else if (diff > 0) {
        els.insightTitle.innerHTML = '先月より食費が<br><em>' + yen(diff) + ' 多い</em>です';
        els.insightBody.textContent = '今月の食費は ' + yen(foodCur) + '。購入先を見直すと差が出やすい項目です。';
      } else {
        els.insightTitle.innerHTML = '食費は先月と<br><em>ほぼ同じ</em>です';
        els.insightBody.textContent = '今月の食費は ' + yen(foodCur) + ' です。';
      }
    }

    /* ---- レシート一覧 ---- */
    function renderReceipts() {
      var state = store.state;
      // 月フィルタの選択肢
      var months = {};
      state.expenses.forEach(function (e) { months[monthOf(e.date)] = true; });
      var opts = Object.keys(months).sort().reverse();
      els.monthFilter.innerHTML = '<option value="all">すべての月</option>' + opts.map(function (m) {
        var p = m.split('-');
        return '<option value="' + m + '">' + p[0] + '年' + Number(p[1]) + '月</option>';
      }).join('');
      els.monthFilter.value = opts.indexOf(ui.monthFilter) >= 0 ? ui.monthFilter : 'all';

      var q = ui.search.trim();
      var list = state.expenses.filter(function (e) {
        if (ui.monthFilter !== 'all' && monthOf(e.date) !== ui.monthFilter) return false;
        if (!q) return true;
        return (e.store + e.item + e.tag).indexOf(q) >= 0;
      }).sort(byDateDesc);

      var head = '<div class="receipt-item head"><span>支出内容</span><span>購入先</span><span>タグ</span><span>金額</span><span></span></div>';
      if (!list.length) {
        els.receipts.innerHTML = head + '<p class="empty"><strong>該当する支出がありません</strong>検索語や月を変えるか、右上から追加してください。</p>';
        return;
      }
      els.receipts.innerHTML = head + list.map(function (e) {
        var per = calc.unitPrice(e, false);
        var b = unitBasis(calc.unitFactor(e.unit).base);
        var unitNote = (Number(e.quantity) > 1 || e.unit) && per > 0
          ? ' ・ ' + e.quantity + esc(e.unit || '個') + ' ・ ' + unitYen(per * b.divisor) + esc(b.label)
          : '';
        var taxNote = '<small>' + dateLabel(e.date) + unitNote + (e.taxRate ? ' ・ 税抜 ' + yen(e.net) : '') + '</small>';
        return '<div class="receipt-item">' +
          '<span><strong>' + esc(e.item) + '</strong>' + taxNote + '</span>' +
          '<span>' + esc(e.store) + '</span>' +
          '<span><em class="tag">' + esc(e.tag) + '</em></span>' +
          '<span>' + yen(e.gross) + '</span>' +
          '<button class="row-delete" data-del="' + e.id + '" aria-label="削除">✕</button>' +
          '</div>';
      }).join('');
    }

    /* ---- 固定費 ---- */
    function renderSubs() {
      var list = store.state.subscriptions.slice().sort(function (a, b) { return a.day - b.day; });
      if (!list.length) {
        els.subs.innerHTML = '<p class="empty"><strong>固定費がまだありません</strong>サブスクや保険など、毎月ほぼ同じ金額のものを登録すると自動で記録されます。</p>';
        return;
      }
      els.subs.innerHTML = list.map(function (s) {
        return '<article class="subscription-card"><div class="service-icon">' + esc(s.icon || '?') + '</div><h3>' + esc(s.name) + '</h3><p>' + esc(s.plan || '月額利用料') + '</p><div class="cost">' + yen(s.amount) + ' <small>/ 月</small></div><footer><span>毎月' + s.day + '日に自動入力</span><span></span></footer><div class="card-actions"><button data-del-sub="' + s.id + '">この固定費を削除</button></div></article>';
      }).join('');
    }

    /* ---- 価格比較（単価） ---- */
    function renderCompare() {
      var all = calc.priceCompare(store.state);
      var rows = ui.compareFilter === 'all' ? all : all.filter(function (r) { return r.item === ui.compareFilter; });
      var opts = all.map(function (r) { return r.item; });
      els.compareFilter.innerHTML = '<option value="all">すべての商品</option>' + opts.map(function (i) {
        return '<option value="' + escAttr(i) + '">' + esc(i) + '</option>';
      }).join('');
      els.compareFilter.value = opts.indexOf(ui.compareFilter) >= 0 ? ui.compareFilter : 'all';
      $('#tax-toggle').textContent = ui.netView ? '税込価格で表示' : '税抜価格で表示';

      var head = '<div class="compare-row"><span>商品（内容量）</span><span>最安の購入先</span><span>単価</span><span>差額</span></div>';
      if (!rows.length) {
        els.compare.innerHTML = head + '<p class="empty"><strong>比較できる商品がまだありません</strong>同じ品目を2つ以上の店で記録すると、<b>内容量が違っても単価で</b>比べられます。レシート入力時に数量と単位を入れてください。</p>';
        return;
      }
      els.compare.innerHTML = head + rows.map(function (r) {
        var b = unitBasis(r.unit);
        var qtyLabel = r.best.quantity + (r.best.unit || '') + ' ' + yen(ui.netView ? r.best.net : r.best.gross);
        var offers = r.offers.map(function (o) {
          var per = unitYen((ui.netView ? o.unitNet : o.unitGross) * b.divisor);
          var mark = o === r.best ? ' best-offer' : '';
          return '<span class="offer' + mark + '">' + esc(o.store) + ' ' + o.quantity + (o.unit || '') + ' ' + yen(ui.netView ? o.net : o.gross) + ' → <b>' + per + '</b></span>';
        }).join('');
        return '<article class="compare-item">' +
          '<div class="compare-row">' +
          '<span><strong>' + esc(r.item) + '</strong><small>' + esc(qtyLabel) + ' ・ ' + esc(b.label) + '</small></span>' +
          '<span class="store"><i class="store-mark">' + esc(String(r.best.store).slice(-1)) + '</i>' + esc(r.best.store) + '</span>' +
          '<span class="unit-price">' + pricePerUnit(r, ui.netView) + '<small>' + esc(b.label) + '</small></span>' +
          '<span class="best">' + (r.savingRate > 0 ? r.savingRate + '% <i>最安</i>' : '<i>最安</i>') + '</span>' +
          '</div>' +
          '<div class="offer-list">' + offers + '</div>' +
          '</article>';
      }).join('');
    }

    /* ---- helpers ---- */
    // 表示用：g / ml は100あたり、それ以外は1あたり
    function unitBasis(unit) {
      if (unit === 'g' || unit === 'ml') return { divisor: 100, label: '100' + unit + 'あたり' };
      return { divisor: 1, label: '/' + (unit || '個') };
    }
    function unitYen(v) {
      var n = Number(v) || 0;
      if (n >= 100) return '¥' + Math.round(n).toLocaleString('ja-JP');
      if (n >= 10) return '¥' + (Math.round(n * 10) / 10).toLocaleString('ja-JP');
      return '¥' + (Math.round(n * 100) / 100).toLocaleString('ja-JP');
    }
    function pricePerUnit(row, net) {
      var b = unitBasis(row.unit);
      var raw = net ? row.best.unitNet : row.best.unitGross;
      return unitYen(raw * b.divisor);
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function escAttr(s) { return esc(s); }
    function byDateDesc(a, b) { return String(b.date).localeCompare(String(a.date)) || 0; }
    function dateLabel(d) {
      var p = String(d).split('-');
      return Number(p[1]) + '月' + Number(p[2]) + '日';
    }

    function renderAll() {
      renderStats(); renderChart(); renderDonut(); renderRecent(); renderInsight();
      renderReceipts(); renderSubs(); renderCompare();
      els.demoBanner.hidden = !store.state.expenses.some(function (e) { return e.demo; });
      var t = new Date();
      els.sync.textContent = '保存済み ' + pad2(t.getHours()) + ':' + pad2(t.getMinutes()) + '・この端末のみ';
      els.catOptions.innerHTML = store.state.categories.map(function (c) { return '<option value="' + escAttr(c) + '"></option>'; }).join('');
    }

    /* ---- モーダル ---- */
    function openModal(id) {
      var el = document.getElementById(id);
      el.hidden = false;
      document.body.style.overflow = 'hidden';
      var first = el.querySelector('input,select,button');
      if (first) setTimeout(function () { first.focus(); }, 30);
    }
    function closeModal(id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.hidden = true;
      document.body.style.overflow = '';
    }
    $$('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closeModal(b.getAttribute('data-close')); });
    });
    $$('.modal-backdrop').forEach(function (bg) {
      bg.addEventListener('click', function (ev) { if (ev.target === bg) closeModal(bg.id); });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') $$('.modal-backdrop').forEach(function (m) { if (!m.hidden) closeModal(m.id); });
    });

    var expenseForm = $('#expense-form');
    function openExpense() {
      expenseForm.reset();
      expenseForm.date.value = iso(new Date());
      expenseForm.taxRate.value = '10';
      expenseForm.quantity.value = '1';
      expenseForm.unit.value = '個';
      expenseForm.querySelector('input[value="incl"]').checked = true;
      updateTaxPreview();
      openModal('expense-modal');
    }
    function updateTaxPreview() {
      var amount = Number(expenseForm.amount.value) || 0;
      var mode = expenseForm.querySelector('input[name="taxMode"]:checked').value;
      var rate = Number(expenseForm.taxRate.value) || 0;
      var incl = toIncluded(amount, mode, rate);
      var qty = Number(expenseForm.quantity.value) > 0 ? Number(expenseForm.quantity.value) : 1;
      var unit = expenseForm.unit ? expenseForm.unit.value : '';
      var b = unitBasis(calc.unitFactor(unit).base);
      var perUnit = qty > 0 ? incl / qty : incl;
      var unitText = ' ・ 単価 ' + unitYen(perUnit * b.divisor) + b.label;
      els.taxPreview.textContent = (mode === 'excl'
        ? '税込 ' + yen(incl) + '（税 ' + yen(incl - amount) + '）'
        : '税込 ' + yen(incl) + '・税抜 ' + yen(toNet(amount, mode, rate))) + unitText + ' で保存します';
    }
    expenseForm.addEventListener('input', updateTaxPreview);
    expenseForm.addEventListener('change', updateTaxPreview);
    expenseForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var amount = Number(expenseForm.amount.value);
      if (!(amount > 0)) { toast('金額を入力してください'); expenseForm.amount.focus(); return; }
      store.addExpense({
        date: expenseForm.date.value || iso(new Date()),
        store: expenseForm.store.value,
        item: expenseForm.item.value,
        amount: amount,
        taxMode: expenseForm.querySelector('input[name="taxMode"]:checked').value,
        taxRate: expenseForm.taxRate.value,
        tag: expenseForm.tag.value || 'その他',
        quantity: expenseForm.quantity.value,
        unit: expenseForm.unit.value
      });
      closeModal('expense-modal');
      if (typeof ItemDict !== 'undefined' && ItemDict.learn) ItemDict.learn(expenseForm.item.value);
      renderAll();
      toast('支出を保存しました（この端末に保存）');
    });

    var subForm = $('#sub-form');
    subForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!(Number(subForm.amount.value) > 0)) { toast('金額を入力してください'); subForm.amount.focus(); return; }
      store.addSubscription({
        name: subForm.name.value,
        plan: subForm.plan.value,
        amount: subForm.amount.value,
        day: subForm.day.value
      });
      subForm.reset();
      subForm.day.value = '1';
      closeModal('sub-modal');
      renderAll();
      toast('固定費を登録しました。毎月自動で記録します');
    });

    $('#upload-trigger').addEventListener('click', openExpense);
    $('#upload-trigger-2').addEventListener('click', openExpense);
    $('#add-subscription').addEventListener('click', function () { openModal('sub-modal'); });
    /* ---- レシートOCR ---- */
    var ocrState = { parsed: null, selected: null };

    function ocrPhaseLabel(phase, pct) {
      if (phase === 'prep') return '画像を補正しています…';
      if (phase === 'lang') return '日本語モデムをダウンロード中… ' + pct + '%（初回のみ）'.replace('モデム', 'モデル');
      if (phase === 'init') return '読み取りエンジンを準備中…';
      if (phase === 'ocr') return '文字を読み取っています… ' + pct + '%';
      return '仕上げ中…';
    }

    function resetOcrModal() {
      ocrState.parsed = null; ocrState.selected = null;
      $('#ocr-result').hidden = true;
      $('#ocr-progress-wrap').hidden = false;
      $('#ocr-title').textContent = 'レシートを読み取っています';
      $('#ocr-bar').style.width = '0%';
      $('#ocr-status').textContent = '準備しています…';
      $('#ocr-apply').disabled = true;
      $('#ocr-lines').innerHTML = '';
      $('#ocr-text').textContent = '';
      $('#ocr-thumb').removeAttribute('src');
      $('#ocr-image').removeAttribute('src');
    }

    function renderOcrResult(parsed) {
      ocrState.parsed = parsed;
      $('#ocr-progress-wrap').hidden = true;
      $('#ocr-result').hidden = false;
      $('#ocr-title').textContent = '読み取り結果を確認';
      $('#ocr-image').src = parsed.previewUrl || '';
      $('#ocr-store').value = parsed.store || '';
      $('#ocr-date').value = parsed.date || iso(new Date());
      $('#ocr-total').value = parsed.total || '';
      $('#ocr-text').textContent = parsed.text || '（文字を認識できませんでした）';
      $('#ocr-apply').disabled = false;

      var lines = parsed.items.slice().sort(function (a, b) { return b.amount - a.amount; });
      if (!lines.length) {
        $('#ocr-lines').innerHTML = '<p class="empty">明細を自動で見つけられませんでした。合計金額を確認して、このまま入力してください（明細は後で追加できます）。</p>';
        return;
      }
      $('#ocr-lines').innerHTML = lines.map(function (it, i) {
        var meta = [];
        if (it.quantity > 1) meta.push(it.quantity + (it.unit || ''));
        var badges = '';
        if (it.corrected) {
          badges += '<small class="fix-badge" title="OCRの読み取り: ' + esc(it.rawName) + '">補正 ' + esc(it.rawName) + '→</small>';
        }
        if (it.cat) badges += '<small class="cat-chip">' + esc(it.cat) + '</small>';
        return '<button type="button" class="ocr-line" data-ocr-item="' + i + '">' +
          '<span>' + esc(it.name) + (meta.length ? '<small>' + esc(meta.join(' ')) + '</small>' : '') + badges + '</span>' +
          '<b>' + yen(it.amount) + '</b></button>';
      }).join('');
      var fixed = parsed.correctedCount || 0;
      var note = $('#ocr-dict-note');
      if (note) {
        note.hidden = !fixed;
        note.textContent = fixed ? '辞書で ' + fixed + '件の表記を補正しました（元の読み取りは「補正」をタップで確認）' : '';
      }
      $('#ocr-lines').querySelectorAll('[data-ocr-item]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var it = lines[Number(btn.getAttribute('data-ocr-item'))];
          ocrState.selected = it;
          $('#ocr-total').value = it.amount;
          $('#ocr-lines').querySelectorAll('.ocr-line').forEach(function (b2) { b2.classList.remove('selected'); });
          btn.classList.add('selected');
          toast('「' + it.name + '」を選びました');
        });
      });
    }

    function runOcr(file) {
      resetOcrModal();
      openModal('ocr-modal');
      var url = URL.createObjectURL(file);
      $('#ocr-thumb').src = url;
      if (!window.ReceiptOCR) {
        $('#ocr-status').textContent = '読み取り機能を読み込めませんでした';
        closeModal('ocr-modal');
        openExpense();
        toast('読み取り機能が使えないため、手入力に切り替えました');
        return;
      }
      window.ReceiptOCR.run(file, {
        onProgress: function (p) {
          if (p.phase === 'prep') { $('#ocr-bar').style.width = '5%'; }
          else { $('#ocr-bar').style.width = Math.max(8, p.progress) + '%'; }
          $('#ocr-status').textContent = ocrPhaseLabel(p.phase, p.progress);
        }
      }).then(function (parsed) {
        URL.revokeObjectURL(url);
        renderOcrResult(parsed);
        if (!parsed.total && !parsed.store) toast('読み取れませんでした。明るい場所で撮り直すか、手入力してください');
      }).catch(function (err) {
        URL.revokeObjectURL(url);
        closeModal('ocr-modal');
        openExpense();
        toast('読み取りに失敗しました（' + err.message + '）。手入力に切り替えます');
      });
    }

    $('#ocr-apply').addEventListener('click', function () {
      var p = ocrState.parsed;
      if (!p) return;
      var item = ocrState.selected;
      expenseForm.date.value = $('#ocr-date').value || p.date || iso(new Date());
      expenseForm.store.value = $('#ocr-store').value || p.store || '';
      expenseForm.item.value = item ? item.name : (p.items.length ? p.items.map(function (i) { return i.name; }).join('、') : 'レシート');
      expenseForm.amount.value = $('#ocr-total').value || (item ? item.amount : p.total) || '';
      expenseForm.quantity.value = item && item.quantity ? item.quantity : 1;
      expenseForm.unit.value = item && item.unit ? item.unit : '個';
      expenseForm.tag.value = item && item.cat ? item.cat : '';
      updateTaxPreview();
      closeModal('ocr-modal');
      openModal('expense-modal');
      toast('読み取り結果を入れました。内容を確認して保存してください');
    });

    $('#receipt-upload').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) runOcr(file);
      e.target.value = '';
    });

    /* ---- 一覧の操作（再描画後も効くよう委譲） ---- */
    els.receipts.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-del]');
      if (!btn) return;
      if (!window.confirm('この支出を削除しますか？')) return;
      store.removeExpense(btn.getAttribute('data-del'));
      renderAll();
      toast('削除しました');
    });
    els.subs.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-del-sub]');
      if (!btn) return;
      if (!window.confirm('この固定費を削除しますか？（過去の記録は残ります）')) return;
      store.removeSubscription(btn.getAttribute('data-del-sub'));
      renderAll();
      toast('固定費を削除しました');
    });
    els.search.addEventListener('input', function (e) { ui.search = e.target.value; renderReceipts(); });
    els.monthFilter.addEventListener('change', function (e) { ui.monthFilter = e.target.value; renderReceipts(); });
    $('#chart-filter').addEventListener('change', function (e) { ui.chartFilter = e.target.value; renderChart(); });
    els.compareFilter.addEventListener('change', function (e) { ui.compareFilter = e.target.value; renderCompare(); });
    $('#tax-toggle').addEventListener('click', function () {
      ui.netView = !ui.netView;
      renderCompare();
      toast(ui.netView ? '税抜価格で表示しています' : '税込価格で表示しています');
    });
    $('#notify-button').addEventListener('click', function () { toast('新しい通知はありません'); });

    /* ---- 設定 ---- */
    $('#open-settings').addEventListener('click', function () {
      $('#budget-form').budget.value = store.state.settings.budget || 0;
      var dc = $('#dict-count');
      if (dc) dc.textContent = '覚えた品目: ' + (typeof ItemDict !== 'undefined' ? ItemDict.learnedCount() : 0) + '件';
      renderPairs();
      openModal('settings-modal');
    });
    /* ---- 表記ゆれペアの編集 ---- */
    function renderPairs() {
      if (typeof ItemDict === 'undefined' || !ItemDict.listPairs) return;
      var data = ItemDict.listPairs();
      var stats = ItemDict.pairStats();
      $('#pair-stats').textContent = '有効 ' + stats.active + '組（うち自作 ' + stats.custom + '組 ／ 無効 ' + stats.disabled + '組）';
      $('#pair-list').innerHTML = data.active.map(function (p) {
        return '<span class="pair-chip' + (p.source === 'custom' ? ' custom' : '') + '">' + esc(p.a) + '⇄' + esc(p.b) +
          '<button type="button" data-pair-a="' + escAttr(p.a) + '" data-pair-b="' + escAttr(p.b) + '" aria-label="この組を無効にする">✕</button></span>';
      }).join('') || '<p class="form-note">有効なペアがありません</p>';

      var wrap = $('#pair-disabled-wrap');
      wrap.hidden = !data.disabled.length;
      $('#pair-disabled-count').textContent = '（' + data.disabled.length + '組）';
      $('#pair-disabled-list').innerHTML = data.disabled.map(function (k) {
        return '<span class="pair-chip">' + esc(k[0]) + '⇄' + esc(k[1]) +
          '<button type="button" data-pair-a="' + escAttr(k[0]) + '" data-pair-b="' + escAttr(k[1]) + '" aria-label="この組を戻す">↺</button></span>';
      }).join('');
    }

    $('#pair-list').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-pair-a]');
      if (!btn) return;
      ItemDict.removePair(btn.getAttribute('data-pair-a'), btn.getAttribute('data-pair-b'));
      renderPairs();
      toast('この組を無効にしました');
    });
    $('#pair-disabled-list').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-pair-a]');
      if (!btn) return;
      ItemDict.addPair(btn.getAttribute('data-pair-a'), btn.getAttribute('data-pair-b'));
      renderPairs();
      toast('この組を戻しました');
    });
    $('#pair-add-btn').addEventListener('click', function () {
      var res = ItemDict.addPair($('#pair-a').value, $('#pair-b').value);
      if (!res.ok) { toast(res.error); return; }
      $('#pair-a').value = '';
      $('#pair-b').value = '';
      renderPairs();
      toast(res.existed ? 'すでに有効な組です' : 'ペアを追加しました');
    });
    $('#pair-reset').addEventListener('click', function () {
      if (!window.confirm('追加・無効にしたペアをすべて初期状態に戻しますか？')) return;
      ItemDict.resetPairs();
      renderPairs();
      toast('ペアを初期状態に戻しました');
    });
    function renderPairTest() {
      var q = $('#pair-test-input').value;
      var out = $('#pair-test-result');
      if (!q.trim()) { out.className = 'form-note'; out.textContent = '語を入れると、どう補正されるかを表示します。'; return; }
      var r = ItemDict.explain(q);
      if (!r.correct) {
        out.className = 'form-note ok';
        out.textContent = '「' + q + '」は補正されません（辞書に十分近い語がないか、ペアが無効です）';
        return;
      }
      var why = r.diffs.length
        ? '（' + r.diffs.map(function (d) { return d.from + '→' + d.to + (d.similar ? '：登録済みペア' : '：ペア未登録'); }).join('、') + '）'
        : '';
      out.className = 'form-note' + (r.correct ? ' ng' : ' ok');
      out.textContent = '「' + q + '」→「' + r.output + '」に補正されます ／ 一致度 ' + Math.round(r.score * 100) + '%' + why;
    }
    $('#pair-test-input').addEventListener('input', renderPairTest);
    var renderPairsOrig = renderPairs;
    renderPairs = function () { renderPairsOrig(); renderPairTest(); };

    var dictClear = $('#dict-clear');
    if (dictClear) dictClear.addEventListener('click', function () {
      if (!window.confirm('覚えた品目をリセットしますか？（内蔵の辞書は残ります）')) return;
      if (typeof ItemDict !== 'undefined') ItemDict.forget();
      $('#dict-count').textContent = '覚えた品目: 0件';
      toast('覚えた品目をリセットしました');
    });
    $('#budget-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      store.setBudget($('#budget-form').budget.value);
      closeModal('settings-modal');
      renderAll();
      toast('年間予算を保存しました');
    });
    function exportJSON() {
      var blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'kakeibo-' + iso(new Date()) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      toast('JSONを書き出しました');
    }
    $('#export-data').addEventListener('click', exportJSON);
    $('#import-trigger').addEventListener('click', function () { $('#import-file').click(); });
    $('#import-file').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          store.importJSON(String(reader.result));
          closeModal('settings-modal');
          renderAll();
          toast('データを読み込みました');
        } catch (err) {
          toast('読み込めませんでした: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('#clear-demo').addEventListener('click', function () {
      store.clearDemo();
      closeModal('settings-modal');
      renderAll();
      toast('サンプルデータを削除しました');
    });
    $('#clear-demo-inline').addEventListener('click', function () {
      if (!window.confirm('サンプルデータをすべて削除しますか？')) return;
      store.clearDemo();
      renderAll();
      toast('サンプルデータを削除しました。ここから自分の記録を始められます');
    });
    $('#reset-data').addEventListener('click', function () {
      if (!window.confirm('すべてのデータを削除します。元に戻せません。よろしいですか？')) return;
      store.reset();
      closeModal('settings-modal');
      renderAll();
      toast('データをすべて削除しました');
    });

    /* ---- 初期描画 ---- */
    renderAll();
    var qview = null;
    try { qview = new URLSearchParams(location.search).get('view'); } catch (err) { qview = null; }
    if (qview && ['dashboard', 'receipts', 'subscriptions', 'compare'].indexOf(qview) >= 0) setView(qview);
    var hash = String(location.hash || '').replace('#', '');
    if (['receipts', 'subscriptions', 'compare'].indexOf(hash) >= 0) setView(hash);
    if (hash === 'new') openExpense();
    window.LedgerUI = { renderAll: renderAll, store: store, calc: calc };
  }

  /* ---------------- export for tests / console ---------------- */
  var Ledger = {
    KEY: KEY,
    createStore: createStore,
    createSeed: createSeed,
    createEmpty: createEmpty,
    normalize: normalize,
    autoPost: autoPost,
    memoryBackend: memoryBackend,
    calc: calc,
    toIncluded: toIncluded,
    toNet: toNet,
    monthList: monthList,
    yen: yen
  };
  if (typeof globalThis !== 'undefined') globalThis.Ledger = Ledger;

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
    else initUI();
  }
})();
