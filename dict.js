/* 品目辞書（よく買う品目の補正 + 自分で覚える辞書）
 * OCRは漢字を1文字だけ崩すことが多い（牛乳→牛孔、洗剤→洗刹 など）。
 * この辞書に近い候補があれば正しい表記に置き換える。判定は必ず確認画面を通す前提。
 */
(function () {
  'use strict';

  // [正式名, よみ(ひらがな), カテゴリ, 別名/表記ゆれ...]
  var ENTRIES = [
    // ---- 食費 ----
    ['牛乳', 'ぎゅうにゅう', '食費', 'ミルク', '低脂肪乳', '成分無調整牛乳', '無調整牛乳'],
    ['卵', 'たまご', '食費', '玉子', 'たまご10個', '卵10個'],
    ['パン', 'ぱん', '食費', '食パン', 'ロールパン', '菓子パン', 'クロワッサン'],
    ['米', 'こめ', '食費', '白米', '無洗米', 'ごはん', 'お米'],
    ['コーヒー', 'こーひー', '食費', '珈琲', 'インスタントコーヒー', 'レギュラーコーヒー'],
    ['お茶', 'おちゃ', '食費', '茶', '緑茶', '麦茶', 'ほうじ茶', 'ウーロン茶'],
    ['水', 'みず', '食費', 'ミネラルウォーター', '天然水', 'おいしい水'],
    ['ビール', 'びーる', '食費', '発泡酒', '第三のビール', '缶ビール'],
    ['ジュース', 'じゅーす', '食費', 'オレンジジュース', '炭酸飲料', 'コーラ'],
    ['ヨーグルト', 'よーぐると', '食費', 'プレーンヨーグルト', '飲むヨーグルト'],
    ['チーズ', 'ちーず', '食費', 'スライスチーズ', 'プロセスチーズ', '粉チーズ'],
    ['バター', 'ばたー', '食費', 'マーガリン', '有塩バター'],
    ['豆腐', 'とうふ', '食費', '絹ごし豆腐', '木綿豆腐', '厚揚げ', '油揚げ'],
    ['納豆', 'なっとう', '食費', '小粒納豆', 'ひきわり納豆'],
    ['味噌', 'みそ', '食費', '合わせ味噌', '白味噌', '赤味噌'],
    ['醤油', 'しょうゆ', '食費', 'しょう油', '薄口醤油', '濃口醤油'],
    ['砂糖', 'さとう', '食費', '上白糖', 'グラニュー糖', '三温糖'],
    ['塩', 'しお', '食費', '食塩', '粗塩', '天然塩'],
    ['油', 'あぶら', '食費', 'サラダ油', 'ごま油', 'オリーブオイル', '天ぷら油'],
    ['うどん', 'うどん', '食費', '冷凍うどん', '乾麺うどん'],
    ['そば', 'そば', '食費', '蕎麦', '乾麺そば'],
    ['パスタ', 'ぱすた', '食費', 'スパゲッティ', 'スパゲティ', 'マカロニ'],
    ['ラーメン', 'らーめん', '食費', '即席ラーメン', 'カップ麺', '焼きそば'],
    ['肉', 'にく', '食費', '豚肉', '鶏肉', '牛肉', 'ひき肉', '挽肉', '豚バラ', '鶏むね'],
    ['魚', 'さかな', '食費', '鮭', 'サーモン', 'まぐろ', 'マグロ', 'さば', '鯖', 'えび', '海老'],
    ['キャベツ', 'きゃべつ', '食費'],
    ['レタス', 'れたす', '食費', 'サニーレタス', 'グリーンリーフ'],
    ['トマト', 'とまと', '食費', 'ミニトマト', 'プチトマト'],
    ['きゅうり', 'きゅうり', '食費', '胡瓜'],
    ['にんじん', 'にんじん', '食費', '人参'],
    ['玉ねぎ', 'たまねぎ', '食費', '玉葱', 'たまねぎ'],
    ['じゃがいも', 'じゃがいも', '食費', 'ジャガイモ', '男爵', 'メークイン'],
    ['大根', 'だいこん', '食費', 'だいこん'],
    ['白菜', 'はくさい', '食費'],
    ['ねぎ', 'ねぎ', '食費', '長ねぎ', '白ねぎ', '青ねぎ', '小ねぎ'],
    ['ピーマン', 'ぴーまん', '食費', 'パプリカ'],
    ['なす', 'なす', '食費', '茄子'],
    ['ほうれん草', 'ほうれんそう', '食費', 'ほうれんそう'],
    ['もやし', 'もやし', '食費'],
    ['しめじ', 'しめじ', '食費', 'きのこ', 'えのき', 'まいたけ', 'しいたけ'],
    ['りんご', 'りんご', '食費', '林檎', 'ふじ'],
    ['バナナ', 'ばなな', '食費'],
    ['みかん', 'みかん', '食費', '蜜柑', 'オレンジ'],
    ['いちご', 'いちご', '食費', '苺', 'イチゴ'],
    ['ぶどう', 'ぶどう', '食費', '葡萄', 'マスカット'],
    ['レモン', 'れもん', '食費'],
    ['ハム', 'はむ', '食費', 'ロースハム', '生ハム'],
    ['ソーセージ', 'そーせーじ', '食費', 'ウインナー', 'ウィンナー', 'ベーコン'],
    ['冷凍食品', 'れいとうしょくひん', '食費', '冷凍餃子', '冷凍チャーハン'],
    ['アイス', 'あいす', '食費', 'アイスクリーム', '氷菓'],
    ['菓子', 'かし', '食費', 'お菓子', 'スナック菓子', 'ポテトチップス', 'チョコ', 'チョコレート', 'クッキー', 'せんべい'],
    ['弁当', 'べんとう', '食費', 'お弁当', '幕の内弁当'],
    ['おにぎり', 'おにぎり', '食費', 'おむすび', '握り飯'],
    ['サンドイッチ', 'さんどいっち', '食費', 'サンド'],
    ['惣菜', 'そうざい', '食費', 'お惣菜', 'コロッケ', '唐揚げ', 'からあげ'],
    ['カレー', 'かれー', '食費', 'カレールー', 'レトルトカレー'],
    ['ケチャップ', 'けちゃっぷ', '食費', 'トマトケチャップ'],
    ['マヨネーズ', 'まよねーず', '食費'],
    ['ドレッシング', 'どれっしんぐ', '食費', '和風ドレッシング'],
    ['だし', 'だし', '食費', '出汁', 'だしの素', '顆粒だし', 'コンソメ'],
    ['こんぶ', 'こんぶ', '食費', '昆布', 'わかめ', '海苔', 'のり'],
    ['味噌汁', 'みそしる', '食費', '即席味噌汁'],
    ['蜂蜜', 'はちみつ', '食費', 'はちみつ'],
    ['ジャム', 'じゃむ', '食費', 'いちごジャム', 'マーマレード'],
    // ---- 日用品 ----
    ['洗剤', 'せんざい', '日用品', '洗濯洗剤', '食器用洗剤', '台所用洗剤', '液体洗剤', '粉末洗剤'],
    ['柔軟剤', 'じゅうなんざい', '日用品', 'ダウニー', 'ソフラン'],
    ['ティッシュ', 'てぃっしゅ', '日用品', '箱ティッシュ', 'ボックスティッシュ'],
    ['トイレットペーパー', 'といれっとぺーぱー', '日用品', 'トイレットペーパ', 'トイレツトペーパー'],
    ['キッチンペーパー', 'きっちんぺーぱー', '日用品', 'クッキングペーパー'],
    ['ハンドソープ', 'はんどそーぷ', '日用品', '泡ハンドソープ', '石鹸', '石けん'],
    ['シャンプー', 'しゃんぷー', '日用品', 'リンス', 'コンディショナー', 'トリートメント'],
    ['ボディソープ', 'ぼでぃそーぷ', '日用品', 'ボディーソープ', 'ボディソ-プ'],
    ['歯磨き粉', 'はみがきこ', '日用品', '歯磨き', 'ハミガキ', '歯ブラシ'],
    ['スポンジ', 'すぽんじ', '日用品', 'キッチンスポンジ', 'たわし'],
    ['ラップ', 'らっぷ', '日用品', 'サランラップ', '食品用ラップ'],
    ['アルミホイル', 'あるみほいる', '日用品', 'アルミ箔', 'ホイル'],
    ['ゴミ袋', 'ごみぶくろ', '日用品', 'ごみ袋', 'ポリ袋', 'レジ袋'],
    ['マスク', 'ますく', '日用品', '不織布マスク', 'マスク50枚'],
    ['除菌シート', 'じょきんしーと', '日用品', 'ウェットティッシュ', 'アルコールシート'],
    ['おむつ', 'おむつ', '日用品', '紙おむつ', 'パンパース', 'メリーズ'],
    ['電池', 'でんち', '日用品', '乾電池', '単三電池', '単四電池'],
    ['カミソリ', 'かみそり', '日用品', '剃刀', 'シェーバー'],
    ['洗顔', 'せんがん', '日用品', '洗顔料', '洗顔フォーム'],
    ['化粧水', 'けしょうすい', '日用品', '乳液', '美容液'],
    ['日焼け止め', 'ひやけどめ', '日用品', 'サンスクリーン', 'UVカット'],
    ['ハンドクリーム', 'はんどくりーむ', '日用品', 'クリーム'],
    ['漂白剤', 'ひょうはくざい', '日用品', 'ハイター', 'ブリーチ'],
    ['芳香剤', 'ほうこうざい', '日用品', '消臭剤', 'ファブリーズ'],
    ['殺虫剤', 'さっちゅうざい', '日用品', '虫よけ', '蚊取り'],
    // ---- その他 ----
    ['猫', 'ねこ', 'その他', 'キャットフード', '猫砂', 'ペットシート'],
    ['ドッグフード', 'どっぐふーど', 'その他', '犬', 'エサ', '餌'],
    ['薬', 'くすり', 'その他', '風邪薬', '痛み止め', '胃薬', '目薬', '絆創膏', 'ばんそうこう'],
    ['サプリ', 'さぷり', 'その他', 'サプリメント', 'ビタミン'],
    ['ガソリン', 'がそりん', 'その他', '軽油', '給油'],
    ['切手', 'きって', 'その他', 'はがき', '郵便'],
    ['バス', 'ばす', 'その他', '電車', '運賃', '交通費']
  ];

  var LEARN_KEY = 'ledgerly:itemdict';
  var memStore = {};

  function storage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (err) { /* file:// など */ }
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null; },
      setItem: function (k, v) { memStore[k] = v; },
      removeItem: function (k) { delete memStore[k]; }
    };
  }

  /* ---------- 正規化 ---------- */
  // 全角英数→半角、カタカナ→ひらがな、長音・記号・空白を除去（OCRの表記ゆれを吸収）
  function norm(s) {
    var t = String(s == null ? '' : s);
    t = t.replace(/[\uFF01-\uFF5E]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    });
    t = t.replace(/[\u30A1-\u30F6]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0x60);
    });
    t = t.replace(/[\u3099\u309A]/g, '').replace(/[\u309B\u309C]/g, '');
    t = t.replace(/[がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ]/g, function (c) {
      return 'かきくけこさしすせそたちつてとはひふへほはひふへほはひふへほう'.charAt('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ'.indexOf(c));
    });
    t = t.replace(/[\s\u3000・.,:;'"`|_*+×xX@#¥$%&()（）\[\]{}<>「」『』【】\-−–—ー~〜_/\\]/g, '');
    return t.toLowerCase();
  }

  // OCRが混同しやすい文字ペア（どちら向きでもOK）
  var BUILTIN_PAIRS = [
    '牛午', '乳孔', '乳乱', '剤刹', '剤剰', '卵卯', '卵夘', '洗冼', '洗铣',
    '塩艶', '油抽', '米来', '茶荼', '水氷', '豆荳', '魚角', '大太', '白自',
    'パバ', 'パハ', 'バハ', 'ンソ', 'ソン', 'シッ', 'ツシ', 'ロ口', '力カ', 'ニ二',
    'エ工', 'オオ', 'コユ', 'クワ', 'フワ', 'ラう', 'レし', 'タ夕', 'イィ', 'ー一',
    '糖塘', '粉紛', '紙締', '袋代', '箱筍', '本木', '枚牧', '個佃', '円丹'
  ].filter(function (p) { return p.length === 2 && p[0] !== p[1]; });

  var PAIR_KEY = 'ledgerly:similpairs';
  var pairState = null;   // { custom:[{a,b}], disabled:['牛午', ...] }
  var pairMap = null;     // 内部用の索引

  function loadPairState() {
    if (pairState) return pairState;
    var raw = null;
    try { raw = storage().getItem(PAIR_KEY); } catch (err) { raw = null; }
    var obj = null;
    try { obj = raw ? JSON.parse(raw) : null; } catch (err) { obj = null; }
    pairState = {
      custom: (obj && Array.isArray(obj.custom)) ? obj.custom.filter(function (c) {
        return c && typeof c.a === 'string' && typeof c.b === 'string' && c.a.length === 1 && c.b.length === 1 && c.a !== c.b;
      }) : [],
      disabled: (obj && Array.isArray(obj.disabled)) ? obj.disabled.filter(function (k) { return typeof k === 'string' && k.length === 2; }) : []
    };
    return pairState;
  }

  function pairKey(a, b) { return a < b ? a + b : b + a; }

  function rebuildPairMap() {
    var st = loadPairState();
    var map = {};
    BUILTIN_PAIRS.forEach(function (p) { map[pairKey(p[0], p[1])] = 'builtin'; });
    st.custom.forEach(function (c) { map[pairKey(c.a, c.b)] = 'custom'; });
    st.disabled.forEach(function (k) { delete map[k]; });
    pairMap = map;
    return map;
  }

  function savePairState() {
    try { storage().setItem(PAIR_KEY, JSON.stringify(pairState)); } catch (err) { /* noop */ }
    rebuildPairMap();
  }

  function isPair(a, b) {
    if (a === b) return true;
    if (!a || !b || a.length !== 1 || b.length !== 1) return false;
    var map = pairMap || rebuildPairMap();
    return !!map[pairKey(a, b)];
  }

  // 一覧用：現在有効なペア（内蔵＋追加）
  function listPairs() {
    var st = loadPairState();
    var map = pairMap || rebuildPairMap();
    var out = [];
    Object.keys(map).forEach(function (k) {
      out.push({ a: k[0], b: k[1], source: map[k] === 'custom' ? 'custom' : 'builtin' });
    });
    out.sort(function (x, y) { return (x.a + x.b).localeCompare(y.a + y.b, 'ja'); });
    return { active: out, disabled: st.disabled.slice() };
  }

  function addPair(a, b) {
    a = String(a || '').trim(); b = String(b || '').trim();
    if (a.length !== 1 || b.length !== 1 || a === b) return { ok: false, error: '1文字ずつ、違う文字を入れてください' };
    var st = loadPairState();
    var k = pairKey(a, b);
    // 無効リストに入っていたら復活させる
    var di = st.disabled.indexOf(k);
    if (di >= 0) st.disabled.splice(di, 1);
    var exists = BUILTIN_PAIRS.some(function (p) { return pairKey(p[0], p[1]) === k; }) ||
      st.custom.some(function (c) { return pairKey(c.a, c.b) === k; });
    if (!exists) st.custom.push({ a: a, b: b });
    savePairState();
    return { ok: true, existed: exists };
  }

  function removePair(a, b) {
    a = String(a || '').trim(); b = String(b || '').trim();
    var st = loadPairState();
    var k = pairKey(a, b);
    var ci = -1;
    st.custom.forEach(function (c, i) { if (pairKey(c.a, c.b) === k) ci = i; });
    if (ci >= 0) st.custom.splice(ci, 1);
    var isBuiltin = BUILTIN_PAIRS.some(function (p) { return pairKey(p[0], p[1]) === k; });
    if (isBuiltin && st.disabled.indexOf(k) === -1) st.disabled.push(k);
    savePairState();
    return { ok: true };
  }

  function resetPairs() {
    loadPairState();
    pairState = { custom: [], disabled: [] };
    savePairState();
    return { ok: true };
  }

  function pairStats() {
    var st = loadPairState();
    return { active: listPairs().active.length, custom: st.custom.length, disabled: st.disabled.length, builtin: BUILTIN_PAIRS.length };
  }

  // この語がどう補正されるかを試す（設定画面の動作確認用）
  function explain(input) {
    var parts = splitSize(input);
    var core = parts.core || String(input || '');
    var res = correct(core, { learned: true });
    var key = norm(core);
    var cand = norm(res.entry ? res.entry.name : '');
    var diffs = [];
    if (key && cand && key.length === cand.length) {
      for (var i = 0; i < key.length; i++) {
        if (key[i] !== cand[i]) diffs.push({ at: i, from: core[i] || key[i], to: (res.entry.name || '')[i] || cand[i], similar: isPair(key[i], cand[i]) });
      }
    }
    return {
      input: String(input || ''),
      output: res.corrected ? (parts.size ? res.name + ' ' + parts.size : res.name) : String(input || ''),
      correct: res.corrected,
      name: res.name,
      score: Math.round((res.score || 0) * 100) / 100,
      cat: res.cat || '',
      diffs: diffs,
      pairBlocked: diffs.length === 1 && !diffs[0].similar
    };
  }

  function charSimilar(a, b) { return isPair(a, b); }

  /* ---------- 類似度 ---------- */
  function lev(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = new Array(n + 1), cur = new Array(n + 1), i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[n];
  }
  function bigrams(s) {
    var out = [], i;
    if (s.length < 2) return s ? [s] : [];
    for (i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }
  function dice(a, b) {
    var A = bigrams(a), B = bigrams(b);
    if (!A.length || !B.length) return a === b ? 1 : 0;
    var pool = B.slice(), hit = 0;
    A.forEach(function (g) {
      var idx = pool.indexOf(g);
      if (idx >= 0) { hit++; pool.splice(idx, 1); }
    });
    return (2 * hit) / (A.length + B.length);
  }
  function posMatch(a, b) {
    var n = Math.max(a.length, b.length) || 1, hit = 0;
    for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] === b[i]) hit++;
    return hit / n;
  }
  function score(a, b) {
    var max = Math.max(a.length, b.length) || 1;
    var edit = 1 - lev(a, b) / max;
    var base = 0.45 * posMatch(a, b) + 0.35 * dice(a, b) + 0.20 * edit;
    // 長さが同じで、違う文字がすべて「紛らわしいペア」なら加点
    if (a.length === b.length) {
      var allSimilar = true, diff = 0;
      for (var i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) { diff++; if (!charSimilar(a[i], b[i])) { allSimilar = false; break; } }
      }
      if (diff > 0 && allSimilar) base += 0.35;
    }
    return base;
  }

  /* ---------- 辞書の索引 ---------- */
  var index = null;
  function buildIndex() {
    if (index) return index;
    index = [];
    ENTRIES.forEach(function (row) {
      var name = row[0], kana = row[1], cat = row[2], aliases = row.slice(3);
      var terms = [name, kana].concat(aliases);
      var seen = {};
      terms.forEach(function (t) {
        var key = norm(t);
        if (!key || seen[key]) return;
        seen[key] = 1;
        index.push({ key: key, name: name, cat: cat, term: t });
      });
    });
    return index;
  }

  function learnedList() {
    var raw = storage().getItem(LEARN_KEY);
    if (!raw) return [];
    try {
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return [];
      return Object.keys(obj).sort(function (a, b) { return (obj[b] || 0) - (obj[a] || 0); });
    } catch (err) { return []; }
  }

  /* ---------- 補正 ---------- */
  function correct(input, options) {
    var opts = options || {};
    var result = { name: String(input == null ? '' : input), original: String(input == null ? '' : input), corrected: false, score: 0, cat: '', entry: null };
    var key = norm(input);
    if (!key) return result;

    var best = null;

    // 1) 完全一致（よみ・別名含む）
    buildIndex().forEach(function (row) {
      if (row.key === key && !best) best = { name: row.name, cat: row.cat, score: 1, exact: true, term: row.term };
    });
    // 完全一致でも、入力が正式名を含む複合語（牛肉・食パン など）は書き換えない。
    // 表記の正しさより情報量を優先し、カテゴリ推定だけ行う。
    if (best && best.exact && best.term) {
      var canon = norm(best.name);
      if (canon && key !== canon && key.length > canon.length && key.indexOf(canon) >= 0) {
        result.cat = best.cat || '';
        result.score = 1;
        result.entry = null;
        result.corrected = false;
        return result;
      }
    }

    if (!best) {
      // 2) 類似一致
      buildIndex().forEach(function (row) {
        if (Math.abs(row.key.length - key.length) > Math.max(2, key.length * 0.6)) return;
        var s = score(key, row.key);
        if (!best || s > best.score) best = { name: row.name, cat: row.cat, score: s, term: row.term };
      });
      // 2-2) 学習した品目（自分が過去に保存した表記）は少し優遇
      if (opts.learned !== false) {
        learnedList().forEach(function (name) {
          var lk = norm(name);
          if (!lk || Math.abs(lk.length - key.length) > Math.max(2, key.length * 0.6)) return;
          var s = score(key, lk) + 0.04;
          if (s >= 0.80 && (!best || s > best.score)) best = { name: name, cat: '', score: s, learned: true };
        });
      }
    }

    // 3) 短い漢字語（2〜3文字）は「1文字違い＋その文字が紛らわしいペア」なら補正（OCRの1画崩れ対策）
    if (best && key.length <= 3 && best.score < 0.68) {
      var cand = norm(best.name);
      if (cand.length === key.length && lev(key, cand) === 1) {
        var diffAt = -1;
        for (var i = 0; i < cand.length; i++) if (key[i] !== cand[i]) { diffAt = i; break; }
        if (diffAt >= 0 && charSimilar(key[diffAt], cand[diffAt])) best.score = 0.72;
      }
    }

    if (!best) return result;

    // 正式名を含む複合語（パン粉・食パン など）は、類似スコアが高くても書き換えない
    // （元の語の方が情報量が多いため）
    if (!best.exact) {
      var canon2 = norm(best.name);
      if (canon2.length >= 2 && key.length > canon2.length && key.indexOf(canon2) >= 0) return result;
    }

    var threshold = best.exact ? 0 : (key.length <= 3 ? 0.65 : 0.68);
    if (best.exact || best.score >= threshold) {
      result.name = best.name;
      result.cat = best.cat || '';
      result.score = best.score;
      result.entry = best;
      result.corrected = norm(best.name) !== key;
      return result;
    }
    return result;
  }

  /* ---------- 学習（自分が保存した品目名を覚える） ---------- */
  function learn(name) {
    var key = String(name || '').trim();
    if (!key || key.length > 24) return false;
    // 数字だけ・記号だけは覚えない
    if (/^[0-9\s.,¥-]+$/.test(key)) return false;
    var s = storage();
    var obj = {};
    try { obj = JSON.parse(s.getItem(LEARN_KEY) || '{}') || {}; } catch (err) { obj = {}; }
    obj[key] = (Number(obj[key]) || 0) + 1;
    // 上限300件（古いものは落とす）
    var keys = Object.keys(obj);
    if (keys.length > 300) {
      keys.sort(function (a, b) { return (obj[a] || 0) - (obj[b] || 0); });
      keys.slice(0, keys.length - 300).forEach(function (k) { delete obj[k]; });
    }
    try { s.setItem(LEARN_KEY, JSON.stringify(obj)); } catch (err) { return false; }
    return true;
  }
  function forget() {
    try { storage().removeItem(LEARN_KEY); } catch (err) { /* noop */ }
  }
  function learnedCount() { return learnedList().length; }

  // 品目の表記から「内容量」「数量」を分離（補正の前に取り除く）
  function splitSize(name) {
    var t = String(name || '');
    var vol = t.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|mL|L|ℓ|枚|個|本|袋|パック|箱|缶|束)\s*$/i);
    if (!vol) return { core: t.trim(), size: '' };
    return { core: t.slice(0, vol.index).trim(), size: vol[0].trim() };
  }

  function correctItemName(name, options) {
    var parts = splitSize(name);
    var core = parts.core || parts.size;
    var res = correct(parts.core || '', options);
    var display = (res.name || parts.core || '').trim();
    if (parts.size) display = (display + ' ' + parts.size).trim();
    return {
      name: display,
      core: res.name,
      size: parts.size,
      original: String(name == null ? '' : name),
      corrected: res.corrected,
      score: res.score,
      cat: res.cat
    };
  }

  var api = {
    entries: ENTRIES,
    correct: correct,
    correctItemName: correctItemName,
    splitSize: splitSize,
    learn: learn,
    forget: forget,
    learnedList: learnedList,
    learnedCount: learnedCount,
    norm: norm,
    score: score,
    isPair: isPair,
    listPairs: listPairs,
    addPair: addPair,
    removePair: removePair,
    resetPairs: resetPairs,
    pairStats: pairStats,
    explain: explain,
    builtinPairs: function () { return BUILTIN_PAIRS.slice(); },
    _index: buildIndex
  };

  if (typeof window !== 'undefined') window.ItemDict = api;
  if (typeof globalThis !== 'undefined') globalThis.ItemDict = api;
})();
