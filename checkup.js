/* MONEYBALL 계좌 건강검진 (P1, KR)
 * 원칙: 입력 데이터는 서버로 전송하지 않고 이 브라우저 안에서만 계산한다.
 *       analytics 이벤트에 입력 내용(종목·금액·수량 등)을 절대 싣지 않는다.
 */
(function () {
  'use strict';

  var PX = 'px/kr/';
  var GOLD = { cagr: 26.5, mdd: -26.7, label: '머니볼 전략 골든셋', note: '2016~26 백테스트 검증치' };
  var LANG = document.documentElement.getAttribute('data-lang') || 'ko';

  /* ---------------- 등급 산식·진단 기준 (페이지에 그대로 공개) ---------------- */
  var RULES = {
    alpha: { max: 40 },   // 20 + 초과수익(%p), 0~40
    pf: { max: 25 },      // (PF-0.5)/1.5 x 25, 0~25 / 청산 0건이면 중립 12.5
    mdd: { max: 20 },     // MDD 10% 이내 20점, 40% 이상 0점, 사이 선형
    beh: { max: 15 },     // 15 - 위험 3점 - 주의 1.5점
    cut: [['S', 85], ['A', 70], ['B', 55], ['C', 40], ['D', 0]]
  };
  var DX = {
    chase: { name: '추격 지수', unit: '%', warn: 10, bad: 25 },
    heat: { name: '과열 진입', unit: '%', warn: 15, bad: 35 },
    regime: { name: '외인 레짐 역행 매수', unit: '%', warn: 15, bad: 30 },
    disp: { name: '처분효과', unit: 'x', warn: 1.0, bad: 1.5 },
    conc: { name: '테마·업종 집중도', unit: '%', warn: 35, bad: 60 },
    hheat: { name: '보유 과열도', unit: '%', warn: 15, bad: 35 }
  };
  var LV_KO = { bull_strong: '강한 우호', favour: '우호', neutral: '중립', caution: '경계' };

  var I18N = { ko: {} };  // EN 토글 대비 구조만 유지 (P1은 KO 고정)
  function t(k, d) { return (I18N[LANG] && I18N[LANG][k]) || d; }

  /* ---------------- state ---------------- */
  var S = { names: null, byName: null, nameKeys: null, kospi: null, ff: null, ci: null, px: {}, mode: 'trades', rows: [], samples: null };

  /* ---------------- utils ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function num(x) { return x == null || !isFinite(x) ? '-' : Math.round(x).toLocaleString('ko-KR'); }
  function pct(x, dp, sign) {
    if (x == null || !isFinite(x)) return '-';
    var v = (x * 100).toFixed(dp == null ? 1 : dp);
    return (sign !== false && x > 0 ? '+' : '') + v + '%';
  }
  function cls(x) { return x > 0 ? 'up' : x < 0 ? 'dn' : ''; }
  function days(a, b) { return (Date.parse(b) - Date.parse(a)) / 864e5; }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function fetchJSON(u) { return fetch(u, { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function normName(s) { return String(s || '').replace(/\s+/g, '').replace(/\(주\)|㈜/g, '').toUpperCase(); }

  /* ---------------- data load ---------------- */
  var baseP = null;
  function ensureBase() {
    if (baseP) return baseP;
    baseP = Promise.all([fetchJSON(PX + '_names.json'), fetchJSON(PX + '_kospi.json'), fetchJSON(PX + '_ff.json')]).then(function (r) {
      S.names = r[0]; S.kospi = r[1]; S.ff = r[2];
      S.ci = {}; S.kospi.d.forEach(function (d, i) { S.ci[d] = i; });
      S.byName = {}; var keys = [];
      Object.keys(S.names.s).forEach(function (code) {
        var k = normName(S.names.s[code][0]);
        if (k.length >= 2 && !S.byName[k]) { S.byName[k] = code; keys.push(k); }
      });
      keys.sort(function (a, b) { return b.length - a.length; });
      S.nameKeys = keys;
      var dl = $('#ckNames'); var h = [];
      Object.keys(S.names.s).forEach(function (c) { h.push('<option value="' + esc(S.names.s[c][0]) + '">'); });
      dl.innerHTML = h.join('');
      var asof = S.kospi.asof;
      var src = $('#ckSrc'); if (src) src.innerHTML = '시세 기준일 <b>' + asof + '</b> · ' + src.innerHTML;
    });
    return baseP;
  }
  function loadPx(codes) {
    var need = codes.filter(function (c) { return c && !(c in S.px); });
    return Promise.all(need.map(function (c) {
      return fetchJSON(PX + c + '.json').then(function (j) {
        var o = S.ci[j.s]; var n = S.kospi.d.length; var c2 = new Array(n).fill(null), a2 = new Array(n).fill(0);
        if (o != null) for (var i = 0; i < j.c.length && o + i < n; i++) { c2[o + i] = j.c[i]; a2[o + i] = j.a[i]; }
        S.px[c] = { c: c2, a: a2 };
      }).catch(function () { S.px[c] = null; });
    }));
  }
  function closeAt(code, i) { var p = S.px[code]; return p && i >= 0 && i < p.c.length ? p.c[i] : null; }
  function lastClose(code) { var p = S.px[code]; if (!p) return null; for (var i = p.c.length - 1; i >= 0; i--) if (p.c[i] != null) return p.c[i]; return null; }
  function idxOnOrAfter(d) {
    var D = S.kospi.d; if (d in S.ci) return S.ci[d];
    var lo = 0, hi = D.length; while (lo < hi) { var m = (lo + hi) >> 1; if (D[m] < d) lo = m + 1; else hi = m; }
    return lo < D.length ? lo : -1;
  }
  function ma(code, i, n) { var s = 0, k = 0; for (var j = i - n; j < i; j++) { var v = closeAt(code, j); if (v != null) { s += v; k++; } } return k >= n * 0.8 ? s / k : null; }

  /* ---------------- parser ---------------- */
  var RE_TIME = /\b\d{1,2}:\d{2}(:\d{2})?\b/g;
  var RE_DATE = /(20\d{2}|\d{2})\s?[.\-\/년]\s?(\d{1,2})\s?[.\-\/월]\s?(\d{1,2})\s?일?|(?:^|[^\d,])(20\d{2})(\d{2})(\d{2})(?![\d,])/;
  var RE_MD = /(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/;
  var RE_SIDE = /(매수|매도)(?!가능|평균|단가|금액|수량|가(?!능))|\b(buy|sell)\b/i;
  var LABELS = [
    ['qty', /체결\s?수량|보유\s?수량|잔고\s?수량|매도\s?가능(?:\s?수량)?|주문\s?수량|수량|보유|잔고|qty|quantity/ig],
    ['px', /체결\s?단가|체결\s?가격?|평균\s?단가|매입\s?단가|매수\s?단가|매도\s?단가|매입\s?가|매수\s?가|매도\s?가(?!능)|평균\s?가|평단가?|주문\s?단가|단가|가격|price/ig],
    ['amt', /체결\s?금액|매입\s?금액|평가\s?금액|평가\s?손익|실현\s?손익|손익|금액|수익률|총액|amount/ig],
    ['cur', /현재\s?가|종가|시세/g],
    ['fee', /수수료|제세금|세금|fee|tax/ig],
    ['no', /번호|no\./ig]
  ];
  function findLabel(seg) {
    var best = null, bestEnd = -1;
    LABELS.forEach(function (L) {
      L[1].lastIndex = 0; var m;
      while ((m = L[1].exec(seg))) { var e = m.index + m[0].length; if (e > bestEnd) { bestEnd = e; best = { cat: L[0], text: m[0] }; } }
    });
    return best;
  }
  function inferYear(m, d) {
    var asof = S.kospi ? S.kospi.asof : new Date().toISOString().slice(0, 10);
    var y = +asof.slice(0, 4); var s = y + '-' + pad(m) + '-' + pad(d);
    return s > asof ? (y - 1) + '-' + pad(m) + '-' + pad(d) : s;
  }
  function pad(x) { x = String(+x); return x.length < 2 ? '0' + x : x; }
  function mkDate(y, m, d) { y = String(y); if (y.length === 2) y = '20' + y; if (+m < 1 || +m > 12 || +d < 1 || +d > 31) return null; return y + '-' + pad(m) + '-' + pad(d); }

  function scanLine(raw) {
    var s = ' ' + raw.replace(/ |　/g, ' ').replace(/，/g, ',').replace(/￦|₩/g, '') + ' ';
    var r = { date: null, code: null, side: null, nums: [], hasHeader: false, headerCols: null };
    s = s.replace(RE_TIME, ' ');
    var m = s.match(RE_DATE);
    if (m) {
      r.date = m[4] ? mkDate(m[4], m[5], m[6]) : mkDate(m[1], m[2], m[3]);
      if (r.date) s = s.replace(m[0], m[4] ? m[0].charAt(0).replace(/\d/, '') + ' ' : ' ');
    } else {
      var md = s.match(RE_MD);
      if (md) { r.date = inferYear(md[1], md[2]); s = s.replace(md[0], ' '); }
    }
    // 6자리 종목코드 (A005930 허용)
    var cm, reC = /(?:^|[^\d,.])A?(\d{6}|\d{5}[A-Z]|\d{4}[A-Z]\d)(?![\d,.])/g;
    while ((cm = reC.exec(s))) { if (S.names.s[cm[1]]) { r.code = cm[1]; s = s.replace(cm[0], cm[0].charAt(0).replace(/[A\d]/, '') + ' '); break; } }
    // 종목명 (가장 긴 일치)
    var ns = normName(s);
    for (var i = 0; i < S.nameKeys.length; i++) {
      var k = S.nameKeys[i];
      if (ns.indexOf(k) >= 0) {
        var code = S.byName[k];
        if (!r.code || r.code === code) { r.code = code; r.nameHit = true; }
        // 원문에서 이름 제거 (공백 무시 매칭)
        var nm = S.names.s[code][0]; var esc2 = nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '').split('').join('\\s*');
        s = s.replace(new RegExp(esc2, 'i'), ' ');
        break;
      }
    }
    var sm = s.match(RE_SIDE);
    if (sm) { var w = (sm[1] || sm[2] || '').toLowerCase(); r.side = (w === '매수' || w === 'buy') ? 'B' : 'S'; }
    // 숫자 + 라벨
    var reN = /([+\-]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(%|주|원|株)?/g, nm2, prevEnd = 0;
    while ((nm2 = reN.exec(s))) {
      var seg = s.slice(prevEnd, nm2.index); prevEnd = nm2.index + nm2[0].length;
      if (nm2[4] === '%') continue;
      var v = parseFloat(nm2[2].replace(/,/g, '') + (nm2[3] || ''));
      var lab = findLabel(seg);
      r.nums.push({ v: v, signed: !!nm2[1], suf: nm2[4] || '', cat: lab ? lab.cat : null, ltext: lab ? lab.text : '' });
    }
    // 헤더 줄 판정: 숫자 없음 + 라벨 2개 이상
    if (!r.nums.length && !r.code) {
      var toks = raw.split(/\t|\s{2,}|\|/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (toks.length < 3) toks = raw.trim().split(/\s+/);
      var cols = [], nl = 0;
      toks.forEach(function (tk) {
        if (/일자|날짜|일시|date/i.test(tk)) { nl++; return; }
        if (/종목명|종목$|name/i.test(tk)) { nl++; return; }
        if (/코드/.test(tk)) { nl++; return; }
        if (/구분|매매|side/i.test(tk)) { nl++; return; }
        var lb = findLabel(tk); if (lb) { cols.push(lb.cat); nl++; }
      });
      if (nl >= 3 && cols.length >= 2) { r.hasHeader = true; r.headerCols = cols; }
    }
    return r;
  }

  function parseText(text) {
    var lines = text.split(/\r?\n/);
    var recs = [], cur = null, lastDate = null, header = null, holdHint = 0;
    function flush() { if (cur && cur.code) recs.push(cur); else if (cur && cur.nums.length && !cur.code) recs.push(cur); cur = null; }
    function newRec() { return { date: lastDate, code: null, side: null, nums: [], header: header }; }
    lines.forEach(function (ln) {
      if (!ln.trim()) return;
      if (/보유|잔고|평가/.test(ln)) holdHint++;
      var r = scanLine(ln);
      if (r.hasHeader) { flush(); header = r.headerCols; return; }
      var hasData = r.code || r.side || r.nums.length;
      if (r.date && !hasData) { // 날짜 단독 줄
        if (cur && cur.code && (cur.nums.length || cur.side)) flush();
        lastDate = r.date; if (cur && !cur.code) cur.date = r.date; else if (!cur) { cur = newRec(); }
        return;
      }
      if (!cur) cur = newRec();
      var startNew = (r.code && cur.code) ||
        (r.date && cur.code && (cur.nums.length || cur.side)) ||
        (r.side && cur.side && cur.nums.length);
      if (startNew) {
        var keep = (!r.code && r.side) ? cur.code : null;
        flush(); cur = newRec(); if (keep) cur.code = keep;
      }
      if (r.date) { cur.date = r.date; lastDate = r.date; }
      if (r.code) cur.code = r.code;
      if (r.side) cur.side = r.side;
      r.nums.forEach(function (n) { cur.nums.push(n); });
    });
    flush();
    recs = recs.filter(function (r) { return r.code || r.nums.length >= 2; });
    var withSide = recs.filter(function (r) { return r.side; }).length;
    var mode = (recs.length && withSide >= recs.length * 0.5) ? 'trades' : (holdHint || !withSide ? 'hold' : 'trades');
    return { recs: recs, mode: mode };
  }

  function near(a, b, tol) { return Math.abs(a / b - 1) <= tol; }
  function resolveRec(r, mode) {
    var out = { date: r.date || '', code: r.code || '', side: r.side || (mode === 'trades' ? '' : null), price: null, qty: null };
    var nums = r.nums.filter(function (n) { return !n.signed; });
    // 헤더 순서 매핑 (라벨 없는 숫자에 적용)
    if (r.header) {
      var un = nums.filter(function (n) { return !n.cat; });
      if (un.length >= r.header.length) un.slice(0, r.header.length).forEach(function (n, k) { n.cat = r.header[k]; });
      else if (un.length) un.forEach(function (n, k) { n.cat = r.header[k] || null; });
    }
    function pick(cat) { var c = nums.filter(function (n) { return n.cat === cat; }); if (!c.length) return null; var p = c.filter(function (n) { return /체결|매입|평균|보유/.test(n.ltext); }); return (p[0] || c[0]); }
    var P = pick('px'), Q = pick('qty');
    if (P) out.price = P.v; if (Q) out.qty = Q.v;
    var cand = nums.filter(function (n) { return !n.cat && n !== P && n !== Q; });
    if (out.qty == null) { var qs = cand.filter(function (n) { return n.suf === '주' || n.suf === '株'; })[0]; if (qs) { out.qty = qs.v; cand = cand.filter(function (n) { return n !== qs; }); } }
    var ref = null;
    if (out.code && S.px[out.code]) {
      if (mode === 'trades' && out.date) { var i = idxOnOrAfter(out.date); ref = i >= 0 ? closeAt(out.code, i) : null; }
      if (!ref) ref = lastClose(out.code);
    }
    var amts = nums.filter(function (n) { return n.cat === 'amt'; }).map(function (n) { return n.v; }).concat(cand.map(function (n) { return n.v; }));
    if (out.price == null && cand.length) {
      var best = null;
      if (ref) {
        var lim = mode === 'trades' ? 3 : 6;
        cand.forEach(function (n) { var d = Math.abs(Math.log(n.v / ref)); if (n.v > 0 && n.v <= ref * lim && n.v >= ref / lim && (!best || d < best.d)) best = { n: n, d: d }; });
      }
      if (!best) {
        var wn = cand.filter(function (n) { return n.suf === '원'; });
        var pool = (wn.length ? wn : cand).slice().sort(function (a, b) { return b.v - a.v; });
        // 다른 두 수의 곱이면 금액으로 보고 제외
        for (var k = 0; k < pool.length; k++) {
          var isProd = cand.some(function (a) { return cand.some(function (b) { return a !== b && a !== pool[k] && b !== pool[k] && near(a.v * b.v, pool[k].v, 0.02); }); });
          if (!isProd) { best = { n: pool[k] }; break; }
        }
      }
      if (best) { out.price = best.n.v; cand = cand.filter(function (n) { return n !== best.n; }); }
    }
    if (out.qty == null && cand.length) {
      var q = cand.filter(function (n) { return n.suf === '주'; })[0];
      if (!q && out.price) q = cand.filter(function (n) { return Number.isInteger(n.v) && amts.some(function (a) { return a !== n.v && near(n.v * out.price, a, 0.015); }); })[0];
      if (!q) q = cand.filter(function (n) { return Number.isInteger(n.v) && n.v > 0 && n.suf !== '원'; }).sort(function (a, b) { return a.v - b.v; })[0];
      if (q) out.qty = q.v;
    }
    return out;
  }

  /* ---------------- preview (editable) ---------------- */
  function codeOfName(nm) { var k = normName(nm); if (S.byName[k]) return S.byName[k]; if (/^\d{6}$/.test(nm) && S.names.s[nm]) return nm; return ''; }
  function nameOf(code) { return code && S.names.s[code] ? S.names.s[code][0] : ''; }

  function rowFlag(r) {
    if (!r.code) return ['종목 확인 필요', false];
    if (!(r.price > 0)) return ['단가 확인', false];
    if (!(r.qty > 0)) return ['수량 확인', false];
    if (S.mode === 'trades') {
      if (!r.date) return ['일자 확인', false];
      if (r.side !== 'B' && r.side !== 'S') return ['매수/매도 확인', false];
      var i = idxOnOrAfter(r.date);
      if (r.date < S.kospi.d[0]) return ['시세 범위 이전', false];
      var c = i >= 0 ? closeAt(r.code, i) : null;
      if (c && !near(r.price, c, 0.30)) return ['당일 종가와 차이 큼', true];
    }
    return ['확인', true];
  }

  function renderPreview(note) {
    $('#ckPreview').hidden = false;
    document.querySelectorAll('input[name=ckmode]').forEach(function (x) { x.checked = x.value === S.mode; });
    var T = S.mode === 'trades';
    var h = '<thead><tr>' + (T ? '<th>일자</th>' : '') + '<th>종목</th>' + (T ? '<th>구분</th>' : '') +
      '<th>' + (T ? '체결단가' : '매입단가') + '</th><th>' + (T ? '체결수량' : '보유수량') + '</th>' + (T ? '' : '<th>매수일(선택)</th>') + '<th>상태</th><th></th></tr></thead><tbody>';
    S.rows.forEach(function (r, i) {
      var f = rowFlag(r);
      h += '<tr data-i="' + i + '" class="' + (f[1] ? '' : 'bad') + '">' +
        (T ? '<td class="c-date"><input type="date" data-k="date" value="' + esc(r.date) + '"></td>' : '') +
        '<td class="c-name"><input list="ckNames" data-k="name" value="' + esc(nameOf(r.code) || r.rawName || '') + '" placeholder="종목명"></td>' +
        (T ? '<td class="c-side"><select data-k="side"><option value=""></option><option value="B"' + (r.side === 'B' ? ' selected' : '') + '>매수</option><option value="S"' + (r.side === 'S' ? ' selected' : '') + '>매도</option></select></td>' : '') +
        '<td class="c-n"><input class="num" inputmode="decimal" data-k="price" value="' + (r.price != null ? num(r.price) : '') + '"></td>' +
        '<td class="c-n"><input class="num" inputmode="numeric" data-k="qty" value="' + (r.qty != null ? num(r.qty) : '') + '"></td>' +
        (T ? '' : '<td class="c-date"><input type="date" data-k="date" value="' + esc(r.date || '') + '"></td>') +
        '<td><span class="ck-flag' + (f[0] === '확인' ? ' ok' : '') + '">' + f[0] + '</span></td>' +
        '<td><button class="ck-del" data-del="' + i + '" aria-label="행 삭제">&times;</button></td></tr>';
    });
    h += '</tbody>';
    $('#ckPvTbl').innerHTML = h;
    var ok = S.rows.filter(function (r) { return rowFlag(r)[1]; }).length;
    $('#ckPvNote').innerHTML = (note ? note + ' ' : '') + '총 ' + S.rows.length + '행 중 ' + ok + '행이 분석 가능합니다. 칸을 직접 고칠 수 있고, 빨간 행은 분석에서 제외됩니다.';
  }
  function onPvInput(e) {
    var tr = e.target.closest('tr'); if (!tr) return; var r = S.rows[+tr.dataset.i]; var k = e.target.dataset.k; var v = e.target.value;
    if (k === 'name') { r.code = codeOfName(v); r.rawName = v; if (r.code) loadPx([r.code]).then(refreshFlags); }
    else if (k === 'price' || k === 'qty') { var n = parseFloat(String(v).replace(/[,원주\s]/g, '')); r[k] = isFinite(n) ? n : null; }
    else r[k] = v;
    refreshFlags();
  }
  function refreshFlags() {
    document.querySelectorAll('#ckPvTbl tbody tr').forEach(function (tr) {
      var r = S.rows[+tr.dataset.i]; if (!r) return; var f = rowFlag(r);
      tr.className = f[1] ? '' : 'bad'; var sp = tr.querySelector('.ck-flag'); sp.textContent = f[0]; sp.className = 'ck-flag' + (f[0] === '확인' ? ' ok' : '');
    });
  }

  /* ---------------- engine: 체결내역 ---------------- */
  function analyzeTrades(rows) {
    var K = S.kospi, D = K.d, N = D.length, notes = [];
    var valid = rows.filter(function (r) { return rowFlag(r)[1]; });
    var dropped = rows.length - valid.length; if (dropped) notes.push('확인되지 않은 ' + dropped + '행은 제외했습니다.');
    var tr = valid.map(function (r, k) { return { k: k, code: r.code, side: r.side, p: +r.price, q: Math.round(+r.qty), i: idxOnOrAfter(r.date), date: r.date }; })
      .filter(function (x) { return x.i >= 0; });
    if (!tr.length) return null;
    tr.sort(function (a, b) { return a.i - b.i || (a.side === b.side ? a.k - b.k : (a.side === 'B' ? -1 : 1)); });
    var i0 = tr[0].i, lots = {}, last = {}, net = 0, netArr = [], mvArr = [], closed = [], buys = [], orphan = 0, ptr = 0, buyAmt = 0;
    var lastTradeI = tr[tr.length - 1].i;
    var twr = [1], prevMV = 0, dB, dS;
    for (var i = i0; i < N; i++) {
      dB = 0; dS = 0;
      while (ptr < tr.length && tr[ptr].i === i) {
        var x = tr[ptr++]; last[x.code] = x.p;
        if (x.side === 'B') {
          var fl = buyFlags(x.code, i, x.p);
          var lot = { q: x.q, p: x.p, i: i, date: D[i], fl: fl };
          (lots[x.code] = lots[x.code] || []).push(lot); net += x.p * x.q; buyAmt += x.p * x.q; dB += x.p * x.q;
          buys.push({ code: x.code, i: i, amt: x.p * x.q, fl: fl });
        } else {
          var need = x.q, got = 0, cost = 0, dW = 0, first = null, L = lots[x.code] || [];
          while (need > 0 && L.length) {
            var lt = L[0], take = Math.min(need, lt.q);
            if (!first) first = lt;
            cost += take * lt.p; dW += take * days(lt.date, D[i]); got += take; need -= take; lt.q -= take; if (!lt.q) L.shift();
          }
          if (need > 0) orphan++;
          if (got > 0) {
            net -= x.p * got; dS += x.p * got;
            var pnl = (x.p - cost / got) * got;
            closed.push({ code: x.code, i: i, pnl: pnl, ret: pnl / cost, hold: dW / got, fl: first.fl });
          }
        }
      }
      var mv = 0, open = false;
      Object.keys(lots).forEach(function (c) { lots[c].forEach(function (l) { var px = closeAt(c, i); if (px == null) px = last[c]; mv += l.q * px; open = true; }); });
      netArr.push(net); mvArr.push(mv);
      // 시간가중수익률: 당일 매수는 장 시작 유입, 매도 대금은 장 마감 유출로 처리
      var den = prevMV + dB;
      twr.push(twr[twr.length - 1] * (den > 0 ? (mv + dS) / den : 1));
      prevMV = mv;
      if (!open && i >= lastTradeI) break;
    }
    if (orphan) notes.push('입력 기간 이전 매수분에 대한 매도 ' + orphan + '건은 보유 이력이 없어 일부 또는 전부 제외했습니다.');
    var iEnd = i0 + netArr.length - 1;
    if (iEnd < i0 + 1 && netArr.length < 2) { /* 1일치 */ }
    var C0 = Math.max.apply(null, netArr.concat([1]));
    var eq = [C0].concat(netArr.map(function (n, k) { return C0 - n + mvArr[k]; }));
    var dates = [i0 > 0 ? D[i0 - 1] : D[i0]].concat(D.slice(i0, iEnd + 1));
    var kBase = i0 > 0 ? i0 - 1 : i0;
    var kser = K.c.slice(kBase, iEnd + 1); if (i0 === 0) kser = [K.c[0]].concat(kser);
    var perf = perfOf(twr, dates), kp = perfOf(kser, dates), mwr = perfOf(eq, dates);
    // 청산 통계
    var W = closed.filter(function (c) { return c.pnl > 0; }), Lz = closed.filter(function (c) { return c.pnl < 0; });
    var gp = W.reduce(function (s, c) { return s + c.pnl; }, 0), gl = -Lz.reduce(function (s, c) { return s + c.pnl; }, 0);
    var st = {
      n: closed.length, nW: W.length, nL: Lz.length,
      pf: gl > 0 ? gp / gl : (gp > 0 ? Infinity : null),
      win: closed.length ? W.length / closed.length : null,
      payoff: (W.length && Lz.length) ? mean(W.map(function (c) { return c.ret; })) / Math.abs(mean(Lz.map(function (c) { return c.ret; }))) : null,
      realized: gp - gl
    };
    var openCodes = {}; Object.keys(lots).forEach(function (c) { if (lots[c].some(function (l) { return l.q > 0; })) openCodes[c] = 1; });
    return { mode: 'trades', perf: perf, kospi: kp, mwr: mwr, st: st, closed: closed, buys: buys, C0: C0, eq: twr, kser: kser, dates: dates, notes: notes,
      nTrades: tr.length, nCodes: Object.keys(tr.reduce(function (o, x) { o[x.code] = 1; return o; }, {})).length, open: Object.keys(openCodes).length, buyAmt: buyAmt };
  }
  function perfOf(ser, dates) {
    var a = ser[0], z = ser[ser.length - 1], pk = -Infinity, mdd = 0;
    ser.forEach(function (v) { if (v > pk) pk = v; var dd = v / pk - 1; if (dd < mdd) mdd = dd; });
    var dd = days(dates[0], dates[dates.length - 1]), cum = z / a - 1;
    return { cum: cum, cagr: dd >= 1 ? Math.pow(1 + cum, 365 / dd) - 1 : null, mdd: mdd, days: dd, start: dates[0], end: dates[dates.length - 1] };
  }
  function buyFlags(code, i, p) {
    var c1 = closeAt(code, i - 1), c2 = closeAt(code, i - 2), c6 = closeAt(code, i - 6), m20 = ma(code, i, 20);
    var lv = i >= 1 ? S.ff.levels[S.ff.l[i - 1]] : null;
    return {
      prev: (c1 != null && c2) ? c1 / c2 - 1 : null,
      gap: m20 ? p / m20 - 1 : null,
      ret5: (c1 != null && c6) ? c1 / c6 - 1 : null,
      lv: lv, bull: i >= 1 ? S.kospi.bull[i - 1] : null
    };
  }

  /* ---------------- 진단 ---------------- */
  function level(key, v) { if (v == null || !isFinite(v)) return 'na'; var R = DX[key]; return v > R.bad ? 'bad' : v > R.warn ? 'warn' : 'good'; }
  // 종목당 하나의 그룹: 업종(단일 분류) 우선, 없으면 첫 테마. 다중 소속 테마를 그대로 쓰면
  // 대형주 둘만 담아도 공통 테마(예: NFT)가 100%로 잡히는 왜곡이 생긴다.
  function groupOf(code) {
    var e = S.names.s[code]; if (!e) return '미분류';
    if (e[2] >= 0) return S.names.inds[e[2]];
    if (e[3] && e[3].length) return S.names.themes[e[3][0]];
    return '미분류';
  }
  function concentration(items) { // items: [{code, w}]
    var tot = items.reduce(function (s, x) { return s + x.w; }, 0), by = {};
    if (!tot) return null;
    items.forEach(function (x) { var g = groupOf(x.code); by[g] = (by[g] || 0) + x.w; });
    var best = null; Object.keys(by).forEach(function (k) { if (!best || by[k] > best.w) best = { name: k, w: by[k] }; });
    return best ? { name: best.name, share: best.w / tot } : { name: '-', share: 0 };
  }
  function grpRet(closed, f) { var a = closed.filter(f); return { n: a.length, avg: mean(a.map(function (c) { return c.ret; })) }; }

  function diagTrades(R) {
    var B = R.buys, out = [];
    // ① 추격
    var ev = B.filter(function (b) { return b.fl.prev != null; }), ch = ev.filter(function (b) { return b.fl.prev >= 0.10; });
    var v1 = ev.length ? ch.length / ev.length * 100 : null;
    var g1 = grpRet(R.closed, function (c) { return c.fl.prev != null && c.fl.prev >= 0.10; }), g1o = grpRet(R.closed, function (c) { return c.fl.prev != null && c.fl.prev < 0.10; });
    out.push({ key: 'chase', v: v1, lv: level('chase', v1),
      desc: '매수 전일 +10% 이상 급등한 종목을 산 비율입니다. 평가 가능 매수 ' + ev.length + '건 중 ' + ch.length + '건.' +
        (g1.n ? ' 이 매수에서 시작된 청산 거래 평균 ' + pct(g1.avg) + '(' + g1.n + '건), 그 외 ' + (g1o.n ? pct(g1o.avg) + '(' + g1o.n + '건)' : '-') + '.' : '') +
        ' 머니볼 모의투자 부검에서도 전일 급등 종목 추격 매수가 주요 손실 요인으로 확인되었습니다.',
      rx: v1 == null ? '' : v1 > DX.chase.warn ? '급등 다음 날 진입한 거래만 따로 모아 손익을 점검해 보시기 바랍니다. 전일 +10% 이상 종목은 하루 관망한다는 식의 사전 규칙이 흔히 쓰입니다.' : '전일 급등 종목 추격 매수가 드물었습니다. 현재의 진입 기준이 수치로 확인됩니다.' });
    // ② 과열 진입
    var ev2 = B.filter(function (b) { return b.fl.gap != null; }), ht = ev2.filter(function (b) { return b.fl.gap > 0.15; });
    var v2 = ev2.length ? ht.length / ev2.length * 100 : null;
    var g2 = grpRet(R.closed, function (c) { return c.fl.gap != null && c.fl.gap > 0.15; });
    out.push({ key: 'heat', v: v2, lv: level('heat', v2),
      desc: '매수가가 직전 20일 평균보다 15% 넘게 높았던 매수 비율입니다. 평가 가능 ' + ev2.length + '건 중 ' + ht.length + '건.' + (g2.n ? ' 해당 청산 거래 평균 ' + pct(g2.avg) + '(' + g2.n + '건).' : ''),
      rx: v2 == null ? '' : v2 > DX.heat.warn ? '진입 시점의 20일 평균 대비 거리를 매매 일지에 함께 기록하면 과열 구간 진입 빈도를 스스로 확인할 수 있습니다.' : '20일 평균에서 크게 벗어난 가격의 매수는 많지 않았습니다.' });
    // ③ 외인 레짐 역행
    var ev3 = B.filter(function (b) { return b.fl.lv; }), ca = ev3.filter(function (b) { return b.fl.lv === 'caution'; });
    var v3 = ev3.length ? ca.length / ev3.length * 100 : null;
    var dist = {}; ev3.forEach(function (b) { dist[b.fl.lv] = (dist[b.fl.lv] || 0) + 1; });
    var i0 = S.ci[R.dates[1]] || 0, iE = S.ci[R.dates[R.dates.length - 1]] || 0, cd = 0, tot = 0;
    for (var i = i0; i <= iE; i++) { tot++; if (S.ff.levels[S.ff.l[i]] === 'caution') cd++; }
    var bear = B.filter(function (b) { return b.fl.bull === 0; }).length;
    out.push({ key: 'regime', v: v3, lv: level('regime', v3),
      desc: '외국인 선물 레짐이 \'경계\'(분기 누적 순매수 하위 10%)인 날 이뤄진 매수 비율입니다. 같은 기간 전체 거래일 중 경계일 비중은 ' + (tot ? Math.round(cd / tot * 100) : '-') + '%였습니다. 매수일 레짐 분포: ' +
        ['bull_strong', 'favour', 'neutral', 'caution'].map(function (k) { return LV_KO[k] + ' ' + (dist[k] || 0); }).join(' · ') + '. KOSPI 200일선 아래에서의 매수 ' + bear + '건.',
      rx: v3 == null ? '' : v3 > DX.regime.warn ? '시장 수급이 불리했던 날의 신규 매수 비중이 높았습니다. 레짐이 경계일 때 신규 매수 규모를 평소보다 줄이는 규칙을 검토해 볼 만합니다.' : '외인 수급이 불리했던 날의 매수 비중은 높지 않았습니다.' });
    // ④ 처분효과
    var W = R.closed.filter(function (c) { return c.pnl > 0; }), L = R.closed.filter(function (c) { return c.pnl < 0; });
    var hw = mean(W.map(function (c) { return c.hold; })), hl = mean(L.map(function (c) { return c.hold; }));
    var v4 = (W.length && L.length && hw > 0) ? hl / hw : null;
    out.push({ key: 'disp', v: v4, lv: level('disp', v4),
      desc: '손실 거래 평균 보유 ' + (hl != null ? hl.toFixed(1) + '일' : '-') + ' ÷ 수익 거래 평균 보유 ' + (hw != null ? hw.toFixed(1) + '일' : '-') + '. 1보다 크면 손실 종목을 더 오래 들고 있었다는 뜻입니다.',
      rx: v4 == null ? '수익·손실 거래가 모두 있어야 계산됩니다.' : v4 > DX.disp.warn ? '손실 종목을 수익 종목보다 오래 보유하는 경향(처분효과)이 나타났습니다. 매수 시점에 손절 기준을 미리 적어 두는 방법이 흔히 쓰입니다.' : '손실 종목을 끌고 가는 경향은 두드러지지 않았습니다.' });
    // ⑤ 테마 집중도 (매수금액 가중)
    var cc = concentration(B.map(function (b) { return { code: b.code, w: b.amt }; }));
    var v5 = cc ? cc.share * 100 : null;
    out.push({ key: 'conc', v: v5, lv: level('conc', v5),
      desc: '매수금액 기준으로 가장 큰 업종 \'' + (cc ? esc(cc.name) : '-') + '\'가 차지한 비중입니다. 종목마다 하나의 업종으로 묶어 계산했습니다.',
      rx: v5 == null ? '' : v5 > DX.conc.warn ? '단일 업종 비중이 높으면 업종 전체 조정에 계좌가 함께 흔들립니다. 업종·테마별 비중 상한을 정해 두는 방법이 있습니다.' : '특정 업종으로의 쏠림은 크지 않았습니다.' });
    return out;
  }

  function styleTags(R, dx) {
    var tags = [], g = function (k) { return dx.filter(function (d) { return d.key === k; })[0]; };
    var B = R.buys, ev = B.filter(function (b) { return b.fl.ret5 != null; });
    var dip = ev.length ? ev.filter(function (b) { return b.fl.ret5 <= -0.05 || (b.fl.gap != null && b.fl.gap < -0.03); }).length / ev.length : 0;
    var ch = g('chase'), ht = g('heat');
    if (ch.v != null && ch.v >= 25) tags.push('급등 추격형');
    else if (ht.v != null && ht.v >= 35) tags.push('과열 진입형');
    else if (dip >= 0.5) tags.push('눌림 매수형');
    else tags.push('추세 동행형');
    var mh = median(R.closed.map(function (c) { return c.hold; }));
    if (mh == null) tags.push('장기 보유형');
    else if (mh <= 5) tags.push('단타형');
    else if (mh <= 40) tags.push('스윙형');
    else if (mh < 90) tags.push('중기 보유형');
    else tags.push('장기 보유형');
    var cc = g('conc');
    if (cc.v != null && cc.v > 60) tags.push('업종 집중형');
    else if (R.nCodes >= 10 && cc.v != null && cc.v <= 35) tags.push('분산형');
    return tags;
  }

  function gradeOf(score) { for (var k = 0; k < RULES.cut.length; k++) if (score >= RULES.cut[k][1]) return RULES.cut[k][0]; return 'D'; }
  function scoreTrades(R, dx) {
    var P = R.perf, KP = R.kospi;
    var useCagr = P.days >= 365 && P.cagr != null && KP.cagr != null;
    var ex = (useCagr ? P.cagr - KP.cagr : P.cum - KP.cum) * 100;
    var a = clamp(20 + ex, 0, 40);
    var pf = R.st.pf, b = pf == null ? 12.5 : pf === Infinity ? 25 : clamp((pf - 0.5) / 1.5 * 25, 0, 25);
    if (pf != null && R.st.n < 30) b = 12.5 + (b - 12.5) * R.st.n / 30;  // 표본 30건 미만: 중립점 쪽으로 축소
    var m = 20 * clamp((40 - Math.abs(P.mdd * 100)) / 30, 0, 1);
    var bad = dx.filter(function (d) { return d.lv === 'bad'; }).length, warn = dx.filter(function (d) { return d.lv === 'warn'; }).length;
    var c = Math.max(0, 15 - 3 * bad - 1.5 * warn);
    var tot = a + b + m + c;
    return { total: tot, grade: gradeOf(tot), parts: [['지수 대비 알파', a, 40], ['손익 구조 PF', b, 25], ['MDD 관리', m, 20], ['매매 습관', c, 15]],
      ex: ex, exBasis: useCagr ? 'CAGR 차이' : '누적수익률 차이', pfNeutral: pf == null };
  }

  /* ---------------- engine: 잔고 ---------------- */
  function analyzeHold(rows) {
    var valid = rows.filter(function (r) { return rowFlag(r)[1]; }), notes = [];
    if (rows.length - valid.length) notes.push('확인되지 않은 ' + (rows.length - valid.length) + '행은 제외했습니다.');
    var N = S.kospi.d.length, items = [];
    valid.forEach(function (r) {
      var c = lastClose(r.code), m20 = ma(r.code, N, 20), mv = c != null ? c * r.qty : r.price * r.qty;
      var di = r.date ? idxOnOrAfter(r.date) : -1;
      items.push({ code: r.code, name: nameOf(r.code), qty: +r.qty, avg: +r.price, close: c, mv: mv, cost: r.price * r.qty, ret: c != null ? c / r.price - 1 : null, gap: (c != null && m20) ? c / m20 - 1 : null,
        lv: di > 0 ? S.ff.levels[S.ff.l[di - 1]] : null, dated: di > 0 });
    });
    if (!items.length) return null;
    var tmv = items.reduce(function (s, x) { return s + x.mv; }, 0), tcost = items.reduce(function (s, x) { return s + x.cost; }, 0);
    return { mode: 'hold', items: items, mv: tmv, cost: tcost, ret: tmv / tcost - 1, notes: notes };
  }
  function diagHold(H) {
    var out = [];
    var hot = H.items.filter(function (x) { return x.gap != null && x.gap > 0.15; }).reduce(function (s, x) { return s + x.mv; }, 0);
    var evm = H.items.filter(function (x) { return x.gap != null; }).reduce(function (s, x) { return s + x.mv; }, 0);
    var v = evm ? hot / evm * 100 : null;
    out.push({ key: 'hheat', v: v, lv: level('hheat', v),
      desc: '현재가가 20일 평균보다 15% 넘게 높은 종목이 평가금액에서 차지하는 비중입니다 (시세 기준일 ' + S.kospi.asof + ').',
      rx: v == null ? '' : v > DX.hheat.warn ? '단기 과열 구간에 있는 보유 비중이 높습니다. 변동성이 커질 수 있는 구간이므로 종목별 대응 기준을 미리 정리해 두는 편이 일반적입니다.' : '단기 과열 구간에 있는 보유 비중은 높지 않습니다.' });
    var cc = concentration(H.items.map(function (x) { return { code: x.code, w: x.mv }; }));
    var v5 = cc ? cc.share * 100 : null;
    out.push({ key: 'conc', v: v5, lv: level('conc', v5),
      desc: '평가금액 기준으로 가장 큰 업종 \'' + (cc ? esc(cc.name) : '-') + '\'가 차지하는 비중입니다. 종목마다 하나의 업종으로 묶어 계산했습니다.',
      rx: v5 == null ? '' : v5 > DX.conc.warn ? '단일 업종 비중이 높으면 업종 전체 조정에 계좌가 함께 흔들립니다. 업종·테마별 비중 상한을 정해 두는 방법이 있습니다.' : '특정 업종으로의 쏠림은 크지 않습니다.' });
    var dated = H.items.filter(function (x) { return x.dated; });
    var v3 = dated.length ? dated.filter(function (x) { return x.lv === 'caution'; }).length / dated.length * 100 : null;
    out.push({ key: 'regime', v: v3, lv: level('regime', v3),
      desc: dated.length ? '매수일을 입력한 ' + dated.length + '개 종목 중 외인 선물 레짐 \'경계\'일에 산 비율입니다.' : '입력 확인 표에서 매수일을 넣으면 계산됩니다.',
      rx: v3 == null ? '' : v3 > DX.regime.warn ? '수급이 불리했던 날 매수한 비중이 높았습니다.' : '수급이 불리했던 날의 매수 비중은 높지 않았습니다.' });
    return out;
  }
  function scoreHold(dx) {
    var av = dx.filter(function (d) { return d.lv !== 'na'; });
    var sc = av.length ? mean(av.map(function (d) { return d.lv === 'good' ? 100 : d.lv === 'warn' ? 50 : 0; })) : 50;
    var g = sc >= 80 ? 'A' : sc >= 60 ? 'B' : sc >= 40 ? 'C' : 'D';
    return { total: sc, grade: g };
  }

  /* ---------------- render ---------------- */
  var DXFMT = function (d) { if (d.v == null) return '-'; return DX[d.key].unit === 'x' ? d.v.toFixed(2) + '배' : Math.round(d.v) + '%'; };
  var BADGE = { good: '양호', warn: '주의', bad: '위험', na: '산출 불가' };

  function verdictTrades(sc, R) {
    var ex = sc.ex, s = '', basis = sc.exBasis === 'CAGR 차이' ? '연환산 수익률로 ' : '';
    if (ex >= 0) s = '같은 기간 KOSPI를 ' + basis + ex.toFixed(1) + '%p 앞선 계좌였습니다.';
    else s = '같은 기간 KOSPI를 ' + basis + Math.abs(ex).toFixed(1) + '%p 밑돈 계좌였습니다.';
    if (R.perf.cagr != null && R.perf.days >= 365 && R.perf.cagr * 100 >= GOLD.cagr) s += ' 머니볼 전략 검증치(CAGR +' + GOLD.cagr + '%)도 웃돌았습니다.';
    return s;
  }

  function renderTrades(R) {
    var dx = diagTrades(R), sc = scoreTrades(R, dx), tags = styleTags(R, dx);
    var P = R.perf, KP = R.kospi, small = R.st.n < 30, short = P.days < 365;
    var lbS = small ? '<span class="ck-lbl">표본 참고용</span>' : '', lbC = short ? '<span class="ck-lbl">연환산 참고용</span>' : '';
    var root = $('#ckReport'); root.innerHTML = ''; root.hidden = false;
    var card = {
      grade: sc.grade, score: sc.total, verdict: verdictTrades(sc, R), tags: tags,
      kpis: [
        ['지수 대비', (sc.ex >= 0 ? '+' : '') + sc.ex.toFixed(1) + '%p', sc.exBasis, sc.ex],
        ['손익비 PF', R.st.pf == null ? '-' : R.st.pf === Infinity ? '손실 없음' : R.st.pf.toFixed(2), '청산 ' + R.st.n + '건', R.st.pf == null ? 0 : R.st.pf - 1],
        ['최대 낙폭', pct(P.mdd), 'KOSPI ' + pct(KP.mdd), 0]
      ],
      period: P.start + ' ~ ' + P.end, parts: sc.parts,
      note: '입력 거래 ' + R.nTrades + '건 기준' + (small ? ' · 표본 참고용' : '') + (short ? ' · 1년 미만' : '')
    };
    root.appendChild(gradeCard(card));
    if (R.notes.length) { var w = el('section', 'ck-sec'); w.innerHTML = '<div class="ck-warns">' + R.notes.map(function (n) { return '<div class="ck-warn">' + esc(n) + '</div>'; }).join('') + '</div>'; root.appendChild(w); }
    // B. 성과표
    var b = el('section', 'ck-sec');
    var pfTxt = R.st.pf == null ? '-' : R.st.pf === Infinity ? '손실 거래 없음' : R.st.pf.toFixed(2);
    b.innerHTML = '<h3>성과 3자 비교</h3><div class="ck-sub">' + P.start + ' ~ ' + P.end + ' (' + Math.round(P.days) + '일). 계좌 전체가 아닌 입력된 거래 기준으로 재구성한 수치입니다. 수익률은 보유 포지션의 일별 수익률을 이어 붙인 시간가중수익률이며(보유가 없던 날은 0%), 수수료·세금은 반영하지 않았습니다.</div>' +
      '<div class="ck-tblwrap"><table class="ck-tbl ck-cmp"><thead><tr><th></th><th class="me">내 계좌</th><th>KOSPI<br><small>같은 기간</small></th><th>' + GOLD.label + '<br><small>' + GOLD.note + '</small></th></tr></thead><tbody>' +
      '<tr><td>누적수익률</td><td class="me ' + cls(P.cum) + '">' + pct(P.cum) + '</td><td class="' + cls(KP.cum) + '">' + pct(KP.cum) + '</td><td>-</td></tr>' +
      '<tr><td>CAGR' + lbC + '</td><td class="me ' + cls(P.cagr) + '">' + pct(P.cagr) + '</td><td class="' + cls(KP.cagr) + '">' + pct(KP.cagr) + '</td><td class="up">+' + GOLD.cagr.toFixed(1) + '%</td></tr>' +
      '<tr><td>MDD</td><td class="me dn">' + pct(P.mdd) + '</td><td class="dn">' + pct(KP.mdd) + '</td><td class="dn">' + GOLD.mdd.toFixed(1) + '%</td></tr>' +
      '<tr><td>PF' + lbS + '</td><td class="me">' + pfTxt + '</td><td>-</td><td>-</td></tr>' +
      '<tr><td>승률' + lbS + '</td><td class="me">' + (R.st.win == null ? '-' : pct(R.st.win, 0, false)) + '</td><td>-</td><td>-</td></tr>' +
      '<tr><td>손익비</td><td class="me">' + (R.st.payoff == null ? '-' : R.st.payoff.toFixed(2)) + '</td><td>-</td><td>-</td></tr>' +
      '<tr><td>실현손익</td><td class="me ' + cls(R.st.realized) + '">' + num(R.st.realized) + '원</td><td>-</td><td>-</td></tr>' +
      '<tr><td>최대 투입액 대비</td><td class="me ' + cls(R.mwr.cum) + '">' + pct(R.mwr.cum) + '</td><td>-</td><td>-</td></tr>' +
      '</tbody></table></div>' + chartSVG(R) +
      '<div class="ck-sub" style="margin-top:10px">최대 투입액 대비 = (기간 중 최대 순투입액 ' + num(R.C0) + '원 + 실현·평가손익) ÷ 최대 순투입액 - 1. PF = 수익 거래 이익 합 ÷ 손실 거래 손실 합. 손익비 = 수익 거래 평균 수익률 ÷ 손실 거래 평균 손실률. 매도 1건을 청산 거래 1건으로 보고 선입선출로 매입 단가를 대응했습니다. 청산 ' + R.st.n + '건(수익 ' + R.st.nW + ' · 손실 ' + R.st.nL + '), 미청산 보유 ' + R.open + '종목은 시세 기준일 종가로 평가했습니다.</div>';
    root.appendChild(b);
    root.appendChild(dxSection(dx, '매매 습관 진단', '매수 ' + R.buys.length + '건 · 청산 ' + R.st.n + '건 기준입니다.' + (small ? ' 표본이 30건 미만이라 참고용으로 보십시오.' : '')));
  }

  function renderHold(H) {
    var dx = diagHold(H), sc = scoreHold(dx);
    var cc = dx.filter(function (d) { return d.key === 'conc'; })[0], hh = dx.filter(function (d) { return d.key === 'hheat'; })[0];
    var root = $('#ckReport'); root.innerHTML = ''; root.hidden = false;
    var tags = [];
    if (cc.v != null && cc.v > 60) tags.push('업종 집중형'); else if (H.items.length >= 10 && cc.v <= 35) tags.push('분산형');
    if (hh.v != null && hh.v > 35) tags.push('과열 보유형');
    tags.push('잔고 약식');
    root.appendChild(gradeCard({
      grade: sc.grade, score: sc.total, verdict: '보유 구성 기준 약식 진단입니다. 성과 데이터가 없어 S 등급은 부여하지 않습니다.', tags: tags,
      kpis: [['평가수익률', pct(H.ret), '시세 기준일 종가', H.ret], ['상위 업종 비중', cc.v == null ? '-' : Math.round(cc.v) + '%', '', 0], ['보유 과열도', hh.v == null ? '-' : Math.round(hh.v) + '%', '20일선 +15% 초과', 0]],
      period: S.kospi.asof + ' 기준', parts: null, note: '보유 ' + H.items.length + '종목 · 약식'
    }));
    if (H.notes.length) { var w = el('section', 'ck-sec'); w.innerHTML = '<div class="ck-warns">' + H.notes.map(function (n) { return '<div class="ck-warn">' + esc(n) + '</div>'; }).join('') + '</div>'; root.appendChild(w); }
    var t = el('section', 'ck-sec');
    t.innerHTML = '<h3>보유 현황</h3><div class="ck-sub">입력한 잔고 기준, 시세 기준일 ' + S.kospi.asof + ' 종가로 평가했습니다.</div><div class="ck-tblwrap"><table class="ck-tbl ck-hold"><thead><tr><th>종목</th><th>평가금액</th><th>비중</th><th>평가수익률</th><th>20일선 이격</th></tr></thead><tbody>' +
      H.items.slice().sort(function (a, b) { return b.mv - a.mv; }).map(function (x) {
        return '<tr><td>' + esc(x.name) + '</td><td>' + num(x.mv) + '</td><td>' + Math.round(x.mv / H.mv * 100) + '%</td><td class="' + cls(x.ret) + '">' + pct(x.ret) + '</td><td class="' + (x.gap > 0.15 ? 'dn' : '') + '">' + pct(x.gap) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    root.appendChild(t);
    root.appendChild(dxSection(dx, '보유 구성 진단', '잔고 모드에서는 성과 비교 없이 외인 레짐(매수일 입력 시)·업종 집중·보유 과열도만 진단합니다.'));
  }

  function dxSection(dx, title, sub) {
    var s = el('section', 'ck-sec');
    s.innerHTML = '<h3>' + title + '</h3><div class="ck-sub">' + sub + '</div><div class="dx">' + dx.map(function (d, k) {
      return '<div class="dx-item"><div class="dx-name">' + ('①②③④⑤⑥'.charAt(k)) + ' ' + DX[d.key].name + '<span class="dx-badge ' + d.lv + '">' + BADGE[d.lv] + '</span></div>' +
        '<div class="dx-val ' + (d.lv === 'bad' ? 'dn' : d.lv === 'good' ? 'up' : '') + '">' + DXFMT(d) + '</div>' +
        '<div class="dx-desc">' + d.desc + '</div>' + (d.rx ? '<div class="dx-rx"><b>처방</b>' + d.rx + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    return s;
  }

  function chartSVG(R) {
    var W = 860, H = 220, pL = 44, pR = 12, pT = 12, pB = 24;
    var u = R.eq.map(function (v) { return v / R.eq[0]; }), k = R.kser.map(function (v) { return v / R.kser[0]; });
    var all = u.concat(k), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); if (hi - lo < 1e-6) { hi += .01; lo -= .01; }
    var n = u.length, X = function (i) { return pL + (W - pL - pR) * (n > 1 ? i / (n - 1) : 0); }, Y = function (v) { return pT + (H - pT - pB) * (1 - (v - lo) / (hi - lo)); };
    var path = function (a) { return a.map(function (v, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(''); };
    var g = '', ticks = 4;
    for (var t = 0; t <= ticks; t++) { var v = lo + (hi - lo) * t / ticks; g += '<line x1="' + pL + '" x2="' + (W - pR) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)" stroke-width="1"/><text x="' + (pL - 6) + '" y="' + (Y(v) + 3) + '" fill="var(--mut)" font-size="10" text-anchor="end" font-family="JetBrains Mono">' + ((v - 1) * 100).toFixed(0) + '%</text>'; }
    g += '<text x="' + pL + '" y="' + (H - 6) + '" fill="var(--mut)" font-size="10" font-family="JetBrains Mono">' + R.dates[0] + '</text><text x="' + (W - pR) + '" y="' + (H - 6) + '" fill="var(--mut)" font-size="10" text-anchor="end" font-family="JetBrains Mono">' + R.dates[n - 1] + '</text>';
    return '<div class="ck-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="입력 거래 기준 계좌 가치와 KOSPI 추이">' + g +
      '<path d="' + path(k) + '" fill="none" stroke="#848D9C" stroke-width="1.5"/><path d="' + path(u) + '" fill="none" stroke="#E8C35A" stroke-width="2.2"/></svg>' +
      '<div class="ck-legend"><span><i style="background:#E8C35A"></i>내 계좌 (입력 거래 기준)</span><span><i style="background:#848D9C"></i>KOSPI</span></div></div>';
  }

  function gradeCard(c) {
    var s = el('section', 'gc'); S.card = c;
    s.innerHTML = '<div class="gc-head"><span class="gc-brand">MONEYBALL · ACCOUNT CHECKUP</span><span class="gc-date">' + esc(c.period) + '</span></div>' +
      '<div class="gc-main"><div><div class="gc-grade g-' + c.grade + '">' + c.grade + '</div><div class="gc-score"><b>' + Math.round(c.score) + '</b> / 100</div></div>' +
      '<div><p class="gc-verdict">' + esc(c.verdict) + '</p><div class="gc-tags">' + c.tags.map(function (t, i) { return '<span class="gc-tag' + (i ? ' alt' : '') + '">' + esc(t) + '</span>'; }).join('') + '</div></div></div>' +
      '<div class="gc-kpis">' + c.kpis.map(function (k) { return '<div class="gc-kpi"><div class="l">' + k[0] + '</div><div class="v ' + cls(k[3]) + '">' + esc(k[1]) + '</div><div class="s">' + esc(k[2]) + '</div></div>'; }).join('') + '</div>' +
      (c.parts ? '<div class="gc-bars">' + c.parts.map(function (p) { return '<div class="gc-bar"><span>' + p[0] + '</span><span class="t"><i style="width:' + (p[1] / p[2] * 100).toFixed(0) + '%"></i></span><span class="p">' + p[1].toFixed(1) + '/' + p[2] + '</span></div>'; }).join('') + '</div>' : '') +
      '<div class="gc-foot"><span class="gc-note">' + esc(c.note) + ' · 통계 요약이며 투자 자문이 아닙니다</span><button class="ck-btn ck-btn-sm" id="ckPng">카드 이미지 저장</button></div>';
    s.querySelector('#ckPng').addEventListener('click', savePNG);
    return s;
  }

  /* ---------------- PNG ---------------- */
  function loadImg(src) { return new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; }); }
  function savePNG() {
    var c = S.card; if (!c) return;
    var fontsP = document.fonts ? Promise.all(['700 300px "Source Serif 4"', '400 40px "Source Serif 4"', '700 40px "JetBrains Mono"', '700 30px "Pretendard Variable"'].map(function (f) { return document.fonts.load(f).catch(function () {}); })) : Promise.resolve();
    Promise.all([fontsP, loadImg('img/logo-white.svg?v=4')]).then(function (r) {
      var logo = r[1], cv = $('#ckCanvas'), x = cv.getContext('2d'), W = 1080, H = 1350;
      var bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#17140C'); bg.addColorStop(.6, '#0E0F12'); bg.addColorStop(1, '#0A0B0E');
      x.fillStyle = bg; x.fillRect(0, 0, W, H);
      var gl = x.createRadialGradient(900, 80, 10, 900, 80, 760); gl.addColorStop(0, 'rgba(232,195,90,.22)'); gl.addColorStop(1, 'rgba(232,195,90,0)');
      x.fillStyle = gl; x.fillRect(0, 0, W, H);
      x.fillStyle = 'rgba(232,195,90,.07)'; for (var gx = 30; gx < W; gx += 30) for (var gy = 30; gy < 560; gy += 30) { x.beginPath(); x.arc(gx, gy, 1.4, 0, 7); x.fill(); }
      x.strokeStyle = 'rgba(168,132,46,.8)'; x.lineWidth = 2; rr(x, 24, 24, W - 48, H - 48, 36); x.stroke();
      if (logo) x.drawImage(logo, 80, 86, 300, 300 * 40 / 243.6);
      var PF = '"Pretendard Variable", Pretendard, sans-serif', SF = '"Source Serif 4", Georgia, serif', MF = '"JetBrains Mono", monospace';
      x.textAlign = 'right'; x.fillStyle = '#EBCB6E'; x.font = '700 22px ' + MF; x.fillText('ACCOUNT CHECKUP', W - 80, 112);
      x.textAlign = 'left'; x.fillStyle = '#F2F4F8'; x.font = '700 46px ' + PF; x.fillText('계좌 건강검진', 80, 220);
      x.fillStyle = '#848D9C'; x.font = '400 24px ' + MF; x.fillText(c.period, 80, 262);
      // grade
      x.textAlign = 'center'; x.fillStyle = (c.grade === 'C' || c.grade === 'D') ? '#D9C9A0' : '#E8C35A';
      x.shadowColor = 'rgba(232,195,90,.35)'; x.shadowBlur = 60; x.font = '700 360px ' + SF; x.fillText(c.grade, 290, 640); x.shadowBlur = 0;
      x.fillStyle = '#9BA3B4'; x.font = '500 30px ' + MF; x.fillText(Math.round(c.score) + ' / 100', 290, 700);
      // verdict
      x.textAlign = 'left'; x.fillStyle = '#F2F4F8'; x.font = '400 40px ' + SF;
      var y = wrap(x, c.verdict, 520, 410, 480, 56);
      // tags
      var tx = 520; y += 30; x.font = '600 24px ' + PF;
      c.tags.forEach(function (t, i) {
        var w = x.measureText(t).width + 36; if (tx + w > W - 70) { tx = 520; y += 58; }
        x.strokeStyle = i ? '#3A4049' : '#A8842E'; x.lineWidth = 2; rr(x, tx, y, w, 44, 22); x.stroke();
        x.fillStyle = i ? '#9BA3B4' : '#EBCB6E'; x.fillText(t, tx + 18, y + 30); tx += w + 12;
      });
      // kpis
      var ky = 800, kw = (W - 160) / 3;
      x.fillStyle = 'rgba(17,18,20,.9)'; rr(x, 80, ky, W - 160, 220, 22); x.fill();
      x.strokeStyle = 'rgba(168,132,46,.5)'; x.lineWidth = 2; rr(x, 80, ky, W - 160, 220, 22); x.stroke();
      c.kpis.forEach(function (k, i) {
        var cx = 80 + kw * i + 34;
        if (i) { x.strokeStyle = 'rgba(168,132,46,.35)'; x.beginPath(); x.moveTo(80 + kw * i, ky + 30); x.lineTo(80 + kw * i, ky + 190); x.stroke(); }
        x.fillStyle = '#848D9C'; x.font = '500 24px ' + PF; x.fillText(k[0], cx, ky + 62);
        x.fillStyle = k[3] > 0 ? '#5BD893' : k[3] < 0 ? '#FF8A80' : '#F2F4F8'; x.font = '700 50px ' + MF; x.fillText(k[1], cx, ky + 134);
        x.fillStyle = '#848D9C'; x.font = '400 21px ' + PF; x.fillText(k[2], cx, ky + 176);
      });
      if (c.parts) {
        x.fillStyle = '#9BA3B4'; x.font = '500 22px ' + MF;
        x.fillText(c.parts.map(function (p) { return p[0].replace('지수 대비 ', '').replace('손익 구조 ', '').replace(' 관리', '').replace('매매 ', '') + ' ' + p[1].toFixed(1) + '/' + p[2]; }).join('  ·  '), 80, 1076);
      }
      // footer
      x.fillStyle = '#EBCB6E'; x.font = '700 30px ' + MF; x.fillText('moneyballx.com/checkup', 80, 1150);
      x.fillStyle = '#848D9C'; x.font = '400 22px ' + PF;
      x.fillText(c.note + ' · 시세 기준일 ' + S.kospi.asof, 80, 1196);
      x.fillText('입력된 거래 기록의 통계적 요약이며 투자 자문이 아닙니다.', 80, 1232);
      cv.toBlob(function (blob) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'moneyball-checkup-' + c.grade + '.png';
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      }, 'image/png');
    });
  }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function wrap(x, text, X, Y, maxW, lh) {
    var line = '', y = Y; text.split('').forEach(function (ch) { var t2 = line + ch; if (x.measureText(t2).width > maxW && line) { x.fillText(line, X, y); line = ch.trim() ? ch : ''; y += lh; } else line = t2; });
    if (line) x.fillText(line, X, y); return y;
  }

  /* ---------------- method (공개 산식) ---------------- */
  function renderMethod() {
    var th = function (k) { var R = DX[k], u = R.unit === 'x' ? '배' : '%'; return '양호 ' + R.warn + u + ' 이하 · 주의 ' + R.warn + '~' + R.bad + u + ' · 위험 ' + R.bad + u + ' 초과'; };
    $('#ckMethodBody').innerHTML =
      '<h4>종합 등급 (체결내역 모드, 100점)</h4><ul>' +
      '<li><b>지수 대비 알파 40점</b>: 20점 + 초과수익(%p), 0~40점. 기간 1년 이상이면 CAGR 차이, 1년 미만이면 누적수익률 차이로 비교합니다.</li>' +
      '<li><b>손익 구조 PF 25점</b>: (PF - 0.5) ÷ 1.5 × 25, 0~25점. PF 2.0 이상 만점, 0.5 이하 0점. 청산 거래가 없으면 중립 12.5점. 청산 30건 미만이면 표본 크기에 비례해 중립점 쪽으로 축소합니다(예: 10건이면 중립점과의 차이의 1/3만 반영).</li>' +
      '<li><b>MDD 관리 20점</b>: 최대 낙폭 10% 이내 20점, 40% 이상 0점, 사이 선형.</li>' +
      '<li><b>매매 습관 15점</b>: 15점에서 진단 항목 위험 1개당 3점, 주의 1개당 1.5점 차감.</li>' +
      '<li>등급: S 85점 이상 · A 70 · B 55 · C 40 · D 40 미만.</li></ul>' +
      '<h4>잔고 모드 약식 등급</h4><p>보유 과열도·업종 집중도·레짐 역행(매수일 입력 시) 항목을 양호 100, 주의 50, 위험 0으로 평균해 A 80 · B 60 · C 40 · D 미만으로 매깁니다. 성과 데이터가 없어 S는 부여하지 않습니다.</p>' +
      '<h4>성과 재구성</h4><p>입력된 거래만으로 계좌를 재구성합니다. 기간 중 최대 순투입액(매수 합계 - 매도 대금의 최댓값)을 원금으로 보고, 일별 평가액 = 원금 - 순투입액 + 보유 평가액으로 계산합니다. 보유분은 해당일 종가로 평가하며 수수료·세금은 반영하지 않습니다. 매도는 선입선출로 매입 단가를 대응하고, 입력 기간 이전 매수분에 대한 매도는 제외합니다. 청산 30건 미만은 표본 참고용, 기간 1년 미만의 CAGR은 연환산 참고용입니다.</p>' +
      '<h4>행동 진단 기준</h4><ul>' +
      '<li>① 추격 지수: 매수 전일 종가 상승률 +10% 이상 종목의 매수 비율. ' + th('chase') + '</li>' +
      '<li>② 과열 진입: 매수가 ÷ 직전 20일 종가 평균 - 1 이 +15% 초과인 매수 비율. ' + th('heat') + '</li>' +
      '<li>③ 외인 레짐 역행 매수: 매수 전일 기준 외국인 선물 레짐(머니볼 4단계: 강한 우호·우호·중립·경계)이 경계인 날의 매수 비율. ' + th('regime') + '</li>' +
      '<li>④ 처분효과: 손실 거래 평균 보유일 ÷ 수익 거래 평균 보유일. ' + th('disp') + '</li>' +
      '<li>⑤ 테마·업종 집중도: 종목마다 하나의 업종(업종 정보가 없으면 대표 테마)으로 묶었을 때 가장 큰 그룹의 비중(체결내역은 매수금액, 잔고는 평가금액 기준). ' + th('conc') + '</li>' +
      '<li>⑥ 보유 과열도(잔고): 현재가가 20일선 대비 +15% 초과인 보유 비중. ' + th('hheat') + '</li></ul>' +
      '<h4>비교 기준</h4><p>' + GOLD.label + ' 수치(CAGR +' + GOLD.cagr + '%, MDD ' + GOLD.mdd + '%)는 ' + GOLD.note + '로 실제 운용 성과가 아니며, 같은 기간 비교가 아닌 장기 기준선입니다.</p>';
  }

  /* ---------------- flow ---------------- */
  function busy(on) { $('#ckLoading').hidden = !on; }
  function startFromText(text) {
    if (!text.trim()) return;
    busy(true);
    ensureBase().then(function () {
      var P = parseText(text);
      S.mode = P.mode;
      var codes = P.recs.map(function (r) { return r.code; }).filter(Boolean);
      return loadPx(codes).then(function () {
        S.rows = P.recs.map(function (r) { return resolveRec(r, S.mode); });
        if (S.mode === 'hold') S.rows.forEach(function (r) { r.side = null; });
        busy(false);
        renderPreview(S.rows.length ? (S.mode === 'trades' ? '체결내역' : '잔고') + ' 형식으로 읽었습니다.' : '읽어낸 행이 없습니다. 표에 직접 입력하실 수 있습니다.');
        $('#ckPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }).catch(function (e) { busy(false); alert('데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.'); console.warn(e); });
  }
  function run() {
    busy(true);
    var codes = S.rows.map(function (r) { return r.code; }).filter(Boolean);
    loadPx(codes).then(function () {
      busy(false);
      var R = S.mode === 'trades' ? analyzeTrades(S.rows) : analyzeHold(S.rows);
      if (!R) { alert('분석 가능한 행이 없습니다. 입력 확인 표의 빨간 행을 고쳐 주십시오.'); return; }
      if (R.mode === 'trades') renderTrades(R); else renderHold(R);
      S.last = R;
      $('#ckReport').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function init() {
    renderMethod();
    document.querySelectorAll('.ck-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.ck-tab').forEach(function (x) { x.classList.toggle('on', x === b); });
        document.querySelectorAll('.ck-pane').forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
        if (b.dataset.tab === 'sample') loadSamples();
      });
    });
    $('#ckParse').addEventListener('click', function () { startFromText($('#ckText').value); });
    function manual(mode) { ensureBase().then(function () { S.mode = mode; S.rows = [0, 1, 2].map(function () { return { date: '', code: '', side: mode === 'trades' ? '' : null, price: null, qty: null }; }); renderPreview('직접 입력 모드입니다.'); }); }
    $('#ckManualTrades').addEventListener('click', function () { manual('trades'); });
    $('#ckManualHold').addEventListener('click', function () { manual('hold'); });
    $('#ckPvTbl').addEventListener('change', onPvInput);
    $('#ckPvTbl').addEventListener('click', function (e) { var d = e.target.closest('[data-del]'); if (d) { S.rows.splice(+d.dataset.del, 1); renderPreview(); } });
    $('#ckAddRow').addEventListener('click', function () { S.rows.push({ date: '', code: '', side: S.mode === 'trades' ? '' : null, price: null, qty: null }); renderPreview(); });
    document.querySelectorAll('input[name=ckmode]').forEach(function (x) { x.addEventListener('change', function () { S.mode = x.value; S.rows.forEach(function (r) { if (S.mode === 'hold') r.side = null; else if (r.side == null) r.side = ''; }); renderPreview(); }); });
    $('#ckRun').addEventListener('click', run);
    ensureBase();
  }
  function loadSamples() {
    if (S.samples) return;
    fetchJSON('checkup-samples.json?v=1').then(function (j) {
      S.samples = j; var box = $('#ckSamples'); box.innerHTML = '';
      Object.keys(j).forEach(function (k) {
        var b = el('button', 'ck-btn ck-btn-ghost', esc(j[k].label));
        b.addEventListener('click', function () { $('#ckText').value = j[k].text; document.querySelector('.ck-tab[data-tab=paste]').click(); startFromText(j[k].text); });
        box.appendChild(b);
      });
    });
  }
  // 테스트용 훅 (입력 내용을 외부로 보내지 않음)
  window.__ck = { S: S, parseText: parseText, resolveRec: resolveRec, analyzeTrades: analyzeTrades, analyzeHold: analyzeHold, diagTrades: diagTrades, scoreTrades: scoreTrades, ensureBase: ensureBase, loadPx: loadPx };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
