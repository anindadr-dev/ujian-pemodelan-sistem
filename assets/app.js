/* ==========================================================================
   Sistemika — Ujian Pemodelan & Berpikir Sistem TI5003
   Application logic (vanilla JS, no external dependencies)
   ========================================================================== */

(function () {
  "use strict";

  const BANK = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
  const BY_ID = new Map(BANK.map((question) => [question.id, question]));
  const LETTERS = ["A", "B", "C", "D", "E"];

  const STORAGE_KEYS = {
    active: "sistemika.active-session.v1",
    history: "sistemika.history.v1",
    prefs: "sistemika.prefs.v1",
  };

  const MAX_HISTORY = 20;
  const MOBILE_QUERY = "(max-width: 1024px)";
  const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

  const RUMPUN_DEFS = [
    {
      id: "materi",
      key: "Materi Kerangka",
      tag: "Rumpun 1",
      label: "Materi Kerangka",
      displayLabel: "Rumpun 1 · Materi Kerangka",
      title: "Kerangka metodologi",
      desc: "Konsep multi-, meta-, dan hybrid methodology; kerangka UIMDF; konfigurasi integrasi; sampai domain pengujian.",
      tone: "pine",
      categories: ["A", "B", "C"],
    },
    {
      id: "review",
      key: "Review 10 Paper SSM",
      tag: "Rumpun 2",
      label: "Review 10 Paper SSM",
      displayLabel: "Rumpun 2 · Review 10 Paper SSM",
      title: "Review 10 paper SSM",
      desc: "Membaca kritis sepuluh paper, dari Chen (2016) sampai Cardoso-Grilo dkk. (2019), termasuk batas klaim tiap studi.",
      tone: "clay",
      categories: ["D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"],
    },
    {
      id: "hard",
      key: "Hard System Methodology",
      tag: "Rumpun 3",
      label: "Hard System Methodology",
      displayLabel: "Rumpun 3 · Hard System Methodology",
      title: "Hard System Methodology",
      desc: "Materi tambahan: kesesuaian pendekatan hard, optimisasi LP/MILP, simulasi, dan kritiknya untuk masalah tak terstruktur.",
      tone: "gold",
      categories: ["O"],
    },
  ];

  const RUMPUN_BY_ID = new Map(RUMPUN_DEFS.map((rumpun) => [rumpun.id, rumpun]));

  const state = {
    screen: "home",
    categoryInfo: new Map(),
    history: [],
    prefs: { scope: "all", count: "all", timer: "0", shuffle: false },
    session: null,
    currentResult: null,
    reviewFilter: "all",
    navOpen: false,
    dialog: null,
    isFinishing: false,
    timerId: null,
    toastTimer: null,
  };

  const els = {};

  /* ------------------------------------------------------------------
     Small utilities
     ------------------------------------------------------------------ */

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&": return "&amp;";
        case "<": return "&lt;";
        case ">": return "&gt;";
        case '"': return "&quot;";
        case "'": return "&#39;";
        default: return character;
      }
    });
  }

  function icon(name, extraClass) {
    return `<svg class="icon${extraClass ? " " + extraClass : ""}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  }

  function pad2(number) {
    return String(number).padStart(2, "0");
  }

  function shuffleArray(list) {
    for (let index = list.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [list[index], list[randomIndex]] = [list[randomIndex], list[index]];
    }
    return list;
  }

  function prefersReducedMotion() {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  }

  function scrollBehavior() {
    return prefersReducedMotion() ? "auto" : "smooth";
  }

  function formatClock(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) return `${hours}:${pad2(minutes)}:${pad2(secs)}`;
    return `${pad2(minutes)}:${pad2(secs)}`;
  }

  function formatDurationWords(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const parts = [];
    if (hours > 0) parts.push(`${hours} jam`);
    if (minutes > 0) parts.push(`${minutes} menit`);
    if (secs > 0 || parts.length === 0) parts.push(`${secs} detik`);
    return parts.join(" ");
  }

  function dateTimeFormatter() {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (error) {
      return null;
    }
  }

  const dateFormatter = dateTimeFormatter();

  function formatDateTime(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";
    if (dateFormatter) return dateFormatter.format(date);
    return date.toLocaleString();
  }

  function difficultyClass(difficulty) {
    return String(difficulty || "").toLowerCase() === "mudah"
      ? "mudah"
      : String(difficulty || "").toLowerCase() === "sulit"
        ? "sulit"
        : "sedang";
  }

  /* ------------------------------------------------------------------
     Storage
     ------------------------------------------------------------------ */

  function readStore(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function removeStore(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      /* localStorage may be unavailable; the in-memory session still works. */
    }
  }

  /* ------------------------------------------------------------------
     Bank metadata helpers
     ------------------------------------------------------------------ */

  function buildCategoryInfo() {
    state.categoryInfo.clear();
    BANK.forEach((question) => {
      if (!state.categoryInfo.has(question.category)) {
        state.categoryInfo.set(question.category, {
          id: question.category,
          title: question.categoryTitle,
          count: 0,
          rumpun: question.rumpun,
        });
      }
      state.categoryInfo.get(question.category).count += 1;
    });
  }

  function categoryList() {
    return [...state.categoryInfo.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  function rumpunQuestionCount(rumpun) {
    return BANK.filter((question) => rumpun.categories.includes(question.category)).length;
  }

  function getScopeMeta(scope) {
    if (scope === "all") {
      const ids = BANK.map((question) => question.id);
      return {
        value: "all",
        label: "Semua soal",
        selectLabel: `Semua soal (${ids.length})`,
        ids,
        count: ids.length,
        kind: "all",
      };
    }

    if (typeof scope === "string" && scope.startsWith("rumpun:")) {
      const rumpun = RUMPUN_BY_ID.get(scope.slice("rumpun:".length));
      if (rumpun) {
        const ids = BANK
          .filter((question) => rumpun.categories.includes(question.category))
          .map((question) => question.id);
        return {
          value: scope,
          label: rumpun.displayLabel,
          selectLabel: `${rumpun.displayLabel} (${ids.length})`,
          ids,
          count: ids.length,
          kind: "rumpun",
          rumpun,
        };
      }
    }

    if (typeof scope === "string" && scope.startsWith("cat:")) {
      const category = state.categoryInfo.get(scope.slice("cat:".length));
      if (category) {
        const ids = BANK
          .filter((question) => question.category === category.id)
          .map((question) => question.id);
        return {
          value: scope,
          label: `Kategori ${category.id} · ${category.title}`,
          selectLabel: `${category.id} · ${category.title} (${ids.length})`,
          ids,
          count: ids.length,
          kind: "category",
          category,
        };
      }
    }

    return getScopeMeta("all");
  }

  function candidateCounts(available) {
    const counts = [5, 10, 20, 25, 50].filter((count) => count < available);
    if (available > 0) counts.push(available);
    return counts;
  }

  function timerModeLabel(durationMin) {
    return durationMin ? `${durationMin} menit` : "tanpa batas waktu";
  }

  /* ------------------------------------------------------------------
     Caching DOM
     ------------------------------------------------------------------ */

  function cacheElements() {
    els.body = document.body;
    els.screenHome = document.getElementById("screen-home");
    els.screenExam = document.getElementById("screen-exam");
    els.screenResult = document.getElementById("screen-result");

    els.resumeWrap = document.getElementById("resume-wrap");
    els.resumeTitle = document.getElementById("resume-title");
    els.resumeDetail = document.getElementById("resume-detail");
    els.resumeBtn = document.getElementById("resume-btn");
    els.discardSessionBtn = document.getElementById("discard-session-btn");

    els.setupCard = document.getElementById("mulai");
    els.setupForm = document.getElementById("setup-form");
    els.scopeSelect = document.getElementById("scope-select");
    els.countSelect = document.getElementById("count-select");
    els.timerSelect = document.getElementById("timer-select");
    els.shuffleToggle = document.getElementById("shuffle-toggle");

    els.categoryCards = document.getElementById("category-cards");
    els.historySection = document.getElementById("history");
    els.historyList = document.getElementById("history-list");
    els.clearHistoryBtn = document.getElementById("clear-history-btn");
    els.guideBtn = document.getElementById("guide-btn");

    els.examPosition = document.getElementById("exam-position");
    els.examTimer = document.getElementById("exam-timer");
    els.examTimerLabel = document.getElementById("exam-timer-label");
    els.openNavBtn = document.getElementById("open-nav-btn");
    els.closeNavBtn = document.getElementById("close-nav-btn");
    els.finishExamBtn = document.getElementById("finish-exam-btn");
    els.examSidebar = document.getElementById("exam-sidebar");
    els.sidebarOverlay = document.getElementById("sidebar-overlay");

    els.sideScope = document.getElementById("side-scope");
    els.sideProgressLabel = document.getElementById("side-progress-label");
    els.sideProgressFill = document.getElementById("side-progress-fill");
    els.sideCorrect = document.getElementById("side-correct");
    els.sideWrong = document.getElementById("side-wrong");
    els.questionGrid = document.getElementById("question-grid");
    els.sideFinishBtn = document.getElementById("side-finish-btn");

    els.questionCard = document.getElementById("question-card");
    els.qMeta = document.getElementById("q-meta");
    els.qKicker = document.getElementById("q-kicker");
    els.qTotal = document.getElementById("q-total");
    els.qOrigin = document.getElementById("q-origin");
    els.qStem = document.getElementById("q-stem");
    els.optionsList = document.getElementById("options-list");
    els.feedbackPanel = document.getElementById("feedback-panel");
    els.prevBtn = document.getElementById("prev-btn");
    els.nextBtn = document.getElementById("next-btn");

    els.resultContent = document.getElementById("result-content");

    els.dialog = document.getElementById("app-dialog");
    els.dialogKicker = document.getElementById("dialog-kicker");
    els.dialogTitle = document.getElementById("dialog-title");
    els.dialogBody = document.getElementById("dialog-body");
    els.dialogActions = document.getElementById("dialog-actions");
    els.dialogCloseBtn = document.getElementById("dialog-close-btn");

    els.toast = document.getElementById("toast");

    if (els.qStem) els.qStem.setAttribute("tabindex", "-1");
  }

  /* ------------------------------------------------------------------
     Setup form
     ------------------------------------------------------------------ */

  function populateScopeSelect() {
    const categoryOptions = categoryList()
      .map((category) => {
        return `<option value="cat:${category.id}">${escapeHTML(`${category.id} · ${category.title}`)} (${category.count})</option>`;
      })
      .join("");

    const rumpunOptions = RUMPUN_DEFS.map((rumpun) => {
      return `<option value="rumpun:${rumpun.id}">${escapeHTML(rumpun.displayLabel)} (${rumpunQuestionCount(rumpun)})</option>`;
    }).join("");

    els.scopeSelect.innerHTML = [
      `<optgroup label="Cakupan materi">`,
      `<option value="all">Semua soal (${BANK.length})</option>`,
      rumpunOptions,
      `</optgroup>`,
      `<optgroup label="Kategori">`,
      categoryOptions,
      `</optgroup>`,
    ].join("");
  }

  function updateCountOptions(scope, preferred) {
    const meta = getScopeMeta(scope);
    const previous = preferred == null ? els.countSelect.value : String(preferred);
    const counts = candidateCounts(meta.count);

    els.countSelect.innerHTML = counts
      .map((count) => {
        const isAll = count === meta.count;
        const value = isAll ? "all" : String(count);
        const label = isAll ? `Semua soal (${count})` : `${count} soal`;
        return `<option value="${value}">${label}</option>`;
      })
      .join("");

    const availableValues = Array.from(els.countSelect.options).map((option) => option.value);
    els.countSelect.value = availableValues.includes(previous) ? previous : "all";
  }

  function currentPrefs() {
    return {
      scope: els.scopeSelect.value || "all",
      count: els.countSelect.value || "all",
      timer: els.timerSelect.value || "0",
      shuffle: Boolean(els.shuffleToggle.checked),
    };
  }

  function savePrefs() {
    state.prefs = currentPrefs();
    writeStore(STORAGE_KEYS.prefs, state.prefs);
  }

  function loadPrefs() {
    const stored = readStore(STORAGE_KEYS.prefs, null);
    const prefs = {
      scope: "all",
      count: "all",
      timer: "0",
      shuffle: false,
    };
    if (stored && typeof stored === "object") {
      if (typeof stored.scope === "string") prefs.scope = stored.scope;
      if (typeof stored.count === "string") prefs.count = stored.count;
      if (typeof stored.timer === "string") prefs.timer = stored.timer;
      prefs.shuffle = Boolean(stored.shuffle);
    }
    state.prefs = prefs;

    const validScopes = Array.from(els.scopeSelect.options).map((option) => option.value);
    els.scopeSelect.value = validScopes.includes(prefs.scope) ? prefs.scope : "all";
    updateCountOptions(els.scopeSelect.value, prefs.count);

    const validTimers = Array.from(els.timerSelect.options).map((option) => option.value);
    els.timerSelect.value = validTimers.includes(prefs.timer) ? prefs.timer : "0";
    els.shuffleToggle.checked = prefs.shuffle;
    state.prefs = currentPrefs();
  }

  function selectScopeFromHome(scope) {
    const validScopes = Array.from(els.scopeSelect.options).map((option) => option.value);
    if (!validScopes.includes(scope)) return;
    els.scopeSelect.value = scope;
    updateCountOptions(scope, els.countSelect.value);
    savePrefs();
    window.requestAnimationFrame(() => {
      els.setupCard.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
      window.setTimeout(() => els.scopeSelect.focus({ preventScroll: true }), prefersReducedMotion() ? 0 : 380);
    });
  }

  /* ------------------------------------------------------------------
     Home rendering
     ------------------------------------------------------------------ */

  function renderCategoryCards() {
    els.categoryCards.innerHTML = RUMPUN_DEFS.map((rumpun) => {
      const categories = categoryList().filter((category) => rumpun.categories.includes(category.id));
      const count = rumpunQuestionCount(rumpun);
      const categoryButtons = categories
        .map((category) => {
          return `
            <li>
              <button type="button" class="cat-pick" data-scope="cat:${category.id}" aria-label="Pilih kategori ${escapeHTML(category.id)}: ${escapeHTML(category.title)}, ${category.count} soal">
                <span class="cat-pick__letter">${category.id}</span>
                <span class="cat-pick__title">${escapeHTML(category.title)}</span>
                <span class="cat-pick__count">${category.count}</span>
              </button>
            </li>`;
        })
        .join("");

      return `
        <article class="track-card track-card--${rumpun.tone}${categories.length > 4 ? " track-card--wide" : ""}">
          <div class="track-card__top">
            <span class="mini-label">${escapeHTML(rumpun.tag)}</span>
            <div class="track-card__count">${count}<small>soal</small></div>
          </div>
          <h3>${escapeHTML(rumpun.title)}</h3>
          <p class="track-card__desc">${escapeHTML(rumpun.desc)}</p>
          <ul class="track-card__cats">${categoryButtons}</ul>
          <button type="button" class="track-card__cta" data-scope="rumpun:${rumpun.id}">
            <span>Mulai dari rumpun ini</span>
            ${icon("arrow-right")}
          </button>
        </article>`;
    }).join("");
  }

  function renderHome() {
    renderResumeBanner();
    renderHistory();
  }

  function renderResumeBanner() {
    const session = state.session;
    if (!session || session.finishedAt) {
      els.resumeWrap.hidden = true;
      return;
    }

    const total = session.questionIds.length;
    const answered = Object.keys(session.answers).length;
    const position = Math.min(session.currentIndex + 1, total);
    let timeText = "";

    if (session.deadlineAt) {
      const remaining = Math.max(0, Math.ceil((session.deadlineAt - Date.now()) / 1000));
      timeText = remaining > 0 ? ` · sisa ${formatClock(remaining)}` : " · waktu habis";
    }

    els.resumeTitle.textContent = session.config.scopeLabel || "Ujian sedang berjalan";
    els.resumeDetail.textContent = `Soal ${position} dari ${total} · ${answered} terjawab${timeText}`;
    els.resumeWrap.hidden = false;
  }

  function renderHistory() {
    if (!state.history.length) {
      els.historySection.hidden = true;
      els.historyList.innerHTML = "";
      return;
    }

    els.historySection.hidden = false;
    els.historyList.innerHTML = state.history
      .slice(0, 4)
      .map((record) => {
        const percent = Number(record.percent) || 0;
        const scoreClass = percent >= 70 ? "" : percent >= 50 ? " history-score--mid" : " history-score--low";
        const timerText = record.endedReason === "timeout" ? "Waktu habis" : timerModeLabel(record.durationMin);
        return `
          <article class="history-item">
            <div class="history-score${scoreClass}" aria-label="Skor ${percent} persen">${percent}%</div>
            <div>
              <p class="history-item__date">${escapeHTML(formatDateTime(record.finishedAt))}</p>
              <h3 class="history-item__title">${escapeHTML(record.scopeLabel || "Sesi ujian")}</h3>
              <p class="history-item__summary">${record.correct} benar · ${record.wrong} salah · ${record.empty} kosong dari ${record.total} soal · ${escapeHTML(timerText)}</p>
            </div>
            <span class="history-item__time" title="Waktu pengerjaan">${icon("clock")}${escapeHTML(formatClock(record.durationSec))}</span>
          </article>`;
      })
      .join("");
  }

  function goHome(options) {
    const opts = options || {};
    closeNav({ restoreFocus: false });
    if (state.session && state.session.finishedAt) state.session = null;
    state.currentResult = null;
    state.screen = "home";
    renderHome();
    showScreen("home");
    if (opts.focusSetup) {
      window.requestAnimationFrame(() => {
        els.setupCard.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
        window.setTimeout(() => els.scopeSelect.focus({ preventScroll: true }), prefersReducedMotion() ? 0 : 380);
      });
    }
  }

  /* ------------------------------------------------------------------
     Dialog
     ------------------------------------------------------------------ */

  function openDialog(config) {
    if (!els.dialog) return;
    if (els.dialog.open) {
      els.dialog.close();
    }

    state.dialog = {
      actions: Array.isArray(config.actions) ? config.actions : [],
      onClose: typeof config.onClose === "function" ? config.onClose : null,
    };

    els.dialogKicker.textContent = config.kicker || "Sistemika";
    els.dialogTitle.textContent = config.title || "";
    els.dialogBody.innerHTML = config.body || "";
    els.dialogActions.innerHTML = state.dialog.actions
      .map((action, index) => {
        return `<button type="button" class="${action.className || "btn btn--outline"}" data-dialog-index="${index}">${escapeHTML(action.label)}</button>`;
      })
      .join("");

    if (typeof els.dialog.showModal === "function") {
      els.dialog.showModal();
    } else {
      els.dialog.setAttribute("open", "");
    }
  }

  function closeDialog() {
    if (!els.dialog) return;
    if (typeof els.dialog.close === "function" && els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute("open");
    }
  }

  function askConfirm(config) {
    return new Promise((resolve) => {
      let confirmed = false;
      openDialog({
        kicker: config.kicker || "Konfirmasi",
        title: config.title || "Lanjutkan?",
        body: config.body || "",
        actions: [
          {
            label: config.cancelLabel || "Batal",
            className: "btn btn--outline",
            onClick: () => {
              confirmed = false;
            },
          },
          {
            label: config.confirmLabel || "Lanjutkan",
            className: config.confirmClass || "btn btn--primary",
            onClick: () => {
              confirmed = true;
            },
          },
        ],
        onClose: () => resolve(confirmed),
      });
    });
  }

  function openGuide() {
    const guideBody = `
      <p>Latihan ini dirancang seperti ujian, tetapi setiap jawaban langsung dinilai dan dijelaskan.</p>
      <ol class="guide-list">
        <li><div><strong>Atur lalu mulai.</strong> Pilih cakupan materi, jumlah soal, batas waktu, dan apakah urutan diacak. Timer berjalan sejak kamu menekan “Mulai ujian”.</div></li>
        <li><div><strong>Pilih satu opsi A–E.</strong> Jawaban terkunci setelah dipilih. Warna hijau berarti benar, merah berarti belum tepat, dan kunci selalu ditandai.</div></li>
        <li><div><strong>Baca pembahasannya.</strong> Di bawah soal akan muncul kunci, uraian, alasan, serta alasan mengapa opsi lain kurang tepat.</div></li>
        <li><div><strong>Lanjut atau tuntaskan.</strong> Gunakan tombol “Soal berikutnya”, navigator nomor di samping, atau tombol “Akhiri ujian”. Soal yang belum dijawab dihitung belum benar.</div></li>
        <li><div><strong>Ulas hasil.</strong> Setelah selesai, kamu mendapat skor, rincian per kategori, ulasan tiap soal, dan tombol untuk mengulang soal yang belum benar.</div></li>
      </ol>
      <p class="dialog-note"><strong>Skor</strong> = jumlah jawaban benar ÷ jumlah soal dalam sesi × 100. Jika waktu habis, sesi otomatis berakhir dan jawaban yang terlanjur tersimpan tetap dinilai.</p>
      <p class="guide-keys">Pintasan keyboard: <kbd>A</kbd>–<kbd>E</kbd> atau <kbd>1</kbd>–<kbd>5</kbd> untuk menjawab, <kbd>←</kbd> <kbd>→</kbd> untuk berpindah soal.</p>
      <p class="dialog-muted">Progres sesi dan riwayat tersimpan di browser perangkat ini. Menutup atau memuat ulang halaman tidak menghapus sesi; kamu bisa melanjutkannya dari beranda. Menghapus data situs atau localStorage akan menghapus semuanya.</p>`;
    openDialog({
      kicker: "Panduan singkat",
      title: "Cara memakai ruang uji",
      body: guideBody,
      actions: [{ label: "Tutup", className: "btn btn--primary" }],
    });
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  /* ------------------------------------------------------------------
     Session storage and lifecycle
     ------------------------------------------------------------------ */

  function normalizeSession(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.questionIds)) return null;

    const ids = raw.questionIds.filter((id) => BY_ID.has(Number(id))).map(Number);
    if (!ids.length) return null;

    const rawAnswers = raw.answers && typeof raw.answers === "object" ? raw.answers : {};
    const answers = {};
    Object.keys(rawAnswers).forEach((key) => {
      const id = Number(key);
      const stored = rawAnswers[key];
      if (!ids.includes(id) || !stored || typeof stored !== "object") return;
      if (!LETTERS.includes(stored.choice)) return;
      answers[id] = {
        choice: stored.choice,
        answeredAt: Number(stored.answeredAt) || Date.now(),
      };
    });

    const startedAt = Number(raw.startedAt) || Date.now();
    const durationMin = Number(raw.durationMin) > 0 ? Number(raw.durationMin) : null;
    let deadlineAt = Number(raw.deadlineAt) || null;
    if (durationMin && !deadlineAt) deadlineAt = startedAt + durationMin * 60 * 1000;
    if (!durationMin) deadlineAt = null;

    const currentIndex = Math.min(
      Math.max(0, Number(raw.currentIndex) || 0),
      ids.length - 1
    );

    const rawConfig = raw.config && typeof raw.config === "object" ? raw.config : {};
    const config = {
      scope: typeof rawConfig.scope === "string" ? rawConfig.scope : "all",
      scopeLabel: typeof rawConfig.scopeLabel === "string" && rawConfig.scopeLabel
        ? rawConfig.scopeLabel
        : "Semua soal",
      countValue: rawConfig.countValue != null ? String(rawConfig.countValue) : "all",
      shuffle: Boolean(rawConfig.shuffle),
      requestedCount: Number(rawConfig.requestedCount) || ids.length,
    };

    return {
      id: String(raw.id || `sesi-${startedAt}`),
      createdAt: raw.createdAt || new Date(startedAt).toISOString(),
      startedAt,
      durationMin,
      deadlineAt,
      config,
      questionIds: ids,
      currentIndex,
      answers,
      finishedAt: Number(raw.finishedAt) || null,
      endedReason: raw.endedReason || null,
      elapsedSec: Number(raw.elapsedSec) || null,
    };
  }

  function loadActiveSession() {
    const raw = readStore(STORAGE_KEYS.active, null);
    const session = normalizeSession(raw);
    if (!session || session.finishedAt) {
      if (raw) removeStore(STORAGE_KEYS.active);
      return null;
    }
    return session;
  }

  function saveActiveSession() {
    if (state.session && !state.session.finishedAt) {
      writeStore(STORAGE_KEYS.active, state.session);
    }
  }

  function createSession(ids, config, durationMin) {
    const startedAt = Date.now();
    const session = {
      id: `sesi-${startedAt}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date(startedAt).toISOString(),
      startedAt,
      durationMin: durationMin && durationMin > 0 ? durationMin : null,
      deadlineAt: durationMin && durationMin > 0 ? startedAt + durationMin * 60 * 1000 : null,
      config,
      questionIds: ids.slice(),
      currentIndex: 0,
      answers: {},
      finishedAt: null,
      endedReason: null,
      elapsedSec: null,
    };
    return session;
  }

  function activateSession(session) {
    state.session = session;
    state.currentResult = null;
    state.reviewFilter = "all";
    saveActiveSession();
    renderExam();
    showScreen("exam");
    window.requestAnimationFrame(() => {
      if (els.qStem) els.qStem.focus({ preventScroll: true });
    });
  }

  function startNewSession(scope, countValue, shuffle, durationMin) {
    const meta = getScopeMeta(scope);
    const ids = meta.ids.slice();
    if (shuffle) shuffleArray(ids);
    const requested = countValue === "all"
      ? ids.length
      : Math.min(Number(countValue) || ids.length, ids.length);
    const selectedIds = ids.slice(0, requested);
    if (!selectedIds.length) return;

    const config = {
      scope,
      scopeLabel: meta.label,
      countValue: countValue === "all" ? "all" : String(requested),
      shuffle: Boolean(shuffle),
      requestedCount: selectedIds.length,
    };
    const session = createSession(selectedIds, config, durationMin);
    activateSession(session);
  }

  async function handleSetupSubmit(event) {
    event.preventDefault();
    savePrefs();

    const scope = els.scopeSelect.value || "all";
    const countValue = els.countSelect.value || "all";
    const durationMin = Number(els.timerSelect.value) || 0;
    const shuffle = Boolean(els.shuffleToggle.checked);

    if (state.session && !state.session.finishedAt) {
      const total = state.session.questionIds.length;
      const answered = Object.keys(state.session.answers).length;
      const position = Math.min(state.session.currentIndex + 1, total);
      const confirmed = await askConfirm({
        kicker: "Sesi sedang berjalan",
        title: "Ganti dengan sesi baru?",
        body: `<p>Masih ada sesi yang belum selesai: <strong>soal ${position} dari ${total}</strong>, dengan <strong>${answered} soal</strong> terjawab.</p><div class="dialog-note">Jika kamu memulai sesi baru, progres sesi lama akan hilang dan tidak masuk ke riwayat.</div>`,
        confirmLabel: "Mulai sesi baru",
        cancelLabel: "Lanjutkan sesi lama",
      });
      if (!confirmed) return;
    }

    startNewSession(scope, countValue, shuffle, durationMin);
  }

  function resumeSession() {
    if (!state.session || state.session.finishedAt) return;
    if (state.session.deadlineAt && Date.now() >= state.session.deadlineAt) {
      finalizeSession("timeout");
      return;
    }
    renderExam();
    showScreen("exam");
    window.requestAnimationFrame(() => {
      if (els.qStem) els.qStem.focus({ preventScroll: true });
    });
  }

  async function discardActiveSession() {
    if (!state.session || state.session.finishedAt) return;
    const confirmed = await askConfirm({
      kicker: "Buang sesi",
      title: "Hapus progres yang sedang berjalan?",
      body: "<p>Jawaban dan sisa waktu sesi ini akan dihapus dan tidak bisa dilanjutkan lagi.</p>",
      confirmLabel: "Ya, buang sesi",
      cancelLabel: "Batal",
      confirmClass: "btn btn--danger",
    });
    if (!confirmed) return;
    removeStore(STORAGE_KEYS.active);
    state.session = null;
    renderHome();
    showToast("Sesi berjalan sudah dibuang.");
  }

  function retryWrongQuestions() {
    const result = state.currentResult;
    if (!result) return;
    const ids = result.needRows.map((row) => row.q.id);
    if (!ids.length) return;

    const oldSession = result.session;
    const durationMin = oldSession.durationMin
      ? Math.max(10, Math.ceil(oldSession.durationMin * ids.length / oldSession.questionIds.length))
      : null;
    const config = {
      scope: "retry",
      scopeLabel: `Ulangi ${ids.length} soal yang belum benar`,
      countValue: String(ids.length),
      shuffle: false,
      requestedCount: ids.length,
    };
    const session = createSession(ids, config, durationMin);
    activateSession(session);
  }

  /* ------------------------------------------------------------------
     Timer
     ------------------------------------------------------------------ */

  function timerInfo(session, now) {
    const timeNow = now == null ? Date.now() : now;
    const elapsed = Math.max(0, Math.floor((timeNow - session.startedAt) / 1000));
    if (!session.deadlineAt) {
      return { mode: "elapsed", elapsed, remaining: null, expired: false };
    }
    const remaining = Math.max(0, Math.ceil((session.deadlineAt - timeNow) / 1000));
    return { mode: "remaining", elapsed, remaining, expired: timeNow >= session.deadlineAt };
  }

  function updateExamTimer() {
    const session = state.session;
    if (!session || session.finishedAt) return;
    const info = timerInfo(session);
    if (info.mode === "remaining") {
      els.examTimerLabel.textContent = `Sisa ${formatClock(info.remaining)}`;
      els.examTimer.setAttribute("aria-label", `Sisa waktu ${formatDurationWords(info.remaining)}`);
      els.examTimer.title = "Sisa waktu pengerjaan";
      els.examTimer.classList.toggle("is-warning", info.remaining <= 300 && info.remaining > 60);
      els.examTimer.classList.toggle("is-danger", info.remaining <= 60);
    } else {
      els.examTimerLabel.textContent = formatClock(info.elapsed);
      els.examTimer.setAttribute("aria-label", `Waktu berjalan ${formatDurationWords(info.elapsed)}`);
      els.examTimer.title = "Waktu berjalan (tanpa batas)";
      els.examTimer.classList.remove("is-warning", "is-danger");
    }
  }

  function stopTimer() {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    if (!state.session || state.session.finishedAt) return;
    updateExamTimer();
    const info = timerInfo(state.session);
    if (info.mode === "remaining" && info.expired) {
      window.setTimeout(() => {
        if (state.session && !state.session.finishedAt) finalizeSession("timeout");
      }, 0);
      return;
    }
    state.timerId = window.setInterval(() => {
      if (state.screen !== "exam" || !state.session || state.session.finishedAt) return;
      updateExamTimer();
      const current = timerInfo(state.session);
      if (current.mode === "remaining" && current.expired) {
        finalizeSession("timeout");
      }
    }, 500);
  }

  /* ------------------------------------------------------------------
     Screen navigation / UI state
     ------------------------------------------------------------------ */

  function showScreen(name) {
    const screens = {
      home: els.screenHome,
      exam: els.screenExam,
      result: els.screenResult,
    };
    Object.keys(screens).forEach((key) => {
      if (screens[key]) screens[key].hidden = key !== name;
    });
    state.screen = name;
    document.body.dataset.screen = name;

    if (name !== "exam") {
      closeNav({ restoreFocus: false });
    }

    window.scrollTo(0, 0);

    if (name === "exam") {
      startTimer();
    } else {
      stopTimer();
    }
  }

  function openNav() {
    if (!window.matchMedia(MOBILE_QUERY).matches) return;
    state.navOpen = true;
    els.examSidebar.classList.add("is-open");
    els.examSidebar.removeAttribute("inert");
    els.examSidebar.scrollTop = 0;
    els.sidebarOverlay.hidden = false;
    els.openNavBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("no-scroll");
    window.requestAnimationFrame(() => {
      els.closeNavBtn.focus({ preventScroll: true });
    });
  }

  function closeNav(options) {
    const opts = options || {};
    const wasOpen = state.navOpen;
    state.navOpen = false;
    els.examSidebar.classList.remove("is-open");
    els.sidebarOverlay.hidden = true;
    els.openNavBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("no-scroll");
    syncSidebarInert();
    if (wasOpen && opts.restoreFocus !== false) {
      els.openNavBtn.focus({ preventScroll: true });
    }
  }

  function syncSidebarInert() {
    if (!els.examSidebar) return;
    if (window.matchMedia(MOBILE_QUERY).matches && !state.navOpen) {
      els.examSidebar.setAttribute("inert", "");
    } else {
      els.examSidebar.removeAttribute("inert");
    }
  }

  /* ------------------------------------------------------------------
     Exam rendering
     ------------------------------------------------------------------ */

  function currentQuestion() {
    if (!state.session) return null;
    const id = state.session.questionIds[state.session.currentIndex];
    return BY_ID.get(id) || null;
  }

  function currentAnswer(question) {
    if (!state.session || !question) return null;
    return state.session.answers[question.id] || null;
  }

  function renderExam(options) {
    const opts = options || {};
    if (!state.session) return;
    const sidebarScroll = els.examSidebar ? els.examSidebar.scrollTop : 0;

    renderExamSidebar();
    renderExamQuestion();

    if (els.examSidebar) els.examSidebar.scrollTop = sidebarScroll;
    updateExamTimer();

    if (opts.scrollTop) window.scrollTo(0, 0);
  }

  function renderExamSidebar() {
    const session = state.session;
    const total = session.questionIds.length;
    const rows = session.questionIds.map((id) => {
      const question = BY_ID.get(id);
      const answer = session.answers[id];
      const isCorrect = Boolean(answer && answer.choice === question.answer);
      const isWrong = Boolean(answer && answer.choice !== question.answer);
      return { id, question, answer, isCorrect, isWrong };
    });
    const answered = rows.filter((row) => row.answer).length;
    const correct = rows.filter((row) => row.isCorrect).length;
    const wrong = rows.filter((row) => row.isWrong).length;

    els.sideScope.textContent = session.config.scopeLabel || "Ujian";
    els.sideProgressLabel.textContent = `${answered} / ${total}`;
    els.sideProgressFill.style.width = `${total ? Math.round((answered / total) * 100) : 0}%`;
    els.sideCorrect.textContent = String(correct);
    els.sideWrong.textContent = String(wrong);

    els.questionGrid.innerHTML = rows
      .map((row, index) => {
        const classes = ["question-grid__btn"];
        if (row.isCorrect) classes.push("is-correct");
        else if (row.isWrong) classes.push("is-wrong");
        if (index === session.currentIndex) classes.push("is-current");
        let status = "belum dijawab";
        if (row.isCorrect) status = "benar";
        else if (row.isWrong) status = "salah";
        return `<button type="button" class="${classes.join(" ")}" data-index="${index}" aria-label="Soal ${index + 1}, ${status}"${index === session.currentIndex ? ' aria-current="step"' : ""}>${index + 1}</button>`;
      })
      .join("");
  }

  function optionState(question, letter, selected) {
    if (!selected) return { classes: [], tag: "", icon: "" };
    if (letter === question.answer && letter === selected) {
      return { classes: ["is-correct"], tag: "Jawabanmu", icon: "check" };
    }
    if (letter === question.answer) {
      return { classes: ["is-correct"], tag: "Kunci jawaban", icon: "check" };
    }
    if (letter === selected) {
      return { classes: ["is-wrong"], tag: "Pilihanmu", icon: "x" };
    }
    return { classes: ["is-muted"], tag: "", icon: "" };
  }

  function renderOptions(question, selected) {
    return LETTERS.map((letter) => {
      const stateForLetter = optionState(question, letter, selected);
      const classes = ["option", ...stateForLetter.classes].join(" ");
      const trail = stateForLetter.icon
        ? `<span class="option__trail"><span class="option__tag">${escapeHTML(stateForLetter.tag)}</span><span class="option__icon">${icon(stateForLetter.icon)}</span></span>`
        : "";
      return `
        <button type="button" class="${classes}" data-letter="${letter}" aria-label="${letter}. ${escapeHTML(question.options[letter])}"${selected ? " disabled" : ""}>
          <span class="option__key" aria-hidden="true">${letter}</span>
          <span class="option__text">${escapeHTML(question.options[letter])}</span>
          ${trail}
        </button>`;
    }).join("");
  }

  function renderExamQuestion() {
    const session = state.session;
    if (!session) return;
    const question = currentQuestion();
    if (!question) return;

    const index = session.currentIndex;
    const sequence = index + 1;
    const total = session.questionIds.length;
    const answer = currentAnswer(question);
    const selected = answer ? answer.choice : null;

    els.qMeta.innerHTML = `
      <div class="q-meta__row">
        <span class="chip chip--cat">Kategori ${escapeHTML(question.category)}</span>
        <span class="q-meta__title">${escapeHTML(question.categoryTitle)}</span>
      </div>
      <div class="q-meta__row">
        <span class="chip chip--topic">Subtopik: ${escapeHTML(question.subtopic)}</span>
        <span class="chip chip--level">${escapeHTML(question.level)} · ${escapeHTML(question.levelName)}</span>
        <span class="chip chip--${difficultyClass(question.difficulty)}">${escapeHTML(question.difficulty)}</span>
      </div>`;

    els.qKicker.textContent = `Soal ${pad2(sequence)}`;
    els.qTotal.textContent = `dari ${total}`;
    els.qOrigin.textContent = question.id !== sequence ? `Dari bank soal #${question.id}` : "";
    els.qStem.textContent = question.stem;
    els.optionsList.innerHTML = renderOptions(question, selected);

    if (selected) {
      const isCorrect = selected === question.answer;
      els.feedbackPanel.className = `feedback-panel feedback-panel--${isCorrect ? "correct" : "wrong"}`;
      els.feedbackPanel.innerHTML = buildFeedbackHTML(question, selected);
      els.feedbackPanel.hidden = false;
    } else {
      els.feedbackPanel.className = "feedback-panel";
      els.feedbackPanel.innerHTML = "";
      els.feedbackPanel.hidden = true;
    }

    els.examPosition.textContent = `Soal ${sequence} dari ${total}`;
    els.prevBtn.disabled = index === 0;
    els.nextBtn.innerHTML = index === total - 1
      ? `<span>Selesai &amp; lihat hasil</span>${icon("check")}`
      : `<span>Soal berikutnya</span>${icon("arrow-right")}`;
    if (index === total - 1) {
      els.nextBtn.setAttribute("aria-label", "Selesai dan lihat hasil");
    } else {
      els.nextBtn.removeAttribute("aria-label");
    }
  }

  function buildFeedbackHTML(question, selected) {
    const isCorrect = selected === question.answer;
    const title = isCorrect ? "Tepat sekali!" : "Belum tepat.";
    const sub = isCorrect
      ? `Jawabanmu <strong>${selected}</strong> tepat. Kunci sudah ditandai di daftar opsi.`
      : `Kamu memilih <strong>${selected}</strong>. Kunci yang benar adalah <strong>${question.answer}</strong> dan sudah ditandai di daftar opsi.`;
    return `
      <div class="feedback__head">
        <span class="feedback__icon">${icon(isCorrect ? "check" : "x")}</span>
        <div>
          <p class="feedback__kicker">Hasil jawaban</p>
          <h2 class="feedback__title">${title}</h2>
          <p class="feedback__sub">${sub}</p>
        </div>
      </div>
      <div class="feedback__body">${buildExplanationHTML(question, selected)}</div>`;
  }

  function buildExplanationHTML(question, selected) {
    const parts = [];

    parts.push(`
      <div class="feedback__key">
        <div class="feedback__key-top">
          <span class="key-letter">${question.answer}</span>
          <span class="mini-label">Kunci jawaban</span>
        </div>
        <p>${escapeHTML(question.options[question.answer])}</p>
      </div>`);

    if (selected && selected !== question.answer) {
      const why = question.explanation.others[selected] || "Opsi ini belum tepat dibandingkan kunci jawaban.";
      parts.push(`
        <div class="feedback__why">
          <h3>Mengapa pilihanmu (${selected}) kurang tepat</h3>
          <p>${escapeHTML(why)}</p>
        </div>`);
    }

    const blocks = [];
    if (question.explanation.uraian) {
      blocks.push(`
        <div class="feedback__block">
          <h3>Uraian jawaban</h3>
          <p>${escapeHTML(question.explanation.uraian)}</p>
        </div>`);
    }
    blocks.push(`
      <div class="feedback__block">
        <h3>Alasan</h3>
        <p>${escapeHTML(question.explanation.alasan)}</p>
      </div>`);
    parts.push(`<div class="feedback__blocks">${blocks.join("")}</div>`);

    const others = LETTERS.filter((letter) => letter !== question.answer);
    if (others.length) {
      const items = others
        .map((letter) => {
          const isSelected = letter === selected;
          return `
            <li class="others-item${isSelected ? " is-selected" : ""}">
              <span class="others-item__letter" aria-hidden="true">${letter}</span>
              <span>${escapeHTML(question.explanation.others[letter] || "")}${isSelected ? ' <span class="others-item__flag">Pilihanmu</span>' : ""}</span>
            </li>`;
        })
        .join("");
      parts.push(`
        <details class="feedback__others">
          <summary>
            <span>Mengapa opsi lain kurang tepat</span>
            ${icon("chevron-down")}
          </summary>
          <ul class="others-list">${items}</ul>
        </details>`);
    }

    return parts.join("");
  }

  function scrollFeedbackIntoView() {
    if (!els.feedbackPanel || els.feedbackPanel.hidden) return;
    window.requestAnimationFrame(() => {
      const rect = els.feedbackPanel.getBoundingClientRect();
      if (rect.top > window.innerHeight - 170) {
        const top = window.scrollY + rect.top - 88;
        window.scrollTo({ top, behavior: scrollBehavior() });
      }
    });
  }

  function selectOption(letter) {
    const session = state.session;
    if (!session || session.finishedAt) return;
    const question = currentQuestion();
    if (!question || !LETTERS.includes(letter) || session.answers[question.id]) return;

    session.answers[question.id] = {
      choice: letter,
      answeredAt: Date.now(),
    };
    saveActiveSession();
    renderExam();
    scrollFeedbackIntoView();
  }

  function goToQuestion(index) {
    const session = state.session;
    if (!session) return;
    const clamped = Math.min(Math.max(0, index), session.questionIds.length - 1);
    session.currentIndex = clamped;
    saveActiveSession();
    closeNav({ restoreFocus: false });
    renderExam({ scrollTop: true });
    if (els.qStem) els.qStem.focus({ preventScroll: true });
  }

  function navigate(delta) {
    const session = state.session;
    if (!session) return;
    const nextIndex = session.currentIndex + delta;
    if (nextIndex < 0 || nextIndex >= session.questionIds.length) return;
    goToQuestion(nextIndex);
  }

  async function requestFinish() {
    const session = state.session;
    if (!session || session.finishedAt) return;
    closeNav({ restoreFocus: false });
    const summary = computeResult(session);
    const empty = summary.empty;
    const answered = summary.total - empty;

    const body = `
      <p>Kamu sudah menjawab <strong>${answered}</strong> dari <strong>${summary.total}</strong> soal dalam sesi ini.</p>
      ${empty > 0 ? `<div class="dialog-note">Masih ada <strong>${empty} soal kosong</strong>. Soal yang belum dijawab akan dihitung belum benar.</div>` : `<div class="dialog-note">Semua soal sudah dijawab. Hasil dan pembahasan akan langsung ditampilkan.</div>`}
      <p>Setelah diakhiri, jawaban tidak bisa diubah lagi.</p>`;

    const confirmed = await askConfirm({
      kicker: "Akhiri sesi",
      title: "Akhiri ujian sekarang?",
      body,
      confirmLabel: empty > 0 ? "Ya, akhiri ujian" : "Lihat hasil",
      cancelLabel: "Kembali mengerjakan",
    });
    if (!confirmed) return;
    finalizeSession("manual");
  }

  /* ------------------------------------------------------------------
     Scoring and finalisation
     ------------------------------------------------------------------ */

  function computeResult(session) {
    const rows = session.questionIds.map((id, index) => {
      const question = BY_ID.get(id);
      const answer = session.answers[id] || null;
      const choice = answer ? answer.choice : null;
      let status = "empty";
      if (choice === question.answer) status = "correct";
      else if (choice) status = "wrong";
      return { id, index, q: question, choice, status };
    });

    const correct = rows.filter((row) => row.status === "correct").length;
    const wrong = rows.filter((row) => row.status === "wrong").length;
    const empty = rows.filter((row) => row.status === "empty").length;
    const total = rows.length;
    const percent = total ? Math.round((correct / total) * 100) : 0;
    const needRows = rows.filter((row) => row.status !== "correct");

    const categoryMap = new Map();
    rows.forEach((row) => {
      const question = row.q;
      if (!categoryMap.has(question.category)) {
        categoryMap.set(question.category, {
          id: question.category,
          title: question.categoryTitle,
          correct: 0,
          total: 0,
        });
      }
      const entry = categoryMap.get(question.category);
      entry.total += 1;
      if (row.status === "correct") entry.correct += 1;
    });
    const categories = Array.from(categoryMap.values())
      .map((category) => ({
        ...category,
        percent: category.total ? Math.round((category.correct / category.total) * 100) : 0,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    return {
      rows,
      correct,
      wrong,
      empty,
      total,
      percent,
      needRows,
      needCount: needRows.length,
      categories,
    };
  }

  function buildHistoryRecord(session, result, completedAt) {
    const elapsed = session.endedReason === "timeout" && session.durationMin
      ? session.durationMin * 60
      : Math.max(0, Math.floor((completedAt - session.startedAt) / 1000));
    return {
      id: session.id,
      finishedAt: completedAt,
      scopeLabel: session.config.scopeLabel || "Semua soal",
      total: result.total,
      correct: result.correct,
      wrong: result.wrong,
      empty: result.empty,
      percent: result.percent,
      durationSec: elapsed,
      durationMin: session.durationMin,
      endedReason: session.endedReason,
      shuffle: Boolean(session.config.shuffle),
    };
  }

  function finalizeSession(reason) {
    const session = state.session;
    if (!session || session.finishedAt || state.isFinishing) return;
    state.isFinishing = true;

    try {
      stopTimer();
      if (els.dialog && els.dialog.open) closeDialog();
      closeNav({ restoreFocus: false });

      const completedAt = Date.now();
      session.finishedAt = completedAt;
      session.endedReason = reason;
      session.elapsedSec = reason === "timeout" && session.durationMin
        ? session.durationMin * 60
        : Math.max(0, Math.floor((completedAt - session.startedAt) / 1000));

      const result = computeResult(session);
      result.elapsedSec = session.elapsedSec;

      const record = buildHistoryRecord(session, result, completedAt);
      state.history = [record, ...state.history].slice(0, MAX_HISTORY);
      writeStore(STORAGE_KEYS.history, state.history);
      removeStore(STORAGE_KEYS.active);

      state.currentResult = { session, ...result };
      state.reviewFilter = result.needCount > 0 ? "needed" : "all";
      renderResult();
      showScreen("result");
    } finally {
      state.isFinishing = false;
    }
  }

  /* ------------------------------------------------------------------
     Result screen
     ------------------------------------------------------------------ */

  function scoreBand(percent) {
    if (percent >= 85) {
      return {
        label: "Luar biasa",
        title: "Penguasaanmu <em>kuat sekali.</em>",
        className: "",
      };
    }
    if (percent >= 70) {
      return {
        label: "Kerja bagus",
        title: "Sudah <em>di jalur yang tepat.</em>",
        className: "",
      };
    }
    if (percent >= 55) {
      return {
        label: "Terus diasah",
        title: "Fondasimu <em>mulai terbentuk.</em>",
        className: "score-card--mid",
      };
    }
    return {
      label: "Perlu penguatan",
      title: "Masih ada ruang untuk <em>tumbuh.</em>",
      className: "score-card--low",
    };
  }

  function formatCategoryList(categories) {
    const names = categories.map((category) => `Kategori ${category.id} (${category.percent}%)`);
    if (names.length <= 1) return names[0] || "";
    if (names.length === 2) return `${names[0]} dan ${names[1]}`;
    return `${names.slice(0, -1).join(", ")}, dan ${names[names.length - 1]}`;
  }

  function buildInsightItems(result) {
    const categories = result.categories;
    const items = [];

    if (categories.length) {
      const sorted = [...categories].sort((a, b) => b.percent - a.percent || b.correct - a.correct);
      const strongest = sorted[0];
      if (strongest.percent >= 70) {
        items.push({
          icon: "trend",
          html: `<strong>Kekuatan utama:</strong> ${escapeHTML(`Kategori ${strongest.id}`)} dengan ${strongest.correct}/${strongest.total} jawaban benar (${strongest.percent}%).`,
        });
      } else if (strongest.correct > 0) {
        items.push({
          icon: "trend",
          html: `<strong>Kategori paling menonjol:</strong> ${escapeHTML(`Kategori ${strongest.id}`)} dengan ${strongest.correct}/${strongest.total} jawaban benar (${strongest.percent}%). Masih perlu diperkuat.`,
        });
      } else {
        items.push({
          icon: "trend",
          html: "<strong>Belum ada jawaban benar.</strong> Mulai dari ulasan pembahasan, lalu ulangi soal yang belum benar.",
        });
      }

      const weak = sorted.filter((category) => category.percent < 70).sort((a, b) => a.percent - b.percent);
      if (weak.length) {
        const focus = weak.slice(0, 2);
        items.push({
          icon: "target",
          html: `<strong>Fokus ulang:</strong> ${escapeHTML(formatCategoryList(focus))}. Baca ulasan soal di kategori ini sebelum mencoba lagi.`,
        });
      } else {
        items.push({
          icon: "target",
          html: `<strong>Semua kategori sudah ≥ 70%.</strong> Pertahankan dengan mengulang soal secara acak.`,
        });
      }
    }

    if (result.needCount > 0) {
      items.push({
        icon: "rotate",
        html: `<strong>Langkah berikutnya:</strong> ulangi ${result.needCount} soal yang belum benar, lalu bandingkan alasanmu dengan pembahasan.`,
      });
    } else {
      items.push({
        icon: "spark",
        html: `<strong>Semua soal sudah benar.</strong> Coba ujian baru dengan urutan acak untuk menguji retensi.`,
      });
    }

    return items;
  }

  function reviewStatusLabel(status) {
    if (status === "correct") return "Benar";
    if (status === "wrong") return "Salah";
    return "Kosong";
  }

  function buildReviewItem(row) {
    const question = row.q;
    const choice = row.choice;
    const options = LETTERS.map((letter) => {
      const classes = ["review-option"];
      if (letter === question.answer) classes.push("is-correct");
      else if (letter === choice) classes.push("is-wrong");
      else if (choice) classes.push("is-muted");
      const flags = [];
      if (letter === question.answer) flags.push('<span class="option-flag option-flag--correct">Kunci</span>');
      if (letter === choice && letter !== question.answer) flags.push('<span class="option-flag option-flag--wrong">Pilihanmu</span>');
      return `
        <div class="${classes.join(" ")}">
          <span class="review-option__key" aria-hidden="true">${letter}</span>
          <span class="review-option__text">${escapeHTML(question.options[letter])}${flags.join("")}</span>
        </div>`;
    }).join("");

    let answerInfo = `Belum dijawab · Kunci ${question.answer}`;
    if (row.status === "correct") answerInfo = `Kunci ${question.answer}`;
    else if (row.status === "wrong") answerInfo = `Jawabanmu ${choice} · Kunci ${question.answer}`;

    return `
      <details class="review-item review-item--${row.status}">
        <summary>
          <span class="review-item__num">${pad2(row.index + 1)}</span>
          <span class="review-item__main">
            <span class="review-item__title">${escapeHTML(question.stem)}</span>
            <span class="review-item__sub">Kategori ${escapeHTML(question.category)} · ${escapeHTML(question.level)} ${escapeHTML(question.levelName)} · ${escapeHTML(answerInfo)}</span>
          </span>
          <span class="review-status review-status--${row.status}">${reviewStatusLabel(row.status)}</span>
          ${icon("chevron-down", "review-item__chevron")}
        </summary>
        <div class="review-item__body">
          <p class="review-stem-full">${escapeHTML(question.stem)}</p>
          <div class="review-options">${options}</div>
          <div class="review-explanation">
            <div class="feedback__body">${buildExplanationHTML(question, choice)}</div>
          </div>
        </div>
      </details>`;
  }

  function renderReviewList() {
    const result = state.currentResult;
    if (!result) return;
    const list = document.getElementById("review-list");
    if (!list) return;
    let rows = result.rows;
    if (state.reviewFilter === "needed") rows = result.needRows;

    if (!rows.length) {
      list.innerHTML = `<div class="review-empty">${state.reviewFilter === "needed" ? "Tidak ada soal yang perlu diulang. Semua jawaban sudah benar." : "Belum ada soal untuk diulas."}</div>`;
      return;
    }
    list.innerHTML = rows.map(buildReviewItem).join("");
  }

  function updateReviewFilterUI() {
    if (!els.resultContent) return;
    const buttons = els.resultContent.querySelectorAll("[data-review-filter]");
    buttons.forEach((button) => {
      const isActive = button.dataset.reviewFilter === state.reviewFilter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  }

  function renderResult() {
    const result = state.currentResult;
    if (!result) return;
    const session = result.session;
    const band = scoreBand(result.percent);
    const durationWords = session.elapsedSec != null
      ? formatDurationWords(session.elapsedSec)
      : formatDurationWords(result.elapsedSec || 0);
    const durationClock = formatClock(session.elapsedSec || result.elapsedSec || 0);
    const timerHint = session.durationMin
      ? `Batas waktu ${session.durationMin} menit`
      : "Tanpa batas waktu";
    const bandLabel = result.percent >= 85
      ? "Luar biasa"
      : result.percent >= 70
        ? "Kerja bagus"
        : result.percent >= 55
          ? "Terus diasah"
          : "Perlu penguatan";

    const categoryRows = result.categories
      .map((category) => {
        const fillClass = category.percent >= 70 ? "" : category.percent >= 50 ? " is-mid" : " is-low";
        return `
          <div class="breakdown-row">
            <div class="breakdown-row__name">
              <span class="breakdown-row__letter">${escapeHTML(category.id)}</span>
              <span>${escapeHTML(category.title)}</span>
            </div>
            <span class="breakdown-row__score">${category.correct}/${category.total} · ${category.percent}%</span>
            <div class="breakdown-row__bar" aria-hidden="true">
              <span class="breakdown-row__fill${fillClass}" style="width:${category.percent}%"></span>
            </div>
          </div>`;
      })
      .join("");

    const insightItems = buildInsightItems(result)
      .map((item) => {
        return `<li><span class="insight-list__icon">${icon(item.icon)}</span><p>${item.html}</p></li>`;
      })
      .join("");

    const timeoutNotice = session.endedReason === "timeout"
      ? `<p class="result-timeout">${icon("info")}<span>Waktu habis. Sesi diakhiri otomatis; jawaban yang belum terisi dihitung belum benar.</span></p>`
      : "";

    const retryButton = result.needCount > 0
      ? `<button type="button" class="btn btn--primary" data-action="retry-wrong">${icon("rotate")}<span>Ulangi ${result.needCount} soal yang belum benar</span></button>
         <button type="button" class="btn btn--outline" data-action="new-exam"><span>Ujian baru</span>${icon("arrow-right")}</button>`
      : `<button type="button" class="btn btn--primary" data-action="new-exam"><span>Ujian baru</span>${icon("arrow-right")}</button>`;

    const filterButtons = `
      <button type="button" class="review-filter${state.reviewFilter === "needed" ? " is-active" : ""}" data-review-filter="needed" aria-pressed="${state.reviewFilter === "needed"}"${result.needCount === 0 ? " disabled" : ""}>Perlu dipelajari (${result.needCount})</button>
      <button type="button" class="review-filter${state.reviewFilter === "all" ? " is-active" : ""}" data-review-filter="all" aria-pressed="${state.reviewFilter === "all"}">Semua (${result.total})</button>`;

    const incompleteSentence = result.empty > 0
      ? ` Masih ada <strong>${result.empty} soal</strong> yang belum dijawab.`
      : result.wrong > 0
        ? ` Ada <strong>${result.wrong} jawaban</strong> yang belum tepat.`
        : " Semua jawaban sudah tepat.";

    els.resultContent.innerHTML = `
      <div class="result-hero">
        <div>
          <p class="eyebrow"><span class="eyebrow__rule"></span>Hasil ujian · ${escapeHTML(session.config.scopeLabel || "Semua soal")}</p>
          <h1>${band.title}</h1>
          <p class="result-lead">Kamu menjawab <strong>benar ${result.correct}</strong> dari <strong>${result.total} soal</strong> dalam ${escapeHTML(durationWords)}.${incompleteSentence}</p>
          ${timeoutNotice}
          <div class="result-actions">
            ${retryButton}
            <button type="button" class="btn btn--text" data-action="home">Ke beranda</button>
          </div>
        </div>
        <aside class="score-card ${band.className}">
          <div class="score-ring" style="--score:${result.percent}" role="img" aria-label="Skor ${result.percent} dari 100">
            <span class="score-ring__value">${result.percent}</span>
          </div>
          <p class="score-card__band">${bandLabel}</p>
          <p class="score-card__caption">${result.correct} benar · ${result.wrong} salah · ${result.empty} kosong</p>
        </aside>
      </div>

      <div class="result-stats">
        <div class="stat-card stat-card--correct">
          <div class="stat-card__top"><span class="stat-card__label">Jawaban benar</span><span class="stat-card__icon">${icon("check")}</span></div>
          <div class="stat-card__value">${result.correct}</div>
          <div class="stat-card__hint">${result.percent}% dari total soal</div>
        </div>
        <div class="stat-card stat-card--wrong">
          <div class="stat-card__top"><span class="stat-card__label">Jawaban salah</span><span class="stat-card__icon">${icon("x")}</span></div>
          <div class="stat-card__value">${result.wrong}</div>
          <div class="stat-card__hint">sudah dipilih, belum tepat</div>
        </div>
        <div class="stat-card stat-card--empty">
          <div class="stat-card__top"><span class="stat-card__label">Tidak dijawab</span><span class="stat-card__icon">${icon("flag")}</span></div>
          <div class="stat-card__value">${result.empty}</div>
          <div class="stat-card__hint">dihitung belum benar</div>
        </div>
        <div class="stat-card">
          <div class="stat-card__top"><span class="stat-card__label">Waktu</span><span class="stat-card__icon">${icon("timer")}</span></div>
          <div class="stat-card__value">${escapeHTML(durationClock)}</div>
          <div class="stat-card__hint">${escapeHTML(timerHint)}</div>
        </div>
      </div>

      <div class="result-grid">
        <section class="panel">
          <div class="panel-head">
            <div>
              <p class="mini-label">Rincian penguasaan</p>
              <h2>Per kategori</h2>
            </div>
            <span class="chip chip--topic">${result.categories.length} kategori dalam sesi</span>
          </div>
          <div class="breakdown-list">${categoryRows}</div>
        </section>
        <section class="panel result-insight">
          <div class="panel-head">
            <div>
              <p class="mini-label">Catatan belajar</p>
              <h2>Setelah ujian</h2>
            </div>
          </div>
          <ul class="insight-list">${insightItems}</ul>
          <p class="insight-disclaimer">Skor ini adalah alat bantu belajar, bukan nilai resmi mata kuliah. Gunakan ulasan di bawah untuk memperkuat bagian yang belum benar.</p>
        </section>
      </div>

      <section class="result-review" aria-labelledby="review-title">
        <div class="review-head">
          <div>
            <p class="mini-label">Ulasan jawaban</p>
            <h2 id="review-title">Bedah soal &amp; pembahasan</h2>
          </div>
          <div class="review-filters" role="group" aria-label="Filter ulasan">${filterButtons}</div>
        </div>
        <div class="review-list" id="review-list"></div>
      </section>`;

    renderReviewList();
  }

  function setReviewFilter(filter) {
    state.reviewFilter = filter === "needed" && state.currentResult && state.currentResult.needCount > 0
      ? "needed"
      : "all";
    updateReviewFilterUI();
    renderReviewList();
  }

  /* ------------------------------------------------------------------
     Global interactions
     ------------------------------------------------------------------ */

  function handleAction(action) {
    switch (action) {
      case "home":
        goHome();
        break;
      case "new-exam":
        goHome({ focusSetup: true });
        break;
      case "retry-wrong":
        retryWrongQuestions();
        break;
      default:
        break;
    }
  }

  function handleDocumentClick(event) {
    if (!(event.target instanceof Element)) return;

    const actionTarget = event.target.closest("[data-action]");
    if (actionTarget) {
      handleAction(actionTarget.dataset.action);
      return;
    }

    const reviewTarget = event.target.closest("[data-review-filter]");
    if (reviewTarget && !reviewTarget.disabled) {
      setReviewFilter(reviewTarget.dataset.reviewFilter);
    }
  }

  function handleKeydown(event) {
    if (els.dialog && els.dialog.open) return;
    if (state.screen !== "exam") return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target;
    if (target && target.closest && target.closest("input, textarea, select, [contenteditable='true']")) return;

    if (event.key === "Escape" && state.navOpen) {
      event.preventDefault();
      closeNav();
      return;
    }

    if (state.navOpen) return;
    if (event.repeat) return;

    const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
    const letterMap = { "1": "A", "2": "B", "3": "C", "4": "D", "5": "E" };
    const letter = LETTERS.includes(key) ? key : letterMap[key];
    if (letter) {
      const question = currentQuestion();
      if (question && !currentAnswer(question)) {
        event.preventDefault();
        selectOption(letter);
      }
      return;
    }

    if (key === "ArrowLeft") {
      event.preventDefault();
      navigate(-1);
    } else if (key === "ArrowRight") {
      event.preventDefault();
      navigate(1);
    }
  }

  function bindDialog() {
    els.dialogCloseBtn.addEventListener("click", () => closeDialog());
    els.dialog.addEventListener("click", (event) => {
      if (event.target === els.dialog) closeDialog();
    });
    els.dialog.addEventListener("close", () => {
      const current = state.dialog;
      state.dialog = null;
      if (current && typeof current.onClose === "function") current.onClose();
    });
    els.dialogActions.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-dialog-index]") : null;
      if (!button || !state.dialog) return;
      const action = state.dialog.actions[Number(button.dataset.dialogIndex)];
      if (!action) return;
      if (typeof action.onClick === "function") action.onClick();
      closeDialog();
    });
  }

  function bindEvents() {
    els.setupForm.addEventListener("submit", handleSetupSubmit);

    els.scopeSelect.addEventListener("change", () => {
      updateCountOptions(els.scopeSelect.value, els.countSelect.value);
      savePrefs();
    });
    els.countSelect.addEventListener("change", savePrefs);
    els.timerSelect.addEventListener("change", savePrefs);
    els.shuffleToggle.addEventListener("change", savePrefs);

    els.categoryCards.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-scope]") : null;
      if (!target) return;
      selectScopeFromHome(target.dataset.scope);
    });

    els.guideBtn.addEventListener("click", openGuide);
    els.resumeBtn.addEventListener("click", resumeSession);
    els.discardSessionBtn.addEventListener("click", discardActiveSession);

    els.clearHistoryBtn.addEventListener("click", async () => {
      if (!state.history.length) return;
      const confirmed = await askConfirm({
        kicker: "Hapus riwayat",
        title: "Hapus semua riwayat ujian?",
        body: "<p>Riwayat skor dan jumlah soal yang pernah dikerjakan akan dihapus dari perangkat ini. Sesi yang sedang berjalan tidak terpengaruh.</p>",
        confirmLabel: "Hapus riwayat",
        cancelLabel: "Batal",
        confirmClass: "btn btn--danger",
      });
      if (!confirmed) return;
      state.history = [];
      writeStore(STORAGE_KEYS.history, state.history);
      renderHistory();
      showToast("Riwayat ujian sudah dihapus.");
    });

    els.questionGrid.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-index]") : null;
      if (!button) return;
      goToQuestion(Number(button.dataset.index));
    });
    els.prevBtn.addEventListener("click", () => navigate(-1));
    els.nextBtn.addEventListener("click", () => {
      if (!state.session) return;
      if (state.session.currentIndex >= state.session.questionIds.length - 1) {
        requestFinish();
      } else {
        navigate(1);
      }
    });
    els.finishExamBtn.addEventListener("click", requestFinish);
    els.sideFinishBtn.addEventListener("click", requestFinish);

    els.openNavBtn.addEventListener("click", openNav);
    els.closeNavBtn.addEventListener("click", () => closeNav());
    els.sidebarOverlay.addEventListener("click", () => closeNav());

    els.resultContent.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const filterButton = event.target.closest("[data-review-filter]");
      if (filterButton && !filterButton.disabled) {
        setReviewFilter(filterButton.dataset.reviewFilter);
      }
    });

    els.optionsList.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("[data-letter]") : null;
      if (!button) return;
      selectOption(button.dataset.letter);
    });

    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeydown);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      if (state.screen !== "exam" || !state.session || state.session.finishedAt) return;
      updateExamTimer();
      const info = timerInfo(state.session);
      if (info.mode === "remaining" && info.expired) finalizeSession("timeout");
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 1024 && state.navOpen) {
        closeNav({ restoreFocus: false });
      }
      syncSidebarInert();
    });

    bindDialog();
  }

  /* ------------------------------------------------------------------
     Initialisation
     ------------------------------------------------------------------ */

  function fatalError() {
    const main = document.querySelector("#main-content");
    if (main) {
      main.innerHTML = `
        <section class="section wrap">
          <div class="panel" style="margin-top:3rem">
            <p class="mini-label">Bank soal tidak tersedia</p>
            <h1 class="section-head" style="display:block;margin-top:.6rem">Data soal gagal dimuat.</h1>
            <p>Pastikan berkas <strong>assets/questions.js</strong> ikut tersalin di samping halaman ini, lalu muat ulang.</p>
          </div>
        </section>`;
    }
  }

  function init() {
    if (!BANK.length) {
      fatalError();
      return;
    }

    buildCategoryInfo();
    cacheElements();
    populateScopeSelect();
    loadPrefs();
    renderCategoryCards();
    bindEvents();
    syncSidebarInert();

    const storedHistory = readStore(STORAGE_KEYS.history, []);
    state.history = Array.isArray(storedHistory)
      ? storedHistory
          .filter((record) => record && typeof record === "object" && Number.isFinite(Number(record.finishedAt)))
          .map((record) => ({
            ...record,
            total: Number(record.total) || 0,
            correct: Number(record.correct) || 0,
            wrong: Number(record.wrong) || 0,
            empty: Number(record.empty) || 0,
            percent: Number(record.percent) || 0,
            durationSec: Number(record.durationSec) || 0,
            durationMin: record.durationMin ? Number(record.durationMin) : null,
          }))
          .slice(0, MAX_HISTORY)
      : [];

    const active = loadActiveSession();
    if (active) {
      state.session = active;
      if (active.deadlineAt && Date.now() >= active.deadlineAt) {
        finalizeSession("timeout");
        return;
      }
    }

    showScreen("home");
    renderHome();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
