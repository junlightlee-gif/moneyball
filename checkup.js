/* MONEYBALL 계좌 건강검진 (P2: KR·US 혼합, D 섹션 '머니볼 전략이었다면')
 * 원칙: 입력 데이터는 서버로 전송하지 않고 이 브라우저 안에서만 계산한다.
 *       analytics 이벤트에 입력 내용(종목·금액·수량 등)을 절대 싣지 않는다.
 */
(function () {
  'use strict';

  // 시세(px)는 Cloudflare R2(px.moneyballx.com)에서 받는다(주 1회 갱신). 실패하면 1회 재시도 후 안내 문구
  var PXR = 'https://px.moneyballx.com/';
  var PX_FAIL = '시세 서버에 잠시 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  var PX = 'kr/', PXU = 'us/';
  var GOLDS = {
    KR: { cagr: 26.5, mdd: -26.7, label: '머니볼 KR 골든셋', note: '2016~26 백테스트 검증치' },
    US: { cagr: 17.6, mdd: -21.4, label: '머니볼 US 골든셋', note: '2012~26 백테스트 검증치' }
  };
  var GOLD = GOLDS.KR;
  var BENCH = { KR: 'KOSPI', US: 'S&P 500', MIX: '혼합 지수' };
  var MKNAME = { KR: '한국', US: '미국', MIX: '합산' };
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
    chase: { name: '추격 지수', unit: '%', warn: 10, bad: 25, easy: '급등한 다음 날 따라 산 비율',
      why: '전날 크게 오른 종목은 이미 비싸게 사는 셈이라, 조금만 밀려도 손실이 커지기 쉬워요.' },
    heat: { name: '과열 진입', unit: '%', warn: 15, bad: 35, easy: '평소보다 많이 오른 가격에 산 비율',
      why: '최근 평균보다 훨씬 높은 가격에 사면, 주가가 평균 쪽으로 돌아오는 조정만으로도 손실이 나기 쉬워요.' },
    regime: { name: '외인 레짐 역행 매수', unit: '%', warn: 15, bad: 30, easy: '시장 분위기가 나쁠 때 산 비율',
      why: '시장 전체가 약할 때는 좋은 종목도 함께 끌려 내려가는 경우가 많아요.' },
    disp: { name: '처분효과', unit: 'x', warn: 1.0, bad: 1.5, easy: '손실 종목을 더 오래 들고 가는 경향',
      why: '수익 종목은 빨리 팔고 손실 종목은 버티면, 작게 벌고 크게 잃는 구조가 만들어져요.' },
    conc: { name: '테마·업종 집중도', unit: '%', warn: 35, bad: 60, easy: '한 업종에 얼마나 몰려 있는지',
      why: '한 업종에 몰려 있으면 그 업종이 꺾일 때 계좌 전체가 같이 흔들려요.' },
    hheat: { name: '보유 과열도', unit: '%', warn: 15, bad: 35, easy: '지금 단기에 많이 오른 종목의 비중',
      why: '단기에 많이 오른 종목은 되돌림(조정) 폭도 커지기 쉬워요.' }
  };
  // 종합 등급의 상대적 의미 (등급 카드 안에 바로 보여 줌)
  var GMEAN = {
    trades: [['S', '85점 이상', '지수를 크게 이기고 위험 관리도 탄탄한 계좌'], ['A', '70점 이상', '지수를 앞서고 손실 관리도 괜찮은 계좌'], ['B', '55점 이상', '지수와 비슷한 무난한 계좌'],
      ['C', '40점 이상', '지수에 뒤처지거나 손실 관리가 아쉬운 계좌'], ['D', '40점 미만', '지수에 크게 뒤처지고 위험 관리도 부족한 계좌']],
    hold: [['A', '80점 이상', '쏠림·과열 없이 고르게 담긴 잔고'], ['B', '60점 이상', '대체로 무난하고 한두 군데만 볼 곳이 있는 잔고'],
      ['C', '40점 이상', '쏠림이나 과열이 눈에 띄는 잔고'], ['D', '40점 미만', '쏠림·과열이 커서 한 번에 크게 흔들릴 수 있는 잔고']]
  };
  /* 매수 타점 등급 (매수 건별, 공개 산정표)
   * 네 조건(시장 상승 국면 · 정배열 · 52주 신고가 10% 이내 · 과열 아님) 충족 수: 4개 A, 3개 B, 2개 C, 0~1개 D
   * 감점: 매수 전일 +10% 이상 급등 추격이면 한 단계, 직전 20일 평균보다 30% 이상 높은 가격이면 한 단계 (최저 D) */
  var EG = ['A', 'B', 'C', 'D'];
  var EG_MEAN = { A: '좋은 타점', B: '괜찮은 타점', C: '아쉬운 타점', D: '나쁜 타점' };
  var LV_KO = { bull_strong: '강한 우호', favour: '우호', neutral: '중립', caution: '경계' };

  var I18N = { ko: {} };  // EN 토글 대비 구조만 유지 (P1은 KO 고정)
  function t(k, d) { return (I18N[LANG] && I18N[LANG][k]) || d; }

  /* ---------------- state ---------------- */
  var S = { names: null, byName: null, nameKeys: null, keyRaw: null, kospi: null, ff: null, ci: null, px: {}, mode: 'trades', rows: [], samples: null,
    us: null, usN: null, cal: {} };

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
  function getJSON(u, mode) { return fetch(u, { cache: mode }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function pxJSON(rel, mode) { return getJSON(PXR + rel, mode).catch(function () { return new Promise(function (ok) { setTimeout(ok, 800); }).then(function () { return getJSON(PXR + rel, 'reload'); }); }); }
  function normName(s) { return String(s || '').replace(/\s+/g, '').replace(/\(주\)|㈜/g, '').toUpperCase(); }
  // 시장 판정: KR 종목코드는 숫자로 시작(005930, 0000J0), US 티커는 영문
  function mkOf(code) { return code && /^\d/.test(code) ? 'KR' : 'US'; }
  function calOf(code) { return S.cal[mkOf(code)]; }
  function isAsciiKey(k) { return /^[A-Z0-9&.\-]+$/.test(k); }
  function money(x, cur) {
    if (x == null || !isFinite(x)) return '-';
    if (cur === 'USD') return (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : 2 });
    return num(x) + '원';
  }
  function pxStr(v, code) {
    if (v == null || !isFinite(v)) return '';
    return mkOf(code) === 'US' ? (+v).toLocaleString('en-US', { maximumFractionDigits: 4 }) : num(v);
  }
  function qtyStr(v) { return v == null || !isFinite(v) ? '' : Number.isInteger(+v) ? num(v) : (+v).toLocaleString('en-US', { maximumFractionDigits: 6 }); }

  /* ---------------- data load ---------------- */
  var baseP = null;
  function ensureBase() {
    if (baseP) return baseP;
    // 기준 파일은 매번 재검증(no-cache), 종목 파일은 기준일(asof)을 버전으로 붙여 주간 갱신 뒤 옛 캐시를 쓰지 않게 한다
    var base = function (u) { return pxJSON(u, 'no-cache'); };
    var usP = Promise.all([base(PXU + '_names.json'), base(PXU + '_spx.json')]).catch(function (e) { console.warn('us base', e && e.message); return null; });
    baseP = Promise.all([base(PX + '_names.json'), base(PX + '_kospi.json'), base(PX + '_ff.json'), usP]).then(function (r) {
      S.names = r[0]; S.kospi = r[1]; S.ff = r[2];
      S.ci = {}; S.kospi.d.forEach(function (d, i) { S.ci[d] = i; });
      S.cal.KR = { d: S.kospi.d, c: S.kospi.c, bull: S.kospi.bull, ci: S.ci, asof: S.kospi.asof, path: PX };
      S.byName = {}; S.keyRaw = {}; var keys = [];
      Object.keys(S.names.s).forEach(function (code) {
        var k = normName(S.names.s[code][0]);
        if (k.length >= 2 && !S.byName[k]) { S.byName[k] = code; S.keyRaw[k] = S.names.s[code][0]; keys.push(k); }
      });
      S.koAscii = {};
      if (r[3]) {
        S.us = r[3][0]; var sp = r[3][1]; S.usN = S.us.s;
        var uci = {}; sp.d.forEach(function (d, i) { uci[d] = i; });
        S.cal.US = { d: sp.d, c: sp.c, bull: sp.bull, ci: uci, asof: sp.asof, fx: sp.fx, path: PXU };
        // 미국 종목 한글 별칭(애플, 엔비디아 등). 한국 종목명과 겹치면 한국 우선
        Object.keys(S.us.ko || {}).forEach(function (a) {
          var k = normName(a);
          if (isAsciiKey(k)) { S.koAscii[k] = S.us.ko[a]; return; }
          if (k.length >= 2 && !S.byName[k]) { S.byName[k] = S.us.ko[a]; S.keyRaw[k] = a; keys.push(k); }
        });
      }
      keys.sort(function (a, b) { return b.length - a.length; });
      S.nameKeys = keys;
      var dl = $('#ckNames'); var h = [];
      Object.keys(S.names.s).forEach(function (c) { h.push('<option value="' + esc(S.names.s[c][0]) + '">'); });
      if (S.usN) Object.keys(S.usN).forEach(function (tk) { h.push('<option value="' + esc(tk) + '">' + esc(S.usN[tk][0] || '') + '</option>'); });
      dl.innerHTML = h.join('');
      var asof = S.kospi.asof;
      var src = $('#ckSrc'); if (src) src.innerHTML = '시세 기준일 <b>KR ' + asof + (S.cal.US ? ' · US ' + S.cal.US.asof : '') + '</b> · ' + src.innerHTML;
    });
    return baseP;
  }
  function loadPx(codes) {
    var need = codes.filter(function (c) { return c && !(c in S.px); });
    return Promise.all(need.map(function (c) {
      var C = calOf(c);
      if (!C) { S.px[c] = null; return null; }
      var fn = /^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/.test(c) ? '_' + c : c;   // Windows 예약 이름은 '_' 접두로 export
      return pxJSON(C.path + fn + '.json?v=' + C.asof, 'force-cache').then(function (j) {
        var o = C.ci[j.s], n = C.d.length, sc = j.p ? Math.pow(10, j.p) : 1;
        var c2 = new Array(n).fill(null), a2 = new Array(n).fill(0), f2 = new Array(n).fill(null);
        if (o != null) for (var i = 0; i < j.c.length && o + i < n; i++) { c2[o + i] = sc > 1 ? j.c[i] / sc : j.c[i]; a2[o + i] = j.a[i]; if (j.f) f2[o + i] = j.f[i]; }
        S.px[c] = { c: c2, a: a2, f: j.f ? f2 : null, mk: mkOf(c) };
      }).catch(function () { S.px[c] = null; });
    }));
  }
  function closeAt(code, i) { var p = S.px[code]; return p && i >= 0 && i < p.c.length ? p.c[i] : null; }
  function lastClose(code) { var p = S.px[code]; if (!p) return null; for (var i = p.c.length - 1; i >= 0; i--) if (p.c[i] != null) return p.c[i]; return null; }
  function lowerBound(D, d) { var lo = 0, hi = D.length; while (lo < hi) { var m = (lo + hi) >> 1; if (D[m] < d) lo = m + 1; else hi = m; } return lo; }
  function idxOnOrAfter(d, mk) {
    var C = S.cal[mk || 'KR']; if (!C) return -1; if (d in C.ci) return C.ci[d];
    var lo = lowerBound(C.d, d);
    return lo < C.d.length ? lo : -1;
  }
  function idxOnOrBefore(d, mk) { var C = S.cal[mk || 'KR']; if (!C) return -1; if (d in C.ci) return C.ci[d]; return lowerBound(C.d, d) - 1; }
  function ma(code, i, n) { var s = 0, k = 0; for (var j = i - n; j < i; j++) { var v = closeAt(code, j); if (v != null) { s += v; k++; } } return k >= n * 0.8 ? s / k : null; }

  /* ---------------- parser ---------------- */
  var RE_TIME = /\b\d{1,2}:\d{2}(:\d{2})?\b/g;
  var RE_DATE = /(20\d{2}|\d{2})\s?[.\-\/년]\s?(\d{1,2})\s?[.\-\/월]\s?(\d{1,2})\s?일?|(?:^|[^\d,])(20\d{2})(\d{2})(\d{2})(?![\d,])/;
  var RE_MD = /(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/;
  var RE_SIDE = /(매수|매도)(?!가능|평균|단가|금액|수량|가(?!능))|\b(buy|sell)\b/i;
  var US_STOP = {};
  ('BUY SELL USD KRW QTY NO AM PM ETF KR US KRX NYSE NASDAQ AMEX ARCA OTC INC CORP LTD CO ADR TOTAL FEE TAX DATE PRICE AMOUNT NAME SIDE ID OK ' +
   'EST KST EDT ET LLC PLC THE AND OF CLASS COM SH ORD FILLED DONE MKT LMT GTC DAY IOC FOK B S').split(' ').forEach(function (w) { US_STOP[w] = 1; });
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
    var s = ' ' + raw.replace(/ |　/g, ' ').replace(/，/g, ',').replace(/￦|₩/g, '').replace(/US\$|\$/g, ' ') + ' ';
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
    var ns = normName(s), us = s.toUpperCase();
    for (var i = 0; i < S.nameKeys.length; i++) {
      var k = S.nameKeys[i];
      if (ns.indexOf(k) >= 0) {
        // 영문만으로 된 이름(SK, LG, NAVER)은 다른 영문 단어(미국 티커 SKYT 등) 안에서 잡히지 않게 경계를 확인
        if (isAsciiKey(k) && !new RegExp('(^|[^A-Z0-9&])' + k.split('').map(function (ch) { return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*') + '(?![A-Z0-9&])').test(us)) continue;
        var code = S.byName[k];
        if (!r.code || r.code === code) { r.code = code; r.nameHit = true; }
        // 원문에서 이름 제거 (공백 무시 매칭)
        var nm = S.keyRaw[k] || k; var esc2 = nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '').split('').join('\\s*');
        s = s.replace(new RegExp(esc2, 'i'), ' ');
        break;
      }
    }
    // 미국 티커 (영문 대문자 1~5자, BRK.B 허용). 한국 종목을 못 찾은 줄에서만
    if (!r.code && S.usN) {
      var tm, reT = /(^|[\s|,(\/])([A-Z]{1,5}(?:[.\-][A-Z]{1,2})?)(?=$|[\s|,)\/])/g, hits = [];
      while ((tm = reT.exec(s))) {
        var tk = tm[2].replace('.', '-');
        if (S.usN[tk] && !US_STOP[tk]) hits.push({ tk: tk, raw: tm[2] });
        else if (S.koAscii[tk]) hits.push({ tk: S.koAscii[tk], raw: tm[2] });
      }
      var multi = hits.filter(function (h) { return h.raw.length >= 2; });
      var pickT = multi[0] || (hits.length === 1 && (s.match(/[A-Z]{2,}/g) || []).filter(function (w) { return !US_STOP[w]; }).length === 0 ? hits[0] : null);
      if (pickT) { r.code = pickT.tk; r.tickerHit = true; s = s.replace(new RegExp('(^|[\\s|,(/])' + pickT.raw.replace(/[.\-]/g, '\\$&') + '(?=$|[\\s|,)/])'), '$1 '); }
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
        if (/종목명|종목$|name|티커|심볼|ticker|symbol/i.test(tk)) { nl++; return; }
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
      if (mode === 'trades' && out.date) { var i = idxOnOrAfter(out.date, mkOf(out.code)); ref = i >= 0 ? closeAt(out.code, i) : null; }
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
  function codeOfName(nm) {
    var k = normName(nm); if (S.byName[k]) return S.byName[k];
    if (/^\d{6}$/.test(nm) && S.names.s[nm]) return nm;
    var u = String(nm || '').trim().toUpperCase().replace(/^\$/, '').replace('.', '-');
    if (S.usN && S.usN[u]) return u;
    if (S.koAscii && S.koAscii[k]) return S.koAscii[k];
    return '';
  }
  function nameOf(code) { if (!code) return ''; if (mkOf(code) === 'US') return S.usN && S.usN[code] ? code : ''; return S.names.s[code] ? S.names.s[code][0] : ''; }
  function longName(code) { if (mkOf(code) !== 'US') return nameOf(code); var e = S.usN && S.usN[code]; return code + (e && e[0] ? ' · ' + e[0].replace(/,? (Inc|Corp|Corporation|Ltd|Holdings|Co|Company|plc|N\.V|S\.A)\.?$/i, '') : ''); }

  function rowFlag(r) {
    if (!r.code) return ['종목 확인 필요', false];
    if (!(r.price > 0)) return ['단가 확인', false];
    if (!(r.qty > 0)) return ['수량 확인', false];
    if (!calOf(r.code)) return ['시세 없음', false];
    if (S.mode === 'trades') {
      if (!r.date) return ['일자 확인', false];
      if (r.side !== 'B' && r.side !== 'S') return ['매수/매도 확인', false];
      var C = calOf(r.code), i = idxOnOrAfter(r.date, mkOf(r.code));
      if (r.date < C.d[0]) return ['시세 범위 이전', false];
      if (r.date > C.d[C.d.length - 1]) return ['시세 반영 전 일자', false];
      var c = i >= 0 ? closeAt(r.code, i) : null;
      if (c && !near(r.price, c, 0.30)) return ['당일 종가와 차이 큼', true];
    }
    if (r.ocrLow) return ['인식 확인 필요', true];
    return ['확인', true];
  }

  function renderPreview(note) {
    $('#ckPreview').hidden = false;
    document.querySelectorAll('input[name=ckmode]').forEach(function (x) { x.checked = x.value === S.mode; });
    var T = S.mode === 'trades';
    var h = '<thead><tr>' + (T ? '<th>일자</th>' : '') + '<th>종목</th><th>시장</th>' + (T ? '<th>구분</th>' : '') +
      '<th>' + (T ? '체결단가' : '매입단가') + '</th><th>' + (T ? '체결수량' : '보유수량') + '</th>' + (T ? '' : '<th>매수일(선택)</th>') + '<th>상태</th><th></th></tr></thead><tbody>';
    S.rows.forEach(function (r, i) {
      var f = rowFlag(r);
      h += '<tr data-i="' + i + '" class="' + (f[1] ? (r.ocrLow ? 'chk' : '') : 'bad') + '">' +
        (T ? '<td class="c-date"><input type="date" data-k="date" value="' + esc(r.date) + '"></td>' : '') +
        '<td class="c-name"><input list="ckNames" data-k="name" value="' + esc(nameOf(r.code) || r.rawName || '') + '" placeholder="종목명·티커"' + (r.code && mkOf(r.code) === 'US' ? ' title="' + esc(longName(r.code)) + '"' : '') + '></td>' +
        '<td class="c-mk">' + mkBadge(r.code) + '</td>' +
        (T ? '<td class="c-side"><select data-k="side"><option value=""></option><option value="B"' + (r.side === 'B' ? ' selected' : '') + '>매수</option><option value="S"' + (r.side === 'S' ? ' selected' : '') + '>매도</option></select></td>' : '') +
        '<td class="c-n"><input class="num" inputmode="decimal" data-k="price" value="' + (r.price != null ? pxStr(r.price, r.code) : '') + '"></td>' +
        '<td class="c-n"><input class="num" inputmode="decimal" data-k="qty" value="' + (r.qty != null ? qtyStr(r.qty) : '') + '"></td>' +
        (T ? '' : '<td class="c-date"><input type="date" data-k="date" value="' + esc(r.date || '') + '"></td>') +
        '<td><span class="ck-flag' + (f[0] === '확인' ? ' ok' : '') + '">' + f[0] + '</span></td>' +
        '<td><button class="ck-del" data-del="' + i + '" aria-label="행 삭제">&times;</button></td></tr>';
    });
    h += '</tbody>';
    $('#ckPvTbl').innerHTML = h;
    var ok = S.rows.filter(function (r) { return rowFlag(r)[1]; }).length;
    $('#ckPvNote').innerHTML = (note ? note + ' ' : '') + '총 ' + S.rows.length + '행 중 ' + ok + '행이 분석할 수 있어요. 칸을 직접 고칠 수 있고, 빨간 행은 분석에서 빠져요.';
  }
  function onPvInput(e) {
    var tr = e.target.closest('tr'); if (!tr) return; var r = S.rows[+tr.dataset.i]; var k = e.target.dataset.k; var v = e.target.value;
    r.ocrLow = false;
    if (k === 'name') { r.code = codeOfName(v); r.rawName = v; if (r.code) loadPx([r.code]).then(refreshFlags); }
    else if (k === 'price' || k === 'qty') { var n = parseFloat(String(v).replace(/[,원주$\s]/g, '')); r[k] = isFinite(n) ? n : null; }
    else r[k] = v;
    refreshFlags();
  }
  function refreshFlags() {
    document.querySelectorAll('#ckPvTbl tbody tr').forEach(function (tr) {
      var r = S.rows[+tr.dataset.i]; if (!r) return; var f = rowFlag(r);
      tr.className = f[1] ? (r.ocrLow ? 'chk' : '') : 'bad'; var sp = tr.querySelector('.ck-flag'); sp.textContent = f[0]; sp.className = 'ck-flag' + (f[0] === '확인' ? ' ok' : '');
      var mc = tr.querySelector('.c-mk'); if (mc) mc.innerHTML = mkBadge(r.code);
    });
  }
  function mkBadge(code) { if (!code) return ''; var m = mkOf(code); return '<span class="ck-mk ' + m.toLowerCase() + '">' + m + '</span>'; }

  /* ---------------- engine: 체결내역 ---------------- */
  // 두 시장 달력 합집합 (혼합 계좌용)
  function unionDates(a, b) { var o = {}; a.forEach(function (d) { o[d] = 1; }); b.forEach(function (d) { o[d] = 1; }); return Object.keys(o).sort(); }
  // U 의 각 날짜에 대해, 해당 시장 달력에서 그 날짜 이하 마지막 거래일 인덱스 (-1 = 이전 없음)
  function mapIdx(U, D) { var out = new Array(U.length), j = -1; for (var k = 0; k < U.length; k++) { while (j + 1 < D.length && D[j + 1] <= U[k]) j++; out[k] = j; } return out; }
  var EPS = 1e-9;

  // opt.mk: 'KR' | 'US' 로 한 시장만 따로 계산(혼합 계좌의 시장별 섹션). 없으면 입력 전체.
  // 혼합 계좌는 달러 금액을 기준일 고정 환율(fx)로 원화 환산해 합산한다(환율 변동 효과 제외, 현지통화 수익률 기준).
  function analyzeTrades(rows, opt) {
    opt = opt || {};
    var notes = [];
    var valid = rows.filter(function (r) { return rowFlag(r)[1]; });
    var dropped = rows.length - valid.length;
    if (opt.mk) valid = valid.filter(function (r) { return mkOf(r.code) === opt.mk; });
    else if (dropped) notes.push('확인되지 않은 ' + dropped + '행은 제외했어요.');
    if (!valid.length) return null;
    var mks = {}; valid.forEach(function (r) { mks[mkOf(r.code)] = 1; });
    var mkList = Object.keys(mks).sort(), mixed = mkList.length > 1, M = mixed ? 'MIX' : mkList[0];
    var cur = M === 'US' ? 'USD' : 'KRW', fx = (S.cal.US && S.cal.US.fx) || 1400;
    var conv = function (code) { return mixed && mkOf(code) === 'US' ? fx : 1; };
    var D = mixed ? unionDates(S.cal.KR.d, S.cal.US.d) : S.cal[M].d, N = D.length;
    var map = {}; mkList.forEach(function (m) { map[m] = mixed ? mapIdx(D, S.cal[m].d) : null; });
    var miOf = function (code, k) { var m = map[mkOf(code)]; return m ? m[k] : k; };
    var pxU = function (code, k) { var j = miOf(code, k); return j >= 0 ? closeAt(code, j) : null; };
    var tr = valid.map(function (r, k) {
      var mk = mkOf(r.code), q = mk === 'KR' ? Math.round(+r.qty) : +r.qty;
      var i = mixed ? lowerBound(D, r.date) : idxOnOrAfter(r.date, mk);
      return { k: k, code: r.code, side: r.side, p: +r.price, q: q, i: i < N ? i : -1, date: r.date, mk: mk, mi: idxOnOrAfter(r.date, mk) };
    }).filter(function (x) { return x.i >= 0 && x.mi >= 0; });
    if (!tr.length) return null;
    tr.sort(function (a, b) { return a.i - b.i || (a.side === b.side ? a.k - b.k : (a.side === 'B' ? -1 : 1)); });
    var i0 = tr[0].i, lots = {}, last = {}, net = 0, netArr = [], mvArr = [], closed = [], buys = [], orphan = 0, ptr = 0, buyAmt = 0, mkAmt = { KR: 0, US: 0 };
    var lastTradeI = tr[tr.length - 1].i;
    var twr = [1], prevMV = 0, dB, dS;
    for (var i = i0; i < N; i++) {
      dB = 0; dS = 0;
      while (ptr < tr.length && tr[ptr].i === i) {
        var x = tr[ptr++], cv = conv(x.code); last[x.code] = x.p;
        if (x.side === 'B') {
          var fl = buyFlags(x.code, x.mi, x.p);
          var lot = { code: x.code, q: x.q, q0: x.q, p: x.p, i: i, mi: x.mi, date: D[i], fl: fl, sells: [], mk: x.mk };
          (lots[x.code] = lots[x.code] || []).push(lot); net += x.p * x.q * cv; buyAmt += x.p * x.q * cv; dB += x.p * x.q * cv; mkAmt[x.mk] += x.p * x.q * cv;
          buys.push({ code: x.code, i: i, mi: x.mi, mk: x.mk, amt: x.p * x.q * cv, fl: fl, lot: lot, cv: cv });
        } else {
          var need = x.q, got = 0, cost = 0, dW = 0, first = null, L = lots[x.code] || [];
          while (need > EPS && L.length) {
            var lt = L[0], take = Math.min(need, lt.q);
            if (!first) first = lt;
            cost += take * lt.p; dW += take * days(lt.date, D[i]); got += take; need -= take; lt.q -= take;
            lt.sells.push({ q: take, p: x.p, date: x.date });
            if (lt.q <= EPS) { lt.q = 0; L.shift(); }
          }
          if (need > EPS) orphan++;
          if (got > 0) {
            net -= x.p * got * cv; dS += x.p * got * cv;
            var pnl = (x.p - cost / got) * got * cv;
            closed.push({ code: x.code, i: i, pnl: pnl, ret: pnl / (cost * cv), hold: dW / got, fl: first.fl, mk: x.mk });
          }
        }
      }
      var mv = 0, open = false;
      Object.keys(lots).forEach(function (c) { var cv2 = conv(c); lots[c].forEach(function (l) { var px = pxU(c, i); if (px == null) px = last[c]; mv += l.q * px * cv2; open = true; }); });
      netArr.push(net); mvArr.push(mv);
      // 시간가중수익률: 당일 매수는 장 시작 유입, 매도 대금은 장 마감 유출로 처리
      var den = prevMV + dB;
      twr.push(twr[twr.length - 1] * (den > 0 ? (mv + dS) / den : 1));
      prevMV = mv;
      if (!open && i >= lastTradeI) break;
    }
    if (orphan && !opt.mk) notes.push('입력 기간 이전 매수분에 대한 매도 ' + orphan + '건은 보유 이력이 없어 일부 또는 전부 제외했어요.');
    var iEnd = i0 + netArr.length - 1;
    var C0 = Math.max.apply(null, netArr.concat([1]));
    var eq = [C0].concat(netArr.map(function (n, k) { return C0 - n + mvArr[k]; }));
    var dates = [i0 > 0 ? D[i0 - 1] : D[i0]].concat(D.slice(i0, iEnd + 1));
    var kBase = i0 > 0 ? i0 - 1 : i0;
    // 벤치마크: 단일 시장은 해당 지수, 혼합은 시장별 매수금액 비중으로 고정한 일간 리밸런싱 혼합 지수
    var IC = [], wK = null, wU = null;
    if (!mixed) IC = S.cal[M].c;
    else {
      var tot = mkAmt.KR + mkAmt.US; wK = tot ? mkAmt.KR / tot : 0.5; wU = 1 - wK;
      var ik = function (m, k) { var j = map[m][k]; return j >= 0 ? S.cal[m].c[j] : S.cal[m].c[0]; };
      IC = [100];
      for (var k2 = 1; k2 < N; k2++) IC.push(IC[k2 - 1] * (1 + wK * (ik('KR', k2) / ik('KR', k2 - 1) - 1) + wU * (ik('US', k2) / ik('US', k2 - 1) - 1)));
    }
    var kser = IC.slice(kBase, iEnd + 1); if (i0 === 0) kser = [IC[0]].concat(kser);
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
      nTrades: tr.length, nCodes: Object.keys(tr.reduce(function (o, x) { o[x.code] = 1; return o; }, {})).length, open: Object.keys(openCodes).length, buyAmt: buyAmt,
      M: M, mkList: mkList, cur: cur, fx: fx, wK: wK, wU: wU, mkAmt: mkAmt, benchName: BENCH[M], gold: GOLDS[M] || null };
  }
  function perfOf(ser, dates) {
    var a = ser[0], z = ser[ser.length - 1], pk = -Infinity, mdd = 0;
    ser.forEach(function (v) { if (v > pk) pk = v; var dd = v / pk - 1; if (dd < mdd) mdd = dd; });
    var dd = days(dates[0], dates[dates.length - 1]), cum = z / a - 1;
    return { cum: cum, cagr: dd >= 1 ? Math.pow(1 + cum, 365 / dd) - 1 : null, mdd: mdd, days: dd, start: dates[0], end: dates[dates.length - 1] };
  }
  // i = 해당 시장 달력 인덱스(매수일). 판정은 모두 매수 전일 종가 기준
  function buyFlags(code, i, p) {
    var mk = mkOf(code), C = S.cal[mk];
    var c1 = closeAt(code, i - 1), c2 = closeAt(code, i - 2), c6 = closeAt(code, i - 6), m20 = ma(code, i, 20);
    var lv = mk === 'KR' && i >= 1 ? S.ff.levels[S.ff.l[i - 1]] : null;
    var P = S.px[code], sf = P && P.f && i >= 1 ? P.f[i - 1] : null;
    return {
      prev: (c1 != null && c2) ? c1 / c2 - 1 : null,
      gap: m20 ? p / m20 - 1 : null,
      ret5: (c1 != null && c6) ? c1 / c6 - 1 : null,
      lv: lv, bull: i >= 1 ? C.bull[i - 1] : null, sf: sf, mk: mk
    };
  }

  /* ---------------- 진단 ---------------- */
  function level(key, v) { if (v == null || !isFinite(v)) return 'na'; var R = DX[key]; return v > R.bad ? 'bad' : v > R.warn ? 'warn' : 'good'; }
  // 종목당 하나의 그룹: 업종(단일 분류) 우선, 없으면 첫 테마. 다중 소속 테마를 그대로 쓰면
  // 대형주 둘만 담아도 공통 테마(예: NFT)가 100%로 잡히는 왜곡이 생긴다.
  function groupOf(code) {
    if (mkOf(code) === 'US') {
      var u = S.usN && S.usN[code]; if (!u) return '미분류(미국)';
      if (u[2] >= 0) return S.us.inds[u[2]];
      if (u[3] >= 0) return S.us.secs[u[3]];
      return '미분류(미국)';
    }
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
      desc: '매수 전일 +10% 이상 급등한 종목을 산 비율이에요. 평가 가능 매수 ' + ev.length + '건 중 ' + ch.length + '건.' +
        (g1.n ? ' 이 매수에서 시작된 청산 거래 평균 ' + pct(g1.avg) + '(' + g1.n + '건), 그 외 ' + (g1o.n ? pct(g1o.avg) + '(' + g1o.n + '건)' : '-') + '.' : '') +
        ' 머니볼 모의투자 부검에서도 전일 급등 종목 추격 매수가 주요 손실 요인으로 확인됐어요.',
      rx: v1 == null ? '' : v1 > DX.chase.warn ? '급등 다음 날 진입한 거래만 따로 모아 손익을 따로 보면 패턴이 잘 보여요. 전일 +10% 이상 종목은 하루 지켜본다는 식의 사전 규칙이 흔히 쓰여요.' : '전일 급등 종목 추격 매수가 드물었어요. 지금의 진입 기준이 수치로 확인돼요.' });
    // ② 과열 진입
    var ev2 = B.filter(function (b) { return b.fl.gap != null; }), ht = ev2.filter(function (b) { return b.fl.gap > 0.15; });
    var v2 = ev2.length ? ht.length / ev2.length * 100 : null;
    var g2 = grpRet(R.closed, function (c) { return c.fl.gap != null && c.fl.gap > 0.15; });
    out.push({ key: 'heat', v: v2, lv: level('heat', v2),
      desc: '매수가가 직전 20일 평균보다 15% 넘게 높았던 매수 비율이에요. 평가 가능 ' + ev2.length + '건 중 ' + ht.length + '건.' + (g2.n ? ' 해당 청산 거래 평균 ' + pct(g2.avg) + '(' + g2.n + '건).' : ''),
      rx: v2 == null ? '' : v2 > DX.heat.warn ? '진입 시점의 20일 평균 대비 거리를 매매 일지에 함께 기록하면 과열 구간 진입 빈도를 스스로 확인할 수 있어요.' : '20일 평균에서 크게 벗어난 가격의 매수는 많지 않았어요.' });
    // ③ 레짐 역행: KR 매수는 외인 선물 레짐 '경계', US 매수는 S&P 500 200일선 아래
    var BK = B.filter(function (b) { return b.mk !== 'US'; }), BU = B.filter(function (b) { return b.mk === 'US'; });
    var evK = BK.filter(function (b) { return b.fl.lv; }), evU = BU.filter(function (b) { return b.fl.bull != null; });
    var caK = evK.filter(function (b) { return b.fl.lv === 'caution'; }).length, caU = evU.filter(function (b) { return b.fl.bull === 0; }).length;
    var nev = evK.length + evU.length, v3 = nev ? (caK + caU) / nev * 100 : null;
    var pS = R.dates[1] || R.dates[0], pE = R.dates[R.dates.length - 1], d3 = [];
    if (BK.length) {
      var dist = {}; evK.forEach(function (b) { dist[b.fl.lv] = (dist[b.fl.lv] || 0) + 1; });
      var i0 = idxOnOrAfter(pS, 'KR'), iE = idxOnOrBefore(pE, 'KR'), cd = 0, tot = 0;
      for (var i = Math.max(0, i0); i >= 0 && i <= iE; i++) { tot++; if (S.ff.levels[S.ff.l[i]] === 'caution') cd++; }
      var bear = BK.filter(function (b) { return b.fl.bull === 0; }).length;
      d3.push((BU.length ? '[한국] ' : '') + '외국인 선물 레짐(외국인 투자자의 선물 매매로 본 시장 분위기)이 \'경계\'(분기 누적 순매수 하위 10%)인 날 이뤄진 매수 ' + caK + '건 / ' + evK.length + '건. 같은 기간 전체 거래일 중 경계일 비중은 ' + (tot ? Math.round(cd / tot * 100) : '-') + '%였어요. 매수일 분위기 분포: ' +
        ['bull_strong', 'favour', 'neutral', 'caution'].map(function (k) { return LV_KO[k] + ' ' + (dist[k] || 0); }).join(' · ') + '. 코스피가 200일 평균선 아래(약세 국면)였을 때의 매수 ' + bear + '건.');
    }
    if (BU.length) {
      var j0 = idxOnOrAfter(pS, 'US'), jE = idxOnOrBefore(pE, 'US'), bd = 0, tu = 0;
      for (var j = Math.max(0, j0); j >= 0 && j <= jE; j++) { tu++; if (S.cal.US.bull[j] === 0) bd++; }
      d3.push((BK.length ? '[미국] ' : '') + 'S&P 500이 200일 평균선 아래(약세 국면)였던 날(전일 종가 기준) 이뤄진 매수 ' + caU + '건 / ' + evU.length + '건. 같은 기간 200일 평균선 아래였던 거래일 비중은 ' + (tu ? Math.round(bd / tu * 100) : '-') + '%였어요.');
    }
    out.push({ key: 'regime', v: v3, lv: level('regime', v3),
      name: BU.length ? (BK.length ? '레짐 역행 매수' : '지수 레짐 역행 매수') : null,
      desc: d3.join(' '),
      rx: v3 == null ? '' : v3 > DX.regime.warn ? '시장 환경이 불리했던 날의 신규 매수 비중이 높았어요. 레짐이 나쁠 때 신규 매수 규모를 평소보다 줄이는 규칙이 흔히 쓰여요.' : '시장 환경이 불리했던 날의 매수 비중은 높지 않았어요.' });
    // ④ 처분효과
    var W = R.closed.filter(function (c) { return c.pnl > 0; }), L = R.closed.filter(function (c) { return c.pnl < 0; });
    var hw = mean(W.map(function (c) { return c.hold; })), hl = mean(L.map(function (c) { return c.hold; }));
    var v4 = (W.length && L.length && hw > 0) ? hl / hw : null;
    out.push({ key: 'disp', v: v4, lv: level('disp', v4),
      desc: '손실 거래 평균 보유 ' + (hl != null ? hl.toFixed(1) + '일' : '-') + ' ÷ 수익 거래 평균 보유 ' + (hw != null ? hw.toFixed(1) + '일' : '-') + '. 1보다 크면 손실 종목을 더 오래 들고 있었다는 뜻이에요.',
      rx: v4 == null ? '수익·손실 거래가 모두 있어야 계산돼요.' : v4 > DX.disp.warn ? '손실 종목을 수익 종목보다 오래 보유하는 경향(처분효과)이 나타났어요. 매수 시점에 손절 기준을 미리 적어 두는 방법이 흔히 쓰여요.' : '손실 종목을 끌고 가는 경향은 두드러지지 않았어요.' });
    // ⑤ 테마 집중도 (매수금액 가중)
    var cc = concentration(B.map(function (b) { return { code: b.code, w: b.amt }; }));
    var v5 = cc ? cc.share * 100 : null;
    out.push({ key: 'conc', v: v5, lv: level('conc', v5),
      desc: '매수금액 기준으로 가장 큰 업종 \'' + (cc ? esc(cc.name) : '-') + '\'가 차지한 비중이에요. 종목마다 하나의 업종으로 묶어 계산했어요.',
      rx: v5 == null ? '' : v5 > DX.conc.warn ? '단일 업종 비중이 높으면 업종 전체 조정에 계좌가 함께 흔들려요. 업종·테마별 비중 상한을 정해 두는 방법이 있어요.' : '특정 업종으로의 쏠림은 크지 않았어요.' });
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
    return { total: tot, grade: gradeOf(tot), parts: [['지수 대비 성과', a, 40, '알파'], ['번 돈 vs 잃은 돈', b, 25, 'PF'], ['최대 낙폭 관리', m, 20, 'MDD'], ['매매 습관', c, 15, '습관']],
      ex: ex, exBasis: useCagr ? 'CAGR 차이' : '누적수익률 차이', pfNeutral: pf == null };
  }

  /* ---------------- engine: 잔고 ---------------- */
  function analyzeHold(rows) {
    var valid = rows.filter(function (r) { return rowFlag(r)[1]; }), notes = [];
    if (rows.length - valid.length) notes.push('확인되지 않은 ' + (rows.length - valid.length) + '행은 제외했어요.');
    var items = [], mks = {};
    valid.forEach(function (r) { mks[mkOf(r.code)] = 1; });
    var mixed = mks.KR && mks.US, fx = (S.cal.US && S.cal.US.fx) || 1400, cur = mks.US && !mks.KR ? 'USD' : 'KRW';
    valid.forEach(function (r) {
      var mk = mkOf(r.code), N = S.cal[mk].d.length, cv = mixed && mk === 'US' ? fx : 1;
      var c = lastClose(r.code), m20 = ma(r.code, N, 20), mv = (c != null ? c * r.qty : r.price * r.qty) * cv;
      var di = r.date ? idxOnOrAfter(r.date, mk) : -1;
      items.push({ code: r.code, mk: mk, name: mk === 'US' ? longName(r.code) : nameOf(r.code), qty: +r.qty, avg: +r.price, close: c, mv: mv, cost: r.price * r.qty * cv, ret: c != null ? c / r.price - 1 : null, gap: (c != null && m20) ? c / m20 - 1 : null,
        lv: mk === 'KR' && di > 0 ? S.ff.levels[S.ff.l[di - 1]] : null, bull: mk === 'US' && di > 0 ? S.cal.US.bull[di - 1] : null, dated: di > 0 });
    });
    if (!items.length) return null;
    if (mixed) notes.push('미국 종목 금액은 기준일 환율 ' + fx.toLocaleString('ko-KR') + '원/달러로 환산해 비중을 계산했어요(환율 변동 효과 제외).');
    var tmv = items.reduce(function (s, x) { return s + x.mv; }, 0), tcost = items.reduce(function (s, x) { return s + x.cost; }, 0);
    return { mode: 'hold', items: items, mv: tmv, cost: tcost, ret: tmv / tcost - 1, notes: notes, cur: cur, mixed: !!mixed };
  }
  function asofText(mks) {
    var k = mks.KR, u = mks.US && S.cal.US;
    return k && u ? 'KR ' + S.cal.KR.asof + ' · US ' + S.cal.US.asof : u ? S.cal.US.asof : S.cal.KR.asof;
  }
  function diagHold(H) {
    var out = [], mks = {}; H.items.forEach(function (x) { mks[x.mk] = 1; });
    var hot = H.items.filter(function (x) { return x.gap != null && x.gap > 0.15; }).reduce(function (s, x) { return s + x.mv; }, 0);
    var evm = H.items.filter(function (x) { return x.gap != null; }).reduce(function (s, x) { return s + x.mv; }, 0);
    var v = evm ? hot / evm * 100 : null;
    out.push({ key: 'hheat', v: v, lv: level('hheat', v),
      desc: '현재가가 20일 평균보다 15% 넘게 높은 종목이 평가금액에서 차지하는 비중이에요 (시세 기준일 ' + asofText(mks) + ').',
      rx: v == null ? '' : v > DX.hheat.warn ? '단기 과열 구간에 있는 보유 비중이 높아요. 변동성이 커지기 쉬운 구간이라 종목별 대응 기준을 미리 정리해 두는 경우가 많아요.' : '단기 과열 구간에 있는 보유 비중은 높지 않아요.' });
    var cc = concentration(H.items.map(function (x) { return { code: x.code, w: x.mv }; }));
    var v5 = cc ? cc.share * 100 : null;
    out.push({ key: 'conc', v: v5, lv: level('conc', v5), grp: cc ? cc.name : null,
      desc: '평가금액 기준으로 가장 큰 업종 \'' + (cc ? esc(cc.name) : '-') + '\'가 차지하는 비중이에요. 종목마다 하나의 업종으로 묶어 계산했어요.',
      rx: v5 == null ? '' : v5 > DX.conc.warn ? '단일 업종 비중이 높으면 업종 전체 조정에 계좌가 함께 흔들려요. 업종·테마별 비중 상한을 정해 두는 방법이 있어요.' : '특정 업종으로의 쏠림은 크지 않아요.' });
    var dated = H.items.filter(function (x) { return x.dated && (x.mk === 'US' ? x.bull != null : x.lv); });
    var badN = dated.filter(function (x) { return x.mk === 'US' ? x.bull === 0 : x.lv === 'caution'; }).length;
    var v3 = dated.length ? badN / dated.length * 100 : null;
    var how = mks.US ? (mks.KR ? '시장 환경이 불리했던 날(한국: 외인 선물 레짐 \'경계\', 미국: S&P 500 200일선 아래)' : 'S&P 500이 200일선 아래였던 날') : '외인 선물 레짐 \'경계\'일';
    out.push({ key: 'regime', v: v3, lv: level('regime', v3), name: mks.US ? (mks.KR ? '레짐 역행 매수' : '지수 레짐 역행 매수') : null,
      desc: dated.length ? '매수일을 입력한 ' + dated.length + '개 종목 중 ' + how + '에 산 비율이에요.' : '입력 확인 표에서 매수일을 넣으면 계산돼요.',
      rx: v3 == null ? '' : v3 > DX.regime.warn ? '시장 환경이 불리했던 날 매수한 비중이 높았어요.' : '시장 환경이 불리했던 날의 매수 비중은 높지 않았어요.' });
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
  var EUL = { 'KOSPI': '를', 'S&P 500': '을', '혼합 지수': '를' };

  function verdictTrades(sc, R) {
    var ex = sc.ex, s = '', basis = sc.exBasis === 'CAGR 차이' ? '연환산 수익률로 ' : '', bn = R.benchName + (EUL[R.benchName] || '를');
    if (ex >= 0) s = '같은 기간 ' + bn + ' ' + basis + ex.toFixed(1) + '%p 앞선 계좌였어요.';
    else s = '같은 기간 ' + bn + ' ' + basis + Math.abs(ex).toFixed(1) + '%p 밑돈 계좌였어요.';
    if (R.gold && R.perf.cagr != null && R.perf.days >= 365 && R.perf.cagr * 100 >= R.gold.cagr) s += ' 머니볼 ' + R.M + ' 전략 검증치(CAGR +' + R.gold.cagr + '%)도 웃돌았어요.';
    return s;
  }

  function renderTrades(R) {
    var dx = diagTrades(R), sc = scoreTrades(R, dx), tags = styleTags(R, dx);
    var P = R.perf, KP = R.kospi, small = R.st.n < 30, short = P.days < 365;
    var root = $('#ckReport'); root.innerHTML = ''; root.hidden = false;
    var bnm = R.M === 'US' ? 'S&P 500' : R.M === 'MIX' ? '혼합 지수' : '코스피';
    var card = {
      grade: sc.grade, score: sc.total, verdict: verdictTrades(sc, R), tags: tags, scale: GMEAN.trades,
      anchor: anchorTrades(sc, R),
      kpis: [
        ['지수 대비', (sc.ex >= 0 ? '+' : '') + sc.ex.toFixed(1) + '%p', sc.exBasis, sc.ex, bnm + ' 대비 더 번(+)·덜 번(-) 만큼'],
        ['PF', R.st.pf == null ? '-' : R.st.pf === Infinity ? '손실 없음' : R.st.pf.toFixed(2), '청산 ' + R.st.n + '건', R.st.pf == null ? 0 : R.st.pf - 1, '번 돈 ÷ 잃은 돈, 1보다 크면 번 게 더 많음'],
        ['최대 낙폭', pct(P.mdd), R.benchName + ' ' + pct(KP.mdd), 0, '고점에서 최대 몇 % 빠졌는지(MDD)']
      ],
      period: P.start + ' ~ ' + P.end, parts: sc.parts, asof: asofText({ KR: R.mkList.indexOf('KR') >= 0, US: R.mkList.indexOf('US') >= 0 }),
      note: '입력 거래 ' + R.nTrades + '건 기준' + (R.M === 'MIX' ? ' · 한국+미국' : R.M === 'US' ? ' · 미국' : '') + (small ? ' · 표본 참고용' : '') + (short ? ' · 1년 미만' : '')
    };
    root.appendChild(gradeCard(card));
    if (R.notes.length) { var w = el('section', 'ck-sec'); w.innerHTML = '<div class="ck-warns">' + R.notes.map(function (n) { return '<div class="ck-warn">' + esc(n) + '</div>'; }).join('') + '</div>'; root.appendChild(w); }
    // 순서: 등급 카드 → 매수 타점 카드 → 습관 하나 → 가장 아팠던 거래 → 성과 비교 → 청산 규칙 비교 → 행동 진단 → (저장·다음 단계)
    var X = strategyD(R);
    root.appendChild(entrySection(X, R));
    var hb = habitSection(X, R, dx); if (hb) root.appendChild(hb);
    var wt = worstSection(X, R); if (wt) root.appendChild(wt);
    // 성과표: 단일 시장은 한 장, 혼합 계좌는 합산(혼합 지수) + 시장별(각 지수·골든셋) 분리
    if (R.M !== 'MIX') root.appendChild(perfSection(R, '내 계좌 vs ' + (R.M === 'US' ? 'S&P 500' : '코스피') + ' vs 머니볼', true));
    else {
      root.appendChild(perfSection(R, '합산 계좌 vs 혼합 지수', true));
      ['KR', 'US'].forEach(function (m) {
        var Rm = analyzeTrades(S.rows, { mk: m });
        if (Rm) root.appendChild(perfSection(Rm, (m === 'KR' ? '한국 파트: 코스피' : '미국 파트: S&P 500') + ' vs 머니볼 ' + m, false));
      });
    }
    root.appendChild(exitSection(X, R));
    root.appendChild(dxSection(dx, '매매 습관 진단', '매수 ' + R.buys.length + '건 · 청산 ' + R.st.n + '건 기준이에요.' + (small ? ' 표본이 30건 미만이라 참고용으로 봐 주세요.' : '')));
  }
  function anchorTrades(sc, R) {
    var ex = sc.ex, b = R.benchName === 'S&P 500' ? 'S&P 500' : R.benchName === '혼합 지수' ? '혼합 지수' : '코스피';
    var how = ex >= 10 ? '크게 앞섰어요' : ex >= 0 ? '조금 앞섰어요' : ex > -10 ? '조금 뒤처졌어요' : '크게 뒤처졌어요';
    var mdd = Math.abs(R.perf.mdd * 100);
    var risk = mdd <= 10 ? '중간에 빠진 폭(최대 ' + mdd.toFixed(0) + '%)도 작았어요.' : mdd < 25 ? '중간에 최대 ' + mdd.toFixed(0) + '%까지 빠진 적이 있어요.' : '중간에 최대 ' + mdd.toFixed(0) + '%까지 크게 빠진 적이 있어요.';
    return '100점 중 ' + Math.round(sc.total) + '점. 같은 기간 ' + b + (b === '코스피' || b === '혼합 지수' ? '와' : '과') + ' 비교하면 수익은 ' + how + '. ' + risk;
  }

  function perfSection(R, title, main) {
    var P = R.perf, KP = R.kospi, G = R.gold, small = R.st.n < 30, short = P.days < 365;
    var lbS = small ? '<span class="ck-lbl">표본 참고용</span>' : '', lbC = short ? '<span class="ck-lbl">연환산 참고용</span>' : '';
    var b = el('section', 'ck-sec' + (main ? '' : ' ck-sec-sub'));
    var pfTxt = R.st.pf == null ? '-' : R.st.pf === Infinity ? '손실 거래 없음' : R.st.pf.toFixed(2);
    var mixNote = R.M === 'MIX' ? ' 혼합 지수 = KOSPI ' + Math.round(R.wK * 100) + '% · S&P 500 ' + Math.round(R.wU * 100) + '%(시장별 매수금액 비중)로 매일 맞춘 지수예요. 미국 금액은 기준일 환율 ' + R.fx.toLocaleString('ko-KR') + '원/달러로 고정 환산했어요(환율 변동 효과 제외).' : '';
    var curNote = R.M === 'US' ? ' 금액은 달러 기준이에요.' : '';
    b.innerHTML = '<h3>' + esc(title) + '</h3><div class="ck-sub">' + P.start + ' ~ ' + P.end + ' (' + Math.round(P.days) + '일). ' +
      (main ? '계좌 전체가 아닌 입력된 거래 기준으로 재구성한 수치예요. 수익률은 시간가중수익률(TWR: 돈을 넣고 뺀 시점·크기와 상관없이 보유 종목의 하루하루 수익률만 이어 붙인 값, 보유가 없던 날은 0%)이고, 수수료·세금은 반영하지 않았어요.' : '이 시장의 거래만 따로 떼어 같은 방식으로 계산했어요.') + mixNote + curNote + '</div>' +
      '<div class="ck-tblwrap"><table class="ck-tbl ck-cmp"><thead><tr><th></th><th class="me">' + (R.M === 'MIX' ? '합산 계좌' : '내 계좌') + '</th><th>' + esc(R.benchName) + '<br><small>같은 기간</small></th>' +
      (G ? '<th>' + G.label + '<br><small>' + G.note + '</small></th>' : '') + '</tr></thead><tbody>' +
      '<tr><td>' + ez('누적수익률', '기간 전체로 몇 % 벌었는지') + '</td><td class="me ' + cls(P.cum) + '">' + pct(P.cum) + '</td><td class="' + cls(KP.cum) + '">' + pct(KP.cum) + '</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '<tr><td>' + ez('CAGR' + lbC, '1년으로 환산한 수익률') + '</td><td class="me ' + cls(P.cagr) + '">' + pct(P.cagr) + '</td><td class="' + cls(KP.cagr) + '">' + pct(KP.cagr) + '</td>' + (G ? '<td class="up">+' + G.cagr.toFixed(1) + '%</td>' : '') + '</tr>' +
      '<tr><td>' + ez('MDD', '가장 높았던 때에서 최대 몇 %까지 빠졌는지') + '</td><td class="me dn">' + pct(P.mdd) + '</td><td class="dn">' + pct(KP.mdd) + '</td>' + (G ? '<td class="dn">' + G.mdd.toFixed(1) + '%</td>' : '') + '</tr>' +
      '<tr><td>' + ez('PF' + lbS, '번 돈 합계 ÷ 잃은 돈 합계. 1보다 크면 번 게 더 많아요') + '</td><td class="me">' + pfTxt + '</td><td>-</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '<tr><td>' + ez('승률' + lbS, '팔았을 때 이익으로 끝난 비율') + '</td><td class="me">' + (R.st.win == null ? '-' : pct(R.st.win, 0, false)) + '</td><td>-</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '<tr><td>' + ez('손익비', '이길 때 평균 수익 ÷ 질 때 평균 손실') + '</td><td class="me">' + (R.st.payoff == null ? '-' : R.st.payoff.toFixed(2)) + '</td><td>-</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '<tr><td>' + ez('실현손익', '실제로 팔아서 확정된 손익') + '</td><td class="me ' + cls(R.st.realized) + '">' + money(R.st.realized, R.cur) + '</td><td>-</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '<tr><td>' + ez('최대 투입액 대비', '가장 많이 넣었을 때 금액을 원금으로 본 수익률') + '</td><td class="me ' + cls(R.mwr.cum) + '">' + pct(R.mwr.cum) + '</td><td>-</td>' + (G ? '<td>-</td>' : '') + '</tr>' +
      '</tbody></table></div>' + (main ? chartSVG(R) + quadHTML(R.st) : '') +
      (main ? '<div class="ck-sub" style="margin-top:10px">최대 투입액 대비 = (기간 중 최대 순투입액 ' + money(R.C0, R.cur) + ' + 실현·평가손익) ÷ 최대 순투입액 - 1. PF = 수익 거래 이익 합 ÷ 손실 거래 손실 합. 손익비 = 수익 거래 평균 수익률 ÷ 손실 거래 평균 손실률. 매도 1건을 청산 거래 1건으로 보고 먼저 산 것부터 판 것으로(선입선출) 매입 단가를 맞췄어요. 청산 ' + R.st.n + '건(수익 ' + R.st.nW + ' · 손실 ' + R.st.nL + '), 아직 안 판 보유 ' + R.open + '종목은 시세 기준일 종가로 평가했어요. 머니볼 골든셋 수치는 백테스트 검증치(과거 데이터로 규칙을 시험한 결과)이고 실제 운용 성과가 아니에요.</div>' : '');
    return b;
  }
  function ez(label, easy) { return label + '<small class="ck-ez">' + easy + '</small>'; }
  // 승률 x 손익비 사분면: 내 위치 한 줄
  function quadHTML(st) {
    if (st.win == null || st.payoff == null) return '';
    var hw = st.win >= 0.5, hp = st.payoff >= 1;
    var Q = {
      hh: ['자주 맞히고, 벌 때도 크게 버는 유형', '가장 이상적인 칸이에요. 청산 건수가 충분한지만 함께 봐 주세요.'],
      lh: ['승률은 낮지만 손익비로 버는 유형', '틀리는 횟수가 많아도 이길 때 크게 가져와서 만회하는 구조예요.'],
      hl: ['자주 맞히지만 한 번에 크게 잃는 유형', '작은 이익을 여러 번 모아도 큰 손실 한두 번에 되돌려지기 쉬운 구조예요.'],
      ll: ['자주 틀리고, 잃을 때 더 크게 잃는 유형', '가장 아쉬운 칸이에요. 위의 타점 카드와 손절 습관을 함께 보면 원인이 보여요.']
    };
    var me = (hw ? 'h' : 'l') + (hp ? 'h' : 'l');
    var cell = function (k) { return '<div class="qd-c' + (k === me ? ' on' : '') + '">' + Q[k][0] + '</div>'; };
    return '<div class="qd"><div class="qd-g"><span class="qd-y">손익비 1 이상</span>' + cell('lh') + cell('hh') + '<span class="qd-y">손익비 1 미만</span>' + cell('ll') + cell('hl') +
      '<span></span><span class="qd-x">승률 50% 미만</span><span class="qd-x">승률 50% 이상</span></div>' +
      '<div class="qd-t">내 위치: 승률 <b>' + pct(st.win, 0, false) + '</b> · 손익비 <b>' + st.payoff.toFixed(2) + '</b>, <b>' + Q[me][0] + '</b>이에요. ' + Q[me][1] +
      (st.n < 30 ? ' 청산 ' + st.n + '건이라 참고용이에요.' : '') + '</div></div>';
  }

  /* ---------------- D. 머니볼 전략이었다면 (체결내역 전용) ----------------
   * 진입 대조: 매수 전일 종가 기준 가격 조건 4개 (지수>200일선, 정배열 EMA20>60>120, 52주 종가 최고가 90% 이상, EMA20 이격 +15% 미만)
   * 가상 청산: 같은 매수가에서 익절 신호(이격 1.2 후 RSI14 70 하향) / 종가<EMA60 / 60거래일 중 먼저 오는 날 종가
   * 조건 비트는 px export(px_export.FLAG_DOC)에서 전체 이력으로 미리 계산해 둔 값 */
  var VX = { tp: '익절 신호(크게 오른 뒤 꺾임)', ema: '60일 평균선 이탈', time: '60거래일 경과', open: '규칙상 보유 중' };
  function virtualExit(code, mi) {
    var P = S.px[code]; if (!P || !P.f) return null;
    var C = S.cal[mkOf(code)], n = P.c.length, armed = false;
    for (var j = mi; j < n; j++) {
      var f = P.f[j], c = P.c[j]; if (f == null || c == null) continue;
      if (f & 16) return { j: j, px: c, why: 'tp', date: C.d[j] };
      // EMA60 '이탈' = 위에 있던 종가가 아래로 내려온 날. 매수 때 이미 아래였다면 한 번 위로 올라선 뒤부터 적용
      if (!(f & 8)) armed = true;
      else if (armed) return { j: j, px: c, why: 'ema', date: C.d[j] };
      if (j - mi >= 60) return { j: j, px: c, why: 'time', date: C.d[j] };
    }
    return { j: n - 1, px: lastClose(code), why: 'open', date: C.d[n - 1] };
  }
  function strategyD(R) {
    var rows = [];
    R.buys.forEach(function (b) {
      var lot = b.lot, code = b.code, C = S.cal[b.mk];
      var sf = b.fl.sf, na = sf == null || (sf & 32) || b.fl.bull == null;
      var cond = na ? null : { reg: b.fl.bull === 1, align: !!(sf & 1), high: !!(sf & 2), cool: !!(sf & 4) };
      var pass = cond ? (cond.reg && cond.align && cond.high && cond.cool) : null;
      var soldQ = 0, soldV = 0, holdW = 0;
      lot.sells.forEach(function (s) { soldQ += s.q; soldV += s.q * s.p; holdW += s.q * days(lot.date, s.date); });
      var rem = Math.max(0, lot.q0 - soldQ), lc = lastClose(code);
      var aVal = soldV + rem * (lc != null ? lc : lot.p), cost0 = lot.q0 * lot.p;
      var aClosed = rem <= 1e-6 * Math.max(1, lot.q0);
      var v = virtualExit(code, b.mi), vRet = v && v.px != null ? v.px / lot.p - 1 : null, vClosed = !!(v && v.why !== 'open');
      var row = { code: code, mk: b.mk, date: C.d[b.mi], p: lot.p, q: lot.q0, cost: cost0 * b.cv, cond: cond, pass: pass, fl: b.fl, hi: hiGap(code, b.mi), sold: soldQ,
        aRet: aVal / cost0 - 1, aClosed: aClosed, aHold: aClosed && soldQ ? holdW / soldQ : null, aPnl: (aVal - cost0) * b.cv,
        v: v, vRet: vRet, vClosed: vClosed, vHold: vClosed ? days(C.d[b.mi], v.date) : null, vPnl: vRet != null ? vRet * cost0 * b.cv : null };
      row.eg = entryGrade(row);
      rows.push(row);
    });
    var ev = rows.filter(function (r) { return r.pass != null; }), ps = ev.filter(function (r) { return r.pass; }), np = ev.filter(function (r) { return !r.pass; });
    var cmp = rows.filter(function (r) { return r.aClosed && r.vClosed; });
    var sum = function (a, k) { return a.reduce(function (s, r) { return s + r[k]; }, 0); };
    var A = { pnl: sum(cmp, 'aPnl'), win: cmp.length ? cmp.filter(function (r) { return r.aRet > 0; }).length / cmp.length : null, hold: mean(cmp.map(function (r) { return r.aHold; })) };
    var V = { pnl: sum(cmp, 'vPnl'), win: cmp.length ? cmp.filter(function (r) { return r.vRet > 0; }).length / cmp.length : null, hold: mean(cmp.map(function (r) { return r.vHold; })) };
    var cost = sum(cmp, 'cost');
    return { rows: rows, ev: ev, ps: ps, np: np, cmp: cmp, A: A, V: V, cost: cost,
      passAvg: mean(ps.map(function (r) { return r.aRet; })), nonAvg: mean(np.map(function (r) { return r.aRet; })) };
  }
  // 52주(250거래일) 종가 최고가 대비 매수 전일 종가 위치 (-0.23 = 최고가보다 23% 아래)
  function hiGap(code, mi) {
    var c1 = closeAt(code, mi - 1), mx = null;
    if (c1 == null) return null;
    for (var j = Math.max(0, mi - 250); j < mi; j++) { var v = closeAt(code, j); if (v != null && (mx == null || v > mx)) mx = v; }
    return mx ? c1 / mx - 1 : null;
  }
  function entryGrade(r) {
    if (!r.cond) return { g: null };
    var c = r.cond, met = (c.reg ? 1 : 0) + (c.align ? 1 : 0) + (c.high ? 1 : 0) + (c.cool ? 1 : 0);
    var base = met === 4 ? 0 : met === 3 ? 1 : met === 2 ? 2 : 3;
    var chase = r.fl.prev != null && r.fl.prev >= 0.10, hot = r.fl.gap != null && r.fl.gap >= 0.30;
    return { g: EG[Math.min(3, base + (chase ? 1 : 0) + (hot ? 1 : 0))], base: EG[base], met: met, chase: chase, hot: hot };
  }
  function ixName(mk) { return mk === 'US' ? 'S&P 500' : '코스피'; }
  function ixSubj(mk) { return mk === 'US' ? 'S&P 500이' : '코스피가'; }
  function dShort(d) { return String(d || '').slice(2).replace(/-/g, '.'); }
  function rowName(r) { return r.mk === 'US' ? longName(r.code) : nameOf(r.code); }
  // 타점 근거 서술: 실제 조건 판정과 실제 시세로 계산한 수치만 쓴다 (미검증 통계 인용 금지)
  function entryWhy(r) {
    var E = r.eg, f = r.fl, out = [];
    if (!E.g) return ['매수 전 시세 이력이 부족해(상장 후 120거래일 미만이거나 시세 없음) 조건을 판정하지 못했어요.'];
    if (E.met === 4) out.push('네 가지 진입 조건(시장 상승 국면 · 정배열 상승 추세 · 52주 신고가 근처 · 과열 아님)을 모두 갖춘 자리였어요. 머니볼 전략이 사는 자리와 같은 조건이에요.');
    else {
      var ok = [];
      if (r.cond.reg) ok.push('시장 상승 국면'); if (r.cond.align) ok.push('정배열'); if (r.cond.high) ok.push('신고가 근처'); if (r.cond.cool) ok.push('과열 아님');
      out.push('네 가지 진입 조건 중 ' + E.met + '개만 갖춘 자리였어요' + (ok.length ? '(지켜진 조건: ' + ok.join(' · ') + ').' : '.'));
      if (!r.cond.reg) out.push('매수 전날 ' + ixSubj(r.mk) + ' 200일 평균선 아래에 있었어요. 시장 전체가 약세 국면이었다는 뜻이에요.');
      if (!r.cond.align) out.push('20일·60일·120일 평균선이 위에서부터 차례로 놓인 상승 추세(정배열)가 아니었어요. 오르는 흐름이 아직 확인되지 않은 자리였어요.');
      if (!r.cond.high) out.push(r.hi != null && r.hi < -0.10 ? '주가가 52주 최고가보다 ' + Math.round(-r.hi * 100) + '% 아래에 있었어요. 신고가 근처에서 버티는 강한 종목이 아니었어요.' : '주가가 52주 최고가에서 10% 넘게 떨어져 있었어요. 신고가 근처의 강한 종목이 아니었어요.');
      if (!r.cond.cool) out.push('전날 종가가 단기 평균선(20일 지수이동평균)보다 15% 넘게 높은, 많이 달아오른 자리였어요' + (f.gap != null && f.gap > 0.15 ? '(매수가는 직전 20일 평균보다 ' + pct(f.gap) + ').' : '.'));
    }
    if (E.chase) out.push('매수 전날 ' + pct(f.prev) + ' 급등한 직후의 추격 매수였어요. 머니볼 공개 모의투자 77건 부검에서도 전일 급등 추격이 주요 손실 요인으로 확인돼, 한 단계 낮췄어요.');
    if (E.hot) out.push('직전 20일 평균보다 ' + pct(f.gap) + ' 높은 가격이라 과열이 심해서 한 단계 더 낮췄어요.');
    if (E.g === 'A') out.push('추격도 과열도 아니었어요. 기다렸다가 좋은 자리에서 산 매수예요.');
    if (r.mk !== 'US' && f.lv === 'caution') out.push('이날 외국인 선물 흐름(시장 분위기 지표)도 \'경계\' 단계였어요.');
    return out;
  }
  function entryOutcome(r, cur) {
    var o;
    if (r.aClosed) o = '결과: 전량 매도로 <b class="' + cls(r.aRet) + '">' + pct(r.aRet) + '</b> 마무리' + (r.aHold != null ? '(평균 보유 ' + Math.round(r.aHold) + '일)' : '') + '했어요.';
    else if (r.sold > 0) o = '결과: 일부를 팔았고, 남은 수량을 시세 기준일 종가로 치면 합계 <b class="' + cls(r.aRet) + '">' + pct(r.aRet) + '</b>예요.';
    else o = '결과: 아직 보유 중이고, 시세 기준일 종가로 치면 <b class="' + cls(r.aRet) + '">' + pct(r.aRet) + '</b>예요.';
    o += ' <span class="eg-amt">(' + (r.aPnl >= 0 ? '+' : '') + money(r.aPnl, cur) + ')</span>';
    if (r.v && r.vRet != null) o += '<br><span class="eg-rule">머니볼 청산 규칙으로는 ' + (r.v.why === 'open' ? '아직 보유 구간이에요(기준일 ' + pct(r.vRet) + ').' : VX[r.v.why] + '(' + dShort(r.v.date) + ')에서 ' + pct(r.vRet) + '로 정리됐을 자리예요.') + '</span>';
    return o;
  }
  function egCard(r, R) {
    var g = r.eg.g, chips = r.cond ? [['시장 상승 국면', r.cond.reg], ['정배열', r.cond.align], ['신고가 근처', r.cond.high], ['과열 아님', r.cond.cool]].map(function (c) { return '<span class="eg-ch' + (c[1] ? ' on' : '') + '">' + (c[1] ? '✓ ' : '✕ ') + c[0] + '</span>'; }).join('') +
      (r.eg.chase ? '<span class="eg-ch pen">전일 급등 추격</span>' : '') + (r.eg.hot ? '<span class="eg-ch pen">과열 심함</span>' : '') : '';
    return '<article class="eg-card g-' + (g || 'na') + '"><div class="eg-h"><span class="eg-g">' + (g || '-') + '</span><div class="eg-t"><b>' + esc(rowName(r)) + (R.M === 'MIX' ? ' ' + mkBadge(r.code) : '') + '</b>' +
      '<span>' + dShort(r.date) + ' 매수 · ' + (g ? EG_MEAN[g] : '판정 불가') + '</span></div>' +
      '<div class="eg-r ' + cls(r.aRet) + '">' + pct(r.aRet) + '<small>' + (r.aClosed ? '매도 완료' : '보유 중') + '</small></div></div>' +
      (chips ? '<div class="eg-chips">' + chips + '</div>' : '') +
      '<ul class="eg-why">' + entryWhy(r).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' +
      '<div class="eg-out">' + entryOutcome(r, R.cur) + '</div></article>';
  }
  var EG_RANK = { A: 0, B: 1, C: 2, D: 3 };
  function egSort(rows, how) {
    var rk = function (r) { return r.eg.g ? EG_RANK[r.eg.g] : 9; };
    return rows.slice().sort(function (a, b) {
      if (how === 'date') return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
      var d = how === 'best' ? rk(a) - rk(b) : (rk(a) === 9 ? 9 : 3 - rk(a)) - (rk(b) === 9 ? 9 : 3 - rk(b));
      return d || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    });
  }
  function selComment(X) {
    if (X.ps.length && X.np.length) {
      var d = (X.passAvg - X.nonAvg) * 100;
      if (d >= 2) return '네 조건을 모두 갖춘 자리의 매수가 그렇지 않은 매수보다 평균 ' + d.toFixed(1) + '%p 좋았어요.';
      if (d <= -2) return '이번 기록에서는 조건 밖의 매수가 오히려 평균 ' + Math.abs(d).toFixed(1) + '%p 좋았어요. 가격 조건만으로는 설명되지 않는 선정 기준이 통했던 것으로 보여요.';
      return '네 조건을 갖췄는지에 따른 매수 성과 차이는 크지 않았어요(' + (d >= 0 ? '+' : '') + d.toFixed(1) + '%p).';
    }
    return '';
  }
  function entrySection(X, R) {
    var s = el('section', 'ck-sec ck-eg'), rows = X.rows, cnt = { A: 0, B: 0, C: 0, D: 0 }, na = 0;
    rows.forEach(function (r) { if (r.eg.g) cnt[r.eg.g]++; else na++; });
    var good = rows.filter(function (r) { return r.eg.g === 'A' || r.eg.g === 'B'; }), weak = rows.filter(function (r) { return r.eg.g === 'C' || r.eg.g === 'D'; });
    var avg = function (a) { return mean(a.map(function (r) { return r.aRet; })); };
    var gs = R.mkList.map(function (m) { var G = GOLDS[m]; return m + ' ' + G.note.replace(' 백테스트 검증치', '') + ' 연 +' + G.cagr + '%(최대 낙폭 ' + G.mdd + '%)'; }).join(', ');
    var tot = rows.length || 1;
    var bar = '<div class="eg-bar">' + EG.map(function (g) { return cnt[g] ? '<i class="g-' + g + '" style="flex:' + cnt[g] + '"></i>' : ''; }).join('') + (na ? '<i class="g-na" style="flex:' + na + '"></i>' : '') + '</div>';
    var leg = '<div class="eg-leg">' + EG.map(function (g) { return '<span><i class="g-' + g + '"></i>' + g + ' ' + EG_MEAN[g] + ' <b>' + cnt[g] + '</b></span>'; }).join('') + (na ? '<span><i class="g-na"></i>판정 불가 <b>' + na + '</b></span>' : '') + '</div>';
    var sum = [];
    if (good.length) sum.push('좋은 타점(A·B) ' + good.length + '건의 평균 결과는 <b class="' + cls(avg(good)) + '">' + pct(avg(good)) + '</b>');
    if (weak.length) sum.push('아쉬운 타점(C·D) ' + weak.length + '건은 <b class="' + cls(avg(weak)) + '">' + pct(avg(weak)) + '</b>');
    var sc = selComment(X);
    var table = '<details class="eg-rule-t"><summary>등급은 이렇게 매겨요</summary><div class="ck-tblwrap"><table class="ck-tbl"><thead><tr><th>등급</th><th>기준</th></tr></thead><tbody>' +
      '<tr><td><b>A</b> 좋은 타점</td><td>네 조건 모두 충족</td></tr><tr><td><b>B</b> 괜찮은 타점</td><td>네 조건 중 3개 충족</td></tr><tr><td><b>C</b> 아쉬운 타점</td><td>2개 충족</td></tr><tr><td><b>D</b> 나쁜 타점</td><td>0~1개 충족</td></tr>' +
      '<tr><td>감점</td><td>매수 전날 +10% 이상 급등한 종목을 따라 샀으면 한 단계, 직전 20일 평균보다 30% 이상 높은 가격이면 한 단계 더 낮춰요(최저 D).</td></tr></tbody></table></div>' +
      '<ul class="eg-cond"><li><b>시장 상승 국면</b>: 매수 전날 ' + (R.mkList.indexOf('US') >= 0 ? (R.mkList.indexOf('KR') >= 0 ? '코스피(미국 주식은 S&P 500)' : 'S&P 500') : '코스피') + '가 200일 평균선 위</li>' +
      '<li><b>정배열</b>: 20일·60일·120일 지수이동평균이 위에서부터 차례로 놓인 상승 추세</li>' +
      '<li><b>신고가 근처</b>: 최근 52주(250거래일) 종가 최고가의 90% 이상</li>' +
      '<li><b>과열 아님</b>: 종가가 20일 지수이동평균보다 15% 넘게 높지 않음</li></ul>' +
      '<div class="ck-sub">모두 매수 전날 종가 기준이에요. 감점 근거인 전일 급등 추격은 머니볼 공개 모의투자 77건을 부검해 패배 요인으로 검출된 항목이에요.</div></details>';
    s.innerHTML = '<div class="eg-k">ENTRY REPORT</div><h3>내 매수 타점 성적표</h3>' +
      '<div class="ck-sub">매수할 때마다 그 자리가 좋은 타점이었는지 A~D로 매기고, 왜 그 등급인지 적었어요. 기준은 머니볼 전략이 사는 자리의 네 가지 조건이에요. 이 조건들을 지켜서 나온 백테스트 검증치가 ' + gs + '예요(과거 데이터로 시험한 결과이며 실제 운용 성과가 아니에요).</div>' +
      bar + leg +
      (sum.length || sc ? '<div class="vx-head">' + (sum.length ? sum.join(', ') + '였어요. ' : '') + sc + '</div>' : '') +
      table +
      '<div class="eg-sortbar" role="group" aria-label="정렬"><button type="button" data-s="worst" class="on">아쉬운 타점부터</button><button type="button" data-s="best">좋은 타점부터</button><button type="button" data-s="date">최근 매수부터</button></div>' +
      '<div class="eg-list"></div>' +
      '<div class="ck-sub vx-disc">수익률은 매도분은 체결가, 남은 수량은 시세 기준일 종가로 계산했어요(수수료·세금 제외). 과거 기록을 조건과 비교한 통계이며 특정 종목의 매수·매도 권유가 아니에요.</div>';
    var list = s.querySelector('.eg-list');
    var draw = function (how) {
      var srt = egSort(rows, how), first = srt.slice(0, 4), rest = srt.slice(4);
      list.innerHTML = first.map(function (r) { return egCard(r, R); }).join('') +
        (rest.length ? '<details class="eg-more"><summary>나머지 ' + rest.length + '건 더 보기</summary>' + rest.map(function (r) { return egCard(r, R); }).join('') + '</details>' : '');
    };
    s.querySelectorAll('.eg-sortbar button').forEach(function (b) {
      b.addEventListener('click', function () { s.querySelectorAll('.eg-sortbar button').forEach(function (x) { x.classList.toggle('on', x === b); }); draw(b.dataset.s); });
    });
    draw('worst');
    return s;
  }

  /* 이 습관 하나만 고쳤다면: 진단 위험 항목 중 해당 매수들의 손실 합이 가장 큰 것 하나를 빼고 매수 손익률을 다시 계산
   * 매수 손익률 = 매수 건별 손익(매도분 체결가, 남은 수량 기준일 종가) 합 ÷ 매수 금액 합 */
  function habitCalc(X, R, dx) {
    var rows = X.rows, mixed = R.M === 'MIX';
    var sum = function (a, k) { return a.reduce(function (s, r) { return s + r[k]; }, 0); };
    var regNm = mixed ? '시장 분위기가 나빴던 날 산 매수' : R.M === 'US' ? 'S&P 500이 200일 평균선 아래일 때 산 매수' : '외국인 선물 흐름이 \'경계\'였던 날 산 매수';
    var C = [
      { key: 'chase', name: '전일 급등 추격 매수', f: function (r) { return r.fl.prev != null && r.fl.prev >= 0.10; } },
      { key: 'heat', name: '20일 평균보다 15% 넘게 오른 가격에 산 매수', f: function (r) { return r.fl.gap != null && r.fl.gap > 0.15; } },
      { key: 'regime', name: regNm, f: function (r) { return r.mk === 'US' ? r.fl.bull === 0 : r.fl.lv === 'caution'; } }
    ];
    var all = { pnl: sum(rows, 'aPnl'), cost: sum(rows, 'cost') };
    var lvOf = {}; dx.forEach(function (d) { lvOf[d.key] = d.lv; });
    var allIn = [];
    var res = C.map(function (c) {
      var ex = rows.filter(c.f), keep = rows.filter(function (r) { return !c.f(r); });
      if (ex.length && !keep.length) allIn.push(c.name);
      if (!ex.length || !keep.length) return null;
      var kp = sum(keep, 'aPnl'), kc = sum(keep, 'cost'), ep = sum(ex, 'aPnl');
      return { key: c.key, name: c.name, n: ex.length, nKeep: keep.length, exPnl: ep, before: all.pnl / all.cost, after: kp / kc, lv: lvOf[c.key] };
    }).filter(function (x) { return x && x.exPnl < 0; });
    if (!res.length) return { none: true, allIn: allIn };
    var risky = res.filter(function (x) { return (x.lv === 'bad' || x.lv === 'warn') && x.after > x.before; });
    var pool = risky.length ? risky : res.filter(function (x) { return x.after - x.before >= 0.01; });
    if (!pool.length) return { none: true, allIn: allIn };
    pool.sort(function (a, b) { return (b.after - b.before) - (a.after - a.before) || a.exPnl - b.exPnl; });
    var h = pool[0]; h.risky = risky.length > 0; h.allIn = allIn; return h;
  }
  function habitSection(X, R, dx) {
    if (X.rows.length < 2) return null;
    var h = habitCalc(X, R, dx), s = el('section', 'ck-sec ck-habit');
    if (h.none) {
      s.innerHTML = '<div class="eg-k">ONE HABIT</div><h3>이 습관 하나만 고쳤다면</h3>' + (h.allIn.length ?
        '<p class="hb-p"><b>' + esc(h.allIn.join(', ')) + '</b>가 모든 매수에 해당돼서, 빼고 다시 계산할 수 있는 거래가 남지 않았어요. 이 습관 자체가 매매 방식의 중심이었다는 뜻이에요. 위 타점 카드에서 이 조건에 걸린 매수들의 결과를 확인해 보세요.</p>' :
        '<p class="hb-p">급등 추격 · 과열 진입 · 시장이 나쁠 때 매수, 이 세 습관 중 빼고 다시 계산했을 때 결과가 나아지는 항목이 없었어요. 아래 진단에서 주의로 나온 습관이 있더라도, 이번 기록에서는 그 매수들이 전체 결과를 끌어내리지 않았다는 뜻이에요.</p>');
      return s;
    }
    s.innerHTML = '<div class="eg-k">ONE HABIT</div><h3>이 습관 하나만 고쳤다면</h3>' +
      '<p class="hb-p"><b>' + esc(h.name) + ' ' + h.n + '건</b>을 빼고 계산하면, 전체 매수 손익률이 이렇게 바뀌어요.</p>' +
      '<div class="hb-nums"><div><span>지금</span><b class="' + cls(h.before) + '">' + pct(h.before) + '</b></div><i aria-hidden="true">→</i><div><span>' + h.n + '건 빼고</span><b class="' + cls(h.after) + '">' + pct(h.after) + '</b></div></div>' +
      '<p class="hb-p">그 ' + h.n + '건에서만 <b class="dn">' + money(h.exPnl, R.cur) + '</b> 손실이 났어요.' + (h.risky ? ' 아래 매매 습관 진단에서도 주의 이상으로 나온 항목이에요.' : ' 진단 기준으로는 주의 수준이 아니었지만, 빼고 계산했을 때 가장 크게 나아지는 습관이에요.') +
        (h.allIn.length ? ' 참고로 ' + esc(h.allIn.join(', ')) + '는 모든 매수에 해당돼서 따로 빼서 계산할 수 없었어요.' : '') + '</p>' +
      '<div class="ck-sub">전체 매수 손익률 = 매수 건별 손익 합 ÷ 매수 금액 합(매도분은 체결가, 남은 수량은 기준일 종가). 위 성적표의 누적수익률(시간가중)과는 계산 방식이 달라 숫자가 다를 수 있어요. 지난 기록을 다시 계산한 것이며 앞으로의 성과를 뜻하지 않아요.</div>';
    return s;
  }
  // 가장 아팠던 거래: 손실 금액이 가장 큰 매수 1건 미니 해부
  function worstSection(X, R) {
    var L = X.rows.filter(function (r) { return r.aPnl < 0; });
    if (!L.length) return null;
    var w = L.slice().sort(function (a, b) { return a.aPnl - b.aPnl; })[0];
    var asof = S.cal[w.mk].asof, hold = w.aClosed ? w.aHold : days(w.date, asof);
    var g = w.eg.g, s = el('section', 'ck-sec ck-worst');
    var why = w.eg.g === 'A' ? ['매수 당시 네 가지 진입 조건을 모두 갖춘 좋은 타점이었어요. 타점이 좋아도 이후 흐름이 나쁘면 손실이 날 수 있고, 이런 거래는 어디서 파느냐가 결과를 갈라요.'] :
      entryWhy(w).filter(function (t) { return !/^네 가지 진입 조건 중/.test(t); });
    s.innerHTML = '<div class="eg-k">WORST TRADE</div><h3>가장 아팠던 거래</h3>' +
      '<div class="wt-h"><span class="eg-g g-' + (g || 'na') + '">' + (g || '-') + '</span><div class="eg-t"><b>' + esc(rowName(w)) + '</b><span>' + dShort(w.date) + ' 매수 · 타점 ' + (g ? g + '등급(' + EG_MEAN[g] + ')' : '판정 불가') + '</span></div></div>' +
      '<div class="wt-g"><div><span>손실률</span><b class="dn">' + pct(w.aRet) + '</b></div><div><span>손실 금액</span><b class="dn">' + money(w.aPnl, R.cur) + '</b></div>' +
      '<div><span>' + (w.aClosed ? '보유 기간' : '보유 중') + '</span><b>' + (hold != null ? Math.round(hold) + '일' + (w.aClosed ? '' : '째') : '-') + '</b></div><div><span>지켜진 조건</span><b>' + (w.cond ? w.eg.met + ' / 4' : '-') + '</b></div></div>' +
      '<ul class="eg-why">' + (why.length ? why : ['매수 당시 네 조건은 갖춘 자리였어요. 타점보다는 매수 뒤 흐름이 나빴던 경우예요.']).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' +
      (w.v && w.vRet != null ? '<div class="eg-out"><span class="eg-rule">머니볼 청산 규칙으로는 ' + (w.v.why === 'open' ? '아직 보유 구간이에요(기준일 ' + pct(w.vRet) + ').' : VX[w.v.why] + '(' + dShort(w.v.date) + ')에서 ' + pct(w.vRet) + '로 정리됐을 자리예요.') + '</span></div>' : '');
    return s;
  }
  // 청산 비교: 같은 매수에 머니볼 청산 규칙을 적용한 결과와 실제 매매 비교
  function exitComments(X, cur) {
    var out = [];
    if (!X.cmp.length) return out;
    var rel = X.cost ? (X.V.pnl - X.A.pnl) / X.cost : 0, gap = money(Math.abs(X.V.pnl - X.A.pnl), cur);
    var selGood = X.ev.length && X.ps.length / X.ev.length >= 0.5;
    var losers = X.cmp.filter(function (r) { return r.aRet < 0; }), rescued = losers.filter(function (r) { return r.vRet > r.aRet + 0.01; });
    var winners = X.cmp.filter(function (r) { return r.aRet > 0; }), more = winners.filter(function (r) { return r.vRet > r.aRet + 0.01; });
    if (rel > 0.02 && X.A.hold != null && X.V.hold != null && X.A.hold > X.V.hold * 1.2) {
      out.push((selGood ? '고르기는 나쁘지 않았는데 파는 게 늦었어요. ' : '파는 시점이 늦었던 편이에요. ') + '같은 매수에 규칙을 적용하면 손익이 ' + gap + ' 더 좋았고, 실제 보유 기간이 규칙보다 평균 ' + Math.round(X.A.hold - X.V.hold) + '일 길었어요.' +
        (rescued.length ? ' 손실로 끝난 ' + losers.length + '건 중 ' + rescued.length + '건은 규칙이 더 작은 손실이나 이익에서 정리했을 자리였어요.' : ''));
    } else if (rel > 0.02 && X.A.hold != null && X.V.hold != null && X.V.hold > X.A.hold) {
      out.push('수익이 더 이어질 수 있던 자리에서 일찍 판 경우가 많았어요. 같은 매수에 규칙을 적용하면 손익이 ' + gap + ' 더 좋았고, 규칙의 평균 보유일은 ' + Math.round(X.V.hold) + '일로 실제(' + Math.round(X.A.hold) + '일)보다 길었어요.' +
        (more.length ? ' 수익으로 끝난 ' + winners.length + '건 중 ' + more.length + '건은 규칙이 더 큰 수익에서 정리했을 자리였어요.' : ''));
    } else if (rel > 0.02) {
      out.push('같은 매수에 규칙을 적용하면 손익이 ' + gap + ' 더 좋았어요. 보유 기간은 비슷했고, 차이는 어느 가격에서 팔았는지에서 났어요.');
    } else if (rel < -0.02) {
      out.push('파는 건 기계적 규칙보다 잘했어요. 같은 매수에 규칙을 적용했다면 손익이 ' + gap + ' 적었을 거예요.' +
        (X.np.length > X.ps.length && X.nonAvg != null && X.nonAvg < 0 ? ' 아쉬웠던 쪽은 조건 밖 자리에서의 매수였어요.' : ''));
    } else out.push('파는 시점의 성과는 규칙을 적용한 결과와 비슷했어요(차이 ' + gap + ').');
    return out;
  }
  function exitSection(X, R) {
    var s = el('section', 'ck-sec ck-strat'), cur = R.cur, refLbl = X.cmp.length < 10 ? '<span class="ck-lbl">참고용</span>' : '';
    var cm = exitComments(X, cur);
    var cmpT = X.cmp.length ? '<div class="ck-tblwrap"><table class="ck-tbl ck-cmp ck-vx"><thead><tr><th>같은 매수 ' + X.cmp.length + '건' + refLbl + '</th><th class="me">실제 매매</th><th>규칙대로 팔았다면</th></tr></thead><tbody>' +
      '<tr><td>총 손익</td><td class="me ' + cls(X.A.pnl) + '">' + money(X.A.pnl, cur) + '</td><td class="' + cls(X.V.pnl) + '">' + money(X.V.pnl, cur) + '</td></tr>' +
      '<tr><td>' + ez('승률', '이익으로 끝난 비율') + '</td><td class="me">' + (X.A.win == null ? '-' : pct(X.A.win, 0, false)) + '</td><td>' + (X.V.win == null ? '-' : pct(X.V.win, 0, false)) + '</td></tr>' +
      '<tr><td>평균 보유일</td><td class="me">' + (X.A.hold == null ? '-' : Math.round(X.A.hold) + '일') + '</td><td>' + (X.V.hold == null ? '-' : Math.round(X.V.hold) + '일') + '</td></tr>' +
      '</tbody></table></div><div class="ck-sub">실제로 전량 매도가 끝났고 규칙상 파는 날도 시세 기준일 이전인 매수만 비교했어요. 보유일은 달력 일수예요.</div>' :
      '<div class="ck-sub">실제로 전량 매도까지 끝난 매수가 아직 없어 파는 시점 비교는 생략했어요.</div>';
    s.innerHTML = '<h3>파는 시점: 머니볼 청산 규칙과 비교</h3>' +
      '<div class="ck-sub">같은 매수를 머니볼 전략의 파는 규칙(먼저 오는 것: 많이 오른 뒤 꺾이는 익절 신호 · 60일 평균선 아래로 내려옴 · 60거래일 경과)에 대 봤어요. 실제 전략의 실적 필터는 빼고 가격 조건만 쓴 근사예요.</div>' +
      (cm.length ? '<ul class="vx-cm">' + cm.map(function (c) { return '<li>' + c + '</li>'; }).join('') + '</ul>' : '') +
      cmpT +
      '<div class="ck-sub vx-disc">규칙 청산은 신호가 난 날 종가에 판 것으로 계산했어요(수수료·세금 제외). 과거 기록을 규칙과 비교한 통계이며 특정 종목의 매수·매도 권유가 아니에요.</div>';
    return s;
  }

  function renderHold(H) {
    var dx = diagHold(H), sc = scoreHold(dx), mks = {}; H.items.forEach(function (x) { mks[x.mk] = 1; });
    var cc = dx.filter(function (d) { return d.key === 'conc'; })[0], hh = dx.filter(function (d) { return d.key === 'hheat'; })[0];
    var root = $('#ckReport'); root.innerHTML = ''; root.hidden = false;
    var tags = [];
    if (cc.v != null && cc.v > 60) tags.push('업종 집중형'); else if (H.items.length >= 10 && cc.v <= 35) tags.push('분산형');
    if (hh.v != null && hh.v > 35) tags.push('과열 보유형');
    tags.push('잔고 약식');
    var asof = asofText(mks);
    root.appendChild(gradeCard({
      grade: sc.grade, score: sc.total, verdict: '보유 구성만 보고 낸 약식 진단이에요. 성과 데이터가 없어 S 등급은 드리지 않아요.', tags: tags, scale: GMEAN.hold,
      anchor: '100점 중 ' + Math.round(sc.total) + '점. 수익이 얼마였는지가 아니라, 지금 담긴 종목들이 한 업종에 몰려 있거나 단기에 과열돼 있지 않은지를 본 점수예요.',
      kpis: [['평가수익률', pct(H.ret), '시세 기준일 종가', H.ret, '지금 팔면 몇 %인지'], ['상위 업종 비중', cc.v == null ? '-' : Math.round(cc.v) + '%', cc.grp ? cc.grp : '', 0, '한 업종에 얼마나 몰려 있는지'], ['보유 과열도', hh.v == null ? '-' : Math.round(hh.v) + '%', '20일 평균 +15% 초과', 0, '단기에 많이 오른 종목의 비중']],
      period: asof + ' 기준', parts: null, asof: asof, note: '보유 ' + H.items.length + '종목 · 약식'
    }));
    if (H.notes.length) { var w = el('section', 'ck-sec'); w.innerHTML = '<div class="ck-warns">' + H.notes.map(function (n) { return '<div class="ck-warn">' + esc(n) + '</div>'; }).join('') + '</div>'; root.appendChild(w); }
    var t = el('section', 'ck-sec');
    t.innerHTML = '<h3>보유 현황</h3><div class="ck-sub">입력한 잔고를 시세 기준일(' + asof + ') 종가로 평가했어요.' + (H.cur === 'USD' ? ' 금액은 달러 기준이에요.' : '') + '</div><div class="ck-tblwrap"><table class="ck-tbl ck-hold"><thead><tr><th>종목</th><th>평가금액</th><th>비중</th><th>평가수익률</th><th>20일 평균 대비<br><small>(이격)</small></th></tr></thead><tbody>' +
      H.items.slice().sort(function (a, b) { return b.mv - a.mv; }).map(function (x) {
        return '<tr><td>' + esc(x.name) + (H.mixed ? ' ' + mkBadge(x.code) : '') + '</td><td>' + money(x.mv, H.cur).replace(/원$/, '') + '</td><td>' + Math.round(x.mv / H.mv * 100) + '%</td><td class="' + cls(x.ret) + '">' + pct(x.ret) + '</td><td class="' + (x.gap > 0.15 ? 'dn' : '') + '">' + pct(x.gap) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    root.appendChild(t);
    root.appendChild(dxSection(dx, '보유 구성 진단', '잔고 모드에서는 성과 비교 없이 레짐 역행(매수일 입력 시)·업종 집중·보유 과열도만 진단해요.'));
  }

  function dxSection(dx, title, sub) {
    var s = el('section', 'ck-sec');
    s.innerHTML = '<h3>' + title + '</h3><div class="ck-sub">' + sub + '</div><div class="dx">' + dx.map(function (d, k) {
      return '<div class="dx-item"><div class="dx-name">' + ('①②③④⑤⑥'.charAt(k)) + ' ' + (d.name || DX[d.key].name) + '<span class="dx-badge ' + d.lv + '">' + BADGE[d.lv] + '</span></div>' +
        '<div class="dx-val ' + (d.lv === 'bad' ? 'dn' : d.lv === 'good' ? 'up' : '') + '">' + DXFMT(d) + '</div>' +
        '<div class="dx-easy">' + DX[d.key].easy + '</div>' +
        '<div class="dx-why"><b>왜 중요해요?</b>' + DX[d.key].why + '</div>' +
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
    return '<div class="ck-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="입력 거래 기준 계좌 가치와 ' + esc(R.benchName) + ' 추이">' + g +
      '<path d="' + path(k) + '" fill="none" stroke="#848D9C" stroke-width="1.5"/><path d="' + path(u) + '" fill="none" stroke="#E8C35A" stroke-width="2.2"/></svg>' +
      '<div class="ck-legend"><span><i style="background:#E8C35A"></i>내 계좌 (입력 거래 기준)</span><span><i style="background:#848D9C"></i>' + esc(R.benchName) + '</span></div></div>';
  }

  function gradeCard(c) {
    var s = el('section', 'gc'); S.card = c;
    s.innerHTML = '<div class="gc-head"><span class="gc-brand">MONEYBALL · ACCOUNT CHECKUP</span><span class="gc-date">' + esc(c.period) + '</span></div>' +
      '<div class="gc-main"><div><div class="gc-grade g-' + c.grade + '">' + c.grade + '</div><div class="gc-score"><b>' + Math.round(c.score) + '</b> / 100</div></div>' +
      '<div><p class="gc-verdict">' + esc(c.verdict) + '</p><div class="gc-tags">' + c.tags.map(function (t, i) { return '<span class="gc-tag' + (i ? ' alt' : '') + '">' + esc(t) + '</span>'; }).join('') + '</div></div></div>' +
      (c.scale ? '<div class="gc-scale">' + (c.anchor ? '<p class="gc-anchor">' + esc(c.anchor) + '</p>' : '') + '<div class="gc-steps">' + c.scale.map(function (g) {
        return '<div class="gc-step' + (g[0] === c.grade ? ' on' : '') + '" title="' + g[2] + '"><b>' + g[0] + '</b><span>' + g[1] + '</span></div>'; }).join('') + '</div>' +
        '<p class="gc-mean"><b>' + c.grade + '등급</b>은 ' + esc((c.scale.filter(function (g) { return g[0] === c.grade; })[0] || ['', '', ''])[2]) + '예요.</p></div>' : '') +
      '<div class="gc-kpis">' + c.kpis.map(function (k) { return '<div class="gc-kpi"><div class="l">' + k[0] + '</div><div class="v ' + cls(k[3]) + '">' + esc(k[1]) + '</div><div class="s">' + esc(k[2]) + '</div>' + (k[4] ? '<div class="e">' + esc(k[4]) + '</div>' : '') + '</div>'; }).join('') + '</div>' +
      (c.parts ? '<div class="gc-bars">' + c.parts.map(function (p) { return '<div class="gc-bar"><span>' + p[0] + '</span><span class="t"><i style="width:' + (p[1] / p[2] * 100).toFixed(0) + '%"></i></span><span class="p">' + p[1].toFixed(1) + '/' + p[2] + '</span></div>'; }).join('') + '</div>' : '') +
      '<div class="gc-foot"><span class="gc-note">' + esc(c.note) + ' · 통계 요약이며 투자 자문이 아닙니다</span><button class="ck-btn ck-btn-sm" id="ckPng">성적표 저장·공유</button></div>';
    s.querySelector('#ckPng').addEventListener('click', openShare);
    return s;
  }

  /* ---------------- PNG ---------------- */
  function loadImg(src) { return new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; }); }
  function drawCard(c) {
    var fontsP = document.fonts ? Promise.all(['700 300px "Source Serif 4"', '400 40px "Source Serif 4"', '700 40px "JetBrains Mono"', '700 30px "Pretendard Variable"'].map(function (f) { return document.fonts.load(f).catch(function () {}); })) : Promise.resolve();
    return Promise.all([fontsP, loadImg('img/logo-white.svg?v=4')]).then(function (r) {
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
        x.fillText(c.parts.map(function (p) { return (p[3] || p[0]) + ' ' + p[1].toFixed(1) + '/' + p[2]; }).join('  ·  '), 80, 1076);
      }
      // footer
      x.strokeStyle = 'rgba(168,132,46,.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(80, 1102); x.lineTo(W - 80, 1102); x.stroke();
      x.fillStyle = '#F2F4F8'; x.font = '600 30px ' + PF; var lead = '내 계좌도 진단해 보기';
      x.fillText(lead, 80, 1160); var lw = x.measureText(lead).width;
      x.fillStyle = '#EBCB6E'; x.font = '700 32px ' + MF; x.fillText('moneyballx.com/checkup', 80 + lw + 18, 1160);
      x.fillStyle = '#848D9C'; x.font = '400 22px ' + PF;
      x.fillText(c.note + ' · 시세 기준일 ' + (c.asof || S.kospi.asof), 80, 1208);
      x.fillText('입력된 거래 기록의 통계적 요약이며 투자 자문이 아닙니다.', 80, 1244);
      return cv;
    });
  }

  /* ---------------- 공유 윈도우 ----------------
   * 공유 문구·링크에는 수치·종목 등 개인 데이터를 절대 넣지 않는다 (이미지는 사용자가 직접 고른 경우에만 전달).
   * analytics는 share_click { method } 만 보낸다. */
  var CK_URL = 'https://moneyballx.com/checkup.html';
  var CK_MSG = '내 주식 계좌 등급을 30초 만에 진단해 준대요';
  /* 카카오 JS 키는 도메인 제한이 걸린 공개용 키 (developers.kakao.com에 moneyballx.com 등록) */
  window.MB_KAKAO_KEY = window.MB_KAKAO_KEY || 'd9009b4b290b323dce4bcbb86fdb244c';
  window.mbKakaoShare = window.mbKakaoShare || function (text, url) {
    var go = function () {
      try {
        if (!window.Kakao) return;
        if (!window.Kakao.isInitialized()) window.Kakao.init(window.MB_KAKAO_KEY);
        window.Kakao.Share.sendDefault({
          objectType: 'text',
          text: text,
          link: { webUrl: url, mobileWebUrl: url },
          buttonTitle: '열어 보기'
        });
      } catch (e) { window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text), '_blank'); }
    };
    if (window.Kakao && window.Kakao.Share) { go(); return; }
    var s = document.createElement('script');
    s.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.6/kakao.min.js';
    s.crossOrigin = 'anonymous';
    s.onload = go;
    document.head.appendChild(s);
  };
  /* 카드 이미지를 카카오에 올려 피드형(이미지+버튼)으로 공유. 실패하면 텍스트형 폴백 */
  window.mbKakaoShareCard = window.mbKakaoShareCard || function (file, title, desc, url, btn, onEnd) {
    var fin = function () { if (onEnd) onEnd(); };
    var fallback = function () { window.mbKakaoShare(desc, url); fin(); };
    var go = function () {
      try {
        if (!window.Kakao.isInitialized()) window.Kakao.init(window.MB_KAKAO_KEY);
        if (!file || !window.Kakao.Share.uploadImage) { fallback(); return; }
        window.Kakao.Share.uploadImage({ file: [file] }).then(function (res) {
          var iu = res && res.infos && res.infos.original && res.infos.original.url;
          if (!iu) { fallback(); return; }
          window.Kakao.Share.sendDefault({
            objectType: 'feed',
            content: { title: title, description: desc, imageUrl: iu, imageWidth: 1080, imageHeight: 1350, link: { webUrl: url, mobileWebUrl: url } },
            buttons: [{ title: btn, link: { webUrl: url, mobileWebUrl: url } }]
          });
          fin();
        }).catch(fallback);
      } catch (e) { fallback(); }
    };
    if (window.Kakao && window.Kakao.Share) { go(); return; }
    var s = document.createElement('script');
    s.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.6/kakao.min.js';
    s.crossOrigin = 'anonymous';
    s.onload = go;
    document.head.appendChild(s);
  };
  function copyText(s) {
    return new Promise(function (res, rej) {
      var legacy = function () {
        try {
          var t = document.createElement('textarea'); t.value = s; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.top = '0'; t.style.opacity = '0';
          document.body.appendChild(t); t.select(); var ok = document.execCommand('copy'); t.remove(); if (ok) res(); else rej();
        } catch (e) { rej(e); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(res, legacy); else legacy();
    });
  }
  function track(method) { try { if (typeof gtag === 'function') gtag('event', 'share_click', { method: method }); } catch (e) {} }
  function shareModal() {
    var m = $('#ckshare'); if (m) return m;
    m = el('div'); m.id = 'ckshare'; m.hidden = true;
    m.innerHTML = '<div class="skm-bg"></div><div class="skm-box" role="dialog" aria-modal="true" aria-label="성적표 저장·공유">' +
      '<button type="button" class="skm-x" aria-label="닫기">×</button>' +
      '<div class="skm-img"><span class="mini">성적표 만드는 중…</span></div>' +
      '<div class="skm-act"><button type="button" class="skm-save">이미지 저장</button><button type="button" class="skm-share" hidden>바로 공유하기</button></div>' +
      '<div class="skm-sub">성적표가 마음에 들었다면, 친구 계좌도 한번 진단해 보라고 알려 주세요</div>' +
      '<div class="skm-links"><button type="button" class="skm-kk">카카오톡</button><a class="skm-tg" target="_blank" rel="noopener">텔레그램</a><a class="skm-em">이메일</a><button type="button" class="skm-cp">링크 복사</button></div>' +
      '<div class="skm-hint mini">입력한 내용은 서버에 보내거나 저장하지 않아요. 공유 링크에도 내 계좌 정보는 담기지 않아요. 카카오톡 공유를 누를 때만 이 성적표 이미지 한 장이 카드 전송을 위해 카카오에 올라가요. 모바일에서는 이미지를 길게 눌러 저장할 수도 있어요.</div></div>';
    document.body.appendChild(m);
    var close = function () { m.hidden = true; document.body.style.overflow = ''; };
    m.querySelector('.skm-bg').onclick = close; m.querySelector('.skm-x').onclick = close;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.hidden) close(); });
    var tg = m.querySelector('.skm-tg'), em = m.querySelector('.skm-em');
    tg.href = 'https://t.me/share/url?url=' + encodeURIComponent(CK_URL) + '&text=' + encodeURIComponent(CK_MSG);
    em.href = 'mailto:?subject=' + encodeURIComponent('내 주식 계좌는 몇 등급일까?') + '&body=' + encodeURIComponent(CK_MSG + '\n' + CK_URL);
    tg.addEventListener('click', function () { track('telegram'); });
    em.addEventListener('click', function () { track('email'); });
    m.querySelector('.skm-kk').addEventListener('click', function (e) {
      track('kakao');
      var b = e.currentTarget, old = b.textContent;
      b.textContent = '카드 올리는 중…'; b.disabled = true;
      var done = function () { b.textContent = old; b.disabled = false; };
      var t = setTimeout(done, 6000);
      window.mbKakaoShareCard(m._file || null, '내 계좌 성적표가 나왔어요', CK_MSG, CK_URL, '내 계좌도 진단해 보기', function () { clearTimeout(t); done(); });
    });
    m.querySelector('.skm-cp').onclick = function (e) {
      var b = e.currentTarget, done = function () { b.textContent = '복사됐어요'; setTimeout(function () { b.textContent = '링크 복사'; }, 1600); };
      track('copy');
      copyText(CK_URL).then(done, function () { try { prompt('링크', CK_URL); } catch (er) { b.textContent = 'moneyballx.com/checkup.html'; } });
    };
    return m;
  }
  function openShare() {
    var c = S.card; if (!c) return;
    var m = shareModal(), box = m.querySelector('.skm-img');
    box.innerHTML = '<span class="mini">성적표 만드는 중…</span>';
    m.hidden = false; document.body.style.overflow = 'hidden';
    drawCard(c).then(function (cv) { return new Promise(function (res) { cv.toBlob(function (b) { res(b); }, 'image/png'); }); }).then(function (blob) {
      if (!blob) throw new Error('blob');
      if (m._url) URL.revokeObjectURL(m._url);
      var url = m._url = URL.createObjectURL(blob), name = 'moneyball-checkup-' + c.grade + '.png';
      var img = new Image(); img.src = url; img.alt = '내 계좌 성적표 ' + c.grade + ' 등급';
      box.innerHTML = ''; box.appendChild(img);
      m.querySelector('.skm-save').onclick = function () {
        var a = document.createElement('a'); a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); track('save');
      };
      var sb = m.querySelector('.skm-share'), file = null;
      try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
      m._file = file;
      var canFile = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
      sb.hidden = !(canFile || navigator.share);
      sb.onclick = function () {
        track('native');
        var p = canFile ? navigator.share({ files: [file], title: 'MONEYBALL 계좌 건강검진', text: CK_MSG + ' ' + CK_URL })
                        : navigator.share({ title: 'MONEYBALL 계좌 건강검진', text: CK_MSG, url: CK_URL });
        p.catch(function () {});
      };
    }).catch(function () { box.innerHTML = '<span class="mini">성적표를 만들지 못했어요. 다시 시도해 주세요</span>'; });
  }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function wrap(x, text, X, Y, maxW, lh) {
    // 어절 단위 줄바꿈 (한 어절이 너무 길면 글자 단위로 이어 감)
    var line = '', y = Y, fits = function (s) { return x.measureText(s).width <= maxW; };
    String(text).split(/\s+/).filter(Boolean).forEach(function (tk) {
      var cand = line ? line + ' ' + tk : tk;
      if (fits(cand)) { line = cand; return; }
      if (line) { x.fillText(line, X, y); y += lh; line = ''; }
      if (fits(tk)) { line = tk; return; }
      tk.split('').forEach(function (ch) { if (line && !fits(line + ch)) { x.fillText(line, X, y); y += lh; line = ch; } else line += ch; });
    });
    if (line) x.fillText(line, X, y); return y;
  }

  /* ---------------- method (공개 산식) ---------------- */
  function renderMethod() {
    var th = function (k) { var R = DX[k], u = R.unit === 'x' ? '배' : '%'; return '양호 ' + R.warn + u + ' 이하 · 주의 ' + R.warn + '~' + R.bad + u + ' · 위험 ' + R.bad + u + ' 초과'; };
    var GK = GOLDS.KR, GU = GOLDS.US;
    $('#ckMethodBody').innerHTML =
      '<h4>종합 등급 (체결내역 모드, 100점)</h4><ul>' +
      '<li><b>지수 대비 성과(알파) 40점</b>: 20점 + 초과수익(%p), 0~40점. 기간 1년 이상이면 CAGR 차이, 1년 미만이면 누적수익률 차이로 비교해요. 비교 지수는 한국 계좌 KOSPI, 미국 계좌 S&P 500, 혼합 계좌는 아래 혼합 지수예요.</li>' +
      '<li><b>번 돈 vs 잃은 돈(PF, 번 돈 합계 ÷ 잃은 돈 합계) 25점</b>: (PF - 0.5) ÷ 1.5 × 25, 0~25점. PF 2.0 이상 만점, 0.5 이하 0점. 청산 거래가 없으면 중립 12.5점. 청산 30건 미만이면 표본 크기에 비례해 중립점 쪽으로 줄여요(예: 10건이면 중립점과의 차이의 1/3만 반영).</li>' +
      '<li><b>최대 낙폭 관리(MDD, 고점에서 최대 몇 % 빠졌는지) 20점</b>: 최대 낙폭 10% 이내 20점, 40% 이상 0점, 사이 선형.</li>' +
      '<li><b>매매 습관 15점</b>: 15점에서 진단 항목 위험 1개당 3점, 주의 1개당 1.5점 차감.</li>' +
      '<li>등급: S 85점 이상 · A 70 · B 55 · C 40 · D 40 미만.</li></ul>' +
      '<h4>한국·미국 혼합 계좌</h4><ul>' +
      '<li>시장 판정: 6자리 종목코드나 한글 종목명은 한국, 영문 티커는 미국으로 봐요. 대표 미국 종목은 한글 이름(애플, 엔비디아 등)도 알아봐요.</li>' +
      '<li>합산 수익률: 미국 금액을 시세 기준일 환율(고정)로 원화 환산해 두 시장을 한 계좌로 이어 붙인 시간가중수익률이에요. 환율 변동 효과는 빼고 각 시장 현지통화 수익률만 반영해요. 달력은 두 시장 거래일의 합집합이고, 한쪽 휴장일은 직전 종가를 써요.</li>' +
      '<li>혼합 지수: 매일 수익률 = w<sub>KR</sub> × KOSPI 일간 수익률 + w<sub>US</sub> × S&P 500 일간 수익률. w는 기간 중 시장별 매수금액(원화 환산) 비중으로 고정해요. 종합 등급의 알파는 이 혼합 지수 대비로 계산해요.</li>' +
      '<li>시장별 섹션: 한국 거래는 KOSPI와 ' + GK.label + '(CAGR +' + GK.cagr + '%, MDD ' + GK.mdd + '%), 미국 거래는 S&P 500과 ' + GU.label + '(CAGR +' + GU.cagr + '%, MDD ' + GU.mdd + '%)에 따로 비교해요.</li></ul>' +
      '<h4>잔고 모드 약식 등급</h4><p>보유 과열도·업종 집중도·레짐 역행(매수일 입력 시) 항목을 양호 100, 주의 50, 위험 0으로 평균해 A 80 · B 60 · C 40 · D 미만으로 매겨요. 성과 데이터가 없어 S는 드리지 않아요.</p>' +
      '<h4>성과 재구성</h4><p>입력된 거래만으로 계좌를 다시 만들어요. 기간 중 최대 순투입액(매수 합계 - 매도 대금의 최댓값)을 원금으로 보고, 일별 평가액 = 원금 - 순투입액 + 보유 평가액으로 계산해요. 보유분은 해당일 종가로 평가하고 수수료·세금은 반영하지 않아요. 매도는 선입선출로 매입 단가를 맞추고, 입력 기간 이전 매수분에 대한 매도는 빼요. 청산 30건 미만은 표본 참고용, 기간 1년 미만의 CAGR은 연환산 참고용이에요.</p>' +
      '<h4>행동 진단 기준</h4><ul>' +
      '<li>① 추격 지수: 매수 전일 종가 상승률 +10% 이상 종목의 매수 비율. ' + th('chase') + '</li>' +
      '<li>② 과열 진입: 매수가 ÷ 직전 20일 종가 평균 - 1 이 +15% 초과인 매수 비율. ' + th('heat') + '</li>' +
      '<li>③ 레짐 역행 매수: 한국 매수는 매수 전일 외국인 선물 레짐(머니볼 4단계: 강한 우호·우호·중립·경계)이 경계인 날, 미국 매수는 매수 전일 S&P 500 종가가 200일 단순이평 아래인 날의 매수 비율. ' + th('regime') + '</li>' +
      '<li>④ 처분효과: 손실 거래 평균 보유일 ÷ 수익 거래 평균 보유일. ' + th('disp') + '</li>' +
      '<li>⑤ 테마·업종 집중도: 종목마다 하나의 업종(업종 정보가 없으면 대표 테마, 미국은 업종 또는 섹터)으로 묶었을 때 가장 큰 그룹의 비중(체결내역은 매수금액, 잔고는 평가금액 기준). ' + th('conc') + '</li>' +
      '<li>⑥ 보유 과열도(잔고): 현재가가 20일선 대비 +15% 초과인 보유 비중. ' + th('hheat') + '</li></ul>' +
      '<h4>매수 타점 등급 (체결내역 모드, 매수 건별)</h4><ul>' +
      '<li>매수 전날 종가 기준으로 아래 진입 대조의 네 조건 중 몇 개를 갖췄는지 세요. 4개 A(좋은 타점) · 3개 B(괜찮은 타점) · 2개 C(아쉬운 타점) · 0~1개 D(나쁜 타점).</li>' +
      '<li>감점: 매수 전날 +10% 이상 급등한 종목을 산 추격 매수면 한 단계, 매수가가 직전 20일 평균보다 30% 이상 높으면 한 단계 더 낮춰요(최저 D). 추격 감점은 머니볼 공개 모의투자 77건 부검에서 전일 급등 추격이 패배 요인으로 검출된 데 근거해요.</li>' +
      '<li>타점 카드의 근거 문장은 실제 조건 판정과 실제 시세로 계산한 수치(52주 최고가 대비 위치, 20일 평균 대비 가격, 전일 등락률)만 써요.</li></ul>' +
      '<h4>이 습관 하나만 고쳤다면</h4><p>추격 매수(전일 +10% 이상) · 과열 진입(20일 평균 +15% 초과) · 시장 분위기가 나쁠 때 매수(한국: 외인 선물 레짐 경계, 미국: S&P 500 200일선 아래) 중 행동 진단에서 주의·위험으로 나온 항목만 후보로 삼고, 해당 매수들이 손실을 냈고 빼고 다시 계산했을 때 가장 크게 나아지는 하나를 골라요. 그 매수들을 빼고 전체 매수 손익률(매수 건별 손익 합 ÷ 매수 금액 합)을 다시 계산해 보여 줘요. 주의·위험 항목이 없으면 손실을 냈고 빼면 1%p 이상 나아지는 항목을 써요.</p>' +
      '<h4>가장 아팠던 거래 · 승률 x 손익비</h4><p>가장 아팠던 거래는 손실 금액이 가장 큰 매수 1건이에요. 승률 x 손익비 칸은 승률 50%, 손익비 1을 기준으로 네 칸으로 나눠요.</p>' +
      '<h4>머니볼 조건·청산 규칙 대조 (체결내역 모드)</h4><p>가격 조건 기반 근사이며 실제 전략의 실적 필터(분기 실적 개선 등)는 제외했어요. 지표는 종가만으로 계산하고, 머니볼 수집 캐시의 전체 이력(워밍업 포함)으로 미리 계산해 둔 값이에요.</p><ul>' +
      '<li><b>진입 대조</b>: 매수 전일 종가 기준으로 네 조건을 모두 만족하면 통과예요. ① 시장 지수 종가 &gt; 200일 단순이평(한국 KOSPI, 미국 S&P 500) ② 정배열 EMA20 &gt; EMA60 &gt; EMA120 ③ 종가가 최근 250거래일 종가 최고가의 90% 이상(52주 신고가 10% 이내 근사) ④ 과열 아님: 종가 ÷ EMA20 - 1 이 +15% 미만. 해당 종목 상장 후 120거래일이 안 됐거나 시세가 없으면 판정 불가로 집계에서 빼요.</li>' +
      '<li><b>통과·비통과 평균</b>: 매수 건별 실제 수익률(매도분은 체결가, 남은 수량은 시세 기준일 종가)의 단순 평균이에요.</li>' +
      '<li><b>가상 청산</b>: 같은 매수가에서 출발해 매수일 종가부터 다음 중 먼저 오는 날의 종가에 판 것으로 봐요. 익절 신호(최근 20거래일 안에 종가 ÷ EMA20 ≥ 1.20이 있었고, 그날 RSI14가 70 위에서 아래로 내려옴) · EMA60 이탈(EMA60 위에 있던 종가가 아래로 내려온 날, 매수 때 이미 아래였다면 한 번 위로 올라선 뒤부터 적용) · 매수일로부터 60거래일 경과. 시세 기준일까지 어느 것도 없으면 규칙상 보유 중으로 표시해요.</li>' +
      '<li><b>실제 vs 규칙 비교</b>: 실제로 전량 매도가 끝났고 규칙상 청산도 끝난 매수만 같은 수량으로 비교해요(총 손익·승률·평균 보유 달력일). 비교 건수 10건 미만은 참고용이에요.</li>' +
      '<li><b>코멘트 규칙</b>: 통과 매수 평균이 비통과보다 2%p 이상 높거나 낮으면 선정 차이로 서술해요. 규칙 손익이 실제보다 비교 원금의 2% 넘게 좋고 실제 보유가 규칙보다 20% 넘게 길면 \'청산이 늦었음\', 규칙 보유가 더 길면 \'일찍 내림\', 규칙 손익이 2% 넘게 나쁘면 \'청산은 규칙보다 나았음\', 그 사이는 \'비슷함\'으로 서술해요.</li></ul>' +
      '<h4>비교 기준</h4><p>' + GK.label + ' 수치(CAGR +' + GK.cagr + '%, MDD ' + GK.mdd + '%)는 ' + GK.note + ', ' + GU.label + ' 수치(CAGR +' + GU.cagr + '%, MDD ' + GU.mdd + '%)는 ' + GU.note + '로 실제 운용 성과가 아니며, 같은 기간 비교가 아닌 장기 기준선이에요.</p>';
  }

  /* ---------------- 이미지 입력: 스크린샷 OCR ----------------
   * 이미지와 인식 결과는 서버로 보내지 않는다. 외부에서 받는 것은 인식 엔진(Tesseract.js)과
   * 언어 모델 파일뿐이며(jsdelivr CDN, 이미지가 처음 들어올 때만), 인식은 이 브라우저의 Web Worker에서 돈다. */
  var TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var OCR = { opt: null, items: [], seq: 0, workerP: null, running: false, idleT: null, cur: null, engineReady: false };
  var OCR_FAIL = '이미지를 읽지 못했어요. 증권사 화면의 글자를 복사해 텍스트로 붙여넣어 주세요.';

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  // OCR 종목명 관대 매칭: 정확 → 포함 → 편집거리(3~4자 1, 5자 이상 2) → 유일 접두. 후보가 유일할 때만 채택.
  function fuzzyCode(raw) {
    var k = normName(raw).replace(/[^0-9A-Z가-힣&]/g, '');
    if (k.length < 2) return null;
    if (S.byName[k]) return { code: S.byName[k], d: 0 };
    if (/^\d{6}$/.test(k) && S.names.s[k]) return { code: k, d: 0 };
    var i, nk;
    for (i = 0; i < S.nameKeys.length; i++) { nk = S.nameKeys[i]; if (nk.length >= 3 && k.indexOf(nk) >= 0) return { code: S.byName[nk], d: 1 }; }
    if (k.length >= 3) {
      var tol = k.length <= 4 ? 1 : 2, best = tol + 1, hits = [];
      for (i = 0; i < S.nameKeys.length; i++) {
        nk = S.nameKeys[i]; var d = lev(k, nk, tol);
        if (d < best) { best = d; hits = [nk]; } else if (d === best) hits.push(nk);
      }
      if (best <= tol && hits.length === 1) return { code: S.byName[hits[0]], d: best };
      if (best > tol) {
        var pre = S.nameKeys.filter(function (x) { return x.indexOf(k) === 0; });
        if (pre.length === 1) return { code: S.byName[pre[0]], d: 1 };
      }
      // 자모 단위 거리: OCR은 글자 전체보다 획 일부(ㅇ↔ㅁ, ㅔ↔ㅐ)를 틀리는 경우가 많다. 2등과 2 이상 벌어질 때만 채택
      var kj = jamo(k), tj = Math.max(1, Math.round(kj.length * 0.35)), b1 = tj + 1, b2 = tj + 1, bk = null;
      if (!S.nameJamo) S.nameJamo = S.nameKeys.map(jamo);
      for (i = 0; i < S.nameKeys.length; i++) {
        var dj = lev(kj, S.nameJamo[i], tj + 1);
        if (dj < b1) { b2 = b1; b1 = dj; bk = S.nameKeys[i]; } else if (dj < b2) b2 = dj;
      }
      if (bk && b1 <= tj && b2 >= b1 + 2) return { code: S.byName[bk], d: 2 };
    }
    return null;
  }
  // 이름이 애매할 때 쓸 후보: 자모 거리 상위 n개 (거리 상한 = 자모 길이의 절반)
  function nameCands(raw, n) {
    var k = normName(raw).replace(/[^0-9A-Z가-힣&]/g, ''); if (k.length < 2 || !/[가-힣]/.test(k)) return [];
    if (!S.nameJamo) S.nameJamo = S.nameKeys.map(jamo);
    var kj = jamo(k), lim = Math.round(kj.length * 0.5), out = [];
    S.nameKeys.forEach(function (nk, i) { var d = lev(kj, S.nameJamo[i], lim); if (d <= lim) out.push({ code: S.byName[nk], d: d }); });
    return out.sort(function (a, b) { return a.d - b.d; }).slice(0, n);
  }
  function jamo(s) {
    var o = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i) - 0xAC00;
      if (c >= 0 && c < 11172) { o += String.fromCharCode(0x1100 + ((c / 588) | 0), 0x1161 + (((c % 588) / 28) | 0)); if (c % 28) o += String.fromCharCode(0x11A7 + c % 28); }
      else o += s.charAt(i);
    }
    return o;
  }
  // OCR 숫자 보정: O→0, l/I/|→1, 공백 제거, 마침표 천단위(18.420) → 정수
  function ocrNum(t) {
    var s = String(t).replace(/\s+/g, '').replace(/[−–]/g, '-');
    var core = s.replace(/[,.\-+%원주()]/g, '');
    if (!core) return null;
    var fixed = core.replace(/[Oo]/g, '0').replace(/[lI|!]/g, '1');
    var dg = (fixed.match(/\d/g) || []).length;
    if (!dg || dg < fixed.length * 0.75 || !/\d/.test(core)) return null;
    s = s.replace(/[Oo]/g, '0').replace(/[lI|!]/g, '1');
    var pctg = /%/.test(s), sign = /^[\-+]/.test(s) ? s.charAt(0) : '';
    var b = s.replace(/[^\d,.]/g, ''), v;
    if (/^\d{1,3}([.,]\d{3})+$/.test(b)) v = +b.replace(/[.,]/g, '');
    else if (/^\d+[.,]\d{1,2}$/.test(b)) v = +b.replace(',', '.');
    else v = +b.replace(/[.,]/g, '');
    if (!isFinite(v)) return null;
    return { v: v, sign: sign, pct: pctg };
  }

  function loadScript(u) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = u; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = res; s.onerror = function () { rej(new Error('script')); }; document.head.appendChild(s);
    });
  }
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms); })]); }
  function getWorker() {
    if (OCR.workerP) return OCR.workerP;
    ocrStatus('인식 엔진을 내려받는 중이에요. 처음 한 번만 받고 약 9MB예요.', 0.02);
    OCR.workerP = withTimeout(loadScript(TESS_URL).then(function () {
      return window.Tesseract.createWorker(['kor', 'eng'], 1, { logger: ocrLog });
    }).then(function (w) {
      return w.setParameters({ preserve_interword_spaces: '1' }).then(function () { OCR.engineReady = true; return w; });
    }), 150000);
    OCR.workerP.catch(function () { OCR.workerP = null; });
    return OCR.workerP;
  }
  function idleTerminate() {
    clearTimeout(OCR.idleT);
    OCR.idleT = setTimeout(function () {
      if (OCR.running || !OCR.workerP) return;
      var p = OCR.workerP; OCR.workerP = null; OCR.engineReady = false;
      p.then(function (w) { w.terminate(); }).catch(function () {});
    }, 180000);
  }
  function ocrLog(m) {
    if (!m || !m.status) return;
    var p = typeof m.progress === 'number' ? m.progress : 0;
    if (m.status === 'recognizing text' && OCR.cur) {
      ocrStatus('이미지 인식 중 ' + OCR.cur.k + '/' + OCR.cur.n + ' · ' + Math.round(p * 100) + '%', (OCR.cur.k - 1 + p) / OCR.cur.n);
    } else if (!OCR.engineReady) {
      var lab = /traineddata/.test(m.status) ? '한글 인식 모델을 내려받는 중이에요' : '인식 엔진을 준비하는 중이에요';
      ocrStatus(lab + ' (처음 한 번, 약 9MB) · ' + Math.round(p * 100) + '%', 0.05 + p * 0.9);
    }
  }
  function ocrStatus(msg, frac, kind) {
    var box = $('#ckOcr'); if (!box) return;
    box.hidden = !msg; box.className = 'ck-ocr' + (kind ? ' ' + kind : '');
    $('#ckOcrT').textContent = msg || '';
    $('#ckOcrBar').style.width = (frac == null ? 0 : Math.round(clamp(frac, 0, 1) * 100)) + '%';
    $('#ckOcrBar').parentNode.hidden = frac == null;
  }

  // 전처리: 업스케일(2배 이상) → 그레이스케일 → 다크 테마 자동 반전 → 대비 보정
  function prepImage(file, opt) {
    opt = opt || {};
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        try {
          var w = im.naturalWidth, h = im.naturalHeight;
          var sc = opt.scale || Math.max(2, Math.min(6, Math.ceil(1400 / w)));
          var gam = opt.gamma || 1.6;
          while (sc > 1 && w * sc * h * sc > 2.4e7) sc -= 0.5;
          var cw = Math.round(w * sc), ch = Math.round(h * sc);
          var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
          var cx = cv.getContext('2d', { willReadFrequently: true });
          cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(im, 0, 0, cw, ch);
          var d = cx.getImageData(0, 0, cw, ch), p = d.data, n = cw * ch, hist = new Uint32Array(256), i, g, q;
          for (i = 0; i < n; i++) { q = i << 2; g = (p[q] * 77 + p[q + 1] * 150 + p[q + 2] * 29) >> 8; p[q] = g; hist[g]++; }
          var acc = 0, med = 0; for (g = 0; g < 256; g++) { acc += hist[g]; if (acc >= n / 2) { med = g; break; } }
          var inv = med < 110, lo = 0, hi = 255, c = 0;
          for (g = 0; g < 256; g++) { c += hist[g]; if (c >= n * 0.005) { lo = g; break; } }
          c = 0; for (g = 255; g >= 0; g--) { c += hist[g]; if (c >= n * 0.005) { hi = g; break; } }
          var span = Math.max(1, hi - lo), lut = new Uint8Array(256);
          for (g = 0; g < 256; g++) {
            var x = clamp((g - lo) / span, 0, 1); if (inv) x = 1 - x;
            lut[g] = Math.round(255 * Math.pow(x, gam));   // 감마로 흐린 회색 글자를 진하게
          }
          for (i = 0; i < n; i++) { q = i << 2; g = lut[p[q]]; p[q] = p[q + 1] = p[q + 2] = g; p[q + 3] = 255; }
          cx.putImageData(d, 0, 0);
          URL.revokeObjectURL(url);
          res({ canvas: cv, scale: sc, dark: inv });
        } catch (e) { URL.revokeObjectURL(url); rej(e); }
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('img')); };
      im.src = url;
    });
  }

  function ocrWords(data) {
    var out = [];
    function push(w) { var t = (w.text || '').trim(); if (t && w.bbox) out.push({ t: t, c: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 }); }
    (data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (pp) { (pp.lines || []).forEach(function (l) { (l.words || []).forEach(push); }); }); });
    if (!out.length && data.words) data.words.forEach(push);
    return out;
  }
  function groupRows(ws) {
    var hs = ws.map(function (w) { return w.y1 - w.y0; }).sort(function (a, b) { return a - b; });
    var mh = hs[hs.length >> 1] || 10, rows = [];
    ws.slice().sort(function (a, b) { return (a.y0 + a.y1) - (b.y0 + b.y1); }).forEach(function (w) {
      var yc = (w.y0 + w.y1) / 2, r = rows[rows.length - 1];
      if (r && Math.abs(yc - r.yc) < mh * 0.6) { r.ws.push(w); r.yc = (r.yc * (r.ws.length - 1) + yc) / r.ws.length; }
      else rows.push({ yc: yc, ws: [w] });
    });
    rows.forEach(function (r) {
      r.ws.sort(function (a, b) { return a.x0 - b.x0; });
      // 글자 단위로 쪼개진 한글 단어를 다시 붙인다 (간격이 좁고 둘 다 숫자가 없을 때)
      var m = [];
      r.ws.forEach(function (w) {
        var p = m[m.length - 1];
        if (p && !/\d/.test(p.t) && !/\d/.test(w.t) && /[가-힣]/.test(p.t + w.t) && w.x0 - p.x1 < mh * 0.5) {
          p.t += w.t; p.x1 = w.x1; p.y0 = Math.min(p.y0, w.y0); p.y1 = Math.max(p.y1, w.y1); p.c = Math.min(p.c, w.c);
        } else m.push({ t: w.t, c: w.c, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 });
      });
      r.ws = m;
    });
    rows.forEach(function (r) { r.text = r.ws.map(function (w) { return w.t; }).join(' '); });
    return { rows: rows, mh: mh };
  }

  // 표 머리글 → 열 역할 (머리글은 표 시작 위치와 열 힌트로만 쓰고, 값은 아래 수치 정합성으로 확정한다)
  var HK = [
    ['name', ['종목명', '종목']],
    ['px', ['매입가', '매입단가', '평균단가', '평단가', '평균가', '체결단가', '체결가', '매수단가', '매수가', '매도단가', '매수평균가']],
    ['qty', ['잔고수량', '보유수량', '체결수량', '보유량']],
    ['side', ['매매구분', '주문구분', '구분']],
    ['date', ['체결일자', '주문일자', '매매일자', '거래일자', '일자', '날짜', '체결일', '주문일', '매수일']],
    ['cur', ['현재가']],
    ['x', ['평가손익', '수익률', '평가금액', '매입금액', '주문단가', '주문수량', '주문가', '지정거래소', '전송거래소', '체결금액', '매도가능', '주문번호', '원주문']]
  ];
  function hdrRole(t) {
    var k = String(t).replace(/[^가-힣]/g, ''); if (k.length < 2) return null;
    var best = null;
    HK.forEach(function (H) {
      H[1].forEach(function (w) {
        var d = w === k ? 0 : (k.length >= 3 && w.length >= 3 ? lev(k, w, 1) : 9);
        if (d <= 1 && (!best || d < best.d || (d === best.d && w.length > best.w.length))) best = { role: H[0], d: d, w: w };
      });
    });
    return best;
  }
  function hdrCols(row) {
    var cols = [], ws = row.ws, i = 0;
    while (i < ws.length) {
      var two = i + 1 < ws.length ? hdrRole(ws[i].t + ws[i + 1].t) : null, one = hdrRole(ws[i].t);
      if (two && (two.d === 0 || !one) && (!one || two.w.length > one.w.length)) { cols.push({ role: two.role, w: two.w, x0: ws[i].x0, x1: ws[i + 1].x1 }); i += 2; continue; }
      if (one) cols.push({ role: one.role, w: one.w, x0: ws[i].x0, x1: ws[i].x1 });
      i++;
    }
    cols.forEach(function (c) { c.xc = (c.x0 + c.x1) / 2; });
    return cols;
  }
  function rowHasNum(row) { return row.ws.some(function (w) { var n = ocrNum(w.t); return n && !n.pct && /\d{2}/.test(w.t); }); }
  function findHeader(rows, mh) {
    var best = null;
    for (var i = 0; i < rows.length; i++) {
      if (rowHasNum(rows[i])) continue;
      var c1 = hdrCols(rows[i]); if (!c1.length) continue;
      var lines = [c1], end = i;
      if (i + 1 < rows.length && rows[i + 1].yc - rows[i].yc < mh * 2.8 && !rowHasNum(rows[i + 1])) {
        var c2 = hdrCols(rows[i + 1]); if (c2.length) { lines.push(c2); end = i + 1; }
      }
      var all = lines[0].concat(lines[1] || []);
      var key = all.filter(function (c) { return c.role !== 'x'; }).length;
      var sc = all.length + (lines.length === 2 ? 2 : 0);
      if (all.length >= 2 && key >= 1 && (!best || sc >= best.sc)) best = { lines: lines, end: end, sc: sc };
      if (lines.length === 2) i++;
    }
    return best;
  }
  function colIdx(cols, xc) {
    var bi = -1, bd = 1e9;
    cols.forEach(function (c, k) { var d = xc < c.x0 ? c.x0 - xc : xc > c.x1 ? xc - c.x1 : 0; d = d * 2 + Math.abs(xc - c.xc) * 0.25; if (d < bd) { bd = d; bi = k; } });
    return bi;
  }
  // 소수점·쉼표가 빠져 둘로 쪼개진 숫자(1.974 560, 47 66%)를 다시 붙인다
  function mergeNums(ws, mh) {
    var out = [];
    ws.forEach(function (w) {
      var p = out[out.length - 1], gap = p ? w.x0 - p.x1 : 1e9;
      if (p && gap < mh * 0.9 && /\d$/.test(p.t) && !/%$/.test(p.t) &&
        ((/^\d{1,3}%$/.test(w.t) && /^[\-+]?\d{1,3}$/.test(p.t)) || (/^\d{3}([,.]\d{3})*$/.test(w.t) && /\d[,.]\d{3}$/.test(p.t)))) {
        p.t = p.t + (/%$/.test(w.t) ? '.' : '') + w.t; p.x1 = w.x1; p.c = Math.min(p.c, w.c);
      } else out.push({ t: w.t, c: w.c, x0: w.x0, x1: w.x1 });
    });
    return out;
  }
  var SUBL = /^(현금|신용|대출|담보|예탁)/;
  var RSIDE_B = /[매메며]\s?수/, RSIDE_S = /[매메며]\s?도/;

  // 단어 좌표 → 원시 레코드. 두 줄 레코드(종목명 줄 + 구분/수익률 줄)와 접힌 종목명을 처리한다
  function layoutRecs(rows, mh) {
    var H = findHeader(rows, mh);
    var hw = H ? H.lines[0].concat(H.lines[1] || []).map(function (c) { return c.w; }).join(' ') : '';
    var recs = [], cur = null, twoLine = !!(H && H.lines.length === 2);
    function flush() { if (cur && cur.nums.length) recs.push(cur); cur = null; }
    function hcat(li, x) {
      if (!H) return null; var cols = H.lines[li] || (li === 0 ? H.lines[0] : null); if (!cols) return null;
      var k = colIdx(cols, x); return k >= 0 ? cols[k].role : null;
    }
    rows.slice(H ? H.end + 1 : 0).forEach(function (row) {
      var ws = mergeNums(row.ws, mh);
      var nums = [], nameW = [], seen = false, txt = ws.map(function (w) { return w.t; }).join(' ');
      ws.forEach(function (w) {
        var n = ocrNum(w.t);
        if (n) { seen = true; if (!n.pct) nums.push({ v: n.v, signed: n.sign === '-', x: (w.x0 + w.x1) / 2, c: w.c }); }
        else if (!seen) nameW.push(w);
      });
      var nameT = nameW.map(function (w) { return w.t; }).join(' ').trim();
      var first = nameT.replace(/[^가-힣A-Za-z]/g, '');
      var isSub = cur && !cur.sub && cur.nums.length && (/\d\s?%/.test(txt) || (SUBL.test(first) && !fuzzyCode(nameT)) || ((RSIDE_B.test(nameT) || RSIDE_S.test(nameT)) && !fuzzyCode(nameT)));
      if (isSub) {
        twoLine = true; cur.sub = true;
        if (RSIDE_B.test(nameT)) cur.side = 'B'; else if (RSIDE_S.test(nameT)) cur.side = 'S';
        nums.forEach(function (n) { n.li = 1; n.hcat = hcat(1, n.x); cur.nums.push(n); });
        return;
      }
      if (!nums.length) {
        if (!nameT || !/[가-힣A-Za-z]{2}/.test(nameT)) return;
        if (cur && !cur.sub && cur.nums.length && twoLine) { cur.name += ' ' + nameT; return; }   // 두 줄로 접힌 종목명
        flush(); cur = { name: nameT, nums: [], sub: false, side: null, conf: 100, y: row.yc };
        nameW.forEach(function (w) { cur.conf = Math.min(cur.conf, w.c); });
        return;
      }
      if (!(cur && !cur.nums.length && !cur.sub && !nameT)) { flush(); cur = { name: nameT, nums: [], sub: false, side: null, conf: 100, y: row.yc }; }
      if (RSIDE_B.test(nameT) && !fuzzyCode(nameT)) cur.side = 'B'; else if (RSIDE_S.test(nameT) && !fuzzyCode(nameT)) cur.side = 'S';
      nameW.concat(ws.filter(function (w) { return ocrNum(w.t); })).forEach(function (w) { cur.conf = Math.min(cur.conf, w.c); });
      nums.forEach(function (n) { n.li = 0; n.hcat = hcat(0, n.x); cur.nums.push(n); });
    });
    flush();
    var sides = recs.filter(function (r) { return r.side; }).length;
    var mode = sides && sides >= recs.length / 2 ? 'trades' :
      (/체결|매매구분|주문/.test(hw) && !/잔고|평가|매입/.test(hw) ? 'trades' : 'hold');
    return { mode: mode, recs: recs, hasHeader: !!H, hasDateCol: !!H && H.lines.some(function (L) { return L.some(function (c) { return c.role === 'date'; }); }) };
  }

  // 잔고 수치 정합성: 수량 x 현재가 = 평가금액, 평가금액 - 수량 x 매입가 = 평가손익. 맞는 조합을 찾아 오독을 걸러낸다
  function solveHold(nums, ref) {
    var u = nums.filter(function (n) { return n.v > 0; }), best = null;
    function priceOk(v) { return v >= 50 && (!ref || (v > ref / 3 && v < ref * 3)); }
    u.forEach(function (q) {
      if (!Number.isInteger(q.v) || q.v > 5e7) return;
      u.forEach(function (c) {
        if (c === q || !priceOk(c.v)) return;
        u.forEach(function (A) {
          if (A === q || A === c) return;
          var e = Math.abs(q.v * c.v / A.v - 1); if (e >= 0.006) return;
          var sc = e + (ref ? Math.abs(Math.log(c.v / ref)) * 0.01 : 0) + (q.li === 0 && c.li === 1 && A.li === 1 ? 0 : 0.003);
          if (!best || sc < best.sc) best = { q: q, c: c, A: A, sc: sc };
        });
      });
    });
    if (!best) {   // 현재가 한 자리 오독 수리: 평가금액/수량이 읽은 수와 한 글자 차이
      u.forEach(function (q) {
        if (best || !Number.isInteger(q.v) || q.v < 2) return;
        u.forEach(function (A) {
          if (best || A === q) return;
          var est = A.v / q.v, r = Math.round(est);
          if (!priceOk(r) || Math.abs(est - r) > 0.05 || q.v * r < 1000) return;
          var c = u.filter(function (x) { return x !== q && x !== A && lev(String(x.v), String(r), 2) <= (String(r).length >= 5 ? 2 : 1); })[0];
          if (c || (ref && Math.abs(r / ref - 1) < 0.15)) best = { q: q, c: { v: r }, A: A, fixed: c, rep: true };
        });
      });
    }
    if (!best) return null;
    var Q = best.q.v, C = best.c.v, A = best.A.v;
    var rest = nums.filter(function (n) { return n !== best.q && n !== best.c && n !== best.A && n !== best.fixed; });
    var p = null;
    rest.forEach(function (x) {
      if (x.v <= 0 || x.v > C * 6 || x.v < C / 6) return;
      rest.forEach(function (pl) {
        if (pl === x || !pl.v) return;
        var d = Math.abs(Math.abs(A - Q * x.v) / pl.v - 1);
        if (d < 0.02 && (!p || d < p.d)) p = { v: x.v, d: d, strong: true };
      });
      if (Math.abs(A - Q * x.v) < A * 0.0005 && (!p || !p.strong)) p = { v: x.v, d: 0, strong: true };   // 손익 0
    });
    if (!p) {   // 매입가를 못 읽었으면 평가손익으로 역산
      var pl = rest.filter(function (x) { return x.li === 0; }).sort(function (a, b) { return b.v - a.v; })[0];
      if (pl) {
        var loss = (A + pl.v) / Q, gain = (A - pl.v) / Q, pick = null;
        if (pl.signed) pick = loss;
        else {
          var near1 = function (e) { return rest.some(function (x) { return x !== pl && lev(String(x.v), String(Math.round(e)), 2) <= 2; }); };
          pick = near1(loss) && !near1(gain) ? loss : near1(gain) && !near1(loss) ? gain : null;
        }
        if (pick && pick > C / 6 && pick < C * 6) p = { v: Math.round(pick), strong: false };
      }
    }
    if (!p) {
      var nb = rest.filter(function (x) { return x.v > C / 6 && x.v < C * 6 && x !== best.c; }).sort(function (a, b) { return Math.abs(Math.log(a.v / C)) - Math.abs(Math.log(b.v / C)); })[0];
      if (nb) p = { v: nb.v, strong: false };
    }
    return { q: Q, p: p ? p.v : null, cur: C, strong: !!(p && p.strong && !best.rep) };
  }

  // 원시 레코드 → 기존 resolveRec 입력. 반환: { rec, low }
  function finalizeRec(r, mode) {
    if (r.txt) return { rec: r, low: true };
    var ref = r.code ? lastClose(r.code) : null, low = r.low, nums = null;
    if (mode === 'hold') {
      var s = solveHold(r.nums, ref);
      if (s && s.p) {
        nums = [{ v: s.q, signed: false, suf: '', cat: 'qty', ltext: '보유' }, { v: s.p, signed: false, suf: '', cat: 'px', ltext: '매입' }];
        low = r.nameLow || !s.strong;
      }
    }
    if (!nums) {
      if (mode === 'hold') low = true;
      nums = r.nums.map(function (n) {
        var c = n.hcat === 'px' ? 'px' : n.hcat === 'qty' ? 'qty' : n.hcat === 'cur' ? 'cur' : n.hcat ? 'amt' : null;
        return { v: n.v, signed: n.signed, suf: '', cat: c, ltext: c === 'px' || c === 'qty' ? '체결' : '' };
      });
    }
    return { rec: { date: r.date || null, code: r.code, side: r.side, nums: nums, header: null }, low: low };
  }

  // 한 번 인식: 전처리 배율·감마를 바꿔 가며 여러 번 돌릴 수 있게 분리
  function ocrPass(it, opt, k, n, label) {
    return prepImage(it.file, opt).then(function (pre) {
      return getWorker().then(function (w) {
        return w.setParameters({ tessedit_pageseg_mode: String(opt.psm || 6) }).then(function () { return w; });
      }).then(function (w) {
        OCR.cur = { k: k, n: n };
        ocrStatus('이미지 인식 중 ' + k + '/' + n + (label || ''), (k - 1) / n);
        return withTimeout(w.recognize(pre.canvas, {}, { text: true, blocks: true }), 120000);
      }).then(function (res) {
        var G = groupRows(ocrWords(res.data)), L = layoutRecs(G.rows, G.mh);
        L.recs.forEach(function (r) {
          var f = fuzzyCode(r.name);
          r.code = f ? f.code : null; r.rawName = r.name.replace(/\s+/g, ' ');
          r.nameLow = !f || f.d > 0;
          r.low = r.nameLow || r.conf < 75;
          r.y = r.y / pre.scale;
          r.ok = L.mode === 'hold' ? !!solveHold(r.nums, null) : r.nums.length >= 2;
          // 머리글 없이 읽은 화면에서 자모 거리로만 맞춘 이름은 수치가 맞을 때만 인정
          if (f && f.d > 1 && !L.hasHeader && !r.ok) { r.code = null; r.nameLow = r.low = true; }
          // 영문 2~3자 종목명(TP 등)은 잡음과 겹치기 쉬워 수치가 맞을 때만 인정
          if (r.code && /^[A-Z0-9&]{1,3}$/.test(normName(nameOf(r.code))) && !r.ok) { r.code = null; r.nameLow = r.low = true; }
        });
        L.recs = L.recs.filter(function (r) { return r.code || (/[가-힣A-Za-z]{2}/.test(r.name) && r.nums.length >= 2); });
        L.G = G; L.scale = pre.scale; L.mh = G.mh / pre.scale; L.w = pre.canvas.width / pre.scale;
        return L;
      });
    });
  }
  function recScore(r) { return (r.code ? (r.nameLow ? 2 : 3) : 0) + (r.ok ? 2 : 0) + Math.min(r.nums.length, 8) * 0.01; }
  // 여러 번 읽은 결과를 화면 위치(y)로 맞춰 행마다 가장 믿을 만한 판독을 고른다
  function mergePasses(Ls) {
    var base = Ls[0], out = base.recs.slice(), tol = Math.max(4, base.mh * 0.9);
    Ls.slice(1).forEach(function (L) {
      if (L.mode !== base.mode) return;
      L.recs.forEach(function (r) {
        var m = null;
        out.forEach(function (o, i) { var d = Math.abs(o.y - r.y); if (d < tol && (!m || d < m.d)) m = { i: i, d: d }; });
        if (m) {
          var o = out[m.i], alts = (o.alts || [o.name]).concat(r.alts || [r.name]);
          o.alts = r.alts = alts;
          if (recScore(r) > recScore(o)) {
            if (!r.code && o.code) { r.code = o.code; r.nameLow = o.nameLow; r.rawName = o.rawName; }
            out[m.i] = r;
          } else if (!o.code && r.code) { o.code = r.code; o.nameLow = r.nameLow; o.rawName = r.rawName; o.low = true; }
        } else if (r.code && r.ok) out.push(r);
      });
    });
    out.sort(function (a, b) { return a.y - b.y; });
    return out;
  }
  function recognizeItem(it, k, n) {
    var o1 = OCR.opt || {}, passes = [];
    return ocrPass(it, o1, k, n).then(function (L) {
      passes.push(L); it.G = L.G;   // 디버그용(메모리에만 보관)
      var unresolved = L.recs.filter(function (r) { return !r.code || !r.ok; }).length;
      if (OCR.opt || (!unresolved && L.recs.length)) return;
      // 못 읽은 행이 있으면 배율을 바꿔 한두 번 더 읽는다 (작은 이미지일수록 효과가 크다)
      var s = L.scale, alts = L.w < 700 ? [{ scale: Math.max(3, s - 1), gamma: 1.6 }, { scale: Math.max(3, s - 2), gamma: 1.2 }] : [{ scale: s + 1, gamma: 1.3 }];
      return alts.reduce(function (p, o, j) {
        return p.then(function () {
          var last = passes[passes.length - 1];
          if (passes.length > 1 && !last.recs.filter(function (r) { return !r.code || !r.ok; }).length) return;
          return ocrPass(it, o, k, n, ' · 보정 ' + (j + 2) + '차').then(function (L2) { passes.push(L2); }).catch(function () {});
        });
      }, Promise.resolve());
    }).then(function () {
      var L = passes[0], recs = passes.length > 1 ? mergePasses(passes) : L.recs;
      if (recs.length) return { mode: L.mode, recs: recs, noDate: L.mode === 'trades' && !L.hasDateCol };
      // 표 구조를 못 잡으면: 줄 단위 텍스트를 숫자 보정 후 기존 텍스트 파서로
      var txt = L.G.rows.map(function (r) { return r.ws.map(function (w) { var nn = ocrNum(w.t); return nn && !nn.pct ? (nn.sign === '-' ? '-' : '') + nn.v : w.t; }).join('  '); }).join('\n');
      var P = parseText(txt);
      P.recs.forEach(function (r) { r.txt = true; });
      return { mode: P.mode, recs: P.recs, noDate: false };
    });
  }

  function renderThumbs() {
    var box = $('#ckImgs'); if (!box) return;
    box.hidden = !OCR.items.length;
    box.innerHTML = '';
    OCR.items.forEach(function (it) {
      var d = el('div', 'ck-thumb' + (it.st === 'fail' ? ' fail' : ''));
      var st = it.st === 'wait' ? '대기' : it.st === 'run' ? '인식 중' : it.st === 'fail' ? '실패' : (it.res.recs.length + '행');
      d.innerHTML = '<img alt="" src="' + it.url + '"><span>' + st + '</span><button type="button" aria-label="이미지 삭제" data-rm="' + it.id + '">&times;</button>';
      box.appendChild(d);
    });
  }
  function addImages(files) {
    var imgs = Array.prototype.filter.call(files || [], function (f) { return f && /^image\//.test(f.type); });
    if (!imgs.length) return false;
    imgs.forEach(function (f) { OCR.items.push({ id: ++OCR.seq, file: f, url: URL.createObjectURL(f), st: 'wait', res: null }); });
    renderThumbs(); ensureBase(); pumpOCR();
    return true;
  }
  function removeImage(id) {
    OCR.items = OCR.items.filter(function (it) { if (it.id === +id) { URL.revokeObjectURL(it.url); return false; } return true; });
    renderThumbs();
    if (!OCR.items.length) ocrStatus('');
    else if (!OCR.running) buildFromImages();
  }
  function pumpOCR() {
    if (OCR.running) return;
    var todo = OCR.items.filter(function (it) { return it.st === 'wait'; });
    if (!todo.length) return;
    OCR.running = true; clearTimeout(OCR.idleT);
    var n = todo.length, k = 0, fails = 0;
    function next() {
      var it = OCR.items.filter(function (x) { return x.st === 'wait'; })[0];
      if (!it) { OCR.running = false; OCR.cur = null; idleTerminate(); return finish(); }
      k++; it.st = 'run'; renderThumbs();
      ensureBase().then(function () { return recognizeItem(it, k, Math.max(n, k)); }).then(function (res) { it.st = 'done'; it.res = res; })
        .catch(function (e) { it.st = 'fail'; fails++; console.warn('ocr', e && e.message); })
        .then(function () { renderThumbs(); next(); });
    }
    function finish() {
      var ok = OCR.items.filter(function (x) { return x.st === 'done'; });
      if (!ok.length) { ocrStatus(OCR_FAIL, null, 'err'); return; }
      ocrStatus(fails ? ('일부 이미지(' + fails + '장)를 읽지 못했어요. 읽은 내용만 표에 옮겼어요.') : '인식을 마쳤어요. 아래 표에서 확인해 주세요.', 1, fails ? 'warn' : 'ok');
      buildFromImages();
    }
    next();
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function buildFromImages() {
    var done = OCR.items.filter(function (x) { return x.st === 'done' && x.res; });
    if (!done.length) return;
    var cnt = { trades: 0, hold: 0 };
    done.forEach(function (x) { cnt[x.res.mode] += x.res.recs.length || 0.1; });
    var mode = cnt.trades > cnt.hold ? 'trades' : 'hold', skipped = 0, filled = false, recs = [];
    done.forEach(function (x) {
      if (x.res.mode !== mode) { skipped++; return; }
      x.res.recs.forEach(function (r) { if (mode === 'trades' && x.res.noDate && !r.date) { r.date = today(); filled = true; } recs.push(r); });
    });
    busy(true);
    ensureBase().then(function () {
      S.mode = mode;
      // 잔고에서 이름을 못 맞춘 행: 자모 거리 후보 중 현재가가 화면의 현재가와 맞는 종목이 하나뿐이면 채택
      var pend = [];
      if (mode === 'hold') recs.forEach(function (r) {
        if (r.code || r.txt) return;
        var s = solveHold(r.nums, null); if (!s) return;
        var by = {};
        (r.alts || [r.name]).forEach(function (nm) { nameCands(nm, 6).forEach(function (c) { if (!by[c.code] || c.d < by[c.code].d) by[c.code] = c; }); });
        var cs = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 10);
        if (cs.length) pend.push({ r: r, cur: s.cur, cs: cs });
      });
      var extra = [];
      pend.forEach(function (p) { p.cs.forEach(function (c) { extra.push(c.code); }); });
      return loadPx(recs.map(function (r) { return r.code; }).filter(Boolean).concat(extra)).then(function () {
        pend.forEach(function (p) {
          var hit = p.cs.filter(function (c) { var lc = lastClose(c.code); return lc && Math.abs(lc / p.cur - 1) < 0.12; });
          if (hit.length === 1 || (hit.length > 1 && hit[1].d - hit[0].d >= 2)) { p.r.code = hit[0].code; p.r.nameLow = p.r.low = true; }
        });
        S.rows = recs.map(function (r) {
          var F = finalizeRec(r, mode);
          var o = resolveRec(F.rec, mode); o.ocrLow = !!F.low; o.rawName = r.rawName || '';
          if (mode === 'hold') o.side = null;
          return o;
        }).filter(function (o) { return !(mode === 'trades' && o.qty === 0); });
        // 잔고 화면을 겹치게 여러 장 찍은 경우 같은 종목·수량·단가 행은 하나만 남긴다
        var seenK = {}, dup = 0;
        if (mode === 'hold') S.rows = S.rows.filter(function (o) {
          if (!o.code) return true; var key = o.code + '|' + o.qty + '|' + o.price;
          if (seenK[key]) { dup++; return false; } seenK[key] = 1; return true;
        });
        // 잔고: 매입가가 현재 시세와 6배 이상 어긋나면 인식 오류로 표시
        S.rows.forEach(function (o) { if (o.code && o.price > 0) { var lc = lastClose(o.code); if (lc && (o.price > lc * 6 || o.price < lc / 6)) o.ocrLow = true; } });
        busy(false);
        var note = '스크린샷 ' + (done.length - skipped) + '장을 ' + (mode === 'trades' ? '체결내역' : '잔고') + ' 형식으로 읽었어요.';
        if (skipped) note += ' 형식이 다른 화면 ' + skipped + '장은 제외했어요.';
        if (dup) note += ' 여러 장에 겹쳐 나온 ' + dup + '행은 하나로 합쳤어요.';
        if (filled) note += ' 화면에 체결일자가 없어 오늘 날짜로 채웠어요. 다른 날이면 고쳐 주세요.';
        if (S.rows.some(function (o) { return o.ocrLow; })) note += ' 노란 행은 인식이 불확실하니 원본과 대조해 주세요.';
        renderPreview(S.rows.length ? note : '이미지에서 읽어낸 행이 없어요. 화면의 글자를 복사해 붙여넣거나 표에 직접 입력해 주세요.');
        $('#ckPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }).catch(function (e) { busy(false); console.warn(e); });
  }
  function initImageInput() {
    var ta = $('#ckText'), drop = $('#ckDrop'), fin = $('#ckImgIn');
    function imgFromClipboard(e) {
      var cd = e.clipboardData; if (!cd) return false;
      var txt = cd.getData && cd.getData('text/plain');
      if (txt && txt.trim()) return false;   // 텍스트가 있으면 기존 텍스트 붙여넣기 (엑셀 복사 등)
      var files = [];
      Array.prototype.forEach.call(cd.items || [], function (x) { if (x.kind === 'file' && /^image\//.test(x.type)) { var f = x.getAsFile(); if (f) files.push(f); } });
      if (!files.length && cd.files) files = Array.prototype.slice.call(cd.files);
      if (addImages(files)) { e.preventDefault(); return true; }
      return false;
    }
    ta.addEventListener('paste', imgFromClipboard);
    document.addEventListener('paste', function (e) {
      if (e.target === ta || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
      var pane = document.querySelector('.ck-pane[data-pane=paste]');
      if (pane && !pane.hidden) imgFromClipboard(e);
    });
    var dragN = 0;
    drop.addEventListener('dragenter', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { dragN++; drop.classList.add('drag'); } });
    drop.addEventListener('dragleave', function () { if (--dragN <= 0) { dragN = 0; drop.classList.remove('drag'); } });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); });
    drop.addEventListener('drop', function (e) {
      dragN = 0; drop.classList.remove('drag');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addImages(e.dataTransfer.files); }
    });
    // 영역 밖에 떨어뜨려도 브라우저가 이미지를 열지 않도록
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { if (!drop.contains(e.target)) { e.preventDefault(); if (e.dataTransfer) addImages(e.dataTransfer.files); } });
    $('#ckImgBtn').addEventListener('click', function () { fin.click(); });
    fin.addEventListener('change', function () { addImages(fin.files); fin.value = ''; });
    $('#ckImgs').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) removeImage(b.dataset.rm); });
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
        renderPreview(S.rows.length ? (S.mode === 'trades' ? '체결내역' : '잔고') + ' 형식으로 읽었어요.' : '읽어낸 행이 없어요. 표에 직접 입력할 수 있어요.');
        $('#ckPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }).catch(function (e) { busy(false); alert(PX_FAIL); console.warn(e); });
  }
  function run(prev) {
    busy(true);
    var codes = S.rows.map(function (r) { return r.code; }).filter(Boolean);
    return loadPx(codes).then(function () {
      busy(false);
      var R = S.mode === 'trades' ? analyzeTrades(S.rows) : analyzeHold(S.rows);
      if (!R) { alert('분석할 수 있는 행이 없어요. 입력 확인 표의 빨간 행을 고쳐 주세요.'); return; }
      if (R.mode === 'trades') renderTrades(R); else renderHold(R);
      S.last = R;
      afterReport(R, prev && prev.mode === R.mode ? prev : null);
      $('#ckReport').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------------- P3: 이 브라우저에만 저장 · 재진단 · 다음 단계 ----------------
   * 저장은 사용자가 토글을 켰을 때만 localStorage에. 서버 전송 없음. */
  var SKEY = 'mb_checkup_v1';
  function loadSaved() { try { var o = JSON.parse(localStorage.getItem(SKEY) || 'null'); return o && o.v === 1 && o.rows && o.rows.length && o.sum ? o : null; } catch (e) { return null; } }
  function cleanRows(rows) { return rows.map(function (r) { return { date: r.date || '', code: r.code || '', side: r.side == null ? null : r.side, price: r.price, qty: r.qty }; }); }
  function rowsKey(rows) { return JSON.stringify(cleanRows(rows)); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dotDate(s) { return String(s || '').replace(/-/g, '.'); }
  function summaryOf(R) { var c = S.card || {}; return { mode: R.mode, grade: c.grade, score: Math.round(c.score || 0), ret: R.mode === 'trades' ? (R.perf && R.perf.cum) : R.ret }; }
  function writeSaved(R) {
    var o = { v: 1, saved: today(), mode: R.mode, rows: cleanRows(S.rows), sum: summaryOf(R) };
    try { localStorage.setItem(SKEY, JSON.stringify(o)); return true; } catch (e) { return false; }
  }
  function dropSaved() { try { localStorage.removeItem(SKEY); } catch (e) {} }
  function retLabel(mode) { return mode === 'trades' ? '누적수익률' : '평가수익률'; }

  function afterReport(R, prev) {
    var root = $('#ckReport'), now = summaryOf(R);
    if (prev) {
      var p = prev.sum, rk = { S: 5, A: 4, B: 3, C: 2, D: 1 }, gd = (rk[now.grade] || 0) - (rk[p.grade] || 0);
      var dr = now.ret != null && p.ret != null ? (now.ret - p.ret) * 100 : null;
      var cmp = el('section', 'ck-sec ck-prev');
      cmp.innerHTML = '<div class="ck-prev-l">지난 진단(' + dotDate(prev.saved) + ') 대비</div><div class="ck-prev-v">' +
        '<span>등급 <b>' + esc(p.grade) + '</b> → <b class="' + (gd > 0 ? 'up' : gd < 0 ? 'dn' : '') + '">' + esc(now.grade) + '</b></span>' +
        '<span>' + retLabel(now.mode) + ' <b>' + pct(p.ret) + '</b> → <b class="' + cls(dr) + '">' + pct(now.ret) + '</b>' + (dr == null ? '' : ' <small>(' + (dr >= 0 ? '+' : '') + dr.toFixed(1) + '%p)</small>') + '</span></div>' +
        '<div class="ck-sub">저장된 ' + (now.mode === 'trades' ? '거래' : '잔고') + ' 행을 최신 시세 기준일로 다시 계산했어요. 그사이 새로 한 매매는 반영되지 않아요.</div>';
      var gc = root.querySelector('.gc'); if (gc && gc.nextSibling) root.insertBefore(cmp, gc.nextSibling); else root.appendChild(cmp);
    }
    // 저장 토글 (기본 꺼짐: 이미 같은 행이 저장돼 있을 때만 켜진 상태로 보여 줌)
    var sv = loadSaved(), same = !!(sv && rowsKey(sv.rows) === rowsKey(S.rows));
    var keep = el('section', 'ck-sec ck-keep');
    keep.innerHTML = '<label class="ck-switch"><input type="checkbox" id="ckKeep"' + (same ? ' checked' : '') + '><span class="ck-sw" aria-hidden="true"></span>' +
      '<span class="ck-keep-t"><b>이 결과를 이 브라우저에 저장할까요?</b><span>이 브라우저에만 저장되고 서버로 보내지 않아요. 다음에 오면 최신 시세로 다시 진단하고 오늘 결과와 비교해 드려요.</span>' +
      '<span class="ck-keep-st" id="ckKeepSt">' + (same ? dotDate(sv.saved) + '에 저장한 진단이에요. 끄면 저장본이 지워져요.' : sv ? '이미 저장된 다른 진단(' + dotDate(sv.saved) + ')이 있어요. 켜면 이 결과로 바뀌어요.' : '') + '</span></span></label>';
    root.appendChild(keep);
    if (same && prev) {
      var up = el('button', 'ck-keep-up', '저장본을 이번 결과로 바꾸기'); up.type = 'button';
      keep.appendChild(up);
      up.addEventListener('click', function () {
        if (writeSaved(R)) { $('#ckKeepSt').textContent = '이번 결과(' + dotDate(today()) + ')로 바꿔 저장했어요.'; up.remove(); renderResume(); }
      });
    }
    keep.querySelector('#ckKeep').addEventListener('change', function (e) {
      var up2 = keep.querySelector('.ck-keep-up'); if (up2) up2.remove();
      var st = $('#ckKeepSt');
      if (e.target.checked) {
        if (writeSaved(R)) st.textContent = '저장했어요. 다시 오시면 입력 화면 위에서 이어볼 수 있어요.';
        else { e.target.checked = false; st.textContent = '이 브라우저에서는 저장할 수 없어요(사생활 보호 모드 등).'; }
      } else { dropSaved(); st.textContent = '저장본을 지웠어요.'; }
      renderResume();
    });
    // 다음 단계
    var nx = el('section', 'ck-sec ck-next');
    nx.innerHTML = '<h3>다음 단계</h3><div class="ck-sub">진단은 여기까지예요. 시장 흐름을 꾸준히 보고 싶다면 이렇게 이어가 보세요.</div><div class="ck-next-g">' +
      '<a class="ck-nx" href="https://t.me/moneyballx_brief" target="_blank" rel="noopener"><span class="ck-nx-k">TELEGRAM</span><b>매일 아침 시그널 브리프 받아보기</b><span>수급과 시그널 요약을 매일 아침 텔레그램 채널로 받아요.</span></a>' +
      '<a class="ck-nx" href="index.html#flow"><span class="ck-nx-k">MONEYBALL</span><b>오늘 시장 자금 흐름 보러 가기</b><span>돈이 어느 업종과 종목으로 몰리는지 한 화면에서 볼 수 있어요.</span></a>' +
      '</div>';
    root.appendChild(nx);
  }

  function renderResume() {
    var box = $('#ckResume'), sv = loadSaved();
    if (!box) { box = el('section', 'ck-resume'); box.id = 'ckResume'; var inp = $('#ckInput'); inp.parentNode.insertBefore(box, inp); }
    if (!sv) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<div class="ck-rs-g g-' + esc(sv.sum.grade) + '">' + esc(sv.sum.grade) + '</div>' +
      '<div class="ck-rs-t"><b>지난 진단 이어보기</b><span>' + dotDate(sv.saved) + ' · ' + (sv.mode === 'trades' ? '체결내역' : '잔고') + ' ' + sv.rows.length + '행 · ' + retLabel(sv.mode) + ' ' + pct(sv.sum.ret) + '</span>' +
      '<span class="ck-rs-n">이 브라우저에만 저장돼 있어요</span></div>' +
      '<div class="ck-rs-b"><button type="button" class="ck-btn ck-btn-sm" id="ckRsGo">최신 시세로 다시 진단</button><button type="button" class="ck-btn ck-btn-sm ck-btn-ghost" id="ckRsDel">삭제</button></div>';
    $('#ckRsGo').addEventListener('click', function () {
      busy(true);
      ensureBase().then(function () {
        S.mode = sv.mode; S.rows = cleanRows(sv.rows);
        renderPreview('지난 진단(' + dotDate(sv.saved) + ')에 저장된 행이에요.');
        return run(sv);
      }).catch(function (e) { busy(false); alert(PX_FAIL); console.warn(e); });
    });
    $('#ckRsDel').addEventListener('click', function () {
      if (!confirm('이 브라우저에 저장된 지난 진단을 지울까요?')) return;
      dropSaved(); renderResume();
      var k = $('#ckKeep'); if (k) { k.checked = false; var st = $('#ckKeepSt'); if (st) st.textContent = '저장본을 지웠어요.'; }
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
    $('#ckParse').addEventListener('click', function () {
      if (OCR.items.length) {
        if (OCR.running) return;
        OCR.items.forEach(function (x) { if (x.st === 'fail') x.st = 'wait'; });
        if (OCR.items.some(function (x) { return x.st === 'wait'; })) pumpOCR(); else buildFromImages();
        return;
      }
      startFromText($('#ckText').value);
    });
    initImageInput();
    function manual(mode) { ensureBase().then(function () { S.mode = mode; S.rows = [0, 1, 2].map(function () { return { date: '', code: '', side: mode === 'trades' ? '' : null, price: null, qty: null }; }); renderPreview('직접 입력 모드예요.'); }); }
    $('#ckManualTrades').addEventListener('click', function () { manual('trades'); });
    $('#ckManualHold').addEventListener('click', function () { manual('hold'); });
    $('#ckPvTbl').addEventListener('change', onPvInput);
    $('#ckPvTbl').addEventListener('click', function (e) { var d = e.target.closest('[data-del]'); if (d) { S.rows.splice(+d.dataset.del, 1); renderPreview(); } });
    $('#ckAddRow').addEventListener('click', function () { S.rows.push({ date: '', code: '', side: S.mode === 'trades' ? '' : null, price: null, qty: null }); renderPreview(); });
    document.querySelectorAll('input[name=ckmode]').forEach(function (x) { x.addEventListener('change', function () { S.mode = x.value; S.rows.forEach(function (r) { if (S.mode === 'hold') r.side = null; else if (r.side == null) r.side = ''; }); renderPreview(); }); });
    $('#ckRun').addEventListener('click', function () { run(); });
    renderResume();
    ensureBase();
  }
  function loadSamples() {
    if (S.samples) return;
    fetchJSON('checkup-samples.json?v=2').then(function (j) {
      S.samples = j; var box = $('#ckSamples'); box.innerHTML = '';
      Object.keys(j).forEach(function (k) {
        var b = el('button', 'ck-btn ck-btn-ghost', esc(j[k].label));
        b.addEventListener('click', function () { $('#ckText').value = j[k].text; document.querySelector('.ck-tab[data-tab=paste]').click(); startFromText(j[k].text); });
        box.appendChild(b);
      });
    });
  }
  // 테스트용 훅 (입력 내용을 외부로 보내지 않음)
  window.__ck = { S: S, strategyD: strategyD, virtualExit: virtualExit, exitComments: exitComments, habitCalc: habitCalc, entryGrade: entryGrade, parseText: parseText, resolveRec: resolveRec, analyzeTrades: analyzeTrades, analyzeHold: analyzeHold, diagTrades: diagTrades, scoreTrades: scoreTrades, ensureBase: ensureBase, loadPx: loadPx, OCR: OCR, addImages: addImages, fuzzyCode: fuzzyCode, ocrNum: ocrNum, prepImage: prepImage, groupRows: groupRows, ocrWords: ocrWords, layoutRecs: layoutRecs, solveHold: solveHold, finalizeRec: finalizeRec };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
