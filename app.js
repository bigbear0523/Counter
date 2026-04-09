/**
 * 声掛けカウンター — app.js
 *
 * 郵便局窓口の営業活動を日次でカウントし、
 * ファネル型の転換率・トレンド・月間実績を見える化する。
 * データは localStorage に保存。顧客PIIは一切含まない。
 */

/* ================================================================
   定数・設定
   ================================================================ */

const STORAGE_KEY = "solicitation-counter-data";
const CURRENT_VERSION = 3;

/** 営業フロー順に定義 */
const FIELDS = [
  { key: "approaches",    label: "声掛け",     color: "#2563eb", desc: "最初の一声をかけた件数" },
  { key: "conversations", label: "会話化",     color: "#0891b2", desc: "声掛け後、少し会話が続いた件数" },
  { key: "needs",         label: "ニーズ把握", color: "#7c3aed", desc: "悩みや状況を少しでも聞けた件数" },
  { key: "proposals",     label: "提案実施",   color: "#c026d3", desc: "状況に合わせて説明した件数" },
  { key: "documents",     label: "資料渡し",   color: "#f59e0b", desc: "持ち帰り資料を渡した件数" },
  { key: "appointments",  label: "次回アポ",   color: "#8b5cf6", desc: "次回接点の約束ができた件数" },
  { key: "contracts",     label: "成約",       color: "#10b981", desc: "申込や具体的手続きに進んだ件数" },
  { key: "rejections",    label: "断り",       color: "#ef4444", desc: "今回は進まなかった件数" },
];

const TREND_FIELDS = FIELDS.filter(f =>
  ["approaches", "conversations", "proposals", "contracts"].includes(f.key)
);

const FUNNEL_KEYS = ["approaches", "conversations", "needs", "proposals", "contracts", "appointments"];
const FUNNEL_FIELDS = FUNNEL_KEYS.map(k => FIELDS.find(f => f.key === k));
const FUNNEL_DENOM = {
  conversations: "approaches", needs: "conversations", proposals: "needs",
  contracts: "proposals", appointments: "proposals",
};

/** 断り理由分類 */
const REJECT_REASONS = [
  { key: "time",          label: "時間がない" },
  { key: "noInterest",    label: "興味がない" },
  { key: "alreadyJoined", label: "既加入" },
  { key: "familyConsult", label: "家族相談" },
  { key: "badTiming",     label: "今はタイミングでない" },
  { key: "other",         label: "その他" },
];

/** 商品カテゴリ分類 */
const PRODUCT_CATEGORIES = [
  { key: "nisa",        label: "NISA" },
  { key: "insurance",   label: "保険" },
  { key: "cancer",      label: "がん保険" },
  { key: "education",   label: "学資" },
  { key: "inheritance", label: "相続" },
  { key: "savings",     label: "貯蓄" },
  { key: "other",       label: "その他" },
];

function emptyDay() {
  return { approaches: 0, conversations: 0, needs: 0, proposals: 0,
           documents: 0, appointments: 0, contracts: 0, rejections: 0 };
}

function emptyRejectReasons() {
  return { time: 0, noInterest: 0, alreadyJoined: 0, familyConsult: 0, badTiming: 0, other: 0 };
}

function emptyProductCategories() {
  return { nisa: 0, insurance: 0, cancer: 0, education: 0, inheritance: 0, savings: 0, other: 0 };
}

/* ── ユーティリティ ──────────────────────────────── */

function todayStr() { return new Date().toISOString().slice(0, 10); }
function thisMonthStr() { return todayStr().slice(0, 7); }

function shiftDate(dateStr, delta) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().slice(0, 10);
}

function shiftMonth(monthStr, delta) {
  const d = new Date(monthStr + "-01T00:00:00");
  d.setMonth(d.getMonth() + delta);
  return d.toISOString().slice(0, 7);
}

function shortDate(dateStr) {
  const [, m, d] = dateStr.split("-");
  return `${parseInt(m)}/${parseInt(d)}`;
}

function safeRate(numerator, denominator) {
  if (!denominator || denominator === 0) return null;
  return (numerator / denominator) * 100;
}

function fmtRate(rate) {
  return rate !== null ? rate.toFixed(1) + "%" : "--";
}

/** オブジェクトの値合計 */
function sumValues(obj) {
  return Object.values(obj).reduce((a, b) => a + (b || 0), 0);
}

/* ================================================================
   Storage
   ================================================================ */

const Storage = {
  _data: null,

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this._data = raw ? JSON.parse(raw) : { version: CURRENT_VERSION, days: {}, memos: {} };
    } catch {
      this._data = { version: CURRENT_VERSION, days: {}, memos: {} };
    }
    this._migrate();
    return this._data;
  },

  _migrate() {
    if (!this._data.memos) this._data.memos = {};

    for (const [, day] of Object.entries(this._data.days)) {
      // 主要フィールド補完
      const base = emptyDay();
      for (const key of Object.keys(base)) {
        if (day[key] === undefined) day[key] = 0;
      }
      // 断り理由補完
      if (!day.rejectReasons) day.rejectReasons = emptyRejectReasons();
      else {
        const rr = emptyRejectReasons();
        for (const k of Object.keys(rr)) { if (day.rejectReasons[k] === undefined) day.rejectReasons[k] = 0; }
      }
      // 商品カテゴリ補完
      if (!day.productCategories) day.productCategories = emptyProductCategories();
      else {
        const pc = emptyProductCategories();
        for (const k of Object.keys(pc)) { if (day.productCategories[k] === undefined) day.productCategories[k] = 0; }
      }
    }

    if (this._data.version < CURRENT_VERSION) {
      this._data.version = CURRENT_VERSION;
      this.save();
    }
  },

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this._data));
  },

  _ensureDay(dateStr) {
    if (!this._data.days[dateStr]) {
      this._data.days[dateStr] = { ...emptyDay(), rejectReasons: emptyRejectReasons(), productCategories: emptyProductCategories() };
    }
    const d = this._data.days[dateStr];
    if (!d.rejectReasons) d.rejectReasons = emptyRejectReasons();
    if (!d.productCategories) d.productCategories = emptyProductCategories();
  },

  getDay(dateStr) {
    const day = this._data.days[dateStr];
    if (day) return { ...emptyDay(), ...day, rejectReasons: { ...emptyRejectReasons(), ...(day.rejectReasons || {}) }, productCategories: { ...emptyProductCategories(), ...(day.productCategories || {}) } };
    return { ...emptyDay(), rejectReasons: emptyRejectReasons(), productCategories: emptyProductCategories() };
  },

  increment(dateStr, field, delta) {
    this._ensureDay(dateStr);
    const val = this._data.days[dateStr][field] + delta;
    this._data.days[dateStr][field] = Math.max(0, val);
    this.save();
    return this._data.days[dateStr][field];
  },

  incrementDetail(dateStr, group, field, delta) {
    this._ensureDay(dateStr);
    const val = (this._data.days[dateStr][group][field] || 0) + delta;
    this._data.days[dateStr][group][field] = Math.max(0, val);
    this.save();
    return this._data.days[dateStr][group][field];
  },

  getRange(startDate, endDate) {
    const result = [];
    let cur = startDate;
    while (cur <= endDate) {
      result.push({ date: cur, ...this.getDay(cur) });
      cur = shiftDate(cur, 1);
    }
    return result;
  },

  getMonthSummary(yearMonth) {
    const totals = emptyDay();
    const rrTotals = emptyRejectReasons();
    const pcTotals = emptyProductCategories();
    let activeDays = 0;

    for (const [date, day] of Object.entries(this._data.days)) {
      if (!date.startsWith(yearMonth)) continue;
      const hasActivity = FIELDS.some(f => (day[f.key] || 0) > 0);
      if (hasActivity) activeDays++;
      for (const f of FIELDS) totals[f.key] += day[f.key] || 0;
      if (day.rejectReasons) for (const k of Object.keys(rrTotals)) rrTotals[k] += day.rejectReasons[k] || 0;
      if (day.productCategories) for (const k of Object.keys(pcTotals)) pcTotals[k] += day.productCategories[k] || 0;
    }

    return { totals, activeDays, rrTotals, pcTotals };
  },

  getMonthMemos(yearMonth) {
    const result = [];
    for (const [date, memo] of Object.entries(this._data.memos)) {
      if (date.startsWith(yearMonth) && memo.trim()) result.push({ date, memo });
    }
    return result.sort((a, b) => a.date.localeCompare(b.date));
  },

  getMemo(dateStr) { return this._data.memos[dateStr] || ""; },

  setMemo(dateStr, text) {
    if (text.trim()) this._data.memos[dateStr] = text.trim();
    else delete this._data.memos[dateStr];
    this.save();
  },

  exportJSON() { return JSON.stringify(this._data, null, 2); },

  reset() {
    this._data = { version: CURRENT_VERSION, days: {}, memos: {} };
    this.save();
  },
};

/* ================================================================
   ChartManager
   ================================================================ */

const ChartManager = {
  _chart: null,

  init(canvas) {
    try {
      if (this._chart) this._chart.destroy();
      const ctx = canvas.getContext("2d");
      if (!ctx) { this._chart = null; return; }
      this._chart = new Chart(canvas, {
        type: "line", data: { labels: [], datasets: [] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { mode: "index", intersect: false },
          plugins: { legend: { position: "bottom", labels: { boxWidth: 12, padding: 12, font: { size: 12 } } } },
          scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } }, x: { ticks: { font: { size: 11 } } } },
          elements: { line: { tension: 0.3, borderWidth: 2 }, point: { radius: 3, hoverRadius: 5 } },
        },
      });
    } catch (e) { console.warn("Chart init failed:", e); this._chart = null; }
  },

  update(rangeData, fields) {
    if (!this._chart) return;
    try {
      this._chart.data.labels = rangeData.map(d => shortDate(d.date));
      this._chart.data.datasets = fields.map(f => ({
        label: f.label, data: rangeData.map(d => d[f.key]),
        borderColor: f.color, backgroundColor: f.color + "22", fill: false,
      }));
      this._chart.update();
    } catch (e) { console.warn("Chart update failed:", e); }
  },
};

/* ================================================================
   UI
   ================================================================ */

const UI = {
  currentDate: todayStr(),
  currentMonth: thisMonthStr(),
  currentPeriod: 7,

  init() {
    Storage.load();

    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
    });

    document.getElementById("btn-prev-day").addEventListener("click", () => this.navigateDate(-1));
    document.getElementById("btn-next-day").addEventListener("click", () => this.navigateDate(1));
    document.getElementById("btn-today").addEventListener("click", () => {
      this.currentDate = todayStr();
      this.renderCounterScreen();
    });
    document.getElementById("date-picker").addEventListener("change", (e) => {
      if (e.target.value) { this.currentDate = e.target.value; this.renderCounterScreen(); }
    });

    document.querySelectorAll(".period-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        this.currentPeriod = parseInt(btn.dataset.days);
        document.querySelectorAll(".period-btn").forEach(b => b.classList.remove("period-btn--active"));
        btn.classList.add("period-btn--active");
        this.renderTrendChart();
      });
    });

    document.getElementById("btn-prev-month").addEventListener("click", () => this.navigateMonth(-1));
    document.getElementById("btn-next-month").addEventListener("click", () => this.navigateMonth(1));
    document.getElementById("month-picker").addEventListener("change", (e) => {
      if (e.target.value) { this.currentMonth = e.target.value; this.renderMonthlySummary(); }
    });

    document.getElementById("btn-export").addEventListener("click", () => this.handleExport());
    document.getElementById("btn-reset").addEventListener("click", () => this.handleReset());

    // 折りたたみトグル
    document.querySelectorAll(".detail-toggle").forEach(btn => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.target);
        const isOpen = !target.classList.contains("hidden");
        target.classList.toggle("hidden", isOpen);
        btn.classList.toggle("detail-toggle--open", !isOpen);
      });
    });

    this.renderCounterScreen();
  },

  switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("tab-btn--active"));
    document.querySelector(`[data-tab="${tabName}"]`).classList.add("tab-btn--active");
    document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
    document.getElementById(`screen-${tabName}`).classList.remove("hidden");
    if (tabName === "trend") this.renderTrendChart();
    if (tabName === "summary") this.renderMonthlySummary();
  },

  /* ── カウンター画面 ────────────────────────── */

  renderCounterScreen() {
    document.getElementById("date-picker").value = this.currentDate;
    this.renderCounters();
    this.updateRates();
    this.renderMemo();
    this.renderRejectReasons();
    this.renderProductCategories();
  },

  renderCounters() {
    const day = Storage.getDay(this.currentDate);
    const list = document.getElementById("counter-list");
    list.innerHTML = FIELDS.map(f => `
      <div class="counter-row">
        <div class="counter-label">
          <span class="counter-dot counter-dot--${f.key}"></span>
          <div class="counter-label-text">
            <span class="counter-name">${f.label}</span>
            <span class="counter-desc">${f.desc}</span>
          </div>
        </div>
        <button class="counter-btn counter-btn-minus" data-field="${f.key}" data-delta="-1">&minus;</button>
        <span class="counter-value" id="val-${f.key}">${day[f.key]}</span>
        <button class="counter-btn counter-btn-plus" data-field="${f.key}" data-delta="1">&plus;</button>
      </div>
    `).join("");

    list.querySelectorAll(".counter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const field = btn.dataset.field;
        const delta = parseInt(btn.dataset.delta);
        const newVal = Storage.increment(this.currentDate, field, delta);
        document.getElementById(`val-${field}`).textContent = newVal;
        this.updateRates();
        if (field === "rejections") this.renderRejectReasons();
      });
    });
  },

  updateRates() {
    const d = Storage.getDay(this.currentDate);
    const rates = [
      { id: "rate-conversation", val: safeRate(d.conversations, d.approaches) },
      { id: "rate-needs",        val: safeRate(d.needs, d.conversations) },
      { id: "rate-proposal",     val: safeRate(d.proposals, d.needs) },
      { id: "rate-appointment",  val: safeRate(d.appointments, d.proposals) },
      { id: "rate-contract",     val: safeRate(d.contracts, d.proposals) },
    ];
    for (const r of rates) document.getElementById(r.id).textContent = fmtRate(r.val);
  },

  /* ── 断り理由 ──────────────────────────────── */

  renderRejectReasons() {
    const day = Storage.getDay(this.currentDate);
    const rr = day.rejectReasons;
    const rrTotal = sumValues(rr);
    const rejCount = day.rejections;

    const container = document.getElementById("reject-reasons-list");
    container.innerHTML = REJECT_REASONS.map(r => `
      <div class="detail-row">
        <span class="detail-row-label">${r.label}</span>
        <button class="detail-btn detail-btn-minus" data-group="rejectReasons" data-field="${r.key}" data-delta="-1">&minus;</button>
        <span class="detail-row-value" id="rr-${r.key}">${rr[r.key]}</span>
        <button class="detail-btn detail-btn-plus" data-group="rejectReasons" data-field="${r.key}" data-delta="1">&plus;</button>
      </div>
    `).join("");

    // 件数比較
    const compare = document.getElementById("reject-compare");
    compare.innerHTML = `断り件数：<strong>${rejCount}</strong>件 / 理由記録合計：<strong>${rrTotal}</strong>件`;

    const warn = document.getElementById("reject-warn");
    if (rejCount !== rrTotal && (rejCount > 0 || rrTotal > 0)) {
      warn.textContent = "断り件数と理由記録件数に差があります。必要に応じて詳細記録を補完してください。";
      warn.classList.remove("hidden");
    } else {
      warn.classList.add("hidden");
    }

    container.querySelectorAll(".detail-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const newVal = Storage.incrementDetail(this.currentDate, btn.dataset.group, btn.dataset.field, parseInt(btn.dataset.delta));
        document.getElementById(`rr-${btn.dataset.field}`).textContent = newVal;
        this.renderRejectReasons();
      });
    });
  },

  /* ── 商品カテゴリ ──────────────────────────── */

  renderProductCategories() {
    const day = Storage.getDay(this.currentDate);
    const pc = day.productCategories;

    const container = document.getElementById("product-categories-list");
    container.innerHTML = PRODUCT_CATEGORIES.map(c => `
      <div class="detail-row">
        <span class="detail-row-label">${c.label}</span>
        <button class="detail-btn detail-btn-minus" data-group="productCategories" data-field="${c.key}" data-delta="-1">&minus;</button>
        <span class="detail-row-value" id="pc-${c.key}">${pc[c.key]}</span>
        <button class="detail-btn detail-btn-plus" data-group="productCategories" data-field="${c.key}" data-delta="1">&plus;</button>
      </div>
    `).join("");

    container.querySelectorAll(".detail-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const newVal = Storage.incrementDetail(this.currentDate, btn.dataset.group, btn.dataset.field, parseInt(btn.dataset.delta));
        document.getElementById(`pc-${btn.dataset.field}`).textContent = newVal;
      });
    });
  },

  renderMemo() {
    document.getElementById("daily-memo").value = Storage.getMemo(this.currentDate);
  },

  saveMemo() {
    Storage.setMemo(this.currentDate, document.getElementById("daily-memo").value);
  },

  navigateDate(delta) {
    this.saveMemo();
    this.currentDate = shiftDate(this.currentDate, delta);
    this.renderCounterScreen();
  },

  /* ── トレンド画面 ──────────────────────────── */

  renderTrendChart() {
    const endDate = todayStr();
    const startDate = shiftDate(endDate, -(this.currentPeriod - 1));
    const rangeData = Storage.getRange(startDate, endDate);

    const msg = document.getElementById("trend-message");
    const daysWithData = rangeData.filter(d => FIELDS.some(f => d[f.key] > 0)).length;

    if (daysWithData <= 1) {
      msg.textContent = "データが少ないため、トレンドは今後見やすくなります";
      msg.classList.remove("hidden");
    } else {
      msg.classList.add("hidden");
    }

    setTimeout(() => {
      const canvas = document.getElementById("trend-chart");
      if (!ChartManager._chart) ChartManager.init(canvas);
      ChartManager.update(rangeData, TREND_FIELDS);
    }, 0);
  },

  /* ── 月間まとめ画面 ────────────────────────── */

  renderMonthlySummary() {
    document.getElementById("month-picker").value = this.currentMonth;

    const { totals, activeDays, rrTotals, pcTotals } = Storage.getMonthSummary(this.currentMonth);
    const t = totals;

    // ── ファネル ──
    const funnelHTML = FUNNEL_FIELDS.map(f => {
      const count = t[f.key];
      const denomKey = FUNNEL_DENOM[f.key];
      const rate = denomKey ? safeRate(count, t[denomKey]) : null;
      const widthPct = t.approaches > 0 ? Math.max(20, (count / t.approaches) * 100) : 100;
      return `
        <div class="funnel-row">
          <div class="funnel-bar" style="width:${widthPct}%;background:${f.color}20;border-left:4px solid ${f.color}">
            <span class="funnel-label">${f.label}</span>
            <span class="funnel-count" style="color:${f.color}">${count}</span>
          </div>
          ${rate !== null ? `<span class="funnel-rate">${rate.toFixed(1)}%</span>` : ""}
        </div>`;
    }).join("");

    // ── 重要指標 ──
    const metrics = [
      { label: "会話化率",     val: fmtRate(safeRate(t.conversations, t.approaches)), cls: "" },
      { label: "ニーズ把握率", val: fmtRate(safeRate(t.needs, t.conversations)),      cls: "" },
      { label: "提案化率",     val: fmtRate(safeRate(t.proposals, t.needs)),           cls: "" },
      { label: "アポ率",       val: fmtRate(safeRate(t.appointments, t.proposals)),    cls: "--purple" },
      { label: "成約率",       val: fmtRate(safeRate(t.contracts, t.proposals)),       cls: "--success" },
      { label: "稼働日数",     val: activeDays + "日",                                 cls: "" },
      { label: "日平均声掛け", val: activeDays > 0 ? (t.approaches / activeDays).toFixed(1) : "--", cls: "--primary" },
      { label: "日平均提案",   val: activeDays > 0 ? (t.proposals / activeDays).toFixed(1) : "--",  cls: "" },
      { label: "日平均成約",   val: activeDays > 0 ? (t.contracts / activeDays).toFixed(1) : "--",  cls: "--success" },
    ];
    const metricsHTML = metrics.map(m => `
      <div class="summary-card">
        <span class="summary-card-label">${m.label}</span>
        <span class="summary-card-value summary-card-value${m.cls}">${m.val}</span>
      </div>
    `).join("");

    const subHTML = `
      <div class="summary-card">
        <span class="summary-card-label">資料渡し</span>
        <span class="summary-card-value summary-card-value--warning">${t.documents}</span>
      </div>
      <div class="summary-card">
        <span class="summary-card-label">断り</span>
        <span class="summary-card-value summary-card-value--danger">${t.rejections}</span>
      </div>
    `;

    // ── 断り理由集計 ──
    const rrSum = sumValues(rrTotals);
    const rrMax = Math.max(...Object.values(rrTotals), 1);
    const rrHTML = rrSum > 0 ? `
      <div class="section-title">断り理由集計（合計 ${rrSum}件）</div>
      <div class="bar-list">
        ${REJECT_REASONS.map(r => {
          const cnt = rrTotals[r.key];
          const pct = (cnt / rrMax) * 100;
          return `<div class="bar-list-row">
            <span class="bar-list-label">${r.label}</span>
            <div class="bar-list-track"><div class="bar-list-fill bar-list-fill--danger" style="width:${pct}%"></div></div>
            <span class="bar-list-count">${cnt}</span>
          </div>`;
        }).join("")}
      </div>
      ${this._rejectComment(rrTotals, rrSum)}` : "";

    // ── 商品カテゴリ集計 ──
    const pcSum = sumValues(pcTotals);
    const pcMax = Math.max(...Object.values(pcTotals), 1);
    const pcHTML = pcSum > 0 ? `
      <div class="section-title">商品カテゴリ集計（合計 ${pcSum}件）</div>
      <div class="bar-list">
        ${PRODUCT_CATEGORIES.map(c => {
          const cnt = pcTotals[c.key];
          const pct = (cnt / pcMax) * 100;
          return `<div class="bar-list-row">
            <span class="bar-list-label">${c.label}</span>
            <div class="bar-list-track"><div class="bar-list-fill bar-list-fill--primary" style="width:${pct}%"></div></div>
            <span class="bar-list-count">${cnt}</span>
          </div>`;
        }).join("")}
      </div>
      ${this._productComment(pcTotals)}` : "";

    // ── メモ一覧 ──
    const memos = Storage.getMonthMemos(this.currentMonth);
    const memosHTML = memos.length > 0
      ? `<div class="section-title">メモ一覧</div>
         <div class="memo-list">${memos.map(m => `
           <div class="memo-list-item">
             <span class="memo-list-date">${shortDate(m.date)}</span>
             <span class="memo-list-text">${this._escapeHTML(m.memo)}</span>
           </div>`).join("")}</div>` : "";

    document.getElementById("summary-content").innerHTML = `
      <div class="section-title">月間ファネル</div>
      <div class="funnel-container">${funnelHTML}</div>
      <div class="section-title">重要指標</div>
      <div class="summary-cards">${metricsHTML}</div>
      <div class="summary-cards">${subHTML}</div>
      ${rrHTML}
      ${pcHTML}
      ${memosHTML}
    `;
  },

  /** 断り理由の簡易コメント */
  _rejectComment(rr, total) {
    if (total < 3) return "";
    const sorted = REJECT_REASONS.map(r => ({ ...r, cnt: rr[r.key] })).sort((a, b) => b.cnt - a.cnt);
    const top = sorted[0];
    if (top.cnt === 0) return "";

    const comments = {
      time:          "声掛けタイミングの見直し余地があります",
      noInterest:    "最初の一言や切り口を変えてみる余地があります",
      alreadyJoined: "既加入者への追加提案や見直し提案の切り口が有効かもしれません",
      familyConsult: "持ち帰り資料や再接点導線の改善余地があります",
      badTiming:     "次回接点の仕組みづくりが有効かもしれません",
      other:         "",
    };
    const msg = comments[top.key];
    if (!msg) return "";
    return `<p class="insight-comment">「${top.label}」が最多です。${msg}</p>`;
  },

  /** 商品カテゴリの簡易コメント */
  _productComment(pc) {
    const sorted = PRODUCT_CATEGORIES.map(c => ({ ...c, cnt: pc[c.key] })).sort((a, b) => b.cnt - a.cnt);
    const top = sorted[0];
    if (!top || top.cnt === 0) return "";
    return `<p class="insight-comment">「${top.label}」の反応が多く見られます</p>`;
  },

  _escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  },

  navigateMonth(delta) {
    this.currentMonth = shiftMonth(this.currentMonth, delta);
    this.renderMonthlySummary();
  },

  /* ── エクスポート・リセット ────────────────── */

  handleExport() {
    const json = Storage.exportJSON();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `solicitation-counter-${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast("エクスポートしました");
  },

  handleReset() {
    const overlay = document.createElement("div");
    overlay.className = "dialog-overlay";
    overlay.innerHTML = `
      <div class="dialog">
        <div class="dialog-title">データリセット</div>
        <div class="dialog-message">すべてのカウントデータとメモを削除します。この操作は取り消せません。</div>
        <div class="dialog-actions">
          <button class="btn btn-secondary" id="dialog-cancel">キャンセル</button>
          <button class="btn btn-danger" id="dialog-confirm">リセット</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector("#dialog-cancel").addEventListener("click", () => overlay.remove());
    overlay.querySelector("#dialog-confirm").addEventListener("click", () => {
      Storage.reset();
      overlay.remove();
      this.renderCounterScreen();
      this.showToast("データをリセットしました");
    });
    overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  },

  showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 2000);
  },
};

/* ================================================================
   起動
   ================================================================ */

document.addEventListener("DOMContentLoaded", () => {
  UI.init();
  document.getElementById("daily-memo").addEventListener("blur", () => UI.saveMemo());
  document.getElementById("date-picker").addEventListener("focus", () => UI.saveMemo());
  document.getElementById("btn-today").addEventListener("click", () => UI.saveMemo());
});
