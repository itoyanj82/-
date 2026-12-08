/* レシートOCR（ブラウザ内・キー不要）
 * - Tesseract.js を CDN から遅延読み込み（初回だけ約13MBの日本語モデルを取得し、以後はIndexedDBにキャッシュ）
 * - 画像は読み取り前にグレースケール＋コントラスト補正＋拡大して精度を上げる
 * - 認識テキストから 店名 / 日付 / 合計 / 明細 を推定する
 * ネットワークに画像を送らない（すべて端末内で処理）
 */
(function () {
  'use strict';

  var CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
  var LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0_best';
  var tesseractPromise = null;
  var workerPromise = null;

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = CDN;
      s.async = true;
      s.onload = function () {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error('Tesseract.js を読み込めませんでした'));
      };
      s.onerror = function () { reject(new Error('OCRエンジンの取得に失敗しました（通信環境を確認してください）')); };
      document.head.appendChild(s);
    });
    return tesseractPromise;
  }

  function getWorker(onProgress) {
    var logger = function (m) {
      if (!onProgress) return;
      if (m.status === 'recognizing text') onProgress({ phase: 'ocr', progress: Math.round(m.progress * 100) });
      else if (m.status === 'loading language traineddata') onProgress({ phase: 'lang', progress: Math.round(m.progress * 100) });
      else if (m.status === 'initializing api') onProgress({ phase: 'init', progress: 0 });
    };
    if (workerPromise) return workerPromise;
    workerPromise = loadTesseract().then(function (Tesseract) {
      return Tesseract.createWorker(['jpn', 'eng'], 1, {
        langPath: LANG_PATH,
        logger: logger,
        errorHandler: function (err) { console.warn('[ocr]', err); }
      });
    }).then(function (worker) {
      return worker.setParameters({
        tessedit_pageseg_mode: '6',        // 1つのまとまりとして読む（レシート向き）
        preserve_interword_spaces: '1',
        user_defined_dpi: '300'
      }).then(function () { return worker; });
    }).catch(function (err) {
      workerPromise = null;
      throw err;
    });
    return workerPromise;
  }

  /* ---------- 画像の前処理 ---------- */
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('画像を開けませんでした')); };
      img.src = url;
    });
  }

  function preprocess(img) {
    var targetW = Math.min(2000, Math.max(1400, img.naturalWidth));
    var scale = targetW / img.naturalWidth;
    var w = Math.round(img.naturalWidth * scale);
    var h = Math.round(img.naturalHeight * scale);
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    var data = ctx.getImageData(0, 0, w, h);
    var px = data.data;
    // グレースケール + ヒストグラムからコントラストを引き伸ばす（影・黄色い照明対策）
    var hist = new Array(256).fill(0);
    var gray = new Uint8ClampedArray(w * h);
    for (var i = 0, p = 0; i < px.length; i += 4, p++) {
      var g = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
      gray[p] = g; hist[g]++;
    }
    var total = w * h, lo = 0, hi = 255, acc = 0;
    for (var v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.02) { lo = v; break; } }
    acc = 0;
    for (var v2 = 255; v2 >= 0; v2--) { acc += hist[v2]; if (acc > total * 0.02) { hi = v2; break; } }
    var range = Math.max(1, hi - lo);
    for (var j = 0; j < total; j++) {
      var nv = (gray[j] - lo) * 255 / range;
      nv = nv < 0 ? 0 : nv > 255 ? 255 : nv;
      var k = j * 4;
      px[k] = px[k + 1] = px[k + 2] = nv; px[k + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
  }

  /* ---------- テキスト解析 ---------- */
  function normalizeText(text) {
    return String(text || '')
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[，、]/g, ',')
      .replace(/／/g, '/')
      .replace(/[－−]/g, '-')
      .replace(/：/g, ':')
      .replace(/\u3000/g, ' ')
      .replace(/[．]/g, '.')
      .replace(/￥|¥/g, '¥')
      .replace(/[ \t]+/g, ' ')
      .replace(/\r/g, '');
  }

  function toNumber(s) { return Number(String(s).replace(/[^0-9.]/g, '')) || 0; }

  var TOTAL_KEYS = ['合計', 'お会計', 'お買上', '税込計', '総計', '支払'];
  var IGNORE = ['レシート', '領収書', '電話', 'TEL', 'FAX', '住所', '登録番号', 'お客様', 'ポイント', '釣', 'お預り', '預り', 'レジ', '責任者', 'T番号', 'クレジット', '現金', '電子マネー', '支払方法', '軽減税率', '対象', '小計', '消費税', '内税', '外税', '割引', '値引', '税率', '担当', '店舗', '領収'];
  var ADDRESS = /[都道府県]|[市区町村郡]\d|丁目|番地|[0-9]+\s*-\s*[0-9]+/;
  var DATE_LINE = /(20\d{2}|令和\s*\d+|R\s*\d+)[\/.年-]\s*\d{1,2}[\/.月-]\s*\d{1,2}|\d{1,2}:\d{2}/;

  function parseDate(text) {
    var t = normalizeText(text);
    var m = t.match(/(20\d{2})[\/\-.年]\s*(\d{1,2})[\/\-.月]\s*(\d{1,2})/);
    if (m) return pad(m[1]) + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = t.match(/令和\s*(\d{1,2})\s*[年.\/]\s*(\d{1,2})\s*[月.\/]\s*(\d{1,2})/);
    if (m) return (2018 + Number(m[1])) + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = t.match(/\bR\s*(\d{1,2})[.\/](\d{1,2})[.\/](\d{1,2})/);
    if (m) return (2018 + Number(m[1])) + '-' + pad(m[2]) + '-' + pad(m[3]);
    return '';
  }
  function pad(n) { return String(n).length === 1 ? '0' + n : String(n); }

  function parseStore(lines) {
    for (var i = 0; i < Math.min(lines.length, 8); i++) {
      var l = lines[i].trim();
      if (l.length < 2 || l.length > 22) continue;
      if (/[0-9]{2,}/.test(l)) continue;
      if (ADDRESS.test(l)) continue;
      if (DATE_LINE.test(l)) continue;
      if (IGNORE.some(function (w) { return l.indexOf(w) >= 0; })) continue;
      if (/^[\s\-_=*・.,:]+$/.test(l)) continue;
      return l.replace(/^[*＊\s]+/, '').replace(/\s{2,}/g, ' ');
    }
    return '';
  }

  // 「品目 数量 金額」「品目 ×2 238」「@198 牛乳」などを拾う
  function parseItems(lines) {
    var items = [];
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.length > 40) return;
      if (DATE_LINE.test(line)) return;
      if (IGNORE.some(function (w) { return line.indexOf(w) >= 0; })) return;
      if (TOTAL_KEYS.some(function (w) { return line.indexOf(w) >= 0; })) return;
      // 行末の金額（カンマ・円付きも可）
      var m = line.match(/^(.*?)[\s¥]*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{2,6})\s*円?$/);
      if (!m) return;
      var rawName = m[1];
      var amount = toNumber(m[2]);
      if (!amount || amount < 10) return;

      // 数量（×3 / 3個 など）は品目名から取り除く前に拾う
      var qty = 1, unit = '';
      var qm = rawName.match(/[×xX]\s*(\d{1,3})|(\d{1,3})\s*(個|点|本|枚|袋|パック|箱|缶|束|玉)/);
      if (qm) { qty = Number(qm[1] || qm[2]); unit = qm[3] || ''; }

      var name = rawName
        .replace(/[×xX]\s*\d{1,3}/g, '')
        .replace(/@\s*[0-9,]+/g, '')
        .replace(/^[*＊\s]+/, '')
        .replace(/[\s¥]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!name) return;

      // 内容量（200g / 1L / 500ml）は末尾から拾って単価計算に回す
      var size = null;
      var vm2 = name.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|mL|L|ℓ)\s*$/i);
      if (vm2) {
        var u = /kg/i.test(vm2[2]) ? 'kg' : /ml/i.test(vm2[2]) ? 'ml' : /^l$/i.test(vm2[2]) ? 'L' : 'g';
        size = { qty: Number(vm2[1]), unit: u, text: vm2[0].trim() };
        name = name.slice(0, vm2.index).trim();
      }
      if (!name || /^[0-9\s¥,.@-]+$/.test(name)) return;

      // 辞書で表記を補正（牛孔→牛乳、洗刹→洗剤 など）
      var fix = { name: name, corrected: false, score: 0, cat: '' };
      if (typeof ItemDict !== 'undefined' && ItemDict.correct) {
        fix = ItemDict.correct(name, { learned: true });
        if (!fix.name) fix.name = name;
      }
      var core = fix.name;
      var display = size ? (core + ' ' + size.text) : core;
      items.push({
        name: display,
        core: core,
        rawName: name,
        corrected: !!fix.corrected,
        score: fix.score || 0,
        cat: fix.cat || '',
        amount: amount,
        quantity: size ? size.qty : qty,
        unit: size ? size.unit : unit
      });
    });
    return items;
  }

  function parseTotal(lines) {
    var best = 0;
    lines.forEach(function (l) {
      var line = normalizeText(l);
      if (!TOTAL_KEYS.some(function (w) { return line.indexOf(w) >= 0; })) return;
      var nums = line.match(/[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{2,7}/g);
      if (!nums) return;
      var v = toNumber(nums[nums.length - 1]);
      if (v > best) best = v;
    });
    return best;
  }

  function parse(text) {
    var lines = normalizeText(text).split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var total = parseTotal(lines);
    var items = parseItems(lines);
    if (!total && items.length) total = Math.max.apply(null, items.map(function (i) { return i.amount; }));
    return {
      store: parseStore(lines),
      date: parseDate(text),
      total: total,
      items: items,
      correctedCount: items.filter(function (i) { return i.corrected; }).length,
      lines: lines
    };
  }

  /* ---------- 実行 ---------- */
  function run(file, hooks) {
    hooks = hooks || {};
    var progress = hooks.onProgress || function () {};
    var preview = null;
    return loadImage(file).then(function (loaded) {
      preview = loaded;
      progress({ phase: 'prep', progress: 0, previewUrl: loaded.url });
      var canvas = preprocess(loaded.img);
      var dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      if (hooks.onPreview) hooks.onPreview(dataUrl);
      return getWorker(progress).then(function (worker) {
        return worker.recognize(canvas);
      }).then(function (res) {
        var text = (res && res.data && res.data.text) || '';
        var parsed = parse(text);
        parsed.text = text;
        parsed.previewUrl = dataUrl;
        progress({ phase: 'done', progress: 100 });
        return parsed;
      });
    }).then(function (r) {
      if (preview) URL.revokeObjectURL(preview.url);
      return r;
    }, function (err) {
      if (preview) URL.revokeObjectURL(preview.url);
      throw err;
    });
  }

  window.ReceiptOCR = {
    run: run,
    parse: parse,
    normalizeText: normalizeText,
    loadTesseract: loadTesseract,
    _reset: function () { workerPromise = null; tesseractPromise = null; }
  };
})();
