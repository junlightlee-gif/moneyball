/* MØNEYBALL dashboard — data.js(window.DASH_DATA) 렌더러 */
(function () {
  /* ── i18n: 언어 결정·토글 (ko/en) ── */
  const MBLANG = (function () {
    try { const s = localStorage.getItem("mbx-lang"); if (s === "ko" || s === "en") return s; } catch (e) {}
    return ((navigator.language || "").toLowerCase().indexOf("ko") === 0) ? "ko" : "en";
  })();
  const T = (ko, en) => MBLANG === "ko" ? ko : en;
  document.documentElement.setAttribute("data-lang", MBLANG);
  document.querySelectorAll("#langseg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.l === MBLANG);
    b.addEventListener("click", () => {
      if (b.dataset.l === MBLANG) return;
      try { localStorage.setItem("mbx-lang", b.dataset.l); } catch (e) {}
      location.reload();
    });
  });
  if (MBLANG === "en") {
    const ph = { "cf-msg": "Write your message", "cf-from": "Reply contact (email/Telegram, optional)",
      "g-email": "Email address", "g-pass": "Password (6+ chars)" };
    Object.keys(ph).forEach((id) => { const el = document.getElementById(id); if (el) el.placeholder = ph[id]; });
  }

  /* ── 공용 (i) 툴팁: .itip > .itip-c 내용을 단일 플로팅 박스(#mbtip)로 표시.
     데스크톱 = 호버·포커스, 모바일 = 탭 토글. 카드 링크 안에서도 이동을 막는다. ── */
  (function infoTips() {
    let box = null, cur = null, lastPtr = 0;
    const show = (el) => {
      const c = el.querySelector(".itip-c");
      if (!c) return;
      if (!box) { box = document.createElement("div"); box.id = "mbtip"; box.setAttribute("role", "tooltip"); document.body.appendChild(box); }
      if (cur && cur !== el) cur.classList.remove("on");
      cur = el; el.classList.add("on");
      box.innerHTML = c.innerHTML;
      box.style.left = "0px"; box.style.top = "0px"; box.classList.add("on");
      const r = el.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      let x = r.right - bw + 6; x = Math.max(12, Math.min(x, vw - 12 - bw));
      let y = r.bottom + 8; if (y + bh > vh - 8) y = Math.max(8, r.top - bh - 8);
      box.style.left = x + "px"; box.style.top = y + "px";
    };
    const hide = () => { if (cur) cur.classList.remove("on"); cur = null; if (box) box.classList.remove("on"); };
    const tipOf = (n) => (n && n.closest ? n.closest(".itip") : null);
    document.addEventListener("pointerdown", () => { lastPtr = Date.now(); }, true);
    document.addEventListener("pointerover", (e) => { if (e.pointerType !== "mouse") return; const t = tipOf(e.target); if (t && t !== cur) show(t); });
    document.addEventListener("pointerout", (e) => { if (e.pointerType !== "mouse" || !cur) return; if (tipOf(e.target) === cur && tipOf(e.relatedTarget) !== cur) hide(); });
    document.addEventListener("click", (e) => {
      const t = tipOf(e.target);
      if (t) { e.preventDefault(); e.stopPropagation(); if (cur === t && e.pointerType !== "mouse") hide(); else show(t); return; }
      if (cur) hide();
    }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { hide(); return; }
      const t = tipOf(e.target);
      if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); cur === t ? hide() : show(t); }
    }, true);
    document.addEventListener("focusin", (e) => { const t = tipOf(e.target); if (t && Date.now() - lastPtr > 600) show(t); });
    document.addEventListener("focusout", (e) => { if (cur && tipOf(e.target) === cur) hide(); });
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("resize", hide);
  })();

  /* ── 부팅 시퀀스 (클릭/키로 스킵) ── */
  (function boot() {
    const el = document.getElementById("boot"), log = document.getElementById("bootlog");
    if (!el || !log) return;
    const kill = () => { el.classList.add("off"); setTimeout(() => el.remove(), 400); };
    try { if (sessionStorage.getItem("mb_boot")) { el.remove(); return; } sessionStorage.setItem("mb_boot", "1"); } catch (e) {}
    const L = [
      "MØNEYBALL <span class='dim'>v2.1 terminal</span>",
      "> auth ......... <span class='dim'>ANONYMOUS</span>",
      "> feeds ........ <span class='dim'>KRX · NAVER · WSJ · MW</span>",
      "> models ....... <span class='dim'>MOMENTUM / SENTI / 4-TRACK</span>",
      "> baseline ..... <span class='dim'>ARMED</span>",
      "<span class='ok'>ACCESS GRANTED █</span>",
    ];
    let i = 0;
    el.addEventListener("click", kill);
    document.addEventListener("keydown", kill, { once: true });
    const t = setInterval(() => {
      if (i >= L.length) { clearInterval(t); setTimeout(kill, 420); return; }
      log.innerHTML += L[i++] + "\n";
    }, 150);
  })();
  const D = window.DASH_DATA || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* 종목 로고: KR=토스증권 정적 아이콘(종목코드), US=ticker-logos 리포(jsDelivr). 없으면 onerror로 제거 */
  function logoImg(mkt, tk) {
    const t = String(tk == null ? "" : tk).trim();
    if (!t) return "";
    const src = mkt === "kr"
      ? `https://static.toss.im/png-icons/securities/icn-sec-fill-${encodeURIComponent(t)}.png`
      : `https://cdn.jsdelivr.net/gh/davidepalazzo/ticker-logos@main/ticker_icons/${encodeURIComponent(t.toUpperCase())}.png`;
    return `<img class="slogo" src="${src}" alt="" loading="lazy" onerror="this.remove()">`;
  }
  /* 데이터 제공자 로고(파비콘) */
  function provLogo(domain, name) {
    return `<img class="plogo" src="https://www.google.com/s2/favicons?domain=${domain}&sz=64" alt="${esc(name)}" title="${esc(name)}" loading="lazy" onerror="this.remove()">`;
  }

  const STATUS = { ok: [T("정상", "OK"), "ok"], warn: [T("재검토", "Review"), "warn"], halt: [T("중단검토", "Halt review"), "halt"] };
  const pctCls = (x) => (x > 0.0005 ? "pos" : x < -0.0005 ? "neg" : "flat");
  const pct = (x, dp = 1) => (x > 0 ? "+" : "") + (x * 100).toFixed(dp) + "%";
  const comma = (v, dp = 0) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const fmtEq = (mkt, v) => {
    if (mkt !== "kr") return "$" + comma(v, v < 100 ? 2 : 0);
    const m = v / 1e4;
    return comma(m, Math.abs(m % 1) < 0.05 ? 0 : 1) + "만원";
  };
  const fmtPx = (mkt, v) => v == null ? "—" : mkt === "kr" ? comma(v) + "원" : "$" + comma(v, v < 100 ? 2 : 1);
  const fmtVal = (mkt, v) => mkt === "kr"
    ? (v >= 1e12 ? (v / 1e12).toFixed(2) + "조" : comma(v / 1e8) + "억")
    : "$" + (v >= 1e9 ? (v / 1e9).toFixed(1) + "B" : comma(v / 1e6) + "M");
  const mdDate = (d) => d ? String(d).slice(5).replace("-", ".") : "—";

  /* ── 미니 스파크라인 SVG ── */
  function spark(vals, w, h, { fill = true, cls = "" } = {}) {
    if (!vals || vals.length < 2) return "";
    const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
    const px = (i) => (i / (vals.length - 1)) * (w - 4) + 2;
    const py = (v) => h - 4 - ((v - mn) / sp) * (h - 8);
    const pts = vals.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
    const area = fill ? `<polygon points="2,${h - 2} ${pts} ${(w - 2)},${h - 2}" fill="currentColor" opacity="0.1"/>` : "";
    return `<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${area}` +
      `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<circle cx="${px(vals.length - 1).toFixed(1)}" cy="${py(vals[vals.length - 1]).toFixed(1)}" r="2.4" fill="currentColor"/></svg>`;
  }

  /* ── 헤더 + 테이프 ── */
  const krDay = D.flow && D.flow.kr ? D.flow.kr.day : (D.kr ? D.kr.updated : "");
  const usDay = D.flow && D.flow.us ? D.flow.us.day : D.updated;
  const u2 = $("upd2");
  if (u2) u2.textContent = `DATA KR ${krDay} · US ${usDay} · UPD ${D.generated || ""}`;
  const P = D.paper || [];
  $("tape").innerHTML = P.map((t) =>
    `<span>${esc(t.label)} <b>${fmtEq(t.mkt, t.equity)}</b> <b class="${pctCls(t.day)}">${pct(t.day)}</b></span>`
  ).join("");

  window.addEventListener("mb-theme", () => {
    kcLive.forEach((box) => {
      if (document.contains(box) && box._kcBars) kcRender(box, box._kcUnit || "D");
      else kcLive.delete(box);
    });
  });

  /* ── 히어로 스탯 바 ── */
  const hs = $("herostats");
  if (hs) hs.innerHTML = [
    [String(P.length || 11), T("모의투자 트랙", "Paper tracks")],
    ["7,900+", T("추적 종목", "Stocks tracked")],
    ["264", T("KR 테마", "KR themes")],
    ["35,520", T("딜 검색 대상 기업", "Companies in deal search")],
  ].map(([b, s]) => `<div class="st"><b>${b}</b><span>${s}</span></div>`).join("");

  /* ── 헤더 우측: 장 상태 램프 (클라이언트 시계, 휴장일 미반영) ── */
  function mktClock(tz, oh, om, ch, cm) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour12: false, weekday: "short",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date());
    const g = (t) => (parts.find((x) => x.type === t) || {}).value;
    const wd = g("weekday");
    const cur = (+g("hour") % 24) * 3600 + +g("minute") * 60 + +g("second");
    const op = oh * 3600 + om * 60, cl = ch * 3600 + cm * 60;
    const fmt = (s) => {
      const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
      return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`
                   : `${m}:${String(ss).padStart(2, "0")}`;
    };
    const wkend = wd === "Sat" || wd === "Sun";
    if (!wkend && cur >= op && cur < cl) return { open: true, txt: "CLOSE IN " + fmt(cl - cur) };
    let days = 0;
    if (wd === "Fri" && cur >= cl) days = 3;
    else if (wd === "Sat") days = 2;
    else if (wd === "Sun" || cur >= cl) days = 1;
    return { open: false, txt: "OPEN IN " + fmt(days * 86400 + op - cur) };
  }
  function drawLamps() {
    const el = $("lamps");
    if (!el) return;
    const kr = mktClock("Asia/Seoul", 9, 0, 15, 30);
    const us = mktClock("America/New_York", 9, 30, 16, 0);
    el.innerHTML = [["KRX", kr], ["NYSE", us]].map(([n, x]) =>
      `<span class="lamp ${x.open ? "live" : ""}"><i>●</i>${n} <b>${x.open ? "OPEN" : "CLOSED"}</b> <span class="cnt">${x.txt}</span></span>`
    ).join("");
  }
  drawLamps();
  setInterval(drawLamps, 1000);

  const sgnp = (v) => (v > 0 ? "+" : "") + v + "%";
  const kLead = D.kr && D.kr.lead, uLead = D.lead;
  const RG = D.regime || {};

  /* ── TODAY: Consensus Check (소음 모니터) ── */
  function nzCard(mkt, lead) {
    if (!lead || lead.avg_talk == null) return "";
    const hasZero = lead.avg_zero != null;
    const gap = hasZero ? +(lead.avg_talk - lead.avg_zero).toFixed(1) : null;
    const win = gap == null ? null : gap > 0;
    return `<div class="panel nz">
      <div class="thead"><span class="chip ${mkt}">${mkt.toUpperCase()}</span>
        <span class="tname">${T("언급군 vs 무언급군", "Talked vs untalked")}</span>
        ${win == null ? "" : `<span class="chip ${win ? "ok" : "halt"}" style="margin-left:auto">${T("언급군", "Talked")} ${win ? T("승", "wins") : T("패", "loses")}</span>`}</div>
      <div class="nzrow">
        <div class="nzv"><b class="${pctCls(lead.avg_talk)}">${sgnp(lead.avg_talk)}</b><span>${T(`언급 ${lead.n_talk}종목`, `${lead.n_talk} talked`)}</span></div>
        <div class="nzvs">vs</div>
        <div class="nzv"><b class="${hasZero ? pctCls(lead.avg_zero) : "flat"}">${hasZero ? sgnp(lead.avg_zero) : "—"}</b><span>${T(`무언급 ${lead.n_zero || 0}종목`, `${lead.n_zero || 0} untalked`)}</span></div>
        ${gap == null ? "" : `<div class="nzgap ${win ? "pos" : "neg"}">${(gap > 0 ? "+" : "") + gap}p</div>`}
      </div>
    </div>`;
  }
  function nzStockBlk(r, mkt) {
    const src = mkt === "kr"
      ? `${T("네이버 종토", "Naver forum")} <b>${r.c != null ? r.c : r.s}</b>${r.m ? ` · ${T("미디어", "media")} <b>${r.m}</b>` : ""}${r.cm ? ` · <b style="color:var(--acc)">${T("개미×미디어", "crowd×media")}</b>` : ""}`
      : (r.c != null
        ? `${T("개미", "crowd")} <b>${r.c}</b> · ${T("미디어", "media")} <b>${r.m}</b>${r.cm ? ` · <b style="color:var(--acc)">${T("개미×미디어", "crowd×media")}</b>` : ""}`
        : `${T("소셜·미디어 합산", "social+media total")} <b>${r.s}</b>`);
    const hist = r.hist && r.hist.length > 1
      ? `<span class="flat" style="width:52px">${spark(r.hist, 52, 18, { fill: false })}</span><span class="mini">${T("언급 추이", "mention trend")}</span>` : "";
    const det = (r.spk || r.fin)
      ? stockDetail({ spark: r.spk, hi52: r.hi52, lo52: r.lo52, fin: r.fin, chg: r.chg }, mkt) : "";
    return `<div class="nzstk">
      <div class="nzname">${logoImg(mkt, r.t)}${esc(r.n)} <span class="tk">${esc(r.t)}</span></div>
      <div class="nzmeta">
        <span>${T("현재가", "Price")} <b>${fmtPx(mkt, r.close)}</b></span>
        <span>${T("당일", "Today")} <b class="${pctCls((r.chg || 0) / 100)}">${r.chg == null ? "—" : pct(r.chg / 100)}</b></span>
        <span>${T("언급", "Mentions")} ${src}</span>
        <span>${T("연속 등재", "Streak")} <b>${r.streak}${T("일", "d")}</b></span>
        ${hist}
      </div>${det}</div>`;
  }
  function nzDiv(mkt, rows) {
    if (!rows || !rows.length) return "";
    const talk = rows[0];
    const withChg = rows.filter((r) => r.chg != null);
    if (!withChg.length) return "";
    const earn = withChg.reduce((a, b) => (b.chg > a.chg ? b : a));
    const body = !(talk.s > 0)
      ? T(`오늘 언급 신호 없음 · 돈은 <b>${esc(earn.n)}</b>`, `No mention signal today · money went to <b>${esc(earn.n)}</b>`)
      : talk.t === earn.t
        ? T(`오늘은 말과 돈이 같은 곳, <b>${esc(talk.n)}</b>`, `Talk and money agree today: <b>${esc(talk.n)}</b>`)
        : T(`말은 <b>${esc(talk.n)}</b>(언급 ${talk.s}) · 돈은 <b>${esc(earn.n)}</b>`, `Talk: <b>${esc(talk.n)}</b> (${talk.s} mentions) · Money: <b>${esc(earn.n)}</b>`);
    const stocks = !(talk.s > 0) || talk.t === earn.t ? [earn] : [talk, earn];
    return `<div class="crow"><div class="prow"><span class="chip ${mkt}">${mkt.toUpperCase()}</span>
      <span class="nm">${body}<span class="rcaret">▾</span></span>
      <span class="mono ${pctCls(earn.chg / 100)}" style="font-weight:600">${pct(earn.chg / 100)}</span></div>
      <div class="cdet">${stocks.map((r) => nzStockBlk(r, mkt)).join("")}</div></div>`;
  }
  const nzEl = $("noise");
  if (nzEl) {
    nzEl.innerHTML = nzCard("kr", kLead) + nzCard("us", uLead);
    if (!nzEl.innerHTML) nzEl.innerHTML = `<div class='panel mini'>${T("집계 준비 중(리더보드 데이터 누적 대기)", "Preparing (accumulating leaderboard data)")}</div>`;
    const dv = nzDiv("kr", D.kr && D.kr.today) + nzDiv("us", D.today);
    $("nz-div").innerHTML = dv
      ? `<div class="panel">${dv}<div class="mini" style="padding-top:6px">${T('선정 기준: 오늘 전략 통과 리스트에서 "말" = 언급 점수 1위, "돈" = 당일 등락률 1위. 둘이 같은 종목이면 말과 돈이 일치한 날, 다르면 소음과 신호가 갈라진 날입니다. 통과 종목 전부 언급이 0이면 "언급 신호 없음"으로 표시하고 수익 1위만 보여줍니다.', 'Selection: from today\u2019s screener-pass list, "talk" = top mention score, "money" = top daily change. Same stock = talk and money agree; different = noise and signal diverge. If no passed stock has any mentions, only the top gainer is shown.')}</div></div>` : "";
  }

  /* ── TODAY: 트랙 한 줄 요약 (홈 개편 후 섹션 없으면 생략) ── */
  if ($("tracks")) {
  $("home-sub").textContent = P.length ? T(`페이퍼 ${P.length}트랙 · KR ${krDay} / US ${usDay} 종가 기준 · 행 클릭 시 상세`, `${P.length} paper tracks · as of KR ${krDay} / US ${usDay} close · click a row`) : T("데이터 준비 중", "Preparing data");
  $("tracks").innerHTML = P.map((t) => {
    const [stTxt, stCls] = STATUS[t.status];
    const vals = t.series.slice(-45).map((r) => r[1]);
    return `<div class="trow" data-t="${t.id}">
      <span class="chip ${t.mkt}">${t.mkt.toUpperCase()}</span>
      <span class="tname">${esc(t.label)}</span>
      <span class="mono eqv">${fmtEq(t.mkt, t.equity)}</span>
      <span class="mono ${pctCls(t.day)}">1D ${pct(t.day)}</span>
      <span class="mono ${pctCls(t.cum)}">CUM ${pct(t.cum)}</span>
      <span class="tspark ${pctCls(t.cum)}">${spark(vals, 90, 24, { fill: false })}</span>
      <span class="chip ${stCls}">${stTxt}</span>
    </div>`;
  }).join("");
  $("tracks").addEventListener("click", (e) => {
    const c = e.target.closest(".trow");
    if (c) { selTrack = c.dataset.t; location.hash = "#paper"; }
  });
  }

  /* ── TODAY: 기준선 표 ── */
  $("basetab").innerHTML = `<tr><th>${T("트랙", "Track")}</th><th>Roll 21D</th><th>${T("재검토", "Review")}</th><th>${T("중단검토", "Halt review")}</th><th>${T("상태", "Status")}</th></tr>` +
    P.map((t) => {
      const [stTxt, stCls] = STATUS[t.status];
      return `<tr><td class="nm">${esc(t.label)}</td>
        <td style="font-weight:600"><span class="${pctCls(t.roll)}">${pct(t.roll, 2)}</span>${t.roll_full ? "" : ` <span class='mini'>${T("(누적)", "(cum)")}</span>`}</td>
        <td class="mini">${pct(t.warn)}</td><td class="mini">${pct(t.halt)}</td>
        <td><span class="chip ${stCls}">${stTxt}</span></td></tr>`;
    }).join("");

  /* ── TODAY: 지수 레짐 (약세장 현금 모드) ── */
  const regEl = $("regbox");
  if (regEl) {
    const regs = ["kr", "us"].map((m) => RG[m]).filter(Boolean);
    const chips = regs.map((r) =>
      `<span class="chip ${r.bull ? "ok" : "halt"}">${r.idx} ${r.bull ? "▲ BULL" : "▼ BEAR"}</span>`).join(" ");
    const bears = regs.filter((r) => r.bull === false);
    if (bears.length) {
      regEl.innerHTML = `<div class="callout">⚠ REGIME ${chips} ·
        ${bears.map((r) => `${r.idx} ${T("200일선 아래 (기준", "below 200DMA (as of")} ${r.asof})`).join(" · ")}.
        ${T("미리 등록한 규칙에 따라 해당 시장의 모의투자는 신규 진입·스캔을 멈추고 현금 모드로 대기합니다. 보유 종목 관리는 계속됩니다. 모의투자 운용 상태 표시이며 매매 권유가 아닙니다.",
            "Per pre-registered rules, paper trading in that market halts new entries and waits in cash. Position management continues. Operating status only, not advice.")}</div>`;
    } else if (regs.length) {
      regEl.innerHTML = `<div class="note">REGIME ${chips} · ${T("지수 200일선 위, 모의투자 신규 진입 스캔 가동 중입니다.", "Indexes above the 200DMA; new-entry scans are running.")}</div>`;
    }
  }

  /* ── FLOWS ── */
  const F = D.flow;
  const drvMap = {};
  (F && F.drivers || []).forEach((d) => { drvMap[d.theme] = d.drivers; });

  function stkSpan(mkt, tk, name, ctx, chg, label) {
    return `<span class="stk" data-mkt="${mkt}" data-tk="${esc(tk)}" data-n="${esc(name)}"
      data-ctx="${esc(ctx || "")}"${chg != null ? ` data-chg="${chg}"` : ""}>${logoImg(mkt, tk)}${esc(label || name)}</span>`;
  }

  function memberTable(mem, mkt, theme) {
    if (!mem || !mem.length) return "";
    const fin = mkt === "kr";
    const head = fin
      ? `<tr><th>${T("종목", "Stock")}</th><th>${T("종가", "Close")}</th><th>${T("등락", "Chg")}</th><th>${T("거래대금", "Value")}</th><th>${T("비중", "Share")}</th><th>${T("시총", "Mkt cap")}</th><th>PER</th><th>PBR</th><th>20D</th></tr>`
      : `<tr><th>${T("종목", "Stock")}</th><th>${T("종가", "Close")}</th><th>${T("등락", "Chg")}</th><th>20D</th></tr>`;
    return `<div class="scrollx"><table class="g">` + head + mem.map((m) => {
      const f = m.fin || {};
      const cells = fin
        ? `<td>${fmtVal("kr", m.value)}</td><td>${m.share}%</td>
           <td>${esc(f.cap || "—")}</td><td>${esc(f.per || "—")}</td><td>${esc(f.pbr || "—")}</td>`
        : ``;
      const ctx = (theme ? theme + T(fin ? " 테마 구성종목" : " 섹터 구성종목", fin ? " theme member" : " sector member") : "")
        + (fin && m.share != null ? T(` · 테마 내 비중 ${m.share}%`, ` · ${m.share}% of theme value`) : "")
        + (m.lead ? T(" · 당일 주도주 👑", " · today's leader 👑") : "");
      return `<tr><td class="nm">${m.lead ? "👑 " : ""}${stkSpan(mkt, m.t, m.n, ctx, m.chg)} <span class="mini mono">${esc(m.t)}</span></td>
        <td>${fmtPx(mkt, m.px)}</td>
        <td class="${pctCls(m.chg / 100)}">${pct(m.chg / 100)}</td>${cells}
        <td class="mspark ${pctCls(m.chg / 100)}">${spark(m.spark, 64, 22, { fill: false })}</td></tr>`;
    }).join("") + `</table></div>`;
  }

  function flowRow(r, i, mkt) {
    const drv = mkt === "kr" ? drvMap[r.name] : null;   // 주도주 헤드라인은 테마 축 전용
    if (mkt === "kri") mkt = "kr";                       // 업종 축은 표시·링크를 KR로
    const hot = r.heat != null && r.heat >= 1;
    const heat = r.heat == null ? "—" : T(`거래대금 평소의 ${r.heat.toFixed(1)}배`, `value ${r.heat.toFixed(1)}× usual`);
    const heatTip = T("당일 거래대금 ÷ 직전 20일 평균 거래대금", "Today's trading value ÷ 20-day average");
    const chgTip = T("테마 당일 등락률", "Theme's daily change");
    const lead = (r.mem || []).find((m) => m.lead);
    let drvHtml = "";
    if (drv && drv.length) {
      drvHtml = `<div class="fdrv">` + drv.map((v) => {
        const hd = v.head_date ? ` (${v.head_date.slice(4, 6)}/${v.head_date.slice(6, 8)})` : "";
        return `<span class="mini">${T("주도주", "Leader")}</span> <span class="dname">${stkSpan("kr", v.t, v.name, T(`${r.name} 테마 주도주${v.share != null ? ` · 테마 내 ${v.share}%` : ""}`, `${r.name} theme leader${v.share != null ? ` · ${v.share}% of theme` : ""}`), v.chg)}</span>
          <span class="mono ${pctCls(v.chg / 100)}">${pct(v.chg / 100)}</span>
          <span class="mini">${T(`테마 내 ${v.share}%`, `${v.share}% of theme`)}</span>
          ${v.head ? `<span class="dhead">“${esc(v.head)}”${hd}</span>` : ""}`;
      }).join("") + `</div>`;
    }
    return `<div class="frow" data-i="${i}">
      <div class="fhead">
        <span class="rank">${String(i + 1).padStart(2, "0")}</span>
        <span class="fname">${esc(r.name)} <span class="heat ${hot ? "" : "cool"}" title="${heatTip}">${heat}</span>
          <span class="mini" title="${chgTip}">${T("등락", "chg")}</span><span class="mono ${pctCls(r.chg / 100)}" title="${chgTip}">${pct(r.chg / 100)}</span>
          ${lead ? `<span class="crown" title="${T("당일 주도주 · 테마 거래대금 1위 종목", "Today's leader · top stock by value in theme")}">👑 ${esc(lead.n)} <span class="mono ${pctCls(lead.chg / 100)}">${pct(lead.chg / 100)}</span></span>` : ""}</span>
        <span class="fspark ${pctCls(r.chg / 100)}">${spark(r.spark, 110, 36)}</span>
        <span class="fcaret">▼</span>
        <span class="fstats"><span title="${T("당일 거래대금", "Today's trading value")}">VAL <b>${fmtVal(mkt, r.value)}</b></span>
          <span title="${T("시장 전체 거래대금 중 비중", "Share of total market value")}">SHR ${r.share}%</span><span class="pos" title="${T("상승 종목 수", "Advancing stocks")}">▲${r.rise}</span><span class="neg" title="${T("하락 종목 수", "Declining stocks")}">▼${r.fall}</span></span>
      </div>
      <div class="fdet">${drvHtml}${memberTable(r.mem, mkt, r.name)}
        ${!r.mem || !r.mem.length ? `<span class='mini'>${T("구성종목 상세 없음", "No member detail")}</span>` : ""}</div>
    </div>`;
  }

  function bindExpand(el) {
    el.addEventListener("click", (e) => {
      const h = e.target.closest(".fhead");
      if (!h) return;
      const row = h.parentElement;
      row.classList.toggle("open");
      h.querySelector(".fcaret").textContent = row.classList.contains("open") ? "▲" : "▼";
    });
  }

  /* 1M 누적 쏠림 — 지속 수급 테마 + 주도주 */
  function cumMemberTable(mem, mkt, theme) {
    if (!mem || !mem.length) return `<span class='mini'>${T("구성종목 상세 없음", "No member detail")}</span>`;
    const cumCtx = (m) => (theme ? theme + T(" · 1M 지속 수급 구성종목", " · 1M persistent-flow member") : "")
      + (m.lead ? T(" · 1M 주도주 👑", " · 1M leader 👑") : "");
    if (mkt === "kr") {
      return `<div class="scrollx"><table class="g"><tr><th>${T("종목", "Stock")}</th><th>${T("1M 등락", "1M chg")}</th><th>${T("거래대금 비중", "Value share")}</th><th>20D</th></tr>` + mem.map((m) =>
        `<tr><td class="nm">${m.lead ? "👑 " : ""}${stkSpan("kr", m.t, m.n, cumCtx(m), m.chg)} <span class="mini mono">${esc(m.t)}</span></td>
          <td class="${pctCls(m.chg / 100)}">${pct(m.chg / 100)}</td><td>${m.share}%</td>
          <td class="mspark ${pctCls(m.chg / 100)}">${spark(m.spark, 64, 22, { fill: false })}</td></tr>`).join("") + `</table></div>`;
    }
    return `<div class="scrollx"><table class="g"><tr><th>${T("종목", "Stock")}</th><th>${T("랭킹 등장", "Days ranked")}</th><th>${T("1M 등락", "1M chg")}</th><th>20D</th></tr>` + mem.map((m) =>
      `<tr><td class="nm">${m.lead ? "👑 " : ""}${stkSpan("us", m.t, m.n, cumCtx(m), m.chg)} <span class="mini mono">${esc(m.t)}</span></td>
        <td>${m.days}${T("일", "d")}</td>
        <td class="${m.chg == null ? "" : pctCls(m.chg / 100)}">${m.chg == null ? "—" : pct(m.chg / 100)}</td>
        <td class="mspark ${m.chg == null ? "" : pctCls(m.chg / 100)}">${m.spark ? spark(m.spark, 64, 22, { fill: false }) : ""}</td></tr>`).join("") + `</table></div>`;
  }

  function cumRow(r, i, mkt) {
    if (mkt === "kri") mkt = "kr";
    const lead = (r.mem || []).find((m) => m.lead);
    const hs = (r.hspark || []).map((h) => h == null ? 1 : h);
    return `<div class="frow" data-i="${i}">
      <div class="fhead">
        <span class="rank">${String(i + 1).padStart(2, "0")}</span>
        <span class="fname">${esc(r.name)} <span class="heat">${Math.round(r.score)}pt</span>
          <span class="mono ${pctCls(r.cum_chg / 100)}">${pct(r.cum_chg / 100)}</span>
          ${lead ? `<span class="crown">👑 ${esc(lead.n)} <span class="mono ${pctCls(lead.chg / 100)}">${pct(lead.chg / 100)}</span></span>` : ""}</span>
        <span class="fspark ${pctCls(r.cum_chg / 100)}">${spark(hs, 110, 36)}</span>
        <span class="fcaret">▼</span>
        <span class="fstats"><span>${T("지속", "Persist")} <b>${r.persist}/${r.win}${T("일", "d")}</b></span>
          <span>${T("일평균", "Daily avg")} <b>${fmtVal(mkt, r.val_avg)}</b></span></span>
      </div>
      <div class="fdet">${cumMemberTable(r.mem, mkt, r.name)}</div>
    </div>`;
  }

  function renderFlow(mkt) {
    if (!F || !F[mkt]) { $("flowin").innerHTML = `<div class='panel mini'>${T("데이터 준비 중", "Preparing data")}</div>`; return; }
    const side = F[mkt];
    const LV = D.flowlive;
    const lvRows = LV && (mkt === "kr" ? LV.in : mkt === "kri" ? LV.ind : null);
    const liveMem = (r) => (r.mem || []).map((m) =>
      `<div class="outrow"><span class="fname">${stkSpan("kr", m.t, m.n, T(`${r.name} · 장중 거래대금 상위`, `${r.name} · top intraday value`), m.chg)}</span>
       <span class="mono ${pctCls(m.chg / 100)}">${pct(m.chg / 100)}</span>
       <span class="mini mono" style="width:76px;text-align:right">${Number(m.v).toLocaleString()}억</span></div>`).join("")
      + `<div class="mini" style="margin-top:4px">${T(`장중 누적 거래대금 상위 5 · 등락은 ${esc(LV.asof)} 기준`, `Top 5 by intraday value · changes as of ${esc(LV.asof)}`)}</div>`;
    const live = (lvRows && lvRows.length && LV.day !== side.day)
      ? lvRows.slice(0, 8).map((r, i) =>
          `<div class="frow"><div class="fhead" style="cursor:pointer">
           <span class="mini mono" style="width:18px">${i + 1}</span><span class="fname">${esc(r.name)}</span>
           <span class="heat" title="${T("장중 누적 거래대금 ÷ 직전 20일 평균(같은 시각 환산)", "Intraday value ÷ 20-day average (time-adjusted)")}">${T(`거래대금 평소의 ${r.mult.toFixed(1)}배`, `value ${r.mult.toFixed(1)}× usual`)}<span class="mini">${T("(추정)", "(est.)")}</span></span>
           <span class="mono ${pctCls(r.chg / 100)}">${pct(r.chg / 100)}</span>
           <span class="mini mono" style="width:76px;text-align:right">${Number(r.val).toLocaleString()}억</span>
           <span class="fcaret">▼</span></div>
           <div class="fdet">${r.mem && r.mem.length ? liveMem(r) : `<span class='mini'>${T("구성종목 상세는 다음 장중 갱신부터 제공", "Member detail from the next intraday update")}</span>`}</div></div>`).join("")
      : "";
    /* 장중 잠정 서브섹션: 잠정 행이 있고 아직 확정일과 다를 때만 노출 */
    if ($("flowlivebox")) {
      $("flowlivebox").hidden = !live;
      $("flowlivehd").innerHTML = live
        ? `<b>${T("장중 잠정", "Intraday estimate")}</b><span class="fsh-t">${T(`${esc(LV.day)} ${esc(LV.asof)} 기준`, `as of ${esc(LV.day)} ${esc(LV.asof)}`)}</span>`
        : "";
      $("flowlive").innerHTML = live;
    }
    if ($("flowday")) $("flowday").innerHTML =
      `<b>${mkt === "us" ? T("미국장 마감 확정", "Final, US close") : T("마감 확정", "Final close")}</b><span class="fsh-t">${T(`${esc(side.day)} 기준`, `as of ${esc(side.day)}`)}</span>`;
    $("flowin").innerHTML = side.in.map((r, i) => flowRow(r, i, mkt)).join("");
    if ($("flowbig")) $("flowbig").innerHTML = (side.big || []).map((r, i) => flowRow(r, i, mkt)).join("")
      || `<div class='panel mini'>${T("다음 집계부터 제공", "Available from the next run")}</div>`;
    const cum = F.cum && F.cum[mkt];
    $("flowcum").innerHTML = cum && cum.rows && cum.rows.length
      ? cum.rows.map((r, i) => cumRow(r, i, mkt)).join("")
      : `<div class='panel mini'>${T("이력 적립 중 · 20거래일 쌓이면 표시", "Accumulating history · shows after 20 sessions")}</div>`;
    $("flowout").innerHTML = side.out.length
      ? side.out.map((r, i) => flowRow(r, i, mkt)).join("")
      : `<div class='panel mini'>${T("해당 없음", "None")}</div>`;
    let mg = "";
    if (mkt === "kr") {
      const cnt = {};
      side.in.forEach((r) => (drvMap[r.name] || []).forEach((v) => {
        (cnt[v.name] = cnt[v.name] || []).push(r.name);
      }));
      const hits = Object.entries(cnt).filter(([, th]) => th.length >= 3)
        .sort((a, b) => b[1].length - a[1].length).slice(0, 2);
      mg = hits.map(([nm, th]) =>
        `<div class="callout">⚠ MAGNET · ${T(`<b>${esc(nm)}</b>이(가) 상위 테마 ${th.length}곳의 주도주입니다. 테마 수급이 아니라 종목 개별 이슈가 여러 테마 수치를 끌어올렸을 가능성이 있습니다.`, `<b>${esc(nm)}</b> leads ${th.length} top themes. Likely a single-stock story inflating several theme figures, not true theme flows.`)}</div>`).join("");
    }
    $("magnet").innerHTML = mg;
  }
  document.querySelectorAll("#flowseg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#flowseg button").forEach((x) => x.classList.toggle("on", x === b));
    renderFlow(b.dataset.m);
  }));
  bindExpand($("flowin"));
  if ($("flowlive")) bindExpand($("flowlive"));
  if ($("flowbig")) bindExpand($("flowbig"));
  bindExpand($("flowcum"));
  bindExpand($("flowout"));

  /* ── 홈 연락 위젯: 토글·주소 복사·미니 문의 폼(워커 경유 텔레그램 전달) ── */
  if ($("cfab-btn")) {
    $("cfab-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      $("contact-fab").classList.toggle("open");
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#contact-fab")) {
        $("contact-fab").classList.remove("open");
        $("cfab-form").hidden = true;
      }
    });
    $("cf-copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText("contact@moneyballx.com");
        $("cf-copy-t").textContent = T("복사됨 ✓", "Copied ✓");
      } catch {
        $("cf-copy-t").textContent = T("복사 실패 · 직접 입력해주세요", "Copy failed · please type it");
      }
      setTimeout(() => { $("cf-copy-t").textContent = "contact@moneyballx.com"; }, 1800);
    });
    $("cf-open").addEventListener("click", () => {
      const f = $("cfab-form");
      f.hidden = !f.hidden;
      if (!f.hidden) $("cf-msg").focus();
    });
    $("cf-send").addEventListener("click", async () => {
      const msg = $("cf-msg").value.trim();
      if (msg.length < 5) { $("cf-stat").textContent = T("내용을 5자 이상 적어주세요", "Please write at least 5 characters"); return; }
      $("cf-send").disabled = true;
      $("cf-stat").textContent = T("전송 중…", "Sending…");
      try {
        const r = await fetch("https://moneyball-contact.junlight-lee.workers.dev/contact", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ msg, from: $("cf-from").value.trim(), website: $("cf-web").value }),
        });
        const d = await r.json();
        if (!d.ok) throw new Error("fail");
        $("cf-stat").textContent = T("전송됐습니다 ✓", "Sent ✓");
        $("cf-msg").value = ""; $("cf-from").value = "";
        setTimeout(() => { $("cfab-form").hidden = true; $("cf-stat").textContent = ""; }, 2000);
      } catch {
        $("cf-stat").textContent = T("전송 실패 · 텔레그램이나 메일을 이용해주세요", "Failed · please use Telegram or email");
      }
      $("cf-send").disabled = false;
    });
  }
  if ($("highlights")) bindExpand($("highlights"));

  /* ── TODAY: 구 하이라이트·최근 체결 (홈 개편 후 섹션 없으면 생략) ── */
  if (F && $("highlights")) {
    $("hl-sub").textContent = `KR ${F.kr.day} 쏠림 상위 · 전체는 FLOWS 탭`;
    $("highlights").innerHTML = F.kr.in.slice(0, 3).map((r, i) => flowRow(r, i, "kr")).join("");
  }
  if ($("recent")) {
    const allJr = P.flatMap((t) => t.journal.map((j) => ({ ...j, label: t.label, mkt: t.mkt })))
      .sort((a, b) => (a.xd < b.xd ? 1 : -1)).slice(0, 6);
    $("recent").innerHTML = allJr.length ? allJr.map((j) =>
      `<div class="jrow"><span class="chip ${j.mkt}">${esc(j.label)}</span>
        <span class="nm">${esc(j.n)}</span>
        <span class="mono ${pctCls(j.ret)}" style="font-weight:600">${pct(j.ret)}</span>
        <span class="why ${esc(j.why)}">${esc(j.why)}</span>
        <span class="mini mono">${mdDate(j.xd)}</span></div>`).join("")
      : "<span class='mini'>최근 체결 없음</span>";
  }

  /* ── TODAY: 서비스 카드 라이브 한 줄 ── */
  const live = (id, html) => { const el = $(id); if (el && html) el.innerHTML = html; };
  try {
    const F0 = F && F.kr && F.kr.in && F.kr.in[0];
    if (F0) live("live-flow", `${T("오늘 쏠림 1위", "Top inflow today")} <b>${esc(F0.name)}</b>${F0.heat != null ? ` · <b>${F0.heat.toFixed(1)}×</b> ${T("평소 대비", "vs normal")}` : ""}`);
    const N0 = D.news && D.news.movers && D.news.movers[0];
    if (N0) live("live-news", `${T("오늘의 헤드라인", "Today's headline")} <b>${esc(N0.t)}</b>`);
    const bt = P.slice().sort((a, b) => b.cum - a.cum)[0];
    if (bt) live("live-paper", `${T("최고 트랙", "Best track")} <b>${esc(bt.label)}</b> ${T("누적", "cum.")} <b class="${pctCls(bt.cum)}">${pct(bt.cum)}</b>`);
    const T0 = (D.today || [])[0] || (D.kr && D.kr.today || [])[0];
    if (T0) live("live-pulse", `${T("오늘 최다 언급", "Most mentioned today")} <b>${esc(T0.n)}</b> · ${T0.streak}${T("일째", "d streak")}`);
  } catch (e) {}
  live("live-sketch", T("일·주·월봉 × 전 종목 <b>7,900+</b> 스캔 · 결과는 인터랙티브 차트로", "Daily/weekly/monthly × <b>7,900+</b> stocks · results as interactive charts"));
  live("live-deals", T("기업 <b>35,520</b> · 예비심사 <b>2,753</b> · 주관계약 <b>10,585</b> 건 수록", "<b>35,520</b> companies · <b>2,753</b> listing reviews · <b>10,585</b> mandates"));

  /* ── TODAY: 서비스 카드 미니 샘플 그래픽 (실데이터 윈도) ── */
  const vzWin = (title, right, body) =>
    `<div class="vzwin"><div class="vzhead"><span>${title}</span><span class="sp"></span>${right || ""}</div><div class="vzbody">${body}</div></div>`;
  const vz = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };
  try {
    const fin = (F && F.kr && F.kr.in || []).slice(0, 4);
    if (fin.length) {
      const mxh = Math.max(...fin.map((r) => r.heat || 1));
      vz("viz-flow", vzWin(`${T("테마 쏠림 TOP", "THEME HEAT TOP")} · KR ${F.kr.day ? F.kr.day.slice(5) : ""}`,
        `<span class="vzchip live">LIVE</span>`,
        fin.map((r, i) => `<div class="vzbar-row"><span class="nm">${esc(r.name)}</span>
          <span class="bar ${i === 0 ? "hot" : ""}" style="width:${Math.max(8, (r.heat || 1) / mxh * 56).toFixed(0)}%;animation-delay:${(i * 0.12).toFixed(2)}s"></span>
          <b>${r.heat != null ? r.heat.toFixed(1) + "×" : ""}</b></div>`).join("")) +
        (fin[0].heat != null ? `<span class="vztip" style="right:16px;top:52px"><b>${fin[0].heat.toFixed(1)}×</b> ${T("평소 대비", "vs normal")}</span>` : ""));
    }
    const mv = (D.news && D.news.movers || []).slice(0, 3);
    if (mv.length) {
      vz("viz-news", vzWin("MARKET MOVERS", `<span class="vzchip">${mv.length} PICKS</span>`,
        mv.map((it, i) => `<div class="vzrow${i === 0 ? " hl" : ""}">${it.mkt ? `<span class="tg ${it.mkt === "us" ? "t3" : "t2"}">${it.mkt.toUpperCase()}</span>` : ""}<span class="tt2">${esc(it.t)}</span><span class="mono">${esc(it.src || "")}</span></div>`).join("")));
    }
    const bt2 = P.slice().sort((a, b) => b.cum - a.cum)[0];
    if (bt2) {
      const vals = bt2.series.slice(-70).map((r) => r[1]);
      const mn2 = Math.min(...vals), mx2 = Math.max(...vals), sp2 = mx2 - mn2 || 1;
      const W2 = 300, H2 = 86;
      const pts = vals.map((v, i) => `${(i / (vals.length - 1) * W2).toFixed(1)},${(8 + (1 - (v - mn2) / sp2) * (H2 - 18)).toFixed(1)}`).join(" ");
      const col = bt2.cum >= 0 ? "var(--up)" : "var(--dn)";
      const lastY = (8 + (1 - (vals[vals.length - 1] - mn2) / sp2) * (H2 - 18)).toFixed(1);
      vz("viz-paper", vzWin(`${bt2.mkt.toUpperCase()}·${esc(bt2.label)} EQUITY`,
        `<span class="vzchip live">PAPER</span>`,
        `<svg class="vzeq" viewBox="0 0 ${W2} ${H2}" preserveAspectRatio="none">
          <polygon class="ar" points="0,${H2} ${pts} ${W2},${H2}" fill="${col}"/>
          <polyline class="ln" points="${pts}" stroke="${col}"/>
          <circle cx="${W2 - 2}" cy="${lastY}" r="3" fill="${col}"/></svg>`) +
        `<span class="vztip" style="right:24px;top:50px">${esc(bt2.label)} <b>${pct(bt2.cum)}</b> · ${fmtEq(bt2.mkt, bt2.equity)}</span>`);
    }
    const tp = (D.today || []).slice(0, 3);
    if (tp.length) {
      vz("viz-pulse", vzWin("SOCIAL MENTIONS · US", `<span class="vzchip live">DAILY</span>`,
        tp.map((r) => `<div class="vzsig"><span class="nm">${esc(r.n)}</span>
          ${r.hist ? `<span class="spk2">${spark(r.hist, 46, 14, { fill: false })}</span>` : ""}
          <span class="sc">${r.s}</span><span class="mono" style="font-size:8.5px;color:var(--mut)">${r.streak}${T("일째", "d")}</span></div>`).join("")));
    }
  } catch (e) {}
  vz("viz-sketch", vzWin("PATTERN SCAN", `<span class="vzchip">7,900+ ${T("종목", "stocks")}</span>`,
    `<div class="vzsk"><div class="pad"><svg viewBox="0 0 200 90" preserveAspectRatio="none"><path class="vzpath" d="M10,64 C38,20 60,74 92,46 S150,16 190,36"/></svg></div>
     <div class="res"><div class="pct2">0.91</div>${T("지금 이 모양을 만드는<br>종목 매치 <b>12</b>건", "matching this shape now<br><b>12</b> stocks")}</div></div>`));
  vz("viz-deals", vzWin("DEAL PIPELINE · DART", `<span class="vzchip live">D+1</span>`,
    `<div class="vzrow hl"><span class="tg">${T("예비심사", "REVIEW")}</span><span class="tt2">${T("윈프레딕트", "WinPredict")}</span><span class="mono">12-02 · KOSDAQ</span></div>
     <div class="vzrow"><span class="tg t2">${T("주관계약", "MANDATE")}</span><span class="tt2">${T("로보아이", "RoboEye")}</span><span class="mono">11-04 · ${T("교보증권", "Kyobo Sec.")}</span></div>
     <div class="vzrow"><span class="tg t3">${T("펀드만기", "FUND MAT.")}</span><span class="tt2">${T("제니스월드", "ZenithWorld")}</span><span class="mono">12-12 · ${T("조합 1개", "1 fund")}</span></div>`));

  /* ── 히어로: 추세추종 대가 아트 스트립 (어록 출처: books_digest) ── */
  (function masters() {
    const el = $("mstrip");
    if (!el) return;
    const O = "#E8C35A", A = "#F2D27A", G = "#717A89";
    const FX = (k) => `<defs>
      <pattern id="${k}-h" width="4.6" height="4.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="4.6" stroke="${A}" stroke-width=".55" opacity=".55"/></pattern>
      <pattern id="${k}-h2" width="3.1" height="3.1" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="3.1" stroke="${G}" stroke-width=".4" opacity=".4"/></pattern>
      <radialGradient id="${k}-v" cx="50%" cy="42%" r="78%">
        <stop offset="52%" stop-color="#000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#000" stop-opacity=".45"/></radialGradient>
      <filter id="${k}-n" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/>
        <feColorMatrix type="matrix" values="0 0 0 0 .62  0 0 0 0 .72  0 0 0 0 1  0 0 0 .05 0"/></filter>
      </defs>`;
    const OVER = (k) => `<rect width="220" height="120" fill="url(#${k}-v)"/>` +
      `<rect width="220" height="120" filter="url(#${k}-n)"/>`;
    const GRID = Array.from({ length: 5 }, (_, i) =>
      `<line x1="10" y1="${24 + i * 20}" x2="210" y2="${24 + i * 20}" stroke="${G}" stroke-width=".55" opacity=".4"/>`).join("");
    const box3 = (k, x, y, w, h, d, hot) =>
      `<path d="M${x},${y} h${w} v${h} h-${w} Z" fill="${hot ? `url(#${k}-h)` : "none"}" stroke="${hot ? O : G}" stroke-width="${hot ? 1.9 : 1}"/>` +
      `<path d="M${x},${y} l${d},-${d} h${w} l-${d},${d} Z" fill="url(#${k}-h2)" stroke="${hot ? O : G}" stroke-width="${hot ? 1.4 : .8}" opacity=".95"/>` +
      `<path d="M${x + w},${y} l${d},-${d} v${h} l-${d},${d} Z" fill="url(#${k}-h2)" stroke="${hot ? O : G}" stroke-width="${hot ? 1.4 : .8}" opacity=".7"/>`;
    const gbars = Array.from({ length: 16 }, (_, i) => {
      const hts = [6, 9, 5, 11, 7, 13, 8, 10, 12, 9, 14, 10, 13, 15, 11, 16][i];
      const up = [0, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1][i];
      return `<rect x="${12 + i * 12.4}" y="${116 - hts}" width="7" height="${hts}" fill="${up ? `url(#gv-h)` : "none"}" stroke="${up ? A : G}" stroke-width=".7" opacity="${up ? .9 : .55}"/>`;
    }).join("");
    const ART = {
      liv: `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet">${FX("lv")}${GRID}
        <path d="M10,104 L52,104 L52,84 L96,84 L96,62 L142,62 L142,38 L192,38 L192,22 L210,22 L210,104 Z" fill="url(#lv-h2)" opacity=".65"/>
        <polyline points="10,104 52,104 52,84 96,84 96,62 142,62 142,38 192,38 192,22 210,22" fill="none" stroke="${O}" stroke-width="2.1" stroke-linejoin="round"/>
        <g fill="${A}"><circle cx="52" cy="104" r="2.3"/><circle cx="96" cy="84" r="2.8"/><circle cx="142" cy="62" r="3.3"/><circle cx="192" cy="38" r="3.8"/></g>
        <g font-family="JetBrains Mono,monospace" font-size="6.4" fill="${G}">
          <text x="57" y="100">1st</text><text x="101" y="79">2nd</text><text x="147" y="57">3rd</text><text x="197" y="33">4th</text></g>
        ${OVER("lv")}</svg>`,
      dar: `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet">${FX("dv")}${GRID}
        <polyline points="20,102 40,88 60,86 86,76 102,64 120,60 150,48 168,38 180,30" fill="none" stroke="${G}" stroke-width="1" opacity=".75"/>
        ${box3("dv", 14, 78, 46, 28, 9, false)}${box3("dv", 78, 52, 46, 28, 9, false)}${box3("dv", 142, 26, 46, 28, 9, true)}
        <path d="M165,14 L165,3 M159,9 L165,3 L171,9" fill="none" stroke="${O}" stroke-width="2" stroke-linecap="round"/>
        <circle cx="180" cy="30" r="2.8" fill="${O}"/>
        ${OVER("dv")}</svg>`,
      wei: `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet">${FX("wv")}
        <g stroke="${G}" stroke-width=".55" opacity=".5"><line x1="58" y1="16" x2="58" y2="108"/><line x1="124" y1="16" x2="124" y2="108"/><line x1="172" y1="16" x2="172" y2="108"/></g>
        <path d="M10,98 C34,97 46,92 58,82 C78,60 100,38 124,29 C146,22 160,24 172,31 C186,39 198,58 210,80 L210,112 L10,112 Z" fill="url(#wv-h2)" opacity=".75"/>
        <path d="M10,98 C34,97 46,92 58,82 C78,60 100,38 124,29 C146,22 160,24 172,31 C186,39 198,58 210,80" fill="none" stroke="${O}" stroke-width="2.1"/>
        <path d="M10,103 C40,101 62,86 98,58 C130,37 158,34 178,44 C194,52 204,66 212,80" fill="none" stroke="${A}" stroke-width="1.1" stroke-dasharray="5 4" opacity=".85"/>
        <g font-family="Instrument Serif,serif" font-size="11" fill="${G}" opacity=".9">
          <text x="28" y="24">I</text><text x="86" y="24">II</text><text x="144" y="24">III</text><text x="188" y="24">IV</text></g>
        <circle cx="58" cy="82" r="3.1" fill="${O}"/>
        ${OVER("wv")}</svg>`,
      min: `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet">${FX("mv")}
        <path d="M12,30 L178,50 L178,62 L12,98 Z" fill="url(#mv-h2)" opacity=".6"/>
        <line x1="12" y1="30" x2="178" y2="50" stroke="${G}" stroke-width=".85" opacity=".85"/>
        <line x1="12" y1="98" x2="178" y2="62" stroke="${G}" stroke-width=".85" opacity=".85"/>
        <line x1="56" y1="50" x2="200" y2="50" stroke="${A}" stroke-width=".95" stroke-dasharray="5 4" opacity=".7"/>
        <polyline points="12,34 34,92 58,40 80,84 100,48 118,76 134,54 148,70 160,56 170,64 178,56" fill="none" stroke="${O}" stroke-width="1.9" stroke-linejoin="round"/>
        <polyline points="178,56 186,48 206,16" fill="none" stroke="${O}" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="178" cy="56" r="3.2" fill="${O}"/>
        <g font-family="JetBrains Mono,monospace" font-size="6.4" fill="${G}">
          <text x="24" y="112">-27%</text><text x="88" y="112">-15%</text><text x="136" y="112">-8%</text><text x="164" y="112">-4%</text></g>
        ${OVER("mv")}</svg>`,
      gra: `<svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet">${FX("gv")}${gbars}
        <polyline points="12,34 44,30 76,36 108,32 140,38 172,36 206,44" fill="none" stroke="${G}" stroke-width="1.5"/>
        <path d="M199,38 L206,44 L199,48" fill="none" stroke="${G}" stroke-width="1.3"/>
        <polyline points="12,100 44,92 76,86 108,74 140,64 172,54 206,40" fill="none" stroke="${O}" stroke-width="2.2"/>
        <path d="M198,42 L206,40 L203,48" fill="none" stroke="${O}" stroke-width="1.6"/>
        <g font-family="JetBrains Mono,monospace" font-size="6.6">
          <text x="12" y="26" fill="${G}">PRICE</text><text x="12" y="92" fill="${A}">OBV</text></g>
        ${OVER("gv")}</svg>`,
    };
    const MASTERS = [
      { k: "liv", init: "L", en: "LIVERMORE", n: "제시 리버모어", ne: "Jesse Livermore", s: "테이프 리딩 · 피라미딩 · 1877–1940", se: "Tape reading · Pyramiding · 1877–1940", q: "큰돈은 생각이 아니라, 버티고 앉아 있는 데서 나온다", qe: "It never was my thinking that made the big money for me. It always was my sitting" },
      { k: "dar", init: "D", en: "DARVAS", n: "니콜라스 다바스", ne: "Nicolas Darvas", s: "박스이론 · 트레일링 스탑 · 1920–1977", se: "Box theory · Trailing stops · 1920–1977", q: "비싸게 사서, 더 비싸게 판다", qe: "Buy high, sell higher" },
      { k: "wei", init: "W", en: "WEINSTEIN", n: "스탠 와인스타인", ne: "Stan Weinstein", s: "스테이지 분석 · 30주 이동평균", se: "Stage analysis · 30-week MA", q: "끝내 눌림을 주지 않는 종목이 가장 강한 추진력을 보여준다", qe: "The stock that refuses to give you a pullback is showing the greatest strength" },
      { k: "min", init: "M", en: "MINERVINI", n: "마크 미너비니", ne: "Mark Minervini", s: "SEPA · VCP · 전미 투자 챔피언", se: "SEPA · VCP · US Investing Champion", q: "틀리는 것은 불가피하다. 틀린 채로 머무는 것은 선택이다", qe: "Being wrong is acceptable, but staying wrong is totally unacceptable" },
      { k: "gra", init: "G", en: "GRANVILLE", n: "조셉 그랜빌", ne: "Joseph Granville", s: "OBV · 거래량 선행 분석 · 1923–2013", se: "OBV · Volume precedes price · 1923–2013", q: "열에 아홉, 주가가 약한 이유를 알게 됐을 때 천장은 이미 한참 지나 있다", qe: "Nine times out of ten, by the time you learn why a stock is weak, the top is long past" },
    ];
    const PHOTO = !new URLSearchParams(location.search).has("artsvg");
    el.innerHTML = MASTERS.map((m, i) => `<div class="mcard${i === 0 ? " on" : ""}" data-i="${i}">
      <span class="minit">${m.init}</span>
      ${PHOTO ? `<img class="mbg" src="img/masters/${m.k}.jpg" alt="" loading="lazy"><div class="mbg-scrim"></div>`
              : `<div class="mart">${ART[m.k]}</div>`}
      <div class="mtxt"><div class="mq">“${T(m.q, m.qe)}”</div><div class="mn">${T(m.n, m.ne)}</div><div class="ms">${T(m.s, m.se)}</div></div>
      <span class="mvert">${m.en}</span></div>`).join("");
    let mi = 0, mTimer = null;
    const mSet = (i) => { mi = i; el.querySelectorAll(".mcard").forEach((c, j) => c.classList.toggle("on", j === i)); };
    const noAuto = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mStart = () => { if (!noAuto && !mTimer) mTimer = setInterval(() => mSet((mi + 1) % MASTERS.length), 3800); };
    const mStop = () => { if (mTimer) { clearInterval(mTimer); mTimer = null; } };
    mStart();
    el.addEventListener("mouseenter", mStop);
    el.addEventListener("mouseleave", mStart);
    el.addEventListener("mouseover", (e) => { const c = e.target.closest(".mcard"); if (c) mSet(+c.dataset.i); });
    el.addEventListener("click", (e) => { const c = e.target.closest(".mcard"); if (c) mSet(+c.dataset.i); });
  })();

  /* ── PORTFOLIO ── */
  const TRACK_TAG = {
    kr: T("본대. 시장의 주도 흐름에 올라탄다", "The main force. Rides the market's leading trend"), us: T("본대. 시장의 주도 흐름에 올라탄다", "The main force. Rides the market's leading trend"),
    krs: T("같은 본대, 군중의 소리로 순서를 바꾼다", "Same force, reordered by the crowd's voice"), uss: T("같은 본대, 군중의 소리로 순서를 바꾼다", "Same force, reordered by the crowd's voice"),
    krc: T("불붙은 날의 잔열을 쫓는다", "Chases the afterheat of an ignition day"),
    krd: T("첫 파동이 남긴 메아리를 기다린다", "Waits for the echo of the first wave"),
    krp: T("식은 재 속에서 아직 따뜻한 불씨를 줍는다", "Picks still-warm embers from cooled ashes"), usp: T("식은 재 속에서 아직 따뜻한 불씨를 줍는다", "Picks still-warm embers from cooled ashes"),
    krh: T("불씨 중 바람이 부는 쪽만 고른다", "Only the embers where the wind blows"), ush: T("불씨 중 바람이 부는 쪽만 고른다", "Only the embers where the wind blows"),
    us2: T("긴 밤의 끝, 동이 트는 순간을 산다", "Buys the moment dawn breaks after a long night"),
    krL: T("돈이 몰리는 곳의 왕관을 따라간다", "Follows the crown where the money crowds"),
    kq1: T("거인이 숨을 고를 때 올라탄다", "Boards when the giant pauses for breath"),
    kq2: T("실적이 미는 파도만 골라 탄다", "Rides only the waves pushed by earnings"),
    kq3: T("순풍이 불 때만 돛을 올린다", "Hoists the sail only with a tailwind"),
    kq4: T("아무도 안 볼 때 담 넘는 돌파를 노린다", "Hunts the breakout nobody is watching"),
    kq5: T("커지기 전의 회사가 조용히 담을 넘는 순간", "Catches rising names slipping over the wall"),
  };
  /* 전략 설명 — 지표명·설정치·데이터 출처는 비공개, 개념만 */
  const TRACK_DESC = {
    kr: T("시장 전체가 상승 국면일 때만 움직인다. 신고가 부근까지 올라온 주도주가 잠시 쉬어가는 자리에서 들어가고, 추세가 꺾였다는 신호가 나오면 기계적으로 나온다. 실적이 받쳐주는 종목만 고른다.", "Moves only when the whole market is in an uptrend. Enters where a leader near its highs pauses to rest, exits mechanically when the trend breaks. Only stocks backed by earnings."),
    krs: T("FLAGSHIP과 같은 종목군을 보되, 투자자들 사이에서 화제가 되는 정도를 측정해 매수 우선순위를 바꾼다. 같은 재료라면 군중이 몰리기 시작한 쪽을 먼저 잡는 실험 트랙.", "Same universe as FLAGSHIP, but buy priority is reordered by how much investors are talking. Given the same setup, grab the one the crowd is starting to pile into. An experimental track."),
    krc: T("거래가 폭발하며 강하게 불붙은 날을 포착해 바로 다음 날 올라탄다. 짧게 들고, 힘이 식으면 미련 없이 던진다. 속도가 생명인 단기 추격 전략.", "Catches ignition days of exploding volume and jumps on the very next open. Holds briefly, dumps without regret once the heat fades. A short-term chase where speed is everything."),
    krd: T("한 번 크게 분출한 종목이 조정받는 구간을 기다린다. 파는 사람이 줄어든 채 가격만 내려와 있으면 두 번째 파동을 노리고 줍는 눌림목 전략.", "Waits out the correction after a big initial burst. If price has drifted down while sellers dried up, buys for the second wave. A pullback-entry strategy."),
    krp: T("시장이 약세일 때만 가동된다. 가격은 조용한데 돈이 꾸준히 들어오는 매집의 발자국이 보이는 종목을 미리 사서 기다리는 선취매 전략.", "Runs only in bear markets. Buys early where accumulation footprints show: price quiet, money steadily flowing in. A pre-positioning strategy."),
    krh: T("EMBER와 같은 매집 신호를 보되, 지금 수급이 몰리는 업종·테마에 속한 종목만 고른다. 불씨에 바람까지 부는 자리를 노린다.", "Same accumulation signals as EMBER, but only in sectors and themes where flows are concentrating now. Embers with wind behind them."),
    us2: T("약세장에서 매집 흔적이 보인 종목을 감시 목록에 올려두고, 추세가 실제로 위로 돌아서며 거래가 붙는 것을 확인한 뒤에야 산다. 바닥을 예측하지 않고 전환을 확인하고 진입한다.", "Watchlists names showing bear-market accumulation, then buys only after the trend actually turns up on rising volume. Confirms the turn instead of predicting the bottom."),
    krL: T("자금이 가장 몰리는 테마에서 그 흐름을 이끄는 대장 종목이 신고가 부근에 서면 올라탄다. 하루 흔들림에는 팔지 않고, 추세가 꺾였다는 확인이 이틀 이어질 때까지 들고 간다.", "When the leader of the hottest money-flow theme stands near its highs, gets on. Ignores one-day shakes and holds until the trend break is confirmed two days running."),
    kq1: T("실적이 받쳐주는 초대형 우량주가 1년 고점을 뚫은 뒤 처음 숨을 고르고 다시 고개를 드는 순간에 들어간다. 하루 흔들림에는 팔지 않고 추세가 이틀 연속 꺾여야 나온다.", "Enters the moment a mega-cap with real earnings, fresh off a yearly high, finishes its first rest and lifts its head again. Exits only after the trend breaks two days running."),
    kq2: T("돈이 한 번 크게 실린 적 있는 실적 우량주가 두 달여 만의 고점을 다시 뚫으면 올라탄다. 추세가 살아 있는 한 들고 가고, 최근 바닥을 깨면 기계적으로 내린다.", "When a profitable, size-tested stock that once drew a flood of money clears a two-month high again, gets on. Holds while the trend lives, steps off mechanically when the recent floor breaks."),
    kq3: T("TIDE와 같은 배를 타되, 시장 전체에 순풍이 부는 강세장에서만 새로 돛을 올린다. 과거 검증에서 가장 성적이 좋았던 조합.", "Same boat as TIDE, but hoists new sails only in a bull market with the wind at its back. The best-tested combination in our history."),
    kq4: T("실적이 받쳐주는 우량주가 두 달여 만의 고점을 조용히, 아무 소란 없이 넘어서는 순간을 노린다. 시끄러운 돌파는 이미 모두가 아는 돌파라서 오히려 피한다. 최근 바닥을 깨면 기계적으로 내린다.", "Targets the moment a profitable quality name clears a two-month high quietly, with no fanfare. Loud breakouts are the ones everyone already knows, so it avoids them. Steps off mechanically when the recent floor breaks."),
    kq5: T("STEALTH와 같은 눈을 가졌지만, 아직 몸집이 작아 레이더에 덜 잡히는 신흥 종목만 본다. 검증 데이터가 얇은 구간이라 관찰 성격이 강한 실험 트랙.", "Same eyes as STEALTH, but watches only smaller rising names still under the radar. An observational, experimental track where the historical evidence is thinner."),
  };
  TRACK_DESC.us = TRACK_DESC.kr; TRACK_DESC.uss = TRACK_DESC.krs;
  TRACK_DESC.usp = TRACK_DESC.krp; TRACK_DESC.ush = TRACK_DESC.krh;
  /* 트랙별 고정 색(다크 배경용 고채도, 골드·상승초록·하락빨강과 겹치지 않게) */
  const PCOL = {
    kr: "#3D8BFF", krs: "#9D5CFF", us: "#1ED6F5", uss: "#F048FF", krc: "#FF7F2A", krd: "#B6F23A",
    krp: "#FF3E8E", usp: "#00E0B8", krh: "#C7B3FF", ush: "#F2F4F8", us2: "#8EA2C0",
    krL: "#FFDD57", kq1: "#8FB8FF", kq2: "#64E0DC", kq3: "#FFB357", kq4: "#7CFFC4", kq5: "#FF9EDB",
  };
  const PCOL_X = ["#6FA8FF", "#FF8AD8", "#7CF0FF", "#D9A3FF"];
  const pcol = (id) => PCOL[id] || PCOL_X[Math.abs([...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0)) % PCOL_X.length];
  let selTrack = null, eqRange = "all";
  const togglePort = (id, scroll) => {
    selTrack = selTrack === id ? null : id;
    renderPaper();
    if (selTrack && scroll) $("pdet").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  $("pd-close").addEventListener("click", () => { const id = selTrack; selTrack = null; renderPaper();
    const lg = document.querySelector(`#eqleg [data-t="${id}"]`); if (lg) lg.scrollIntoView({ behavior: "smooth", block: "center" }); });
  $("eqseg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    eqRange = b.dataset.r;
    $("eqseg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    drawAll();
  });
  $("eqleg").addEventListener("click", (e) => { const b = e.target.closest(".eqlg"); if (b) togglePort(b.dataset.t, true); });
  $("eqleg").addEventListener("pointerover", (e) => { const b = e.target.closest(".eqlg"); if (b && e.pointerType === "mouse" && eqFocus) eqFocus(b.dataset.t); });
  $("eqleg").addEventListener("pointerleave", () => { if (eqFocus) eqFocus(selTrack); });
  let eqFocus = null, eqHide = null, eqRz = null;
  document.addEventListener("pointerdown", (e) => { if (eqHide && e.pointerType !== "mouse" && !e.target.closest("#eqall")) eqHide(); });
  window.addEventListener("resize", () => {
    clearTimeout(eqRz);
    eqRz = setTimeout(() => { if ($("p-paper").classList.contains("on")) drawAll(); }, 150);
  });

  /* 종목 상세 블록 — 20일 차트 + 52주 고저 + (KR) 기본 재무 */
  function stockDetail(p, mkt) {
    const f = p.fin || {};
    const parts = [];
    if (p.spark && p.spark.length > 1)
      parts.push(`<span class="xspark ${pctCls((p.chg || 0) / 100 || (p.ret || 0))}">${spark(p.spark, 180, 44)}</span><span class="mini">20D</span>`);
    if (p.hi52 != null) parts.push(`<span>52W H <b>${fmtPx(mkt, p.hi52)}</b></span><span>52W L <b>${fmtPx(mkt, p.lo52)}</b></span>`);
    if (f.cap) parts.push(`<span>시총 <b>${esc(f.cap)}</b></span>`);
    if (f.per) parts.push(`<span>PER <b>${esc(f.per)}</b></span>`);
    if (f.pbr) parts.push(`<span>PBR <b>${esc(f.pbr)}</b></span>`);
    if (f.frgn) parts.push(`<span>외인 <b>${esc(f.frgn)}</b></span>`);
    return parts.length ? `<div class="xd">${parts.join("")}</div>` : "";
  }

  /* 트레이드 로그 상세: 거래 구간(약 60봉) 차트 + BUY/SELL 타점 마커 */
  function tradeChart(j, mkt) {
    const v = j.w && j.w.px;
    if (!v || v.length < 2) return "";
    const w = 300, h = 72, mn = Math.min(...v), mx = Math.max(...v), sp = mx - mn || 1;
    const X = (i) => (i / (v.length - 1)) * (w - 10) + 5;
    const Y = (p) => h - 8 - ((p - mn) / sp) * (h - 22);
    const pts = v.map((p, i) => `${X(i).toFixed(1)},${Y(p).toFixed(1)}`).join(" ");
    const mark = (i, buy) => {
      if (i == null || i < 0 || i >= v.length) return "";
      const x = X(i), y = Y(v[i]), c = buy ? "var(--up)" : "var(--dn)";
      const lx = Math.min(Math.max(x, 12), w - 14);
      return `<line x1="${x.toFixed(1)}" y1="${(y + 3).toFixed(1)}" x2="${x.toFixed(1)}" y2="${h - 7}" stroke="${c}" stroke-width="1" stroke-dasharray="2 2" opacity="0.6"/>` +
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${c}" stroke="var(--bg, #0b0c0e)" stroke-width="1.4"/>` +
        `<text x="${lx.toFixed(1)}" y="${h - 1}" fill="${c}" font-size="9" font-weight="700" text-anchor="middle">${buy ? "B" : "S"}</text>`;
    };
    const svg = `<svg class="spark tchart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">` +
      `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>` +
      mark(j.w.e, true) + mark(j.w.x, false) + `</svg>`;
    const parts = [`<span class="xspark ${pctCls(j.ret || 0)}">${svg}</span><span class="mini">${mdDate(j.w.d0)}~${mdDate(j.w.d1)} · ${v.length}${T("봉", " bars")}</span>`];
    parts.push(`<span class="mini">${T("진입", "Buy")} <b>${fmtPx(mkt, j.ep)}</b> → ${T("청산", "Sell")} <b>${fmtPx(mkt, j.xp)}</b></span>`);
    if (j.hi52 != null) parts.push(`<span>52W H <b>${fmtPx(mkt, j.hi52)}</b></span><span>52W L <b>${fmtPx(mkt, j.lo52)}</b></span>`);
    const f = j.fin || {};
    if (f.cap) parts.push(`<span>시총 <b>${esc(f.cap)}</b></span>`);
    return `<div class="xd">${parts.join("")}</div>`;
  }

  function maxDD(vals) {
    let peak = -Infinity, dd = 0;
    for (const v of vals) { peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); }
    return dd;
  }

  function renderLegend() {
    /* 리더보드: 누적 수익률 내림차순, 1위 골드 강조 (클릭 = 트랙 상세 토글, 기존 동작 유지) */
    const rk = P.slice().sort((a, b) => (b.cum == null ? -Infinity : b.cum) - (a.cum == null ? -Infinity : a.cum));
    $("eqleg").innerHTML = `<div class="eqlh"><span>${T("트랙 순위", "Track ranking")}</span><span class="mini">${T("누적 수익률", "Cum. return")}</span></div>` +
      rk.map((t, i) => `<button type="button" class="eqlg${i === 0 ? " top" : ""}${t.id === selTrack ? " on" : ""}" data-t="${t.id}" style="--pc:${pcol(t.id)}" aria-expanded="${t.id === selTrack}">
      <span class="rk mono">${i + 1}</span><i></i><span class="chip ${t.mkt}">${t.mkt.toUpperCase()}</span><b>${esc(t.label)}</b><span class="mono ${pctCls(t.cum)}">${pct(t.cum)}</span></button>`).join("");
  }

  function renderPaper() {
    renderLegend();
    drawAll();
    const t = P.find((x) => x.id === selTrack);
    const box = $("pdet");
    if (!t) { box.hidden = true; return; }
    box.hidden = false;
    box.style.setProperty("--pc", pcol(t.id));
    box.classList.remove("pdin"); void box.offsetWidth; box.classList.add("pdin");
    $("pd-name").innerHTML = `<span class="chip ${t.mkt}">${t.mkt.toUpperCase()}</span> <b>${esc(t.label)}</b>`;
    const vals = t.series.map((r) => r[1]);
    const [stTxt, stCls] = STATUS[t.status];
    const psub = $("paper-sub");
    if (psub) psub.textContent = TRACK_TAG[t.id] || "";
    const tde = $("tdesc");
    if (tde) tde.textContent = TRACK_DESC[t.id] || "";
    $("tstats").innerHTML = [
      [fmtEq(t.mkt, t.equity), "Equity"],
      [`<span class="${pctCls(t.cum)}">${pct(t.cum)}</span>`, "Cum Return"],
      [`<span class="${pctCls(t.roll)}">${pct(t.roll)}</span> <span class="chip ${stCls}">${stTxt}</span>`, "Roll 21D"],
      [`<span class="neg">${pct(maxDD(vals))}</span>`, "Max DD"],
      [`${t.n_pos} · ${Math.round(t.cash / t.equity * 100)}%`, "Pos · Cash"],
    ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("");
    const pos = t.pos.slice().sort((a, b) => (b.ret || 0) - (a.ret || 0));
    $("positions").innerHTML = pos.length ? `<table class="g">
      <tr><th>${T("종목", "Stock")}</th><th>${T("진입일", "Entry")}</th><th>${T("보유일", "Days")}</th><th>${T("진입가", "Entry px")}</th><th>${T("현재가", "Price")}</th><th>${T("수익률", "Return")}</th></tr>` +
      pos.map((p) => {
        const det = stockDetail(p, t.mkt);
        const tv = t.mkt === "kr" ? "https://kr.tradingview.com/chart/?symbol=KRX%3A" + p.t
                                  : "https://www.tradingview.com/chart/?symbol=" + p.t.replace(/-/g, ".");
        const ext = t.mkt === "kr"
          ? `<a href="https://m.stock.naver.com/domestic/stock/${p.t}/total" target="_blank" rel="noopener">네이버 증권 ↗</a>`
          : `<a href="https://finance.yahoo.com/quote/${p.t}" target="_blank" rel="noopener">Yahoo Finance ↗</a>`;
        return `<tr class="xrow"><td class="nm">${logoImg(t.mkt, p.t)}${esc(p.n)} <span class="mini mono">${esc(p.t)}</span><span class="rcaret">▾</span></td>
        <td>${mdDate(p.ed)}</td><td>${p.bars}</td>
        <td>${fmtPx(t.mkt, p.ep)}</td><td>${fmtPx(t.mkt, p.px)}</td>
        <td class="${pctCls(p.ret || 0)}" style="font-weight:600">${p.ret == null ? "—" : pct(p.ret)}</td></tr>
        <tr class="xdet"><td colspan="6">${det}
          <div class="sklink">${ext} <a href="${tv}" target="_blank" rel="noopener">TradingView ↗</a></div>
          <div class="pchart" data-m="${t.mkt}" data-tk="${esc(p.t)}"></div></td></tr>`;
      }).join("") + "</table>"
      : `<span class='mini'>${T("보유 종목 없음 (현금 100%)", "No positions (100% cash)")}</span>`;

    /* 매수 후보 + 예약 주문 */
    const pend = t.pend || [];
    const pendRow = (o) =>
      `<div class="jrow"><span class="chip ${o.type === "buy" ? "ok" : "halt"}">${esc(String(o.type).toUpperCase())}</span>
        <span class="nm">${logoImg(t.mkt, o.t)}${esc(o.n)} <span class="mini mono">${esc(o.t)}</span></span>
        <span class="mini">${T("다음 시가 체결 예약", "Queued for next open")}</span>
        <span class="why ${esc(o.why)}">${esc(o.why || "signal")}</span>
        <span class="mini mono">${mdDate(o.d)}</span></div>`;
    const pendBuy = pend.filter((o) => o.type === "buy"), pendSell = pend.filter((o) => o.type !== "buy");
    $("pendbox").innerHTML =
      (pendBuy.length ? `<div class="panel">` + pendBuy.map(pendRow).join("") + `</div>` : "") +
      (pendSell.length ? `<div class="pend-cap mini">${T("청산 예정 · 보유 종목에 청산 규칙이 발동해 다음 시가 매도 예약", "Exits queued · exit rule fired on a holding, sell at next open")}</div><div class="panel">` + pendSell.map(pendRow).join("") + `</div>` : "");
    const ctype = t.ctype || "screen";
    const rgT = RG[t.mkt];
    if (ctype === "watch") {
      /* us2 전환 트랙: 시장 공통 스크린 대신 전용 감시 리스트 */
      const wl = t.watch || [];
      $("cand-sub").textContent = wl.length
        ? T(`전환 감시 ${wl.length}종목 · 약세장 매집 신호로 등재(마지막 신호 후 120거래일 유효) · MA150 괴리 순`, `${wl.length} on turn watch · listed by bear-market accumulation signals (valid 120 sessions after last signal) · sorted by MA150 gap`)
        : T("감시 종목 없음 (약세장 매집 신호 대기)", "Watchlist empty (waiting for accumulation signals)");
      $("cands").innerHTML = wl.length ? `<table class="g">
        <tr><th>${T("종목", "Stock")}</th><th>${T("등재일", "Listed")}</th><th>${T("현재가", "Price")}</th><th>${T("MA150 괴리", "MA150 gap")}</th><th>${T("주간거래량", "Wkly vol")}</th></tr>` +
        wl.map((r) => `<tr><td class="nm mono">${logoImg("us", r.t)}${esc(r.t)}</td><td>${mdDate(r.listed)}</td>
          <td class="mono">${fmtPx("us", r.px)}</td>
          <td class="${pctCls(r.gap || 0)}" style="font-weight:600">${r.gap == null ? "—" : pct(r.gap)}</td>
          <td class="mono">${r.vr == null ? "—" : r.vr.toFixed(1) + T("배", "×")}</td></tr>`).join("") + "</table>"
        : "<span class='mini'>—</span>";
    } else if (ctype === "own") {
      /* 플로우 트랙(krc·krd·krp·krh·usp·ush·krL·kq1~3): 자체 신호라 공통 스크린 미표시 */
      const OWN_SUB = {
        krL: T("이 트랙은 자체 신호(자금쏠림 테마의 대장주 신고가)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (flow-theme leaders near highs). New signals appear as queued orders above"),
        kq1: T("이 트랙은 자체 신호(실적 우량 초대형주의 신고가 후 첫 복귀)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (mega-cap quality names resuming after a fresh high). New signals appear as queued orders above"),
        kq2: T("이 트랙은 자체 신호(실적 우량주의 추세 돌파)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (quality-name trend breakouts). New signals appear as queued orders above"),
        kq3: T("이 트랙은 자체 신호(실적 우량주의 추세 돌파, 강세장에서만 신규 진입)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (quality-name trend breakouts, new entries in bull markets only). New signals appear as queued orders above"),
        kq4: T("이 트랙은 자체 신호(실적 우량주의 조용한 추세 돌파)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (quiet trend breakouts in quality names). New signals appear as queued orders above"),
        kq5: T("이 트랙은 자체 신호(신흥 소형 우량주의 조용한 추세 돌파)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (quiet breakouts in smaller rising quality names). New signals appear as queued orders above"),
      };
      $("cand-sub").textContent = OWN_SUB[t.id]
        || T("이 트랙은 자체 신호(약세장 한정 스캔)로 진입합니다. 신호가 뜨면 위 예약 주문에 표시", "This track enters on its own signals (bear-market-only scan). New signals appear as queued orders above");
      $("cands").innerHTML = "<span class='mini'>—</span>";
    } else {
    const cand = t.mkt === "kr" ? (D.kr && D.kr.today || []) : (D.today || []);
    const cdate = t.mkt === "kr" ? (D.kr && D.kr.updated) : D.updated;
    const bearNote = rgT && rgT.bull === false
      ? T(` · 약세장 현금 모드(${rgT.idx} < 200일선), 모의투자 신규 후보 스캔 중단`, ` · bear-market cash mode (${rgT.idx} < 200DMA); new-candidate scans paused`) : "";
    $("cand-sub").textContent = cand.length
      ? T(`전략 통과 종목 ${cand.length}개 (${cdate} 기준)${bearNote} · ★ = 매수 예약`, `${cand.length} strategy passes (as of ${cdate})${bearNote} · ★ = queued buy`)
      : T(`전략 통과 종목 없음${bearNote} (마지막 ${cdate || "—"})`, `No strategy passes${bearNote} (last: ${cdate || "—"})`);
    const pendSet = new Set(pend.filter((o) => o.type === "buy").map((o) => o.t));
    $("cands").innerHTML = cand.length ? cand.slice(0, 15).map((r) => {
      const chg = r.chg == null ? "" : `<span class="mono ${pctCls(r.chg / 100)}">${pct(r.chg / 100)}</span>`;
      const det = (r.fin || r.spk)
        ? stockDetail({ spark: r.spk, hi52: r.hi52, lo52: r.lo52, fin: r.fin, chg: r.chg }, t.mkt)
        : "";
      return `<div class="crow${det ? "" : " nodet"}"><div class="prow">${(r.star || pendSet.has(r.t)) ? '<span class="star">★</span>' : ""}
        <span class="nm">${logoImg(t.mkt, r.t)}${esc(r.n)} <span class="tk">${esc(r.t)}</span>${det ? '<span class="rcaret">▾</span>' : ""}</span>
        <span class="mono mini">${fmtPx(t.mkt, r.close)}</span>${chg}
        <span class="score">${r.s}</span>
        <span class="mini mono" style="width:38px;text-align:right">${r.streak}${T("일째", "d")}</span></div>
        ${det ? `<div class="cdet">${det}</div>` : ""}</div>`;
    }).join("") : "<span class='mini'>—</span>";
    }

    /* 보유기간 매크로(지수 레짐): 진입→청산, 중간에 바뀌었으면 화살표로 표시 */
    const rgTag = (v) => v == null ? null
      : `<span class="rg ${v ? "bull" : "bear"}">${v ? "BULL" : "BEAR"}</span>`;
    const rgCell = (j) => {
      const a = rgTag(j.rge), b = rgTag(j.rgx);
      if (!a && !b) return "<span class='mini'>—</span>";
      if (!a) return b;
      if (!b || j.rge === j.rgx) return a;
      return `${a}<span class="mini">→</span>${b}`;
    };
    const jr = t.journal.slice().reverse();
    $("journal").innerHTML = jr.length ? `<table class="g">
      <tr><th>${T("종목", "Stock")}</th><th>${T("진입", "Entry")}</th><th>${T("청산", "Exit")}</th><th>${T("수익률", "Return")}</th><th>${T("매크로", "Macro")}</th><th>${T("사유", "Reason")}</th></tr>` +
      jr.map((j) => {
        const det = (j.w && tradeChart(j, t.mkt)) ||
          (j.spk ? stockDetail({ spark: j.spk, hi52: j.hi52, lo52: j.lo52, fin: j.fin, ret: j.ret }, t.mkt) : "");
        return `<tr${det ? ' class="xrow"' : ""}><td class="nm">${logoImg(t.mkt, j.t)}${esc(j.n)} <span class="mini mono">${esc(j.t)}</span>${det ? '<span class="rcaret">▾</span>' : ""}</td>
        <td>${mdDate(j.ed)}</td><td>${mdDate(j.xd)}</td>
        <td class="${pctCls(j.ret)}" style="font-weight:600">${pct(j.ret)}</td>
        <td>${rgCell(j)}</td>
        <td><span class="why ${esc(j.why)}">${esc(j.why)}</span></td></tr>
        ${det ? `<tr class="xdet"><td colspan="6">${det}</td></tr>` : ""}`;
      }).join("") + "</table>"
      : `<span class='mini'>${T("아직 체결 없음", "No trades yet")}</span>`;
  }

  /* 통합 자본 곡선: 트랙별 누적 수익률(시작 원금 = 0%)을 날짜축에 겹쳐 그림 ── */
  function monoPath(p) {
    const n = p.length, f = (v) => v.toFixed(1);
    if (n < 2) return "";
    if (n === 2) return `M${f(p[0][0])},${f(p[0][1])}L${f(p[1][0])},${f(p[1][1])}`;
    const dx = [], m = [], tg = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    tg[0] = m[0]; tg[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++)
      tg[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    let d = `M${f(p[0][0])},${f(p[0][1])}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += `C${f(p[i][0] + h)},${f(p[i][1] + tg[i] * h)} ${f(p[i + 1][0] - h)},${f(p[i + 1][1] - tg[i + 1] * h)} ${f(p[i + 1][0])},${f(p[i + 1][1])}`;
    }
    return d;
  }
  function drawAll() {
    const svg = $("eqall"), wrap = $("eqwrap"), tip = $("eqtt");
    if (!svg) return;
    tip.style.display = "none";
    const DAY = 864e5, ts = (d) => Date.parse(d + "T00:00:00Z");
    const S = P.filter((t) => t.series && t.series.length > 1).map((t) => {
      const seen = new Set(), pts = [];
      t.series.forEach(([d, v]) => { const x = ts(d); if (!seen.has(x) && isFinite(x)) { seen.add(x); pts.push({ x, d, v, r: v / t.start - 1 }); } });
      pts.sort((a, b) => a.x - b.x);
      return { t, id: t.id, col: pcol(t.id), pts };
    }).filter((s) => s.pts.length > 1);
    if (!S.length) { svg.innerHTML = ""; return; }
    const Wd = Math.round(svg.getBoundingClientRect().width) || 680;
    const W = Math.max(280, Wd), narrow = W < 520;
    let H = narrow ? 240 : 310;
    /* 데스크톱 2열(순위 리스트 우측)일 때: 리스트 높이에 맞춰 차트를 늘려 공백 제거 */
    if (!narrow && window.matchMedia("(min-width: 1100px)").matches) {
      const leg = $("eqleg"), lh = leg ? Math.round(leg.getBoundingClientRect().height) - 16 : 0;
      if (lh > H) H = Math.min(lh, 760);
    }
    const pl = narrow ? 40 : 48, pr = narrow ? 8 : 14, pt = 14, pb = 26;
    const xMaxAll = Math.max(...S.map((s) => s.pts[s.pts.length - 1].x));
    const xMinAll = Math.min(...S.map((s) => s.pts[0].x));
    const x0 = eqRange === "1m" ? Math.max(xMinAll, xMaxAll - 30 * DAY) : xMinAll, x1 = xMaxAll;
    const vis = [];
    S.forEach((s) => s.pts.forEach((p) => { if (p.x >= x0) vis.push(p.r); }));
    let lo = Math.min(0, ...vis), hi = Math.max(0, ...vis);
    const padY = (hi - lo || 0.02) * 0.1; lo -= padY; hi += padY;
    const span = hi - lo, raw = span / (narrow ? 4 : Math.max(5, Math.round((H - pt - pb) / 60)));
    const step = [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1].find((c) => c >= raw) || 1;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const X = (x) => pl + (x - x0) / ((x1 - x0) || 1) * (W - pl - pr);
    const Y = (r) => pt + (1 - (r - lo) / (hi - lo)) * (H - pt - pb);
    const base = H - pb;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("height", H);

    let grid = "";
    for (let v = lo, k = 0; v <= hi + step / 2 && k < 30; v += step, k++) {
      const y = Y(v).toFixed(1), z = Math.abs(v) < step / 2;
      grid += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" class="${z ? "eqz" : "eqg"}"/>
        <text x="${pl - 6}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end" class="eqax${z ? " z" : ""}">${z ? "0%" : (v > 0 ? "+" : "") + (v * 100).toFixed(step < 0.01 ? 1 : 0) + "%"}</text>`;
    }
    const nT = narrow ? 3 : 5;
    for (let k = 0; k <= nT; k++) {
      const x = x0 + (x1 - x0) * k / nT, dt = new Date(x).toISOString().slice(5, 10).replace("-", "/");
      grid += `<text x="${X(x).toFixed(1)}" y="${H - 8}" text-anchor="${k === 0 ? "start" : k === nT ? "end" : "middle"}" class="eqax">${dt}</text>`;
    }

    let defs = `<filter id="eqglow" x="-10%" y="-30%" width="120%" height="160%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="2.6" result="g"/>
        <feOffset in="SourceAlpha" dy="3" result="o"/><feGaussianBlur in="o" stdDeviation="2.2" result="s"/>
        <feComponentTransfer in="s" result="sh"><feFuncA type="linear" slope="0.6"/></feComponentTransfer>
        <feMerge><feMergeNode in="sh"/><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="eqbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".035"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="eqclip"><rect x="${pl}" y="0" width="${W - pl - pr + 6}" height="${H - pb + 1}"/></clipPath>`;
    let lines = "";
    S.forEach((s) => {
      const k = s.pts.findIndex((p) => p.x >= x0);
      const use = s.pts.slice(Math.max(0, k - 1));
      s.xy = use.map((p) => [X(p.x), Y(p.r)]);
      s.use = use;
      if (k < 0 || s.xy.length < 2) { s.xy = null; return; }
      const d = monoPath(s.xy), lx = s.xy[s.xy.length - 1], fx = s.xy[0];
      const y0 = Y(0), ext = s.xy.reduce((a, q) => Math.abs(q[1] - y0) > Math.abs(a - y0) ? q[1] : a, y0);
      defs += `<linearGradient id="eqa-${s.id}" gradientUnits="userSpaceOnUse" x1="0" y1="${ext.toFixed(1)}" x2="0" y2="${y0.toFixed(1)}"><stop offset="0" stop-color="${s.col}" stop-opacity=".30"/><stop offset="1" stop-color="${s.col}" stop-opacity="0"/></linearGradient>`;
      lines += `<g class="eqs" data-t="${s.id}" style="--pc:${s.col}">
        <path class="ar" d="${d}L${lx[0].toFixed(1)},${y0.toFixed(1)}L${fx[0].toFixed(1)},${y0.toFixed(1)}Z" fill="url(#eqa-${s.id})"/>
        <path class="ln" d="${d}" stroke="${s.col}" filter="url(#eqglow)"/>
        <path class="hit" d="${d}"/>
        <circle class="end" cx="${lx[0].toFixed(1)}" cy="${lx[1].toFixed(1)}" r="2.6" fill="${s.col}"/></g>`;
    });
    svg.innerHTML = `<defs>${defs}</defs>
      <rect x="${pl}" y="${pt}" width="${W - pl - pr}" height="${H - pt - pb}" fill="url(#eqbg)" rx="4"/>
      ${grid}<g class="eqlines" clip-path="url(#eqclip)">${lines}</g>
      <line class="eqx" x1="0" x2="0" y1="${pt}" y2="${base}" opacity="0"/>
      <circle class="eqhalo" r="9" opacity="0"/><circle class="eqdot" r="4.2" opacity="0"/>`;

    const LS = S.filter((s) => s.xy);
    const gOf = (id) => svg.querySelector(`.eqs[data-t="${id}"]`);
    const xl = svg.querySelector(".eqx"), halo = svg.querySelector(".eqhalo"), dot = svg.querySelector(".eqdot");
    let hov = null, ptype = "mouse", pre = null;
    const focus = (id) => {
      svg.classList.toggle("hasfocus", !!id);
      svg.querySelectorAll(".eqs").forEach((g) => g.classList.toggle("focus", g.dataset.t === id));
      const g = id && gOf(id);
      if (g) g.parentNode.appendChild(g);
      document.querySelectorAll("#eqleg .eqlg").forEach((b) => b.classList.toggle("hi", b.dataset.t === id));
    };
    eqFocus = focus;
    const hide = () => {
      hov = null; tip.style.display = "none";
      [xl, halo, dot].forEach((n) => n.setAttribute("opacity", "0"));
      focus(selTrack);
    };
    const nearest = (mx, my) => {
      let best = null;
      LS.forEach((s) => {
        const a = s.xy[0][0], b = s.xy[s.xy.length - 1][0];
        if (mx < a - 14 || mx > b + 14) return;
        let bi = 0, bd = Infinity;
        s.xy.forEach((q, i) => { const dd = Math.abs(q[0] - mx); if (dd < bd) { bd = dd; bi = i; } });
        const q = s.xy[bi], dist = Math.abs(q[1] - my) + bd * 0.25;
        if (!best || dist < best.dist) best = { s, i: bi, dist };
      });
      return best;
    };
    const show = (e) => {
      const r = svg.getBoundingClientRect(), sc = W / r.width;
      const mx = (e.clientX - r.left) * sc, my = (e.clientY - r.top) * sc;
      const nb = nearest(mx, my);
      if (!nb) { hide(); return; }
      const { s, i } = nb, q = s.xy[i], p = s.use[i], t = s.t;
      hov = s.id;
      focus(s.id);
      xl.setAttribute("x1", q[0]); xl.setAttribute("x2", q[0]); xl.setAttribute("opacity", ".55");
      [halo, dot].forEach((n) => { n.setAttribute("cx", q[0]); n.setAttribute("cy", q[1]); n.setAttribute("opacity", "1"); n.style.setProperty("--pc", s.col); });
      const [stTxt, stCls] = STATUS[t.status] || ["", "flat"];
      const prev = i > 0 ? s.use[i - 1] : null;
      const dchg = prev ? p.v / prev.v - 1 : null;
      tip.style.setProperty("--pc", s.col);
      tip.innerHTML = `<div class="h"><i></i><span class="chip ${t.mkt}">${t.mkt.toUpperCase()}</span><b>${esc(t.label)}</b><span class="chip ${stCls}">${stTxt}</span></div>
        ${TRACK_TAG[t.id] ? `<div class="tg">${esc(TRACK_TAG[t.id])}</div>` : ""}
        <div class="r"><span>${p.d}</span><b class="${pctCls(p.r)}">${pct(p.r, 2)}</b>${dchg == null ? "" : `<span class="${pctCls(dchg)}">${T("일간", "day")} ${pct(dchg, 2)}</span>`}</div>
        <div class="k">${T("현재 누적", "Cum. now")} <b class="${pctCls(t.cum)}">${pct(t.cum, 2)}</b> · 1D <b class="${pctCls(t.day)}">${pct(t.day, 2)}</b> · ${T("평가액", "Equity")} <b>${fmtEq(t.mkt, t.equity)}</b></div>
        <div class="k">${T("추적 시작", "Tracking since")} ${s.pts[0].d} · ${T("보유", "Pos")} ${t.n_pos}</div>
        <div class="f">${selTrack === t.id ? (ptype === "mouse" ? T("누르면 상세 접기", "Click to collapse details") : T("한 번 더 탭하면 상세 접기", "Tap again to collapse")) : (ptype === "mouse" ? T("누르면 아래에 상세 펼침", "Click to expand details below") : T("한 번 더 탭하면 아래에 상세 펼침", "Tap again to expand details below"))}</div>`;
      tip.style.display = "block";
      const ww = wrap.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
      const wr = wrap.getBoundingClientRect(), ox = r.left - wr.left - wrap.clientLeft, oy = r.top - wr.top - wrap.clientTop;
      const cx = ox + q[0] / sc, cy = oy + q[1] / sc;
      let lx = cx + 14; if (lx + tw > ww - 4) lx = cx - tw - 14; if (lx < 4) lx = Math.max(4, Math.min(ww - tw - 4, cx - tw / 2));
      let ly = cy - th - 12; if (ly < 4) ly = cy + 14;
      tip.style.left = lx + "px"; tip.style.top = ly + "px";
    };
    eqHide = hide;
    svg.onpointerdown = (e) => { ptype = e.pointerType; pre = hov; if (ptype !== "mouse") show(e); };
    svg.onpointermove = (e) => { if (e.pointerType === "mouse" || e.buttons) show(e); };
    svg.onpointerleave = (e) => { if (e.pointerType === "mouse") hide(); };
    svg.onclick = (e) => {
      if (ptype !== "mouse") { if (!hov || pre !== hov) return; }
      else show(e);
      if (hov) togglePort(hov, true);
    };
    focus(selTrack);
  }

  /* ── SIGNALS ── */
  function extLinks(mkt, tk) {
    const tv = mkt === "kr" ? "https://kr.tradingview.com/chart/?symbol=KRX%3A" + tk
                            : "https://www.tradingview.com/chart/?symbol=" + tk.replace(/-/g, ".");
    const ext = mkt === "kr"
      ? `<a href="https://m.stock.naver.com/domestic/stock/${tk}/total" target="_blank" rel="noopener">네이버 증권 ↗</a>`
      : `<a href="https://finance.yahoo.com/quote/${tk}" target="_blank" rel="noopener">Yahoo Finance ↗</a>`;
    return `<div class="sklink">${ext} <a href="${tv}" target="_blank" rel="noopener">TradingView ↗</a></div>`;
  }
  function pulseDet(r, mkt) {
    const sd = (r.spk || r.fin)
      ? stockDetail({ spark: r.spk, hi52: r.hi52, lo52: r.lo52, fin: r.fin, chg: r.chg }, mkt)
      : "";
    const crowdSrc = mkt === "kr" ? T("네이버 종목토론실", "Naver stock forum") : T("StockTwits·레딧 집계", "StockTwits·Reddit aggregates");
    const split = r.c != null
      ? `<div class="mini" style="margin:4px 0 6px">${T("언급 분해: 개미", "Breakdown: crowd")} <b>${r.c}</b> (${crowdSrc}) · ${T("미디어", "media")} <b>${r.m || 0}</b> (${T("헤드라인", "headlines")})${r.cm ? ` · <b style="color:var(--acc)">${T("개미×미디어 공통", "crowd×media overlap")}</b>` : ""}</div>`
      : `<div class="mini" style="margin:4px 0 6px">${T("언급 분해(개미/미디어)는 2026-12-11 집계분부터 제공", "Crowd/media breakdown available from the 2026-12-11 run")}</div>`;
    return split + sd + extLinks(mkt, r.t) + `<div class="pchart" data-m="${mkt}" data-tk="${esc(r.t)}"></div>`;
  }
  function pulseRows(rows, mkt) {
    return rows.slice(0, 25).map((r) => {
      const chg = r.chg == null ? "" : `<span class="mono ${pctCls(r.chg / 100)}">${pct(r.chg / 100)}</span>`;
      const det = pulseDet(r, mkt);
      const cmChip = r.cm ? `<span class="chip ok" style="font-size:9px;padding:1px 6px">${T("개미×미디어", "crowd×media")}</span>` : "";
      return `<div class="crow${det ? "" : " nodet"}"><div class="prow">${r.star ? '<span class="star">★</span>' : ""}
        <span class="nm">${stkSpan(mkt, r.t, r.n, T(`소셜 언급 ${r.s}점 · ${r.streak}일째 등재`, `social mentions ${r.s} · listed ${r.streak}d running`), r.chg)} <span class="tk">${esc(r.t)}</span>${cmChip}${det ? '<span class="rcaret">▾</span>' : ""}</span>
        <span class="flat" style="width:52px">${spark(r.hist, 52, 20, { fill: false })}</span>
        ${r.c != null ? `<span class="mini mono" style="white-space:nowrap">${T("개미", "crowd")} ${r.c} · ${T("미디어", "media")} ${r.m || 0}</span>` : ""}
        ${chg}<span class="score" title="${r.c != null ? `${T("개미", "crowd")} ${r.c} · ${T("미디어", "media")} ${r.m}` : T("언급 점수", "mention score")}">${r.s}</span>
        <span class="mini mono" style="width:38px;text-align:right">${r.streak}${T("일째", "d")}</span></div>
        ${det ? `<div class="cdet">${det}</div>` : ""}</div>`;
    }).join("");
  }
  function pulseLead(lead, mkt) {
    if (!lead || !lead.rows.length) return `<div class="mini" style="padding:8px 0">${T("누적 데이터 적립 대기 중", "Accumulating data")}</div>`;
    const note = lead.avg_talk != null
      ? `<div class="mini" style="margin:2px 0 6px">${T("첫 등재 후 평균 수익률: 언급 종목", "Avg return since first listing: talked")} <b>${lead.avg_talk > 0 ? "+" : ""}${lead.avg_talk}%</b> (${lead.n_talk})` +
        (lead.avg_zero != null ? ` ${T("vs 무언급", "vs untalked")} ${lead.avg_zero > 0 ? "+" : ""}${lead.avg_zero}% (${lead.n_zero})` : "") + `</div>` : "";
    return note + lead.rows.slice(0, 15).map((r) => {
        const det = pulseDet(r, mkt);
        const fd = r.first ? String(r.first).slice(5) : null;   // MM-DD
        const cC = r.c != null ? r.c : (r.m != null ? r.cum - (r.m || 0) : null);
        const split = cC != null ? `<span class="mini mono" style="white-space:nowrap">${T("개미", "crowd")} ${cC} · ${T("미디어", "media")} ${r.m || 0}</span>` : "";
        return `<div class="crow${det ? "" : " nodet"}"><div class="prow">
          <span class="nm">${stkSpan(mkt, r.t, r.n, T(`누적 언급 ${r.cum}점 · ${r.days}일 등재 · 첫 등재 ${r.first || "—"}`, `cumulative mentions ${r.cum} · ${r.days}d listed · first ${r.first || "—"}`))} <span class="tk">${esc(r.t)}</span>${det ? '<span class="rcaret">▾</span>' : ""}</span>
          ${fd ? `<span class="mini mono" style="white-space:nowrap" title="${T("첫 등재일", "first listed")} ${r.first}">${fd}~</span>` : ""}
          ${split}<span class="score" title="${T("누적 언급 점수", "cumulative mentions")}">${r.cum}</span>
          <span class="mono ${r.ret == null ? "flat" : pctCls(r.ret)}" style="width:62px;text-align:right" title="${T("첫 등재일", "vs first-listing close")}(${r.first || "—"})${T(" 종가 대비", "")}">${r.ret == null ? "—" : (r.ret > 0 ? "+" : "") + r.ret + "%"}</span></div>
          ${det ? `<div class="cdet">${det}</div>` : ""}</div>`;
      }).join("");
  }
  function pulseGrid(todayHtml, cumHtml, asof) {
    return `<div class="grid2 pulsegrid">
      <div class="panel"><div class="note"><b>${T("오늘 · 언급량", "Today · Mentions")}</b> · ${T("전략 통과 종목", "strategy-passed stocks")} (${asof || "—"})</div>${todayHtml || `<div class="mini" style="padding:8px 0">${T("통과 종목 없음", "No passes today")}</div>`}</div>
      <div class="panel"><div class="note"><b>${T("누적 TOP", "Cumulative TOP")}</b> · ${T("전 기간 합산 · 수익률은 첫 등재일 종가 기준", "all-time totals · returns vs first-listing close")}</div>${cumHtml}</div>
    </div>`;
  }
  function renderPulse(mkt) {
    const body = $("pulsebody");
    const bear = (m) => RG[m] && RG[m].bull === false;
    const tit = (t) => `<h2 style="margin-top:4px">${t}</h2>`;
    if (mkt === "us") {
      $("pulse-sub").textContent = T(`미국 · 전략 조건(52주 신고가 근접 + 정배열 눌림 + 거래대금 + 실적) 통과 종목을 대상으로, 개미 언급(StockTwits·레딧 집계)과 미디어 헤드라인 언급을 나눠 셉니다. 둘 다 잡히면 개미×미디어 표시. 지수 레짐과 무관하게 매일 집계합니다`, `US · Strategy-passed stocks (near 52-week high + aligned-MA pullback + liquidity + earnings), with crowd mentions (StockTwits·Reddit aggregates) and media headline mentions counted separately. Both = crowd×media badge. Collected daily regardless of index regime`) + (bear("us")
        ? T(` · 지금은 약세장 현금 모드(S&P500 < 200일선)라 모의투자 신규 진입만 멈춘 상태`, ` · currently bear-market cash mode (S&P500 < 200DMA), so only new paper entries are paused`) : ``) + ` (${T("마지막 수집", "last collected")} ${D.updated})`;
      body.innerHTML = pulseGrid(pulseRows(D.today || [], "us"), pulseLead(D.lead, "us"), D.updated);
    } else {
      const K = D.kr || {};
      $("pulse-sub").textContent = T(`한국 · 모의투자 전략 조건을 통과한 후보 종목만 대상으로, 네이버 종목토론실(개미)과 글로벌 미디어 헤드라인 언급을 나눠 셉니다. 둘 다 잡히면 개미×미디어 표시 (${K.updated || "—"})`, `Korea · Paper-strategy candidates only, with Naver stock-forum (crowd) and global media headline mentions counted separately. Both = crowd×media badge (${K.updated || "—"})`) + (bear("kr")
        ? T(` · 지금은 약세장 현금 모드(KOSPI < 200일선)라 모의투자 신규 진입은 멈추고 언급 집계만 계속합니다`, ` · bear-market cash mode (KOSPI < 200DMA): new entries paused, mention tracking continues`) : "");
      body.innerHTML = pulseGrid(pulseRows(K.today || [], "kr"), pulseLead(K.lead, "kr"), K.updated);
    }
  }
  function renderBuzz() {
    const el = $("buzzgrid");
    if (!el) return;
    const B = D.buzz;
    if (!B || !B.d1 || !B.d1.length) {
      el.innerHTML = `<div class="panel"><div class="note">${T("레딧 언급 랭킹은 다음 집계부터 표시됩니다.", "Reddit mention rankings appear from the next run.")}</div></div>`;
      return;
    }
    const tbs = (B.d1 || []).map((r) => r.tb).filter((v) => v != null).sort((a, b) => a - b);
    const med = tbs.length ? tbs[Math.floor(tbs.length / 2)] : null;
    const tone = (r) => {
      if (r.tb != null) {
        const diff = med == null ? 0 : r.tb - med;
        const cls = med == null ? "flat" : diff >= 10 ? "pos" : diff <= -10 ? "neg" : "flat";
        const strong = Math.abs(diff) >= 25 ? " strong" : "";
        const rel = med == null ? "" : T(` · 오늘 중앙값 ${med}% 대비 ${diff >= 0 ? "+" : ""}${diff}%p`, ` · vs today median ${med}%: ${diff >= 0 ? "+" : ""}${diff}%p`);
        const word = cls === "pos" ? T("강세", "Bullish") : cls === "neg" ? T("약세", "Bearish") : T("중립", "Neutral");
        return `<span class="mini mono tone ${cls}${strong}" style="min-width:64px;text-align:right" title="${T(`StockTwits 유저 긍부정 태그 ${r.tbn}건 중 강세 비율 ${r.tb}%`, `${r.tb}% bullish of ${r.tbn} StockTwits sentiment tags`)}${rel}${T(" · 판정은 중앙값 대비 상대 기준", " · label is relative to the median")}">${word} ${r.tb}%</span>`;
      }
      const v = r.tst;
      if (v == null) return `<span class="mini mono tone flat" style="min-width:64px;text-align:right" title="${T("긍부정 태그 표본 부족(5건 미만)", "Too few sentiment tags (<5)")}">${T("톤", "tone")} —</span>`;
      const c = v >= 0.05 ? "pos" : v <= -0.05 ? "neg" : "flat";
      return `<span class="mini mono tone ${c}" style="min-width:64px;text-align:right" title="${T("레딧 WSB 댓글 톤(Tradestie VADER)", "Reddit WSB comment tone (Tradestie VADER)")}">${c === "pos" ? T("강세톤", "Bullish") : c === "neg" ? T("약세톤", "Bearish") : T("중립", "Neutral")}</span>`;
    };
    const both = new Set((B.md1 || []).map((r) => r.t).filter((t) => (B.d1 || []).some((x) => x.t === t)));
    const bChip = (t) => both.has(t) ? ` <span class="chip ok" style="font-size:9px;padding:1px 6px">${T("개미×미디어", "crowd×media")}</span>` : "";
    const row = (r, i, kind) => `<div class="crow nodet"><div class="prow bzrow">
      <span class="mini mono bz-rk">${i + 1}</span>
      <span class="nm">${stkSpan("us", r.t, r.n,
        kind === "d1" ? T(`레딧 24시간 언급 ${r.m.toLocaleString()}건 · 시장 전체 ${i + 1}위`, `Reddit 24h mentions ${r.m.toLocaleString()} · market-wide #${i + 1}`)
        : kind === "cum" ? T(`레딧 누적 언급 ${r.m.toLocaleString()}건 · ${r.days}일 집계`, `Reddit cumulative mentions ${r.m.toLocaleString()} · ${r.days}d tracked`)
        : kind === "md1" ? T(`오늘 미디어 헤드라인 언급 ${r.m}건`, `Media headline mentions today: ${r.m}`)
        : T(`미디어 누적 언급 ${r.m}건 · ${r.days}일 집계`, `Media cumulative mentions ${r.m} · ${r.days}d tracked`), null, r.t)} <span class="tk">${esc(r.n)}</span>${(kind === "d1" || kind === "md1") ? bChip(r.t) : ""}</span>
      ${kind === "d1"
        ? `${tone(r)}<span class="mini mono ${r.d > 0 ? "pos" : r.d < 0 ? "neg" : "flat"}" style="width:52px;text-align:right" title="${T("전일 대비 증감", "change vs prior day")}">${r.d > 0 ? "▲" : r.d < 0 ? "▼" : ""}${Math.abs(r.d)}</span><span class="score" title="${T("24시간 언급", "24h mentions")}">${r.m.toLocaleString()}</span>`
        : kind === "md1"
        ? `<span class="bz-e"></span><span class="bz-e"></span><span class="score" title="${T("오늘 헤드라인 언급", "headline mentions today")}">${r.m}</span>`
        : `<span class="bz-e"></span><span class="mini mono bz-n" title="${T("집계 일수", "days tracked")}">${r.days}${T("일", "d")}</span><span class="score" title="${T("누적 언급", "cumulative mentions")}">${r.m.toLocaleString()}</span>`}
      </div></div>`;
    const panel = (title, list, kind, empty) =>
      `<div class="panel"><div class="note">${title}</div>` +
      ((list && list.length) ? list.map((r, i) => row(r, i, kind)).join("")
        : `<div class="mini" style="padding:8px 0">${empty}</div>`) + `</div>`;
    const toneNote = med == null ? "" :
      `<div class="mini" style="margin-top:4px;font-weight:400">${T(`톤 = StockTwits 유저가 태그한 긍부정 중 강세 비율(%). 태그는 보유자 위주라 수치가 강세 쪽으로 치우치므로, 강세·중립·약세 판정은 오늘 20종목 중앙값 <b>${med}%</b> 대비 ±10%p 상대 기준입니다. 숫자가 50%를 넘어도 중앙값보다 크게 낮으면 약세로 표시됩니다.`, `Tone = % bullish among StockTwits user sentiment tags. Tags skew bullish (holders tag most), so Bullish/Neutral/Bearish labels are relative: ±10%p vs today\u2019s 20-stock median of <b>${med}%</b>. A number above 50% can still read Bearish if it sits far below the median.`)}</div>`;
    el.innerHTML =
      panel(`<b>${T("개미 · 오늘 TOP 20", "Crowd · Today TOP 20")}</b> ${provLogo("reddit.com", "Reddit")}${provLogo("apewisdom.io", "ApeWisdom")}${provLogo("tradestie.com", "Tradestie")} · ${T("레딧 24시간 언급", "Reddit 24h mentions")} (${B.updated})${toneNote}`, B.d1, "d1", "") +
      panel(`<b>${T("개미 · 누적 TOP 20", "Crowd · Cumulative TOP 20")}</b> ${provLogo("reddit.com", "Reddit")}${provLogo("apewisdom.io", "ApeWisdom")} · ${T(`일별 합산 (${B.since}부터)`, `daily totals (since ${B.since})`)}`, B.cum, "cum", "") +
      panel(`<b>${T("미디어 · 오늘 TOP 20", "Media · Today TOP 20")}</b> ${provLogo("wsj.com", "WSJ")}${provLogo("marketwatch.com", "MarketWatch")} · ${T("WSJ·MarketWatch 헤드라인", "WSJ·MarketWatch headlines")} (${B.updated})`, B.md1, "md1", T("오늘 헤드라인에서 매칭된 종목이 없습니다.", "No stocks matched in today\u2019s headlines.")) +
      panel(`<b>${T("미디어 · 누적 TOP 20", "Media · Cumulative TOP 20")}</b> ${provLogo("wsj.com", "WSJ")}${provLogo("marketwatch.com", "MarketWatch")} · ${T(`일별 합산 (${B.msince || B.updated}부터)`, `daily totals (since ${B.msince || B.updated})`)}`, B.mcum, "mcum", T("다음 집계부터 적립됩니다.", "Accumulates from the next run."));
  }
  document.querySelectorAll("#pulseseg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#pulseseg button").forEach((x) => x.classList.toggle("on", x === b));
    renderPulse(b.dataset.m);
  }));

  /* ── NEWS (큐레이션) ── */
  function newsRow(it) {
    const img = it.img
      ? `<img class="nimg" loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(it.img)}" onerror="this.remove()">`
      : "";
    return `<a class="nrow${img ? " withimg" : ""}" href="${esc(it.u)}" target="_blank" rel="noopener">
      <div class="nbody">
      <div class="nmeta">${it.mkt ? `<span class="chip ${esc(it.mkt)}">${esc(it.mkt.toUpperCase())}</span> ` : ""}${esc(it.ts)} · <b>${esc(it.src)}</b></div>
      <div class="nt">${esc(it.t)}</div>
      ${it.d ? `<div class="nd">${esc(it.d)}</div>` : ""}</div>${img}</a>`;
  }
  let newsMkt = "all";
  function renderMovers() {
    const N = D.news || {};
    const list = (N.movers || []).filter((it) => newsMkt === "all" || it.mkt === newsMkt);
    $("news-movers").innerHTML = list.length
      ? list.map(newsRow).join("") : `<span class='mini'>${T("선별된 뉴스 없음", "No curated news")}</span>`;
  }
  /* NEWS 우측 레일: 실데이터만 (시장 필터 건수 · 제목 속 종목명 빈도 · 출처별 건수) */
  function renderNewsRail() {
    const el = $("news-rail");
    if (!el) return;
    const N = D.news || {}, mv = N.movers || [];
    const all = mv.concat(N.tech || [], (N.theme || []).map((x) => x.news || {}).filter((x) => x.t));
    const cnt = (m) => mv.filter((x) => x.mkt === m).length;
    const segB = (k, lbl, n) => `<button type="button" data-m="${k}"${newsMkt === k ? ` class="on"` : ""}>${lbl} <span class="mono">${n}</span></button>`;
    const filt = `<div class="nwr-box"><div class="nwr-h">${T("Market Movers 시장 필터", "Market Movers filter")}</div>
      <div class="seg nwseg" id="nwseg">${segB("all", T("전체", "All"), mv.length)}${segB("kr", "KR", cnt("kr"))}${segB("us", "US", cnt("us"))}</div></div>`;
    /* 핫 티커: 뉴스 스키마에 종목 필드가 없어 제목 속 종목명 매칭으로 집계 */
    const names = new Map();
    const add = (mkt, t, n) => {
      if (!n || !t) return;
      let nm = String(n).trim();
      if (mkt === "us") nm = nm.replace(/[,.]?\s+(Inc|Corp|Corporation|Co|Ltd|plc|PLC|Holdings|Group|Company|Class [A-C]|N\.V|S\.A|AG|SE)\.?\b.*$/i, "").trim();
      if (nm.length < (mkt === "us" ? 4 : 3) || names.has(nm)) return;
      names.set(nm, { mkt, t });
    };
    const F = D.flow || {};
    (F.drivers || []).forEach((g) => (g.drivers || []).forEach((x) => add("kr", x.t, x.name)));
    ((F.cum && F.cum.kr && F.cum.kr.rows) || []).forEach((r) => (r.mem || []).forEach((x) => add("kr", x.t, x.n)));
    ((D.kr && D.kr.today) || []).forEach((x) => add("kr", x.t, x.n));
    (N.theme || []).forEach((x) => add(x.mkt || "kr", x.t, x.stock));
    (D.today || []).forEach((x) => add("us", x.t, x.n));
    ((D.buzz && D.buzz.d1) || []).forEach((x) => add("us", x.t, x.n));
    const esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hits = [];
    names.forEach((v, nm) => {
      const re = v.mkt === "us" ? new RegExp(`\\b${esc2(nm)}\\b`) : null;
      const c = all.filter((it) => re ? re.test(it.t || "") : String(it.t || "").includes(nm)).length;
      if (c >= 2) hits.push({ nm, c, ...v });
    });
    hits.sort((a, b) => b.c - a.c || a.nm.localeCompare(b.nm));
    const hot = hits.length >= 3 ? `<div class="nwr-box"><div class="nwr-h">${T("핫 티커 · 오늘 헤드라인 언급", "Hot tickers · headline mentions today")}</div>` +
      hits.slice(0, 5).map((h, i) => `<div class="nwr-row"><span class="mono nwr-rk">${i + 1}</span><span class="nwr-nm">${stkSpan(h.mkt, h.t, h.nm, T(`오늘 선별 뉴스 제목 ${h.c}건에 등장`, `Appears in ${h.c} curated headlines today`))}</span><span class="mono nwr-c">${T(`${h.c}건`, `${h.c}`)}</span></div>`).join("") +
      `<div class="mini nwr-ft">${T("선별된 뉴스 제목 속 종목명 매칭 기준", "Based on stock names matched in curated headlines")}</div></div>` : "";
    /* 출처별 건수 */
    const src = new Map();
    all.forEach((it) => { if (it.src) src.set(it.src, (src.get(it.src) || 0) + 1); });
    const srcRows = [...src.entries()].sort((a, b) => b[1] - a[1]);
    const srcBox = srcRows.length ? `<div class="nwr-box nwr-src"><div class="nwr-h">${T("오늘 선별 기사 출처", "Today's curated sources")}</div>` +
      srcRows.map(([s, c]) => `<div class="nwr-row"><span class="nwr-nm">${esc(s)}</span><span class="mono nwr-c">${c}</span></div>`).join("") + `</div>` : "";
    el.innerHTML = filt + hot + srcBox;
    el.hidden = false;
  }
  if ($("news-rail")) $("news-rail").addEventListener("click", (e) => {
    const b = e.target.closest("#nwseg button");
    if (!b) return;
    newsMkt = b.dataset.m;
    document.querySelectorAll("#nwseg button").forEach((x) => x.classList.toggle("on", x === b));
    renderMovers();
  });
  function renderNews() {
    const N = D.news || {};
    renderMovers();
    try { renderNewsRail(); } catch (e) { console.warn("newsrail", e); }
    $("news-tech").innerHTML = (N.tech || []).length
      ? N.tech.map(newsRow).join("") : `<span class='mini'>${T("선별된 뉴스 없음", "No curated news")}</span>`;
    const th = N.theme || [];
    $("news-theme").innerHTML = th.length ? th.map((x) => {
      const nw = x.news || {};
      const heat = x.heat == null ? "" : `<span class="heat" title="${T("당일 거래대금 ÷ 직전 20일 평균 거래대금", "Today's trading value ÷ 20-day average")}">${T(`거래대금 평소의 ${x.heat.toFixed(1)}배`, `value ${x.heat.toFixed(1)}× usual`)}</span>`;
      const themes = (x.themes || []).map(esc).join(" · ");
      const body = nw.t
        ? (nw.u ? `<a class="nrow" style="padding:6px 0 0" href="${esc(nw.u)}" target="_blank" rel="noopener">
             <div class="nmeta">${esc(nw.ts)} ${nw.src ? "· <b>" + esc(nw.src) + "</b>" : ""}</div>
             <div class="nt">${esc(nw.t)}</div></a>`
               : `<div class="nt" style="padding-top:6px">${esc(nw.t)}</div>`)
        : `<div class="mini" style="padding-top:6px">${T("연결된 당일 기사 없음. 수급 오귀속 또는 무재료 쏠림 가능성", "No linked same-day article. Possible flow misattribution or catalyst-free surge")}</div>`;
      return `<div class="panel">
        <div class="fname"><span class="chip ${esc(x.mkt)}">${esc(x.mkt.toUpperCase())}</span>
          ${themes} ${heat}
          <span class="mini" title="${T("테마 당일 등락률", "Theme's daily change")}">${T("등락", "chg")}</span><span class="mono ${pctCls((x.chg || 0) / 100)}" title="${T("테마 당일 등락률", "Theme's daily change")}">${pct((x.chg || 0) / 100)}</span></div>
        <div class="mini" style="margin-top:3px">${T("주도주", "Leader")} <b style="color:var(--ink)">${x.t ? stkSpan(x.mkt || "kr", x.t, x.stock, T(`${(x.themes || []).join(" · ")} 주도주${x.share ? ` · 테마 내 ${x.share}%` : ""}`, `${(x.themes || []).join(" · ")} leader${x.share ? ` · ${x.share}% of theme` : ""}`), x.schg) : esc(x.stock)}</b>
          <span class="mono ${pctCls((x.schg || 0) / 100)}">${pct((x.schg || 0) / 100)}</span>
          ${x.share ? T(`· 테마 내 ${x.share}%`, `· ${x.share}% of theme`) : ""}${(x.themes || []).length >= 3 ? ` · <span style="color:var(--warn)">${T(`⚠ 테마 ${x.themes.length}곳 자석`, `⚠ magnet in ${x.themes.length} themes`)}</span>` : ""}</div>
        ${body}</div>`;
    }).join("") : `<div class='panel mini'>${T("해설 가능한 테마 없음", "No themes to explain")}</div>`;
  }

  /* 보유·후보·저널·시그널 종목 상세 토글 */
  $("journal").addEventListener("click", (e) => {
    const r = e.target.closest("tr.xrow");
    if (r) r.classList.toggle("open");
  });
  $("positions").addEventListener("click", (e) => {
    if (e.target.closest("a") || e.target.closest(".pchart")) return;
    const r = e.target.closest("tr.xrow");
    if (!r) return;
    r.classList.toggle("open");
    if (r.classList.contains("open")) {
      const box = r.nextElementSibling ? r.nextElementSibling.querySelector(".pchart") : null;
      if (box && !box.firstChild) kcChart(box, box.dataset.m, box.dataset.tk, "D");
    }
  });
  ["cands", "pulsebody", "nz-div"].forEach((id) => $(id).addEventListener("click", (e) => {
    if (e.target.closest("a") || e.target.closest(".pchart")) return;
    const r = e.target.closest(".crow");
    if (!r || r.classList.contains("nodet")) return;
    r.classList.toggle("open");
    if (r.classList.contains("open")) {
      const box = r.querySelector(".pchart");
      if (box && !box.firstChild) kcChart(box, box.dataset.m, box.dataset.tk, "D");
    }
  }));

  /* ── SKETCH: 손그림 패턴 검색 ── */
  const SK = { pts: [], bcache: {}, loading: false };
  const N32 = 48; // 비교 해상도 (스케치·종목 동일)
  const SKK = 8;  // 거시 파동 구간 수
  const SKW = { lv: 0.35, sl: 0.20, wv: 0.25, vis: 0.20 }; // 레벨 상관 · 기울기 · 8구간 파동 · 겹침 일치
  const TF_MAX = { d: 250, w: 130, m: 72 };
  const TF_DEF = { d: 60, w: 60, m: 48 };
  const SK_MIN = 0.65; // 결합 유사도 컷 (v89 산식 기준 재보정)

  function skSel(id) {
    const b = document.querySelector("#" + id + " button.on");
    return b ? b.dataset.v : null;
  }

  function skInit() {
    const cv = $("skcv");
    if (!cv || cv._init) return;
    cv._init = true;
    const ctx = cv.getContext("2d");
    const css = getComputedStyle(document.documentElement);
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = document.documentElement.getAttribute("data-theme") === "dark"
        ? "rgba(236,238,242,.08)" : "rgba(17,19,24,.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= cv.width; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cv.height); ctx.stroke(); }
      for (let y = 0; y <= cv.height; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke(); }
      if (SK.pts.length > 1) {
        ctx.strokeStyle = css.getPropertyValue("--amb").trim() || "#E8C35A";
        ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.beginPath();
        SK.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.stroke();
      }
    };
    SK.draw = draw;
    let down = false;
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height];
    };
    cv.addEventListener("pointerdown", (e) => {
      down = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      SK.pts = [pos(e)]; draw(); e.preventDefault();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!down) return;
      const p = pos(e);
      if (!SK.pts.length || p[0] > SK.pts[SK.pts.length - 1][0]) { SK.pts.push(p); draw(); }
    });
    cv.addEventListener("pointerup", () => { down = false; });
    draw();
    $("sk-clear").onclick = () => { SK.pts = []; draw(); $("sk-res").innerHTML = ""; };
    $("sk-run").onclick = skRun;
    ["sk-tf", "sk-mkt"].forEach((id) =>
      document.querySelectorAll("#" + id + " button").forEach((b) => b.onclick = () => {
        document.querySelectorAll("#" + id + " button").forEach((x) => x.classList.toggle("on", x === b));
        if (id === "sk-tf") {
          const tf = b.dataset.v;
          $("sk-n").value = TF_DEF[tf];
          $("sk-n").max = TF_MAX[tf];
        }
        if (SK.pts.length > 4) skRun();
      }));
    $("sk-n").addEventListener("change", () => { if (SK.pts.length > 4) skRun(); });
    $("sk-res").addEventListener("click", (e) => {
      if (e.target.closest("a")) return; // 외부 링크는 통과
      if (e.target.closest(".skifr")) return; // 차트 내부 조작(탭·줌)은 통과
      const row = e.target.closest(".skrow");
      if (!row) return;
      const det = row.nextElementSibling;
      const wasOpen = det && det.classList.contains("on");
      document.querySelectorAll("#sk-res .skdet.on").forEach((d) => d.classList.remove("on"));
      document.querySelectorAll("#sk-res .skrow.open").forEach((d) => d.classList.remove("open"));
      if (!det || wasOpen) return;
      row.classList.add("open");
      det.classList.add("on");
      const box = det.querySelector(".skifr");
      if (box && !box.firstChild) {
        // KR·US 공통: 자체 OHLCV + lightweight-charts (TV 위젯은 KRX 미제공, API는 CORS 차단)
        kcChart(box, row.dataset.m, row.dataset.tk, row.dataset.iv);
      }
      det.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    sktLoad();
  }

  /* ── KR 인터랙티브 차트: 자체 OHLCV 샤드(chartdata 브랜치) + lightweight-charts ── */
  const KC = { lib: null, shards: {} };
  const KC_RAW = "https://raw.githubusercontent.com/junlightlee-gif/moneyball/chartdata/";
  function kcShard(tk) { let h = 0; for (const ch of tk) h = (h * 31 + ch.charCodeAt(0)) % 997; return h % 40; }
  function kcLib() {
    if (window.LightweightCharts) return Promise.resolve();
    if (!KC.lib) KC.lib = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/lightweight-charts@4.2.3/dist/lightweight-charts.standalone.production.js";
      s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
    return KC.lib;
  }
  function kcData(mkt, tk) {
    const key = mkt + kcShard(tk);
    if (!KC.shards[key]) KC.shards[key] = fetch(KC_RAW + mkt + "/s" + kcShard(tk) + ".json")
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch((e) => { delete KC.shards[key]; throw e; });
    return KC.shards[key];
  }
  function kcAgg(bars, unit) {  /* 일봉 → 주/월봉 합성 */
    if (unit === "D") return bars;
    const out = []; let key = "";
    for (const b of bars) {
      let k;
      if (unit === "M") k = b.time.slice(0, 7);
      else { const dt = new Date(b.time); k = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); }
      if (k !== key) { key = k; out.push({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, v: b.v }); }
      else { const o = out[out.length - 1]; o.high = Math.max(o.high, b.high); o.low = Math.min(o.low, b.low); o.close = b.close; o.v += b.v; }
    }
    return out;
  }
  const kcLive = new Set();
  function hexA(hex, a) {
    const h = hex.replace("#", "");
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  }
  function kcRender(box, unit) {
    const el = box.querySelector(".kcchart");
    if (box._kc) { try { box._kc.remove(); } catch (e) {} box._kc = null; }
    el.innerHTML = "";
    box._kcUnit = unit;
    kcLive.add(box);
    const cssv = getComputedStyle(document.documentElement);
    const V = (n, f) => (cssv.getPropertyValue(n).trim() || f);
    const up = V("--up", "#119C5B"), dn = V("--dn", "#D93025");
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    const gl = dark ? "rgba(255,255,255,.06)" : "rgba(17,19,24,.05)";
    const bd = dark ? "rgba(255,255,255,.16)" : "rgba(17,19,24,.16)";
    const agg = kcAgg(box._kcBars, unit);
    const chart = LightweightCharts.createChart(el, {
      autoSize: true,
      layout: { background: { type: "solid", color: "transparent" },
        textColor: V("--mut", "#6B7380"), fontSize: 10 },
      grid: { vertLines: { color: gl }, horzLines: { color: gl } },
      timeScale: { borderColor: bd },
      rightPriceScale: { borderColor: bd },
    });
    const cs = chart.addCandlestickSeries({ upColor: up, downColor: dn,
      borderVisible: false, wickUpColor: up, wickDownColor: dn,
      priceFormat: box._kcMkt === "kr"
        ? { type: "custom", minMove: 1, formatter: (p) => Math.round(p).toLocaleString() }
        : { type: "price", precision: 2, minMove: 0.01 } });
    cs.setData(agg.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
    const vs = chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "" });
    chart.priceScale("").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const upA = hexA(up, 0.4), dnA = hexA(dn, 0.4);
    vs.setData(agg.map((b, i) => ({ time: b.time, value: b.v,
      color: i && b.close < agg[i - 1].close ? dnA : upA })));
    chart.timeScale().fitContent();
    box._kc = chart;
  }
  function kcChart(box, mkt, tk, iv) {
    box._kcMkt = mkt;
    box.innerHTML = `<div class='mini' style='padding:8px'>${T("차트 로딩 중…", "Loading chart…")}</div>`;
    Promise.all([kcLib(), kcData(mkt, tk)]).then(([, data]) => {
      const st = data.stocks[tk];
      if (!st) { box.innerHTML = `<div class='mini' style='padding:8px'>${T("차트 데이터 없음", "No chart data")}</div>`; return; }
      const dates = st.d || data.cal.slice(st.s, st.s + st.c.length);
      box._kcBars = dates.map((t, i) => ({ time: t, open: st.o[i], high: st.h[i], low: st.l[i], close: st.c[i], v: st.v[i] }));
      const init = ["D", "W", "M"].includes(iv) ? iv : "D";
      box.innerHTML = `<div class="skimgtabs">` +
        [["D", T("일봉", "Daily")], ["W", T("주봉", "Weekly")], ["M", T("월봉", "Monthly")]].map(([u, l]) =>
          `<button data-u="${u}" class="${u === init ? "on" : ""}">${l}</button>`).join("") +
        `</div><div class="kcchart" style="height:320px"></div>`;
      box.querySelector(".skimgtabs").addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        box.querySelectorAll(".skimgtabs button").forEach((x) => x.classList.toggle("on", x === b));
        kcRender(box, b.dataset.u);
      });
      kcRender(box, init);
    }).catch(() => { box.innerHTML = `<div class='mini' style='padding:8px'>${T("차트 로드 실패. 잠시 후 다시 열어보세요", "Chart load failed. Try again shortly")}</div>`; });
  }

  /* ── 종목 드릴다운 패널: .stk 클릭 → 인터랙티브 차트 + 맥락 + 외부 링크 ── */
  (function stockPanel() {
    const p = $("stkp");
    if (!p) return;
    const box = $("stkp-chart");
    const closeP = () => {
      p.hidden = true;
      document.body.style.overflow = "";
      if (box._kc) { try { box._kc.remove(); } catch (e) {} box._kc = null; }
      kcLive.delete(box);
      box.innerHTML = "";
    };
    const openP = (d) => {
      $("stkp-nm").textContent = d.n || d.tk;
      $("stkp-tk").textContent = d.tk;
      const chgEl = $("stkp-chg");
      if (d.chg != null && d.chg !== "") {
        const c = parseFloat(d.chg);
        chgEl.className = "mono " + pctCls(c / 100);
        chgEl.textContent = pct(c / 100) + " " + T("당일", "today");
      } else { chgEl.className = "mono"; chgEl.textContent = ""; }
      $("stkp-ctx").textContent = d.ctx || "";
      const links = d.mkt === "kr"
        ? [["네이버 증권 ↗", `https://m.stock.naver.com/domestic/stock/${d.tk}/total`],
           ["종목 뉴스 ↗", `https://m.stock.naver.com/domestic/stock/${d.tk}/news`],
           ["TradingView ↗", "https://kr.tradingview.com/chart/?symbol=KRX%3A" + d.tk]]
        : [["Yahoo Finance ↗", "https://finance.yahoo.com/quote/" + d.tk],
           ["TradingView ↗", "https://www.tradingview.com/chart/?symbol=" + d.tk.replace(/-/g, ".")]];
      $("stkp-links").innerHTML = links.map(([l, u]) =>
        `<a href="${u}" target="_blank" rel="noopener">${l}</a>`).join(" ");
      p.hidden = false;
      document.body.style.overflow = "hidden";
      kcChart(box, d.mkt, d.tk, "D");
    };
    document.addEventListener("click", (e) => {
      const s = e.target.closest(".stk");
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      openP(s.dataset);
    }, true);
    $("stkp-x").addEventListener("click", closeP);
    $("stkp-bg").addEventListener("click", closeP);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !p.hidden) closeP(); });
  })();

  function skBars(tf) {
    const inp = $("sk-n");
    let n = Math.round(+inp.value) || TF_DEF[tf];
    n = Math.max(16, Math.min(TF_MAX[tf], n));
    if (String(n) !== inp.value) inp.value = n;
    return n;
  }

  function skLoad(cb) {
    if (window.SKETCH_DATA) { cb(); return; }
    if (SK.loading) return;
    SK.loading = true;
    $("sk-hint").textContent = T("종목 데이터 로딩 중… (~1.7MB, 최초 1회)", "Loading stock data… (~1.7MB, first time only)");
    const sc = document.createElement("script");
    sc.src = "sketch.js?f2v=" + (D.generated || "").replace(/\D/g, "");
    sc.onload = () => {
      if (!window.SKETCH_DATA || window.SKETCH_DATA.v !== 2) { // 구버전 데이터 가드
        window.SKETCH_DATA = null; SK.loading = false;
        $("sk-hint").textContent = T("서버 데이터 갱신 대기 중입니다. 잠시 후 새로고침 해주세요", "Waiting for server data refresh. Please reload shortly");
        return;
      }
      $("sk-hint").textContent = T("준비 완료. SCAN을 누르세요", "Ready. Press SCAN"); cb();
    };
    sc.onerror = () => { $("sk-hint").textContent = T("데이터 로드 실패. 새로고침 해보세요", "Data load failed. Try reloading"); SK.loading = false; };
    document.body.appendChild(sc);
  }

  function skTarget() {
    const cv = $("skcv");
    if (SK.pts.length < 5) return null;
    const x0 = SK.pts[0][0], x1 = SK.pts[SK.pts.length - 1][0];
    if (x1 - x0 < 40) return null;
    const ys = new Array(N32).fill(null);
    for (const [x, y] of SK.pts) {
      const i = Math.min(N32 - 1, Math.max(0, Math.round((x - x0) / (x1 - x0) * (N32 - 1))));
      ys[i] = ys[i] == null ? y : (ys[i] + y) / 2;
    }
    for (let i = 0; i < N32; i++) if (ys[i] == null) {  // 빈 칸은 선형 보간
      let a = i - 1; while (a >= 0 && ys[a] == null) a--;
      let b = i + 1; while (b < N32 && ys[b] == null) b++;
      ys[i] = a < 0 ? ys[b] : b >= N32 ? ys[a] : ys[a] + (ys[b] - ys[a]) * (i - a) / (b - a);
    }
    const v = ys.map((y) => cv.height - y);  // 캔버스 y축 반전
    return skSmooth(v);  // 손떨림 완화 (이동평균 3)
  }

  function skZ(v) {
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    let sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
    if (sd < 1e-9) return null;
    return v.map((x) => (x - mean) / sd);
  }

  function skSmooth(v) {
    const o = v.slice();
    for (let i = 1; i < v.length - 1; i++) o[i] = (v[i - 1] + v[i] + v[i + 1]) / 3;
    return o;
  }

  function skFeat(v) {  // 평활 N포인트 → 비교 특징 묶음 (스케치·종목 공통)
    const z = skZ(v);
    if (!z) return null;
    const n = z.length, du = new Array(n - 1), u8 = new Array(SKK);
    for (let i = 1; i < n; i++) du[i - 1] = z[i] - z[i - 1];               // 봉 단위 기울기
    for (let k = 0; k < SKK; k++)                                            // 8구간 기울기 (거시 파동)
      u8[k] = z[Math.round((k + 1) * (n - 1) / SKK)] - z[Math.round(k * (n - 1) / SKK)];
    let lo = Infinity, hi = -Infinity;
    for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
    const sp = hi - lo || 1;
    return { z, du, dz: skZ(du), u8, c8: skZ(u8), mm: v.map((x) => (x - lo) / sp) };
  }

  function skRho(v) {  // 기울기 열의 구조 강도: 0=일정(직선) ~ 1=굴곡 뚜렷
    let m = 0; for (const x of v) m += x; m /= v.length;
    let s = 0; for (const x of v) s += (x - m) ** 2; s = Math.sqrt(s / v.length);
    return Math.min(1, s / (Math.abs(m) + 1e-9));
  }

  function skTani(a, b) {  // 크기까지 보는 유사도 2<a,b>/(|a|²+|b|²)
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
    return aa + bb < 1e-12 ? 0 : 2 * ab / (aa + bb);
  }

  function skDot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s / a.length; }

  function skScore(t, e) {
    // 기울기·파동 항: 스케치에 굴곡이 뚜렷하면 상관(타이밍), 직선에 가까우면 크기 일치로 자동 전환
    const sl = t.rd * (e.dz ? skDot(t.dz, e.dz) : 0) + (1 - t.rd) * skTani(t.du, e.du);
    const wv = t.r8 * (e.c8 ? skDot(t.c8, e.c8) : 0) + (1 - t.r8) * skTani(t.u8, e.u8);
    let d = 0;
    for (let i = 0; i < t.mm.length; i++) d += Math.abs(t.mm[i] - e.mm[i]);
    return SKW.lv * skDot(t.z, e.z) + SKW.sl * sl + SKW.wv * wv + SKW.vis * (1 - 4 * d / t.mm.length);
  }

  function skSer(s) {  // base36 문자열 → 숫자 배열
    const v = new Array(s.length);
    for (let i = 0; i < s.length; i++) v[i] = parseInt(s[i], 36);
    return v;
  }

  function skR32(v) {  // 임의 길이 → N32(48)포인트 선형 재샘플
    const n = v.length, out = new Array(N32);
    for (let j = 0; j < N32; j++) {
      const x = j * (n - 1) / (N32 - 1), a = Math.floor(x), f = x - a;
      out[j] = f ? v[a] * (1 - f) + v[a + 1] * f : v[a];
    }
    return out;
  }

  function skBank(mkt, tf, nb) {
    const key = mkt + tf + nb;
    if (SK.bcache[key]) return SK.bcache[key];
    const S = window.SKETCH_DATA[mkt];
    const bank = [];
    for (let i = 0; i < S.t.length; i++) {
      const s = S[tf][i];
      if (!s || s.length < nb) { bank.push(null); continue; }
      const v32 = skSmooth(skR32(skSer(s.slice(-nb))));  // 스케치와 동일 스무딩 — 비대칭 제거
      bank.push(skFeat(v32));
    }
    SK.bcache[key] = bank;
    return bank;
  }

  function skRun() {
    if (SK.pts.length < 5) { $("sk-hint").textContent = T("먼저 모양을 그려주세요", "Draw a shape first"); return; }
    if (!window.SKETCH_DATA) { skLoad(skRun); return; }
    const t32 = skTarget();
    if (!t32) { $("sk-hint").textContent = T("선이 너무 짧습니다. 더 길게 그려주세요", "Line too short. Draw it longer"); return; }
    const tf0 = skFeat(t32);
    if (tf0) { tf0.rd = skRho(tf0.du); tf0.r8 = skRho(tf0.u8); }
    if (!tf0) { $("sk-hint").textContent = T("선이 너무 평평합니다. 모양을 그려주세요", "Line too flat. Draw a shape"); return; }
    const tf = skSel("sk-tf"), mk = skSel("sk-mkt"), nb = skBars(tf);
    const mkts = mk === "all" ? ["kr", "us"] : [mk];
    const hits = [];
    let scanned = 0;
    for (const m of mkts) {
      const bank = skBank(m, tf, nb);
      for (let i = 0; i < bank.length; i++) {
        const e = bank[i];
        if (!e) continue;
        scanned++;
        // 결합 유사도: 레벨 상관 35% + 기울기 20% + 8구간 파동 25% + 겹침 일치 20%
        hits.push([skScore(tf0, e), m, i]);
      }
    }
    hits.sort((a, b) => b[0] - a[0]);
    const pass = hits.filter((h) => h[0] >= SK_MIN);
    const tfName = { d: T("일봉", "daily"), w: T("주봉", "weekly"), m: T("월봉", "monthly") }[tf];
    const show = pass.length ? pass.slice(0, 30) : hits.slice(0, 5);
    $("sk-hint").textContent = pass.length
      ? T(`${comma(scanned)}종목 중 ${pass.length}종목 일치 (${tfName} ${nb}봉 · 유사도 ≥ ${Math.round(SK_MIN * 100)}%)`, `${pass.length} of ${comma(scanned)} stocks match (${tfName}, ${nb} bars · similarity ≥ ${Math.round(SK_MIN * 100)}%)`)
      : T(`${comma(scanned)}종목 중 유사도 ${Math.round(SK_MIN * 100)}% 이상 없음. 가장 가까운 5종목만 표시 (${tfName} ${nb}봉)`, `No stock above ${Math.round(SK_MIN * 100)}% similarity among ${comma(scanned)}. Showing 5 closest (${tfName}, ${nb} bars)`);
    const tgtMinMax = skMinMax(t32);
    const iv = { d: "D", w: "W", m: "M" }[tf];
    SK.last = {
      tgt: tgtMinMax, tf, nb, mk, scanned, pass: pass.length,
      rows: show.slice(0, 5).map(([r, m, i]) => {
        const S = window.SKETCH_DATA[m];
        return { r, m, n: S.n[i], tk: S.t[i], ser: skMinMax(skSer(S[tf][i].slice(-nb))) };
      }),
    };
    const bar = show.length ? `<div class="skshbar"><span class="skshtx">${T("이 결과, 카드 한 장으로 남겨보세요", "Keep this result as a card")}</span>
      <button type="button" id="sk-card" class="skshbtn">${T("카드 저장·공유", "Save & share card")}</button></div>` : "";
    $("sk-res").innerHTML = bar + show.map(([r, m, i], rank) => {
      const S = window.SKETCH_DATA[m];
      const ser = skSer(S[tf][i].slice(-nb));
      const links = m === "kr"
        ? `<a href="https://m.stock.naver.com/domestic/stock/${S.t[i]}/total" target="_blank" rel="noopener">네이버 증권 ↗</a>
           <a href="https://kr.tradingview.com/chart/?symbol=KRX%3A${S.t[i]}" target="_blank" rel="noopener">TradingView ↗</a>`
        : `<a href="https://finance.yahoo.com/quote/${S.t[i]}" target="_blank" rel="noopener">Yahoo Finance ↗</a>
           <a href="https://www.tradingview.com/chart/?symbol=${S.t[i].replace(/-/g, ".")}" target="_blank" rel="noopener">TradingView ↗</a>`;

      return `<div class="skrow" data-m="${m}" data-tk="${esc(S.t[i])}" data-iv="${iv}">
        <span class="rank">${String(rank + 1).padStart(2, "0")}</span>
        <span class="nm"><span class="chip ${m}">${m.toUpperCase()}</span> ${esc(S.n[i])} <span class="tk">${esc(S.t[i])}</span></span>
        <span class="sim simb${rank === 0 ? " top" : ""}" title="${T(`유사도 ${(r * 100).toFixed(1)}%`, `Similarity ${(r * 100).toFixed(1)}%`)}">${T(`${Math.round(r * 100)}% 유사`, `${Math.round(r * 100)}% match`)}</span>
        <span class="meta num">${fmtPx(m, S.px[i])} <span class="${pctCls(S.chg[i] / 100)}">${pct(S.chg[i] / 100)}</span></span>
        <span class="ov">${skOverlay(tgtMinMax, ser, S.chg[i])}</span></div>
      <div class="skdet"><div class="sklink">${links}</div><div class="skifr"></div></div>`;
    }).join("") || `<div class='panel mini'>${T("결과 없음. 봉 수를 줄이거나 다른 시장을 선택해 보세요", "No results. Try fewer bars or another market")}</div>`;
    if ($("sk-card")) $("sk-card").onclick = () => skCardOpen(skCardFromScan());
  }

  function skMinMax(z) {
    const mn = Math.min(...z), mx = Math.max(...z), sp = mx - mn || 1;
    return z.map((v) => (v - mn) / sp * 99);
  }

  function skOverlay(tgt, vec, chg) {
    const W = 130, H = 40;
    const pt = (arr) => arr.map((v, i) =>
      `${(i / (arr.length - 1) * (W - 4) + 2).toFixed(1)},${(H - 3 - v / 99 * (H - 6)).toFixed(1)}`).join(" ");
    const col = chg >= 0 ? "var(--up)" : "var(--dn)";
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <polyline points="${pt(tgt)}" fill="none" stroke="var(--amb)" stroke-width="1.5" stroke-dasharray="3 3" opacity=".8"/>
      <polyline points="${pt(skMinMax(vec))}" fill="none" stroke="${col}" stroke-width="1.8"/></svg>`;
  }

  /* ── SKETCH 오늘의 패턴: sketch_today.json (sketch_today.py 일일 발행). 없거나 오래되면 숨김 ── */
  const SK_SITE = "https://moneyballx.com/#sketch";
  function sktSpark(c, w, h, cls) {
    const p = c.map((v, i) => `${(i / (c.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - v / 99 * (h - 6)).toFixed(1)}`).join(" ");
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function sktBig(c) {
    const w = 320, h = 120;
    const xy = c.map((v, i) => [(i / (c.length - 1) * (w - 8) + 4), (h - 8 - v / 99 * (h - 16))]);
    const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = `M4,${h} L` + xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L") + ` L${w - 4},${h} Z`;
    return `<svg class="sktd-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${T("레퍼런스 급등 직전 곡선", "Reference pre-run curve")}">
      <defs><linearGradient id="sktdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E8C35A" stop-opacity=".28"/><stop offset="1" stop-color="#E8C35A" stop-opacity="0"/></linearGradient></defs>
      <path d="${area}" fill="url(#sktdg)"/><polyline points="${line}" fill="none" stroke="#E8C35A" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  const SKT_DIS = () => T("과거 급등 종목의 흐름과 통계적으로 닮았다는 뜻일 뿐, 같은 결과를 보장하지 않아요. 종목 추천이나 투자 권유가 아니에요.",
    "This only means the shape is statistically similar to a past big mover's run-up. It does not promise the same outcome, and it is not a stock pick or investment advice.");
  function sktYm(d) { return String(d || "").slice(0, 7).replace("-", "."); }
  function sktRefName(r) { return MBLANG === "en" ? (r.name_en || r.name) : r.name; }
  function sktPct(v) { return (v >= 0 ? "+" : "") + Math.round(v * 100) + "%"; }
  function sktOver(ref, cur) {  // 레퍼런스 곡선(금색 점선) + 후보 곡선(실선) 오버레이
    const w = 120, h = 38;
    const pt = (a) => a.map((v, i) => `${(i / (a.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - v / 99 * (h - 6)).toFixed(1)}`).join(" ");
    return `<svg class="sktd-ov" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="${pt(ref)}" fill="none" stroke="#E8C35A" stroke-width="1.6" stroke-dasharray="3 3" opacity=".9"/>
      <polyline points="${pt(cur)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function sktLoad() {
    const box = $("sktoday");
    if (!box || SK.today !== undefined) return;
    SK.today = null;
    fetch("sketch_today.json?d=" + new Date().toISOString().slice(0, 13), { cache: "no-cache" })
      .then((r) => r.ok ? r.json() : null)
      .then((j) => {
        if (!j || j.v !== 2 || !j.date || !j.ref || !Array.isArray(j.ref.curve) || !Array.isArray(j.matches)) return;
        const age = (Date.now() - new Date(j.date + "T15:30:00+09:00").getTime()) / 864e5;
        if (!(age < 6)) return;  // 오래된 발행물은 숨김 (주말·연휴 여유)
        SK.today = j;
        sktRender(j);
      }).catch(() => {});
  }
  function sktRender(j) {
    const box = $("sktoday"), r = j.ref, nm = sktRefName(r), cut = Math.round((j.cut || 0.72) * 100);
    const mk = (m) => `<span class="chip ${m}">${m.toUpperCase()}</span>`;
    const lib = (j.library || []).map((x) => `<span class="sktd-lib-i">${mk(x.market)} ${esc(sktRefName(x))} <b>${sktPct(x.ret)}</b><small>${sktYm(x.start)}~ ${x.days}${T("일", "d")}</small></span>`).join("");
    const rows = j.matches.map((s, k) => `<button type="button" class="sktd-row stk" data-mkt="${esc(s.market)}" data-tk="${esc(s.code)}" data-n="${esc(s.name)}" data-ctx="${esc(T(`오늘의 레퍼런스 ${r.name} 흐름과 유사도 ${(s.score * 100).toFixed(1)}%`, `${(s.score * 100).toFixed(1)}% similar to today's reference ${sktRefName(r)}`))}">
        <span class="sktd-rk">${k + 1}</span>
        <span class="sktd-nm"><b>${esc(s.name)}</b><small>${mk(s.market)} ${esc(s.ctx || s.code)}</small></span>
        ${sktOver(r.curve, s.curve)}
        <span class="sktd-sim simb${k === 0 ? " top" : ""}" title="${T(`유사도 ${(s.score * 100).toFixed(1)}%`, `Similarity ${(s.score * 100).toFixed(1)}%`)}">${T(`${Math.round(s.score * 100)}% 유사`, `${Math.round(s.score * 100)}% match`)}</span>
        <span class="sktd-why">${(s.alike || []).map((a) => `<span>${esc(MBLANG === "en" ? a.en : a.ko)}</span>`).join("")}</span></button>`).join("");
    const right = j.no_match
      ? `<div class="sktd-none"><b>${T("오늘은 레퍼런스와 충분히 닮은 차트가 없었어요.", "No chart today looked close enough to the reference.")}</b>
          <p>${T(`기준(유사도 ${cut}%)을 낮추지 않고 정직하게 비워 둘게요. 레퍼런스 ${j.tried}개와 ${comma(j.scanned)}종목을 비교했어요.`, `We keep the bar at ${cut}% instead of lowering it, so this stays empty. Checked ${j.tried} references against ${comma(j.scanned)} stocks.`)}</p>
          <button type="button" class="sktd-try" id="sktd-draw">${T("직접 그려서 스캔해보기", "Draw your own and scan")}</button></div>`
      : `<div class="sktd-rh">${T(`지금 이 흐름과 닮은 종목 (유사도 ${cut}% 이상만 · KR·US 전 종목 중 거래대금 기준 통과 ${comma(j.scanned)}종목 비교)`, `Look-alikes right now (${cut}%+ only, vs ${comma(j.scanned)} KR/US stocks passing the liquidity filter)`)}</div>
         <div class="sktd-lg"><span class="sktd-lg-r">${T(`${esc(nm)} 급등 직전`, `${esc(nm)} pre-run`)}</span><span class="sktd-lg-c">${T("종목 최근 48일", "Stock, last 48 days")}</span></div>
         ${rows}`;
    box.innerHTML = `<div class="sktd">
      <div class="sktd-h"><span class="sktd-k">${T("오늘의 레퍼런스", "Today's reference")}: ${esc(nm)}</span><span class="sktd-d">${esc(j.date)} ${T("종가 기준", "close")}</span></div>
      <div class="sktd-b">
        <div class="sktd-l">
          <div class="sktd-ref">${mk(r.market)} <b>${esc(nm)}</b> <span>${esc(r.ctx || "")}</span></div>
          ${sktBig(r.curve)}
          <p class="sktd-desc">${T(`<b>${sktYm(r.start)}</b> 급등 시작 직전 48거래일 흐름이에요. 이후 <b>${r.days}거래일 동안 ${sktPct(r.ret)}</b> 올랐어요.`,
            `The 48 trading days right before ${esc(nm)}'s run that began <b>${sktYm(r.start)}</b>. It then rose <b>${sktPct(r.ret)} over ${r.days} trading days</b>.`)}</p>
          <p class="sktd-fact mini">${T(`급등 출발 ${esc(r.start)} · 고점 ${esc(r.peak)} · 직전 48일 ${sktPct(r.pre)}`, `Start ${esc(r.start)} · Peak ${esc(r.peak)} · Prior 48 days ${sktPct(r.pre)}`)}</p>
          <button type="button" class="sktd-try" id="sktd-try">${T("이 모양으로 직접 스캔해보기", "Scan with this shape")}</button>
        </div>
        <div class="sktd-r">${right}</div>
      </div>
      <p class="sktd-legal">${SKT_DIS()}</p>
      <details class="sktd-how"><summary>${T("레퍼런스는 어떻게 고르나요?", "How are references picked?")}</summary>
        <p>${T(`엔비디아, SK하이닉스, 삼양식품처럼 최근 2~3년 사이 크게 오른 유명 종목을 모아, 각 종목이 가장 강하게 오르기 직전 48거래일 흐름을 저장해 뒀어요. 매일 하나를 골라 지금 국내외 종목의 최근 48일과 모양을 비교하고, 유사도 ${cut}% 이상만 최대 5개 보여줘요. 닮은 종목이 없으면 다음 레퍼런스로 넘어가고(최대 3개), 그래도 없으면 비워 둬요. 수익률은 모두 실제 종가로 계산했어요.`,
          `We collected well-known stocks that soared in the last 2-3 years (NVIDIA, SK hynix, Samyang Foods and more) and saved the 48 trading days right before each one's strongest run. Each day we pick one, compare its shape with every KR/US stock's last 48 days, and show up to 5 that score ${cut}%+. If none qualify we try the next reference (up to 3), and otherwise leave it empty. All returns come from actual closing prices.`)}</p>
        <div class="sktd-lib">${lib}</div></details>
      <div class="sktd-f">
        <span class="sktd-dis">${T("매일 장 마감 후 새 레퍼런스로 바뀌어요", "A new reference after every close")}</span>
        <span class="sktd-act">
          <button type="button" class="sktd-card" id="sktd-card">${T("카드 저장·공유", "Save & share")}</button>
          <a class="sktd-tg" href="https://t.me/moneyballx_brief" target="_blank" rel="noopener"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>${T("매일 아침 받아보기", "Get it every morning")}</a>
        </span>
      </div></div>`;
    box.hidden = false;
    $("sktd-try").onclick = () => sktTry(r.curve);
    if ($("sktd-draw")) $("sktd-draw").onclick = () => { const cv = $("skcv"); if (cv) cv.scrollIntoView({ block: "center", behavior: "smooth" }); };
    $("sktd-card").onclick = () => skCardOpen({
      kicker: "TODAY'S PATTERN", title: T(`오늘의 레퍼런스: ${nm}`, `Today's reference: ${nm}`),
      sub: T(`${sktYm(r.start)} 급등 직전 48일 · 이후 ${r.days}거래일 ${sktPct(r.ret)}`, `48 days before the ${sktYm(r.start)} run · then ${sktPct(r.ret)} in ${r.days} days`),
      curve: r.curve,
      label: j.no_match ? T("오늘은 충분히 닮은 차트가 없었어요", "No close look-alike today") : T(`지금 이 흐름과 닮은 종목 (유사도 ${cut}% 이상)`, `Look-alikes right now (${cut}%+)`),
      empty: j.no_match ? T(`유사도 ${cut}% 기준을 낮추지 않고 비워 뒀어요`, `We kept the ${cut}% bar and left it empty`) : "",
      rows: j.matches.map((s) => ({ n: s.name, tk: s.code, m: s.market, r: s.score, ser: s.curve })),
      dis: SKT_DIS(), lead: T("오늘의 레퍼런스 보기", "See today's reference"),
      file: "moneyball-today-" + j.date,
    });
  }
  function sktTry(c) {  // 템플릿을 캔버스에 옮겨 그리고 일봉 48봉 스캔
    const cv = $("skcv");
    if (!cv || !SK.draw) return;
    const W = cv.width, H = cv.height, px = 24, py = 22;
    SK.pts = c.map((v, i) => [px + i * (W - 2 * px) / (c.length - 1), H - py - v / 99 * (H - 2 * py)]);
    SK.draw();
    document.querySelectorAll("#sk-tf button").forEach((x) => x.classList.toggle("on", x.dataset.v === "d"));
    $("sk-n").max = TF_MAX.d; $("sk-n").value = 48;
    cv.scrollIntoView({ block: "center", behavior: "smooth" });
    skRun();
  }

  /* ── SKETCH 공유 카드: 1080x1350 PNG (스캔 결과·오늘의 패턴 공용) ── */
  function skCardFromScan() {
    const L = SK.last;
    const tfName = { d: T("일봉", "daily"), w: T("주봉", "weekly"), m: T("월봉", "monthly") }[L.tf];
    const mk = { all: "KR+US", kr: "KR", us: "US" }[L.mk] || "";
    const day = (D.generated || "").slice(0, 10) || new Date().toISOString().slice(0, 10);
    return {
      kicker: "PATTERN SKETCH", title: T("내가 그린 차트 모양", "The shape I drew"),
      sub: T(`${day} · ${tfName} ${L.nb}봉 · ${mk} ${comma(L.scanned)}종목 스캔`, `${day} · ${tfName} ${L.nb} bars · ${mk} ${comma(L.scanned)} stocks scanned`),
      curve: L.tgt, label: L.pass ? T("지금 이 모양을 그리고 있는 종목", "Stocks drawing this shape now") : T("지금 가장 가까운 종목", "Closest stocks right now"),
      rows: L.rows, file: "moneyball-sketch-" + day,
    };
  }
  function skCardDraw(c) {
    // Pretendard 는 유니코드 분할 서브셋이라 카드에 쓰는 글자를 넘겨 해당 조각까지 받아둔다
    const DIS0 = T("과거 가격 흐름과의 통계적 유사성이며 투자 자문이 아닙니다.", "Statistical similarity to past price paths. Not investment advice.");
    const txt = [c.title, c.sub, c.label, c.empty || "", c.lead || T("직접 그려보기", "Draw your own"), T("유사도", "SIMILARITY"), c.dis || DIS0]
      .concat(c.rows.map((r) => r.n)).join(" ") + " 0123456789.%·…";
    const fonts = document.fonts ? Promise.all(['700 52px "Pretendard Variable"', '600 30px "Pretendard Variable"', '400 22px "Pretendard Variable"', '700 40px "JetBrains Mono"', '400 22px "JetBrains Mono"']
      .map((f) => document.fonts.load(f, txt).catch(() => {}))) : Promise.resolve();
    const logo = new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = "img/logo-white.svg?v=4"; });
    return Promise.all([fonts, logo]).then(([, lg]) => {
      const cv = document.createElement("canvas"), W = 1080, H = 1350;
      cv.width = W; cv.height = H;
      const x = cv.getContext("2d");
      const PF = '"Pretendard Variable", Pretendard, sans-serif', MF = '"JetBrains Mono", monospace';
      const rr = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
      const fit = (s, mw) => { if (x.measureText(s).width <= mw) return s; while (s.length > 1 && x.measureText(s + "…").width > mw) s = s.slice(0, -1); return s + "…"; };
      // 배경 (체크업 성적표와 같은 톤)
      const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#17140C"); bg.addColorStop(.6, "#0E0F12"); bg.addColorStop(1, "#0A0B0E");
      x.fillStyle = bg; x.fillRect(0, 0, W, H);
      const gl = x.createRadialGradient(900, 80, 10, 900, 80, 760); gl.addColorStop(0, "rgba(232,195,90,.22)"); gl.addColorStop(1, "rgba(232,195,90,0)");
      x.fillStyle = gl; x.fillRect(0, 0, W, H);
      x.fillStyle = "rgba(232,195,90,.07)";
      for (let gx = 30; gx < W; gx += 30) for (let gy = 30; gy < 280; gy += 30) { x.beginPath(); x.arc(gx, gy, 1.4, 0, 7); x.fill(); }
      x.strokeStyle = "rgba(168,132,46,.8)"; x.lineWidth = 2; rr(24, 24, W - 48, H - 48, 36); x.stroke();
      if (lg) x.drawImage(lg, 80, 86, 300, 300 * 40 / 243.6);
      else { x.fillStyle = "#F2F4F8"; x.font = "700 40px " + MF; x.textAlign = "left"; x.fillText("MONEYBALL", 80, 124); }
      x.textAlign = "right"; x.fillStyle = "#EBCB6E"; x.font = "700 22px " + MF; x.fillText(c.kicker, W - 80, 112);
      x.textAlign = "left"; x.fillStyle = "#F2F4F8"; x.font = "700 52px " + PF; x.fillText(c.title, 80, 218);
      x.fillStyle = "#9BA3B4"; x.font = "400 25px " + PF; x.fillText(fit(c.sub, W - 160), 80, 262);
      // 곡선 패널
      const px0 = 80, py0 = 296, pw = W - 160, ph = 330;
      x.fillStyle = "rgba(17,18,20,.9)"; rr(px0, py0, pw, ph, 26); x.fill();
      x.strokeStyle = "rgba(168,132,46,.5)"; x.lineWidth = 2; rr(px0, py0, pw, ph, 26); x.stroke();
      x.strokeStyle = "rgba(242,244,248,.06)"; x.lineWidth = 1;
      for (let k = 1; k < 4; k++) { const yy = py0 + ph * k / 4; x.beginPath(); x.moveTo(px0 + 24, yy); x.lineTo(px0 + pw - 24, yy); x.stroke(); }
      const cx0 = px0 + 44, cw = pw - 88, cy0 = py0 + 44, ch = ph - 88, n = c.curve.length;
      const XY = (i) => [cx0 + i / (n - 1) * cw, cy0 + ch - c.curve[i] / 99 * ch];
      const ag = x.createLinearGradient(0, cy0, 0, cy0 + ch + 40); ag.addColorStop(0, "rgba(232,195,90,.30)"); ag.addColorStop(1, "rgba(232,195,90,0)");
      x.beginPath(); x.moveTo(cx0, cy0 + ch + 20);
      for (let i = 0; i < n; i++) { const [a, b] = XY(i); x.lineTo(a, b); }
      x.lineTo(cx0 + cw, cy0 + ch + 20); x.closePath(); x.fillStyle = ag; x.fill();
      x.beginPath(); for (let i = 0; i < n; i++) { const [a, b] = XY(i); i ? x.lineTo(a, b) : x.moveTo(a, b); }
      x.strokeStyle = "#E8C35A"; x.lineWidth = 7; x.lineJoin = "round"; x.lineCap = "round";
      x.shadowColor = "rgba(232,195,90,.55)"; x.shadowBlur = 28; x.stroke(); x.shadowBlur = 0;
      const [ex, ey] = XY(n - 1); x.fillStyle = "#F2D27A"; x.beginPath(); x.arc(ex, ey, 10, 0, 7); x.fill();
      // 매칭 종목
      x.fillStyle = "#EBCB6E"; x.font = "700 26px " + PF; x.fillText(c.label, 80, 690);
      if (c.rows.length) { x.textAlign = "right"; x.fillStyle = "#848D9C"; x.font = "500 20px " + MF; x.fillText(T("유사도", "SIMILARITY"), W - 80, 690); x.textAlign = "left"; }
      const rows = c.rows.slice(0, 5), rh = 84, ry0 = 714;
      if (!rows.length && c.empty) {  // 오늘 매칭 없음: 기준을 낮추지 않았다는 정직 문구
        x.strokeStyle = "rgba(242,244,248,.14)"; x.lineWidth = 2; x.setLineDash([10, 10]); rr(80, 730, W - 160, 250, 24); x.stroke(); x.setLineDash([]);
        x.textAlign = "center"; x.fillStyle = "#C9CFDA"; x.font = "600 30px " + PF; x.fillText(fit(c.empty, W - 220), W / 2, 866); x.textAlign = "left";
      }
      rows.forEach((r, k) => {
        const y = ry0 + k * rh;
        if (k) { x.strokeStyle = "rgba(242,244,248,.08)"; x.lineWidth = 1; x.beginPath(); x.moveTo(80, y); x.lineTo(W - 80, y); x.stroke(); }
        x.fillStyle = "#5D6573"; x.font = "700 24px " + MF; x.fillText(String(k + 1).padStart(2, "0"), 80, y + 50);
        x.fillStyle = "#F2F4F8"; x.font = "700 34px " + PF; x.fillText(fit(String(r.n), 380), 136, y + 44);
        x.fillStyle = "#848D9C"; x.font = "400 19px " + MF; x.fillText((r.m || "kr").toUpperCase() + " · " + r.tk, 136, y + 72);
        // 미니 곡선: 금색 점선 = 기준 모양, 실선 = 종목 최근 흐름
        const mx = 560, mw = 250, my = y + 16, mh = 54, sv = r.ser || [];
        const mp = (arr, i) => [mx + i / (arr.length - 1) * mw, my + mh - arr[i] / 99 * mh];
        if (c.curve.length > 1) {
          x.setLineDash([7, 7]); x.strokeStyle = "rgba(232,195,90,.55)"; x.lineWidth = 2.5; x.beginPath();
          c.curve.forEach((_, i) => { const [a, b] = mp(c.curve, i); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.stroke(); x.setLineDash([]);
        }
        if (sv.length > 1) {
          x.strokeStyle = sv[sv.length - 1] >= sv[0] ? "#5BD893" : "#FF8A80"; x.lineWidth = 3.5; x.beginPath();
          sv.forEach((_, i) => { const [a, b] = mp(sv, i); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.stroke();
        }
        x.textAlign = "right"; x.fillStyle = "#E8C35A"; x.font = "700 40px " + MF;
        x.fillText((r.r * 100).toFixed(1) + "%", W - 80, y + 54); x.textAlign = "left";
      });
      // 하단 유도
      const fy = 1222;
      x.strokeStyle = "rgba(168,132,46,.35)"; x.lineWidth = 1; x.beginPath(); x.moveTo(80, fy - 60); x.lineTo(W - 80, fy - 60); x.stroke();
      x.fillStyle = "#F2F4F8"; x.font = "600 30px " + PF; const lead = c.lead || T("직접 그려보기", "Draw your own");
      x.fillText(lead, 80, fy); const lw = x.measureText(lead).width;
      x.fillStyle = "#EBCB6E"; x.font = "700 32px " + MF; x.fillText("moneyballx.com", 80 + lw + 18, fy);
      // 면책 문구: 카드 폭에 맞춰 최대 2줄로 접는다 (작지 않게 22px 유지)
      x.fillStyle = c.dis ? "#AEB5C2" : "#848D9C"; x.font = "400 22px " + PF;
      const dis = c.dis || DIS0, words = dis.split(" "), lines = [""];
      const sent = dis.split(/(?<=[.요]) (?=\S)/);  // 문장 단위로 끊어지면 그쪽을 우선
      if (sent.length === 2 && sent.every((t) => x.measureText(t).width <= W - 160)) { lines[0] = sent[0]; lines.push(sent[1]); words.length = 0; }
      words.forEach((w) => { const t = lines[lines.length - 1] ? lines[lines.length - 1] + " " + w : w;
        if (x.measureText(t).width > W - 160 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; });
      lines.slice(0, 2).forEach((ln, k) => x.fillText(ln, 80, fy + 50 + k * 32));
      return cv;
    });
  }
  // 공유 클릭 집계: method 하나만 보낸다 (그림·종목·수치 등 내용은 싣지 않음)
  function skTrack(method) { try { gtag("event", "share_click", { method }); } catch (e) {} }
  function skModal() {
    let m = $("skshare");
    if (m) return m;
    m = document.createElement("div");
    m.id = "skshare"; m.hidden = true;
    m.innerHTML = `<div class="skm-bg"></div><div class="skm-box" role="dialog" aria-modal="true" aria-label="${T("공유 카드", "Share card")}">
      <button type="button" class="skm-x" aria-label="${T("닫기", "Close")}">×</button>
      <div class="skm-img"><span class="mini">${T("카드 만드는 중…", "Making card…")}</span></div>
      <div class="skm-act"><button type="button" class="skm-save">${T("이미지 저장", "Save image")}</button>
        <button type="button" class="skm-share" hidden>${T("바로 공유하기", "Share")}</button></div>
      <div class="skm-sub">${T("재밌었다면 친구에게도 그려보라고 알려주세요", "Enjoyed it? Let a friend try drawing one")}</div>
      <div class="skm-links">
        <button type="button" class="skm-kk">${T("카카오톡", "KakaoTalk")}</button>
        <a class="skm-tg" target="_blank" rel="noopener">${T("텔레그램", "Telegram")}</a>
        <a class="skm-em">${T("이메일", "Email")}</a>
        <button type="button" class="skm-cp">${T("링크 복사", "Copy link")}</button>
      </div>
      <div class="skm-hint mini">${T("모바일에서는 이미지를 길게 눌러 저장할 수도 있어요", "On mobile you can also long-press the image to save")}</div>
    </div>`;
    document.body.appendChild(m);
    const close = () => { m.hidden = true; document.body.style.overflow = ""; };
    m.querySelector(".skm-bg").onclick = close;
    m.querySelector(".skm-x").onclick = close;
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !m.hidden) close(); });
    const msg = T("차트 모양을 손으로 그리면, 지금 그 모양을 그리고 있는 종목을 찾아줘요. 너도 한번 그려봐!", "Draw a chart shape and it finds the stocks drawing it right now. Try yours!");
    m.querySelector(".skm-tg").href = "https://t.me/share/url?url=" + encodeURIComponent(SK_SITE) + "&text=" + encodeURIComponent(msg);
    m.querySelector(".skm-em").href = "mailto:?subject=" + encodeURIComponent(T("차트 모양으로 종목 찾기", "Find stocks by drawing a chart")) + "&body=" + encodeURIComponent(msg + "\n" + SK_SITE);
    m.querySelector(".skm-tg").addEventListener("click", () => skTrack("telegram"));
    m.querySelector(".skm-em").addEventListener("click", () => skTrack("email"));
    /* 카카오 JS 키는 도메인 제한이 걸린 공개용 키 */
    window.MB_KAKAO_KEY = window.MB_KAKAO_KEY || "d9009b4b290b323dce4bcbb86fdb244c";
    window.mbKakaoShare = window.mbKakaoShare || function (text, url) {
      const go = () => {
        try {
          if (!window.Kakao) return;
          if (!window.Kakao.isInitialized()) window.Kakao.init(window.MB_KAKAO_KEY);
          window.Kakao.Share.sendDefault({
            objectType: "text", text, link: { webUrl: url, mobileWebUrl: url },
            buttonTitle: T("열어 보기", "Open")
          });
        } catch (e) { window.open("https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text), "_blank"); }
      };
      if (window.Kakao && window.Kakao.Share) { go(); return; }
      const s = document.createElement("script");
      s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.6/kakao.min.js";
      s.crossOrigin = "anonymous";
      s.onload = go;
      document.head.appendChild(s);
    };
    window.mbKakaoShareCard = window.mbKakaoShareCard || function (file, title, desc, url, btn, onEnd) {
      const fin = () => { if (onEnd) onEnd(); };
      const fallback = () => { window.mbKakaoShare(desc, url); fin(); };
      const go = () => {
        try {
          if (!window.Kakao.isInitialized()) window.Kakao.init(window.MB_KAKAO_KEY);
          if (!file || !window.Kakao.Share.uploadImage) { fallback(); return; }
          window.Kakao.Share.uploadImage({ file: [file] }).then((res) => {
            const iu = res && res.infos && res.infos.original && res.infos.original.url;
            if (!iu) { fallback(); return; }
            window.Kakao.Share.sendDefault({
              objectType: "feed",
              content: { title, description: desc, imageUrl: iu, imageWidth: 1080, imageHeight: 1350, link: { webUrl: url, mobileWebUrl: url } },
              buttons: [{ title: btn, link: { webUrl: url, mobileWebUrl: url } }]
            });
            fin();
          }).catch(fallback);
        } catch (e) { fallback(); }
      };
      if (window.Kakao && window.Kakao.Share) { go(); return; }
      const s = document.createElement("script");
      s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.6/kakao.min.js";
      s.crossOrigin = "anonymous"; s.onload = go; document.head.appendChild(s);
    };
    m.querySelector(".skm-kk").addEventListener("click", (e) => {
      skTrack("kakao");
      const b = e.currentTarget, old = b.textContent;
      b.textContent = T("카드 올리는 중…", "Uploading…"); b.disabled = true;
      const done = () => { b.textContent = old; b.disabled = false; };
      const t = setTimeout(done, 6000);
      window.mbKakaoShareCard(m._file || null, T("차트 모양으로 종목 찾기", "Find stocks by drawing a chart"), msg, SK_SITE, T("직접 그려보기", "Try drawing"), () => { clearTimeout(t); done(); });
    });
    m.querySelector(".skm-cp").onclick = (e) => {
      skTrack("copy");
      const b = e.currentTarget, done = () => { b.textContent = T("복사됐어요", "Copied"); setTimeout(() => { b.textContent = T("링크 복사", "Copy link"); }, 1600); };
      const legacy = () => {
        try {
          const t = document.createElement("textarea"); t.value = SK_SITE; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;opacity:0";
          document.body.appendChild(t); t.select(); const ok = document.execCommand("copy"); t.remove();
          if (ok) return done();
        } catch (er) {}
        try { prompt("URL", SK_SITE); } catch (er) { b.textContent = SK_SITE.replace(/^https?:\/\//, ""); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(SK_SITE).then(done, legacy);
      else legacy();
    };
    return m;
  }
  function skCardOpen(c) {
    if (!c || !c.rows) return;
    const m = skModal();
    m.querySelector(".skm-img").innerHTML = `<span class="mini">${T("카드 만드는 중…", "Making card…")}</span>`;
    m.hidden = false; document.body.style.overflow = "hidden";
    skCardDraw(c).then((cv) => new Promise((res) => cv.toBlob((b) => res([cv, b]), "image/png"))).then(([cv, blob]) => {
      if (!blob) throw new Error("blob");
      if (m._url) URL.revokeObjectURL(m._url);
      const url = m._url = URL.createObjectURL(blob), name = c.file + ".png";
      const img = new Image(); img.src = url; img.alt = c.title;
      const box = m.querySelector(".skm-img"); box.innerHTML = ""; box.appendChild(img);
      m.querySelector(".skm-save").onclick = () => {
        const a = document.createElement("a"); a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        try { gtag("event", "sketch_card_save", { kind: c.kicker }); } catch (e) {}
        skTrack("save");
      };
      const sb = m.querySelector(".skm-share");
      let file = null;
      try { file = new File([blob], name, { type: "image/png" }); } catch (e) {}
      m._file = file;
      const can = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
      sb.hidden = !(can || navigator.share);
      sb.onclick = () => {
        const p = can ? navigator.share({ files: [file], title: "MONEYBALL", text: T("너도 그려봐 ", "Try yours ") + SK_SITE })
          : navigator.share({ title: "MONEYBALL", text: T("차트 모양으로 종목 찾기, 너도 그려봐", "Find stocks by drawing a chart. Try yours"), url: SK_SITE });
        p.catch(() => {});
        try { gtag("event", "sketch_card_share", { kind: c.kicker }); } catch (e) {}
        skTrack("native");
      };
    }).catch(() => {
      m.querySelector(".skm-img").innerHTML = `<span class="mini">${T("카드를 만들지 못했어요. 다시 시도해 주세요", "Could not make the card. Please try again")}</span>`;
    });
  }

  /* ── DEALS: backroom-api Worker 연동 (티저 + 구독 + 검색) — 풀판 주소는 비공개 유지 ── */
  const DAPI = "https://api.moneyballx.com";
  const DTAG = { review: [T("예비심사", "REVIEW"), ""], uw: [T("주관계약", "MANDATE"), "t2"], fund: [T("펀드만기", "FUND MAT."), "t3"] };
  const DL = { token: null, email: null, page: 1, pages: 1, init: false };
  try {
    const s = JSON.parse(localStorage.getItem("mb_dsub") || "null");
    if (s && s.exp > Date.now()) { DL.token = s.token; DL.email = s.email; }
  } catch (e) {}

  async function dApi(path, opts) {
    const o = opts || {};
    const h = { "Content-Type": "application/json" };
    if (o.auth && DL.token) h["Authorization"] = "Bearer " + DL.token;
    try {
      const res = await fetch(DAPI + path, {
        method: o.body ? "POST" : "GET", headers: h,
        body: o.body ? JSON.stringify(o.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (e) { return { ok: false, status: 0, data: {} }; }
  }

  function dRow(r) {
    const [label, cls] = DTAG[r.type] || [r.type, ""];
    return `<div class="drow"><span class="dtag ${cls}">${esc(label)}</span>
      <span class="dnm">${esc(r.name || "")}</span>
      <span class="dmeta">${esc(r.date || "")}</span>
      <span class="dext">${esc(r.extra || "")}</span></div>`;
  }
  const dHead = () => `<div class="drow dhd" aria-hidden="true"><span>${T("구분", "Type")}</span><span>${T("대상", "Company")}</span><span>${T("일자", "Date")}</span><span>${T("내용", "Details")}</span></div>`;

  function dGate(sub) {  // sub=구독자: 잠금·구독유도·티저 숨기고 전체 리스트 모드
    ["dlock", "dcta", "dl-rows"].forEach((id) => { const el = $(id); if (el) el.style.display = sub ? "none" : ""; });
    const h = document.querySelector("#p-deals .dlhead");
    if (h) h.style.display = sub ? "none" : "";
  }

  function dealsInit() {
    if (DL.init) return;
    DL.init = true;
    // 블러 더미 (실데이터 아님 — 소스 노출 방지)
    const dummy = [["review", "██████████", "2026-11-··"], ["uw", "████████", "2026-11-··"],
      ["fund", "██████████████", T("만기 D-··", "mat. D-··")], ["review", "████████████", "2026-10-··"],
      ["uw", "██████", "2026-10-··"], ["fund", "████████", T("만기 D-··", "mat. D-··")]];
    $("dlock").innerHTML = dummy.map(([t, n, d]) => dRow({ type: t, name: n, date: d, extra: "████ · ███" })).join("")
      + `<div class="lockov"><div class="lockcard">
        <span class="lockglyph" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>
        <span class="locktt">LOCKED <span class="mono">// MEMBERS ONLY</span></span>
        <span class="lockds">${T("전체 리스트와 검색은 무료 가입 계정으로 열립니다", "Full list and search open with a free account")}</span>
        <a class="gjoin" href="https://deals.moneyballx.com/signup" target="_blank" rel="noopener">${T("무료 가입하고 전체 보기", "Join free to see everything")}</a>
      </div></div>`;
    renderAuth(false);
    loadTeaser();
  }

  async function loadTeaser() {
    const r = await dApi("/api/public/teaser");
    if (r.ok && Array.isArray(r.data.rows) && r.data.rows.length) {
      $("dl-rows").innerHTML = dHead() + r.data.rows.map(dRow).join("");
      $("dl-asof").textContent = r.data.asof ? "as of " + r.data.asof : "";
    } else {
      $("dl-rows").innerHTML = `<div class='mini' style='padding:10px'>${T("라이브 샘플 준비 중(백엔드 연결 대기)", "Preparing live sample (waiting for backend)")}</div>`;
    }
  }

  function renderAuth(showLogin) {
    const box = $("dsearch");
    if (DL.token) { renderSearch(); return; }
    box.innerHTML = showLogin ? `<div class="dlog">
      <div class="dlt">// SUBSCRIBER LOGIN</div>
      <div class="row"><input id="dg-em" type="email" placeholder="${T("등록 이메일", "Registered email")}" autocomplete="email">
      <button id="dg-req">${T("인증코드 받기", "Send code")}</button></div>
      <div class="row" id="dg-step2" style="display:none;margin-top:8px">
      <input id="dg-code" inputmode="numeric" placeholder="${T("인증코드 6자리", "6-digit code")}">
      <button id="dg-ok">${T("확인", "Verify")}</button></div>
      <div class="mini" id="dg-msg"></div></div>` : "";
    if (!showLogin) return;
    $("dg-req").onclick = async () => {
      const em = $("dg-em").value.trim();
      if (!em) return;
      $("dg-req").disabled = true;
      const r = await dApi("/api/auth/request", { body: { email: em } });
      $("dg-req").disabled = false;
      if (r.ok) { $("dg-step2").style.display = ""; $("dg-msg").textContent = T("등록된 이메일이면 인증코드가 발송됩니다", "If registered, a code is on its way"); }
      else $("dg-msg").textContent = r.status === 429 ? T("요청이 너무 잦습니다", "Too many requests") : T("요청 실패. 잠시 후 다시", "Request failed. Try again shortly");
    };
    $("dg-ok").onclick = async () => {
      const em = $("dg-em").value.trim(), code = $("dg-code").value.trim();
      const r = await dApi("/api/auth/verify", { body: { email: em, code } });
      if (r.ok && r.data.token) {
        DL.token = r.data.token; DL.email = em;
        try { localStorage.setItem("mb_dsub", JSON.stringify({ token: r.data.token, email: em, exp: r.data.exp || Date.now() + 864e5 })); } catch (e) {}
        renderSearch();
      } else $("dg-msg").textContent = T("인증 실패. 코드를 확인해주세요", "Verification failed. Check the code");
    };
  }

  function dLogout() {
    DL.token = null; DL.email = null;
    try { localStorage.removeItem("mb_dsub"); } catch (e) {}
    $("dsearch").innerHTML = "";
    dGate(false);  // 잠금·티저 복원
  }

  function renderSearch() {
    dGate(true);  // 구독자: 잠금·구독유도 제거, 전체 리스트 모드
    $("dsearch").innerHTML = `<div class="dlog">
      <div class="dwho"><span>// FULL ACCESS · ${esc(DL.email || "")}</span><a href="#deals" id="dg-out">${T("로그아웃", "Log out")}</a></div>
      <div class="dsbar"><input id="ds-q" placeholder="${T("회사명 · 키워드 검색", "Company · keyword search")}">
      <select id="ds-t"><option value="all">${T("전체", "All")}</option><option value="review">${T("예비심사", "Review")}</option>
      <option value="uw">${T("주관계약", "Mandate")}</option><option value="fund">${T("펀드만기", "Fund mat.")}</option></select>
      <button id="ds-go">SEARCH ▸</button>
      <button id="ds-full" title="${T("탭·재무필터·CSV를 갖춘 전체 조건검색", "Full screening terminal with tabs, financial filters, CSV")}">${T("조건검색 터미널 열기 ▸", "Open screening terminal ▸")}</button>
      <span class="mini" id="ds-full-msg"></span></div>
      <div id="ds-res"></div>
      <div class="dpg" id="ds-pg" style="display:none">
      <button id="ds-prev">‹ ${T("이전", "Prev")}</button><span id="ds-info"></span><button id="ds-next">${T("다음", "Next")} ›</button></div></div>`;
    $("dg-out").onclick = (e) => { e.preventDefault(); dLogout(); };
    const go = (p) => dSearch(p);
    $("ds-go").onclick = () => go(1);
    $("ds-q").addEventListener("keydown", (e) => { if (e.key === "Enter") go(1); });
    $("ds-prev").onclick = () => { if (DL.page > 1) go(DL.page - 1); };
    $("ds-next").onclick = () => { if (DL.page < DL.pages) go(DL.page + 1); };
    $("ds-full").onclick = () => {
      // 최상위 탐색 POST로 세션 쿠키 발급 후 /screener/ 진입 — Safari 등 3자 쿠키 차단·팝업 차단 대응
      // (클릭 핸들러 안 동기 submit 필수, 토큰은 body로만 전달)
      const f = document.createElement("form");
      f.method = "POST"; f.action = DAPI + "/screener/sso"; f.target = "_blank";
      f.style.display = "none";
      const i = document.createElement("input");
      i.type = "hidden"; i.name = "token"; i.value = DL.token || "";
      f.appendChild(i); document.body.appendChild(f);
      f.submit(); f.remove();
    };
    dSearch(1);  // 로그인 즉시 전체 리스트 로드 (빈 검색어 = 전체)
  }

  async function dSearch(page) {
    const q = $("ds-q").value.trim(), t = $("ds-t").value;
    $("ds-res").innerHTML = `<div class='mini' style='padding:8px'>${T("검색 중…", "Searching…")}</div>`;
    const r = await dApi(`/api/sub/search?q=${encodeURIComponent(q)}&type=${t}&page=${page}`, { auth: true });
    if (r.status === 401) { dLogout(); renderAuth(true); $("dg-msg").textContent = T("세션이 만료됐습니다. 다시 로그인해주세요", "Session expired. Please log in again"); return; }
    if (r.status === 429) { $("ds-res").innerHTML = `<div class='mini' style='padding:8px'>${T("요청이 너무 잦습니다. 잠시 후 다시", "Too many requests. Try again shortly")}</div>`; return; }
    if (!r.ok) { $("ds-res").innerHTML = `<div class='mini' style='padding:8px'>${T("검색 실패. 잠시 후 다시 시도해주세요", "Search failed. Try again shortly")}</div>`; return; }
    const rows = r.data.rows || [];
    DL.page = r.data.page || page; DL.pages = r.data.pages || 1;
    $("ds-res").innerHTML = rows.length
      ? `<div class="panel" style="padding:0">${dHead()}${rows.map(dRow).join("")}</div>`
      : `<div class='mini' style='padding:8px'>${T("결과 없음", "No results")}</div>`;
    const pg = $("ds-pg");
    pg.style.display = DL.pages > 1 ? "" : "none";
    $("ds-info").textContent = `${DL.page} / ${DL.pages} · ${T(`총 ${comma(r.data.total || rows.length)}건`, `${comma(r.data.total || rows.length)} total`)}`;
  }

  /* ── 회원 게이트 (Firebase 이메일/비밀번호 인증) ── */
  const GATED = ["paper", "pulse"];
  const member = () => { try { return localStorage.getItem("mb-member"); } catch (e) { return null; } };
  let gateMode = "join"; // "join" | "signin"
  function authUI() {
    const m = member();
    const el = $("h-member");
    if (el) { el.hidden = !m; el.textContent = m || ""; }
    if ($("h-logout")) $("h-logout").hidden = !m;
    if ($("h-signin")) $("h-signin").hidden = !!m;
    if ($("h-join")) $("h-join").hidden = !!m;
  }
  function gateShow(on) { if ($("gate")) $("gate").hidden = !on; }
  function gateSetMode(mode) {
    gateMode = mode;
    const join = mode === "join";
    $("g-join").textContent = join ? T("무료로 시작하기 →", "Start free →") : T("로그인 →", "Log in →");
    $("g-mode").textContent = join ? T("이미 회원이신가요? 로그인", "Already a member? Log in") : T("처음이신가요? 무료 가입", "New here? Join free");
    $("g-pass").autocomplete = join ? "new-password" : "current-password";
    $("g-reset").hidden = join;
    $("g-stat").textContent = "";
  }
  const FB_ERR = {
    "auth/email-already-in-use": T("이미 가입된 이메일입니다. 아래에서 로그인해주세요", "Email already registered. Log in below"),
    "auth/invalid-credential": T("이메일 또는 비밀번호가 맞지 않습니다", "Email or password is incorrect"),
    "auth/wrong-password": T("이메일 또는 비밀번호가 맞지 않습니다", "Email or password is incorrect"),
    "auth/user-not-found": T("가입되지 않은 이메일입니다", "No account with this email"),
    "auth/weak-password": T("비밀번호는 6자 이상이어야 합니다", "Password must be 6+ characters"),
    "auth/invalid-email": T("이메일 형식을 확인해주세요", "Check the email format"),
    "auth/too-many-requests": T("시도가 너무 많습니다. 잠시 후 다시 해주세요", "Too many attempts. Try again shortly"),
    "auth/network-request-failed": T("네트워크 오류입니다. 다시 시도해주세요", "Network error. Please retry"),
    "auth/popup-blocked": T("팝업이 차단됐습니다. 팝업 허용 후 다시 시도해주세요", "Popup blocked. Allow popups and retry"),
    "auth/account-exists-with-different-credential": T("같은 이메일로 이미 가입돼 있습니다. 이메일 로그인을 이용해주세요", "This email is already registered. Use email login"),
  };
  if ($("g-join")) {
    const doAuth = async () => {
      const email = ($("g-email").value || "").trim();
      const pass = $("g-pass").value || "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("g-stat").textContent = T("이메일 형식을 확인해주세요", "Check the email format"); return; }
      if (pass.length < 6) { $("g-stat").textContent = T("비밀번호는 6자 이상이어야 합니다", "Password must be 6+ characters"); return; }
      if (!window.MB) { $("g-stat").textContent = T("인증 모듈 로딩 중입니다. 잠시 후 다시 눌러주세요", "Auth module loading. Try again in a moment"); return; }
      $("g-join").disabled = true;
      $("g-stat").textContent = gateMode === "join" ? T("가입 중…", "Joining…") : T("로그인 중…", "Logging in…");
      try {
        if (gateMode === "join") {
          await window.MB.join(email, pass);
          fetch("https://moneyball-contact.junlight-lee.workers.dev/contact", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ msg: "[JOIN] 신규 회원가입: " + email, from: email, website: "" }),
          }).catch(() => {});
        } else {
          await window.MB.signin(email, pass);
        }
        $("g-stat").textContent = T("환영합니다 ✓", "Welcome ✓");
        setTimeout(() => { gateShow(false); $("g-stat").textContent = ""; $("g-pass").value = ""; }, 600);
      } catch (e) {
        $("g-stat").textContent = FB_ERR[e && e.code] || T("실패했습니다. 다시 시도해주세요", "Failed. Please try again");
        if (e && e.code === "auth/email-already-in-use") gateSetMode("signin"), $("g-stat").textContent = FB_ERR[e.code];
      }
      $("g-join").disabled = false;
    };
    $("g-join").addEventListener("click", doAuth);
    if ($("g-naver")) $("g-naver").addEventListener("click", () => {
      if (!window.MB) { $("g-stat").textContent = T("인증 모듈 로딩 중입니다. 잠시 후 다시 눌러주세요", "Auth module loading. Try again in a moment"); return; }
      window.MB.naver();
    });
    if ($("g-google")) $("g-google").addEventListener("click", async () => {
      if (!window.MB) { $("g-stat").textContent = T("인증 모듈 로딩 중입니다. 잠시 후 다시 눌러주세요", "Auth module loading. Try again in a moment"); return; }
      try {
        const res = await window.MB.google();
        if (res && res._tokenResponse && res._tokenResponse.isNewUser) {
          fetch("https://moneyball-contact.junlight-lee.workers.dev/contact", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ msg: "[JOIN] 신규 회원가입(Google): " + (res.user && res.user.email || ""), website: "" }),
          }).catch(() => {});
        }
        $("g-stat").textContent = T("환영합니다 ✓", "Welcome ✓");
        setTimeout(() => { gateShow(false); $("g-stat").textContent = ""; }, 600);
      } catch (e) {
        if (e && (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request")) return;
        $("g-stat").textContent = FB_ERR[e && e.code] || T("Google 로그인에 실패했습니다", "Google sign-in failed");
      }
    });
    [$("g-email"), $("g-pass")].forEach((el) => el.addEventListener("keydown", (e) => { if (e.key === "Enter") doAuth(); }));
    $("g-mode").addEventListener("click", () => gateSetMode(gateMode === "join" ? "signin" : "join"));
    $("g-reset").addEventListener("click", async () => {
      const email = ($("g-email").value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("g-stat").textContent = T("재설정 메일을 보낼 이메일을 먼저 입력해주세요", "Enter your email first for the reset link"); return; }
      if (!window.MB) return;
      try { await window.MB.reset(email); $("g-stat").textContent = T("재설정 메일을 보냈습니다. 메일함을 확인해주세요", "Reset email sent. Check your inbox"); }
      catch (e) { $("g-stat").textContent = FB_ERR[e && e.code] || T("메일 발송에 실패했습니다", "Failed to send the email"); }
    });
    $("g-back").addEventListener("click", () => {
      gateShow(false);
      if ($("g-stat")) $("g-stat").textContent = "";
      if (location.hash && location.hash !== "#home") location.hash = "#home";
    });
  }
  if ($("h-signin")) $("h-signin").addEventListener("click", () => { gateSetMode("signin"); gateShow(true); });
  if ($("h-join")) $("h-join").addEventListener("click", () => { gateSetMode("join"); gateShow(true); });
  if ($("h-logout")) $("h-logout").addEventListener("click", () => { if (window.MB) window.MB.signout(); });
  window.mbAuthChanged = () => { authUI(); setPage(); };
  authUI();

  /* ── 모바일 하단 탭 더보기 시트 ── */
  if ($("bmore")) {
    $("bmore").addEventListener("click", (e) => { e.stopPropagation(); $("bsheet").hidden = !$("bsheet").hidden; });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#bsheet") && !e.target.closest("#bmore")) $("bsheet").hidden = true;
    });
  }

  /* ── 장중 자동 갱신: 5분마다 data.js 재검증 → flowlive·news만 교체 ── */
  (function autoFresh() {
    let lastStamp = ((D.flowlive && D.flowlive.asof) || "") + "|" + (D.generated || "");
    const refetch = async () => {
      try {
        const r = await fetch("data.js", { cache: "no-cache" });
        if (!r.ok) return;
        const txt = await r.text();
        const m = txt.match(/window\.DASH_DATA\s*=\s*/);
        if (!m) return;
        const nd = JSON.parse(txt.slice(m.index + m[0].length).replace(/;\s*$/, ""));
        const stamp = ((nd.flowlive && nd.flowlive.asof) || "") + "|" + (nd.generated || "");
        if (stamp === lastStamp) return;
        lastStamp = stamp;
        D.flowlive = nd.flowlive;
        D.news = nd.news;
        const seg = document.querySelector("#flowseg button.on");
        renderFlow(seg ? seg.dataset.m : "kr");
        renderNews();
      } catch (e) {}
    };
    setTimeout(refetch, 4000);
    setInterval(refetch, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refetch(); });
  })();

  /* ── 라우팅 ── */
  function setPage() {
    const p = (location.hash || "#home").slice(1);
    const valid = ["home", "flow", "news", "paper", "pulse", "sketch", "deals"].includes(p) ? p : "home";
    document.querySelectorAll("nav a, #bsheet a").forEach((a) => a.classList.toggle("on", a.dataset.p === valid));
    document.querySelectorAll("main .page").forEach((s) => s.classList.toggle("on", s.id === "p-" + valid));
    if ($("bsheet")) $("bsheet").hidden = true;
    gateShow(GATED.includes(valid) && !member());
    const tape = $("tape");
    if (tape) tape.style.display = valid === "paper" ? "" : "none";
    if (valid === "paper") renderPaper();
    if (valid === "sketch") { skInit(); skLoad(() => {}); }
    if (valid === "deals") dealsInit();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", setPage);

  /* ── FLOWS: 외국인 선물 포지션 현황판 (D.ff 없으면 숨김) ── */
  function renderFF() {
    const box = $("ffpanel"), ff = D.ff;
    if (!box) return;
    if (!ff || !ff.series || !ff.stats) { box.hidden = true; return; }
    const st = ff.stats, td = ff.today || {}, ex = ff.expiry || {};
    const sg = (v, dp = 2) => v == null ? "-" : (v > 0 ? "+" : "") + Number(v).toFixed(dp);
    const sgi = (v) => v == null ? "-" : (v > 0 ? "+" : "") + comma(v);
    const cl = (v) => v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const md = (d) => d ? String(d).slice(5).replace("-", "/") : "-";
    const baseLbl = st.base_label === "순매도일" ? T("순매도일", "net-sell days") : T("전체 평균", "all days");
    const LV = {
      bull_strong: [T("강세 우위", "Bullish bias"),
        T(`외국인 선물 20일 누적 순매수가 과거 상위 10% 수준입니다. 2018년 이후 이 구간에서 KOSPI의 ${st.h}일 후 수익률은 평균 ${sg(st.mean)}%, 승률 ${st.win}% (n=${comma(st.n)}, ${baseLbl} ${sg(st.base_mean)}%·${st.base_win}%).`,
          `Foreign futures 20-day cumulative net buying is in the historical top 10%. Since 2018, the KOSPI returned ${sg(st.mean)}% on average over the next ${st.h} days from this zone, with a ${st.win}% win rate (n=${comma(st.n)}; ${baseLbl} ${sg(st.base_mean)}%, ${st.base_win}%).`)],
      favour: [T("단기 우호", "Short-term favourable"),
        T(`최근 5일 외국인 선물 순매수 우위. 과거 순매수일 이후 ${st.h}일 평균 ${sg(st.mean)}% (승률 ${st.win}%), 순매도일 ${sg(st.base_mean)}%.`,
          `Foreigners have been net buyers of futures over the last 5 days. Historically, the ${st.h}-day average after net-buy days was ${sg(st.mean)}% (win rate ${st.win}%), versus ${sg(st.base_mean)}% after net-sell days.`)],
      neutral: [T("중립", "Neutral"),
        T(`외국인 선물 포지션에 뚜렷한 쏠림이 없습니다. 참고용 기준선: ${st.h}일 평균 ${sg(st.base_mean)}%, 승률 ${st.base_win}%.`,
          `No clear skew in foreign futures positioning. Reference baseline: ${st.h}-day average ${sg(st.base_mean)}%, win rate ${st.base_win}%.`)],
      caution: [T("경계", "Caution"),
        T(`분기만기 이후 누적 순매도가 과거 하위 10% 수준입니다. 과거 이 구간 ${st.h}일 평균 ${sg(st.mean)}%, 승률 ${st.win}%` +
            (st.weak ? ". 단 통계적 유의성은 약해 하락 단정 근거는 아닙니다." : "."),
          `Cumulative net selling since the last quarterly expiry is in the historical bottom 10%. From this zone the ${st.h}-day average was ${sg(st.mean)}% with a ${st.win}% win rate` +
            (st.weak ? ". Statistical significance is weak, so this is not grounds to call a decline." : "."))],
    };
    const lvKey = LV[ff.level] ? ff.level : "neutral";
    const [lvName, lvMsg] = LV[lvKey];

    /* 레벨 라벨(영문 대문자 병기) */
    const LVEN = { bull_strong: "BULLISH", favour: "FAVOURABLE", neutral: "NEUTRAL", caution: "CAUTION" };
    const lvLabel = `<div class="ff-lvl ${lvKey}">${MBLANG === "ko" ? `${lvName} <span class="mono">${LVEN[lvKey]}</span>` : `<span class="mono">${LVEN[lvKey]}</span>`}</div>`;
    /* 지표 스택: 기존 렌더에 쓰던 실데이터(roll20·백분위·sum5·cume·판정)를 줄별 라벨+값으로 정돈 */
    const kv = (lbl, val) => `<div class="ff-ks-r"><span>${lbl}</span><b class="mono">${val}</b></div>`;
    const cntr = (v) => `<span class="${cl(v)}">${sgi(v)}</span> <small>${T("계약", "cntr")}</small>`;
    const kvRows = [];
    if (ff.roll20 != null) kvRows.push(kv(T("20일 누적 순매수", "20D cumulative net"), cntr(ff.roll20)));
    if (ff.roll20_pct != null) kvRows.push(kv(T("2018년 이후 백분위", "Percentile since 2018"), `${ff.roll20_pct}`));
    if (ff.sum5 != null) kvRows.push(kv(T("최근 5일 합계", "Last 5 days net"), cntr(ff.sum5)));
    if (ff.sum5 != null) kvRows.push(kv(T("최근 5일 우위", "5-day bias"), `<span class="${cl(ff.sum5)}">${ff.sum5 > 0 ? T("순매수 우위", "Net buying") : ff.sum5 < 0 ? T("순매도 우위", "Net selling") : T("균형", "Balanced")}</span>`));
    if (ff.cume != null) kvRows.push(kv(T("분기만기 후 누적", "Since quarterly expiry"), cntr(ff.cume)));
    kvRows.push(kv(T("판정", "Level"), `<span class="ff-ks-lv ${lvKey}">${lvName}</span>`));
    const cum20 = `<div class="ff-ks">${kvRows.join("")}</div>`;
    const rule = `<div class="ff-rule mini">${T("판정 기준: 백분위 90 이상이면 강세, 만기 후 누적이 하위 10%면 경계, 최근 5일 순매수 우위면 단기 우호, 그 외 중립.",
      "Level rule: percentile 90+ is bullish, post-expiry cumulative in the bottom 10% is caution, 5-day net buying is short-term favourable, otherwise neutral.")}</div>`;

    /* 반원 게이지: 바늘 = roll20 백분위 */
    const pct = ff.roll20_pct == null ? null : Math.max(0, Math.min(100, Number(ff.roll20_pct)));
    const top = pct == null
      ? `<div class="ff-top nog"><div class="ff-side">${lvLabel}<p class="ff-msg">${lvMsg}</p>${cum20}${rule}</div></div>`
      : (() => {
        const GX = 120, GY = 118, GR = 94, GW = 16;
        const pt = (p, r) => { const a = Math.PI * (1 - p / 100); return [GX + r * Math.cos(a), GY - r * Math.sin(a)]; };
        const f2 = (v) => v.toFixed(2);
        const arc = (p0, p1, r) => { const [x0, y0] = pt(p0, r), [x1, y1] = pt(p1, r); return `M${f2(x0)},${f2(y0)} A${r},${r} 0 0 1 ${f2(x1)},${f2(y1)}`; };
        const Z = [[0, 10, "#EA3943", "#F5606A"], [10, 60, "#64748B", "#F5A524"], [60, 90, "#A3E635", "#7EE04A"], [90, 100, "#3BE39A", "#16C784"]];
        const gap = 0.5;
        const defs = Z.map(([a, b, c0, c1], i) => {
          const [x0, y0] = pt(a, GR), [x1, y1] = pt(b, GR);
          return `<linearGradient id="ffz${i}" gradientUnits="userSpaceOnUse" x1="${f2(x0)}" y1="${f2(y0)}" x2="${f2(x1)}" y2="${f2(y1)}"><stop offset="0" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`;
        }).join("");
        const zones = Z.map(([a, b], i) =>
          `<path d="${arc(a === 0 ? 0 : a + gap, b === 100 ? 100 : b - gap, GR)}" stroke="url(#ffz${i})" stroke-width="${GW}" fill="none"/>`).join("");
        const ticks = [];
        for (let p = 0; p <= 100; p += 5) {
          const big = p % 10 === 0, [ax, ay] = pt(p, GR - GW / 2 - 4), [bx, by] = pt(p, GR - GW / 2 - (big ? 10 : 7));
          ticks.push(`<line x1="${f2(ax)}" y1="${f2(ay)}" x2="${f2(bx)}" y2="${f2(by)}" stroke="var(--line-strong)" stroke-width="${big ? 1.4 : 1}"/>`);
        }
        const lbls = [10, 60, 90].map((p) => { const [x, y] = pt(p, GR + GW / 2 + 8); return `<text x="${f2(x)}" y="${f2(y + 3)}" text-anchor="middle">${p}</text>`; }).join("");
        const deg = ((pct - 50) * 1.8).toFixed(1);
        return `<div class="ff-top">
          <div class="ff-g" style="--ffdeg:${deg}deg">
            <svg class="ff-gsvg" viewBox="0 0 240 132" role="img" aria-label="${T("외국인 선물 20일 누적 순매수 백분위", "Foreign futures 20D cumulative net buying percentile")} ${pct}">
              <defs>${defs}</defs>
              <path d="${arc(0, 100, GR)}" stroke="var(--tint2)" stroke-width="${GW + 8}" fill="none" stroke-linecap="round"/>
              ${zones}${ticks.join("")}
              <g class="ff-glbl">${lbls}</g>
              <g class="ff-ndl">
                <path d="M${GX - 4.5},${GY} L${GX - 1},${GY - GR + 6} L${GX + 1},${GY - GR + 6} L${GX + 4.5},${GY} Z" fill="var(--ink)"/>
              </g>
              <circle cx="${GX}" cy="${GY}" r="9" fill="var(--card)" stroke="var(--ink)" stroke-width="2.5"/>
              <circle cx="${GX}" cy="${GY}" r="3.5" class="ff-hub ${lvKey}"/>
            </svg>
            <div class="ff-gnum">
              <span class="ff-end mini">${T("순매도 쏠림", "Net short")}</span>
              <b class="mono">${pct}</b>
              <span class="ff-end r mini">${T("순매수 쏠림", "Net long")}</span>
            </div>
            <div class="ff-gcap mini">${T("과거 대비 백분위", "historical percentile")}</div>
            ${lvLabel}
          </div>
          <div class="ff-side">
            <div class="ff-what mini">${T("바늘 = 외국인 선물 20일 누적 순매수의 2018년 이후 백분위", "Needle = percentile of foreign futures 20-day cumulative net buying since 2018")}</div>
            <p class="ff-msg">${lvMsg}</p>
            ${rule}
          </div>
          ${cum20}
        </div>`;
      })();

    /* 2단 동기 차트: 위 KOSPI 라인, 아래 roll20 막대 (SVG 2개, 사이에 제목·범례) */
    const S = ff.series, n = S.length;
    const W = 680, L = 8, R = 56, T1 = 12, H1 = 124, H2 = 96, B = 20;
    const cw = (W - L - R) / Math.max(1, n);
    const px = (i) => L + (i + 0.5) * cw;
    const ks = S.map((r) => r.kospi).filter((v) => v != null);
    const kmn = Math.min(...ks), kmx = Math.max(...ks), ksp = kmx - kmn || 1;
    const ky = (v) => T1 + (1 - (v - kmn) / ksp) * (H1 - T1 - 6);
    let path = "", pen = false, firstX = null, lastX = null;
    S.forEach((r, i) => {
      if (r.kospi == null) { pen = false; return; }
      path += `${pen ? "L" : "M"}${px(i).toFixed(1)},${ky(r.kospi).toFixed(1)}`; pen = true;
      if (firstX == null) firstX = px(i); lastX = px(i);
    });
    const area = path && firstX != null ? `${path}L${lastX.toFixed(1)},${H1}L${firstX.toFixed(1)},${H1}Z` : "";
    const rmax = Math.max(1, ...S.map((r) => Math.abs(r.roll || 0)));
    const y0 = 4 + (H2 - 8) / 2, ry = (v) => y0 - (v / rmax) * ((H2 - 8) / 2);
    const bw = Math.max(0.6, cw * 0.72);
    const bars = S.map((r, i) => {
      const v = r.roll || 0, y = ry(v);
      return `<rect x="${(px(i) - bw / 2).toFixed(1)}" y="${Math.min(y, y0).toFixed(1)}" width="${bw.toFixed(2)}" height="${Math.max(0.5, Math.abs(y - y0)).toFixed(1)}" fill="${v >= 0 ? "#16C784" : "#EA3943"}"/>`;
    }).join("");
    const lastI = (() => { for (let i = n - 1; i >= 0; i--) if (S[i].kospi != null) return i; return -1; })();
    const tx = (x, y, s, a = "start", c = "") => `<text x="${x}" y="${y}" text-anchor="${a}"${c ? ` class="${c}"` : ""}>${s}</text>`;
    const kfmt = (v) => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k" : String(Math.round(v));
    const lastDot = lastI < 0 ? "" : (() => {
      const cx = px(lastI), cy = ky(S[lastI].kospi), ly = cy < T1 + 18 ? cy + 18 : cy - 10;
      return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" fill="#F2D27A" opacity=".22" class="ff-pulse"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="#F2D27A" stroke="#E8C35A" stroke-width="1.4"/>
        ${tx((cx - 8).toFixed(1), ly.toFixed(1), comma(Math.round(S[lastI].kospi)), "end", "ff-kv")}`;
    })();
    const rd0 = (r) => `${esc(r.d)} · KOSPI <b>${r.kospi == null ? "-" : comma(Math.round(r.kospi))}</b> · ${T("20일 누적", "20D cum.")} <b class="${cl(r.roll)}">${sgi(r.roll)}</b> · ${T("당일", "day")} <b class="${cl(r.f)}">${sgi(r.f)}</b>`;
    const chart = `<div class="ff-chart">
      <div class="ff-read mini mono" id="ffread">${rd0(S[n - 1])}</div>
      <div class="ff-ct"><span class="ff-ct-t">${T("KOSPI 종가", "KOSPI close")}</span></div>
      <svg id="ffsvg" class="ff-svg" viewBox="0 0 ${W} ${H1 + 2}">
        <defs>
          <linearGradient id="ffkl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#A8842E"/><stop offset="1" stop-color="#E8C35A"/></linearGradient>
          <linearGradient id="ffka" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E8C35A" stop-opacity=".24"/><stop offset="1" stop-color="#E8C35A" stop-opacity="0"/></linearGradient>
        </defs>
        <line x1="${L}" y1="${H1}" x2="${W - R}" y2="${H1}" stroke="var(--line)" stroke-width="1"/>
        ${[0, 1 / 3, 2 / 3, 1].map((f) => `<line class="ff-grid" x1="${L}" y1="${ky(kmn + ksp * f).toFixed(1)}" x2="${W - R}" y2="${ky(kmn + ksp * f).toFixed(1)}"/>`).join("")}
        ${tx(W - R + 6, ky(kmx) + 4, comma(Math.round(kmx)))}${tx(W - R + 6, ky(kmn) + 2, comma(Math.round(kmn)))}
        ${[1 / 3, 2 / 3].map((f) => tx(W - R + 6, (ky(kmn + ksp * f) + 3.5).toFixed(1), comma(Math.round(kmn + ksp * f)), "start", "ff-mid")).join("")}
        ${area ? `<path d="${area}" fill="url(#ffka)"/>` : ""}
        <path d="${path}" fill="none" stroke="url(#ffkl)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${lastDot}
        <line class="ffxh" x1="0" y1="0" x2="0" y2="${H1}" stroke="var(--ink2)" stroke-width="1" opacity="0"/>
      </svg>
      <div class="ff-ct">
        <span class="ff-ct-t">${T("외국인 선물 20일 누적 순매수 (계약)", "Foreign futures 20D cumulative net buying (contracts)")}</span>
        <span class="ff-leg"><span class="ff-chip up"><i></i>${T("순매수 우위", "net buying")}</span><span class="ff-chip dn"><i></i>${T("순매도 우위", "net selling")}</span></span>
      </div>
      <svg id="ffsvg2" class="ff-svg" viewBox="0 0 ${W} ${H2 + B}">
        ${bars}
        <line x1="${L}" y1="${y0}" x2="${W - R}" y2="${y0}" stroke="var(--mut)" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>
        ${tx(W - R + 6, 12, "+" + kfmt(rmax))}${tx(W - R + 6, y0 + 4, "0")}${tx(W - R + 6, H2 - 2, "-" + kfmt(rmax))}
        ${tx(L, H2 + B - 4, esc(S[0].d))}${tx(W - R, H2 + B - 4, esc(S[n - 1].d), "end")}
        <line class="ffxh" x1="0" y1="0" x2="0" y2="${H2}" stroke="var(--ink2)" stroke-width="1" opacity="0"/>
      </svg></div>`;

    const flowCell = (lbl, v, extra = "") =>
      `<div class="ff-tc"><span class="mini">${lbl}</span><span><b class="mono ${cl(v)}">${MBLANG === "ko" ? sgi(v) : (v == null ? "-" : (v > 0 ? "+" : "") + comma(v / 10, 1))}</b><span class="mini"> ${T("억", "bn KRW")}${extra}</span></span></div>`;
    const today = `<div class="ff-today"><div class="ff-tc ff-th"><span class="mini">${T("당일 외국인", "Foreigners today")}</span></div>
      ${flowCell(T("현물", "Spot"), td.spot)}
      ${flowCell(T("선물", "Futures"), td.fut_krw, ` (<span class="mono ${cl(td.fut_cntr)}">${sgi(td.fut_cntr)}</span>${T("계약", " cntr")})`)}
      ${flowCell(T("콜", "Calls"), td.call)}
      ${flowCell(T("풋", "Puts"), td.put)}</div>`;

    const chip = (lbl, dd, d) => d ? `<span class="ff-exp mono">${lbl} D-${dd} · ${md(d)}</span>` : "";
    box.innerHTML = `
      <div class="ff-head">
        <span class="ff-title">${T("KOSPI200 선물", "KOSPI200 futures")} <span class="mono">${T("외국인", "foreigners")}</span></span>
        <span class="mini mono">${esc(ff.asof || "")}</span>
        <span class="ff-exps">${chip(T("옵션만기", "Opt. expiry"), ex.dday, ex.next)}${chip(T("동시만기", "Quad witching"), ex.q_dday, ex.next_q)}</span>
        <span class="itip" tabindex="0" role="button" aria-label="Notes"><span class="itip-c">${T("포지션은 일별 순매수 누적 추정치(KRX는 투자자별 미결제약정 미공개). 과거 통계는 2018~2026 표본이며 미래 수익을 보장하지 않습니다. 강세 신호는 2021~2023 횡보장에서 유효하지 않았습니다.",
        "Positions are estimates built by accumulating daily net buying (KRX does not publish open interest by investor type). Historical statistics use a 2018~2026 sample and do not guarantee future returns. The bullish signal did not work in the 2021~2023 range-bound market.")}</span></span>
      </div>
      ${top}
      ${chart}
      ${today}`;
    box.hidden = false;
    if ($("ffsec")) $("ffsec").hidden = false;

    /* 게이지 바늘: 패널이 처음 보일 때 1회 스윕 */
    const g = box.querySelector(".ff-g");
    if (g) {
      const go = () => requestAnimationFrame(() => requestAnimationFrame(() => g.classList.add("on")));
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); go(); } });
        io.observe(g);
      } else go();
    }

    /* 호버: 두 차트 공통 세로선 + 상단 판독줄 */
    const svgs = [$("ffsvg"), $("ffsvg2")], rd = $("ffread"), def = rd.innerHTML;
    const xhs = box.querySelectorAll(".ffxh");
    svgs.forEach((svg) => {
      svg.addEventListener("pointermove", (e) => {
        const rc = svg.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width * W;
        const i = Math.max(0, Math.min(n - 1, Math.floor((x - L) / cw)));
        xhs.forEach((xh) => { xh.setAttribute("x1", px(i)); xh.setAttribute("x2", px(i)); xh.setAttribute("opacity", "0.5"); });
        rd.innerHTML = rd0(S[i]);
      });
      svg.addEventListener("pointerleave", () => { xhs.forEach((xh) => xh.setAttribute("opacity", "0")); rd.innerHTML = def; });
    });
  }
  try { renderFF(); } catch (e) { console.warn("ff", e); if ($("ffsec")) $("ffsec").hidden = true; }

  renderFlow("kr");
  renderNews();
  renderPulse("us");
  try { renderBuzz(); } catch (e) { console.warn("buzz", e); }
  if (P.length) renderPaper();
  setPage();
})();
