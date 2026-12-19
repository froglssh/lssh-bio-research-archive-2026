(function () {
  "use strict";

  const DATA = window.LSSH_BIO_FULL_2026;
  if (!DATA) {
    document.getElementById("app-main").innerHTML =
      '<div class="empty-state"><h2>找不到完整版專題資料檔</h2><p>請確認 data/catalog.js 與 index.html 位於同一目錄。</p></div>';
    return;
  }

  const FONT_SCALES = [0.85, 0.92, 1, 1.12, 1.25, 1.4];
  const ROLE_LABEL = {
    team: "學生團隊",
    experiment: "實驗過程",
    poster: "研究海報",
    award: "競賽獲獎",
    intro: "課程介紹"
  };

  const state = {
    route: { view: "overview", topicId: null, projectId: null },
    topicFilter: "all", // all | award | prof
    methodFilter: "all",
    searchQuery: "",
    fontScaleIdx: (() => {
      const saved = localStorage.getItem("lssh_font_idx");
      const n = saved !== null ? Number(saved) : NaN;
      return Number.isInteger(n) && n >= 0 && n < FONT_SCALES.length ? n : 2;
    })(),
    theme: localStorage.getItem("lssh_theme") || "paper",
    lbList: [],
    lbIdx: 0,
    lbZoomed: false,
    lbTimer: null
  };

  // Build quick lookup maps
  const topicMap = new Map();
  const projectMap = new Map();
  const allProjects = [];
  DATA.topics.forEach((t) => {
    topicMap.set(t.id, t);
    t.projects.forEach((p, idx) => {
      const enriched = { ...p, _topic: t, _indexInTopic: idx };
      projectMap.set(p.id, enriched);
      allProjects.push(enriched);
    });
  });

  // DOM refs
  const tabNavEl = document.getElementById("tab-nav");
  const mainEl = document.getElementById("app-main");
  const searchInput = document.getElementById("global-search");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const fontDecBtn = document.getElementById("font-dec-btn");
  const fontResetBtn = document.getElementById("font-reset-btn");
  const fontIncBtn = document.getElementById("font-inc-btn");
  const fsToggleBtn = document.getElementById("fullscreen-toggle-btn");
  const slideshowLaunchBtn = document.getElementById("slideshow-launch-btn");
  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const awardsHubBtn = document.getElementById("awards-hub-btn");

  const lbEl = document.getElementById("lightbox");
  const lbStageEl = document.getElementById("lb-stage");
  const lbImgEl = document.getElementById("lb-img");
  const lbPageBadgeEl = document.getElementById("lb-page-badge");
  const lbRoleBadgeEl = document.getElementById("lb-role-badge");
  const lbTitleEl = document.getElementById("lb-title");
  const lbCaptionEl = document.getElementById("lb-caption");
  const lbCounterEl = document.getElementById("lb-counter");
  const lbProgressBar = document.getElementById("lb-progress-bar");
  const lbAutoplayBtn = document.getElementById("lb-autoplay-btn");
  const lbZoomBtn = document.getElementById("lb-zoom-btn");
  const lbPrevBtn = document.getElementById("lb-prev-btn");
  const lbNextBtn = document.getElementById("lb-next-btn");
  const lbFsBtn = document.getElementById("lb-fs-btn");
  const lbCloseBtn = document.getElementById("lb-close-btn");

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtPages(pages) {
    if (!pages || !pages.length) return "";
    if (pages.length === 1) return `P.${pages[0]}`;
    const lo = Math.min(...pages);
    const hi = Math.max(...pages);
    return hi - lo + 1 === pages.length ? `P.${lo}–${hi}` : pages.map((p) => `P.${p}`).join(", ");
  }

  /* ==================== Accessibility Bar Controls ==================== */
  function applyFontScale() {
    const val = FONT_SCALES[state.fontScaleIdx];
    document.documentElement.style.setProperty("--font-scale", String(val));
    fontResetBtn.textContent = `${Math.round(val * 100)}%`;
    fontDecBtn.disabled = state.fontScaleIdx === 0;
    fontIncBtn.disabled = state.fontScaleIdx === FONT_SCALES.length - 1;
    try { localStorage.setItem("lssh_font_idx", String(state.fontScaleIdx)); } catch (_) {}
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    themeToggleBtn.textContent = state.theme === "dark" ? "☀ 典藏紙色" : "☾ 暗室投影";
    try { localStorage.setItem("lssh_theme", state.theme); } catch (_) {}
  }

  fontDecBtn.addEventListener("click", () => {
    if (state.fontScaleIdx > 0) { state.fontScaleIdx--; applyFontScale(); }
  });
  fontResetBtn.addEventListener("click", () => {
    state.fontScaleIdx = 2; applyFontScale();
  });
  fontIncBtn.addEventListener("click", () => {
    if (state.fontScaleIdx < FONT_SCALES.length - 1) { state.fontScaleIdx++; applyFontScale(); }
  });
  themeToggleBtn.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "paper" : "dark";
    applyTheme();
  });

  function toggleFullscreen(targetEl) {
    if (!document.fullscreenElement) {
      (targetEl || document.documentElement).requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  fsToggleBtn.addEventListener("click", () => toggleFullscreen(document.documentElement));
  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    fsToggleBtn.textContent = active ? "⤫ 退出全螢幕" : "⛶ 全螢幕";
    lbFsBtn.textContent = active ? "⤫ 退出全螢幕" : "⛶ 全螢幕";
  });

  awardsHubBtn.addEventListener("click", () => {
    clearSearch();
    navigate("#awards");
  });

  slideshowLaunchBtn.addEventListener("click", () => {
    const list = collectSlidesForCurrentView();
    if (list.length) {
      openLightbox(list, 0, true);
    }
  });

  function collectSlidesForCurrentView() {
    if (state.route.view === "project" && projectMap.has(state.route.projectId)) {
      const p = projectMap.get(state.route.projectId);
      return p.images.map((im) => ({ ...im, title: p.title }));
    }
    if (state.route.view === "topic" && topicMap.has(state.route.topicId)) {
      const t = topicMap.get(state.route.topicId);
      const out = [{ src: t.coverImage, page: t.coverPage, role: "intro", title: t.title, caption: "章節封面投影片" }];
      t.projects.forEach((p) => p.images.forEach((im) => out.push({ ...im, title: p.title })));
      return out;
    }
    if (state.route.view === "awards") {
      const out = [];
      allProjects.filter((p) => p.hasAward).forEach((p) => {
        const pick = p.images.find((im) => im.role === "award") || p.images[0];
        if (pick) out.push({ ...pick, title: `${p.title}（${(p.awards || [])[0] || "獲獎作品"}）` });
      });
      return out;
    }
    // overview
    return DATA.overview.introSlides.map((s) => ({ src: s.src, page: s.page, role: "intro", title: s.title, caption: s.desc }));
  }

  /* ==================== Routing ==================== */
  function parseHash() {
    const h = window.location.hash.replace(/^#/, "").trim();
    if (!h || h === "overview") return { view: "overview", topicId: null, projectId: null };
    if (h === "awards") return { view: "awards", topicId: null, projectId: null };
    if (h.startsWith("project/")) {
      const pid = h.slice("project/".length);
      if (projectMap.has(pid)) {
        const p = projectMap.get(pid);
        return { view: "project", topicId: p._topic.id, projectId: pid };
      }
    }
    if (topicMap.has(h)) return { view: "topic", topicId: h, projectId: null };
    return { view: "overview", topicId: null, projectId: null };
  }

  function navigate(hashStr) {
    const clean = hashStr.startsWith("#") ? hashStr : `#${hashStr}`;
    if (window.location.hash !== clean) {
      window.location.hash = clean;
    } else {
      handleRouteChange();
    }
  }

  function clearSearch() {
    state.searchQuery = "";
    searchInput.value = "";
    clearSearchBtn.hidden = true;
  }

  function handleRouteChange() {
    state.route = parseHash();
    state.topicFilter = "all";
    state.methodFilter = "all";
    renderTabs();
    renderMain();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==================== Tabs ==================== */
  function renderTabs() {
    const searching = state.searchQuery.trim().length > 0;
    const awardTotal = allProjects.filter((p) => p.hasAward).length;
    const ovBtn = `
      <button type="button" class="tab-btn ${!searching && state.route.view === "overview" ? "active" : ""}" style="--tab-accent:#1F5C42;" data-nav="#overview">
        <span class="tab-dot"></span><span>總整理</span><span class="tab-count">${allProjects.length}件</span>
      </button>`;
    const awBtn = `
      <button type="button" class="tab-btn ${!searching && state.route.view === "awards" ? "active" : ""}" style="--tab-accent:#A83822;" data-nav="#awards">
        <span class="tab-dot"></span><span>🏆 獲獎榮譽榜</span><span class="tab-count">${awardTotal}</span>
      </button>`;
    const topicBtns = DATA.topics.map((t) => `
      <button type="button" class="tab-btn ${!searching && state.route.topicId === t.id ? "active" : ""}" style="--tab-accent:${esc(t.color)};" data-nav="#${esc(t.id)}">
        <span class="tab-dot"></span><span>${esc(t.shortTitle)}</span><span class="tab-count">${t.projects.length}</span>
      </button>`).join("");

    tabNavEl.innerHTML = ovBtn + awBtn + topicBtns;
    tabNavEl.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        clearSearch();
        navigate(btn.dataset.nav);
      });
    });
  }

  /* ==================== SVG Charts ==================== */
  function buildCohortsSvg(cohorts) {
    const W = 820, H = 285, padL = 46, padR = 46, padT = 28, padB = 54;
    const cw = W - padL - padR, ch = H - padT - padB;
    const step = cw / cohorts.length;
    const barW = Math.min(26, step * 0.56);
    const maxP = 30;
    let bars = "", pts = [], xLabels = "", grid = "";

    [0, 10, 20, 30].forEach((v) => {
      const y = padT + ch - (v / maxP) * ch;
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="currentColor" opacity="0.14" stroke-dasharray="3,3"/>`;
      grid += `<text x="${padL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="currentColor" opacity="0.65" font-family="var(--font-mono)">${v}</text>`;
    });
    [0, 50, 100].forEach((pct) => {
      const y = padT + ch - (pct / 100) * ch;
      grid += `<text x="${W - padR + 7}" y="${(y + 4).toFixed(1)}" font-size="11" fill="#C47622" font-family="var(--font-mono)">${pct}%</text>`;
    });

    cohorts.forEach((c, i) => {
      const cx = padL + step * i + step / 2;
      const bh = (c.projects / maxP) * ch;
      const wh = (c.awards / maxP) * ch;
      bars += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(padT + ch - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="#B5D3C4"><title>${c.year}年 第${c.cohort}屆：指導 ${c.projects} 件、得獎 ${c.awards} 件（${c.rate}%）</title></rect>`;
      bars += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(padT + ch - wh).toFixed(1)}" width="${barW.toFixed(1)}" height="${wh.toFixed(1)}" rx="3" fill="#1F5C42"/>`;
      pts.push({ x: cx, y: padT + ch - (c.rate / 100) * ch, c });
      xLabels += `<text x="${cx.toFixed(1)}" y="${H - 28}" text-anchor="middle" font-size="10.5" fill="currentColor" opacity="0.8" font-family="var(--font-mono)">第${c.cohort}屆</text>`;
      xLabels += `<text x="${cx.toFixed(1)}" y="${H - 13}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.55" font-family="var(--font-mono)">${c.year}年</text>`;
    });

    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const dots = pts.map((p) => `
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.8" fill="#fff" stroke="#C47622" stroke-width="2.1"><title>第${p.c.cohort}屆得獎率：${p.c.rate}%</title></circle>
      <text x="${p.x.toFixed(1)}" y="${(p.y - 8).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#C47622" font-family="var(--font-mono)">${p.c.rate}%</text>`).join("");

    return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="歷屆指導件數與得獎率趨勢圖">${grid}${bars}<path d="${d}" fill="none" stroke="#C47622" stroke-width="2.2"/>${dots}${xLabels}</svg>`;
  }

  function buildCategoriesSvg(categories) {
    const W = 540, rowH = 29, padT = 24, padL = 82, padR = 64, H = padT + categories.length * rowH + 18;
    const barArea = W - padL - padR;
    const rows = categories.map((cat, i) => {
      const y = padT + i * rowH;
      const wT = (cat.projects / 60) * barArea;
      const wA = (cat.awards / 60) * barArea;
      return `
        <text x="${padL - 8}" y="${y + 15}" text-anchor="end" font-size="12" fill="currentColor">${esc(cat.category)}</text>
        <rect x="${padL}" y="${y + 3}" width="${Math.max(wT, 2).toFixed(1)}" height="15" rx="3" fill="#CFE0D6"/>
        <rect x="${padL}" y="${y + 3}" width="${wA.toFixed(1)}" height="15" rx="3" fill="#1F5C42"/>
        <text x="${(padL + wT + 6).toFixed(1)}" y="${y + 15}" font-size="11" fill="currentColor" opacity="0.75" font-family="var(--font-mono)">${cat.projects} (${cat.awardRate}%)</text>`;
    }).join("");
    return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="研究類別統計圖">${rows}</svg>`;
  }

  function buildCompetitionsSvg(competitions) {
    const W = 540, rowH = 33, padT = 26, padL = 112, padR = 40, H = padT + competitions.length * rowH + 18;
    const barArea = W - padL - padR;
    const cols = [
      { key: "first", color: "#C47622", label: "第一名" },
      { key: "second", color: "#DE9D4E", label: "第二名" },
      { key: "third", color: "#2D7A58", label: "第三名" },
      { key: "fourth", color: "#5E9B80", label: "第四名/佳作" },
      { key: "finalist", color: "#A4C2B4", label: "入圍/發表" }
    ];
    let lx = 20, legend = "";
    cols.forEach((c) => {
      legend += `<rect x="${lx}" y="-8" width="10" height="10" rx="2" fill="${c.color}"/><text x="${lx + 13}" y="1" font-size="10.5" fill="currentColor" opacity="0.8">${c.label}</text>`;
      lx += c.label.length * 11 + 26;
    });
    const rows = competitions.map((it, i) => {
      const y = padT + i * rowH;
      let cx = padL, segs = "";
      cols.forEach((c) => {
        const v = it[c.key] || 0;
        if (v > 0) {
          const w = (v / 35) * barArea;
          segs += `<rect x="${cx.toFixed(1)}" y="${y + 4}" width="${w.toFixed(1)}" height="18" fill="${c.color}"><title>${it.name} ${c.label}：${v}</title></rect>`;
          cx += w;
        }
      });
      return `<text x="${padL - 8}" y="${y + 17}" text-anchor="end" font-size="12" fill="currentColor">${esc(it.name)}</text>${segs}<text x="${(cx + 6).toFixed(1)}" y="${y + 17}" font-size="11.5" font-weight="600" fill="currentColor" font-family="var(--font-mono)">${it.total}</text>`;
    }).join("");
    return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="科展競賽獲獎分布圖"><g transform="translate(0,12)">${legend}</g>${rows}</svg>`;
  }

  /* ==================== Layer 1: Overview ==================== */
  function renderOverview() {
    const ov = DATA.overview;
    const awardCount = allProjects.filter((p) => p.hasAward).length;

    const introCards = ov.introSlides.map((s, idx) => `
      <div class="intro-slide-card" data-intro-idx="${idx}">
        <img src="${esc(s.src)}" alt="${esc(s.title)}" loading="lazy" />
        <div class="intro-slide-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span class="intro-slide-page">P.${s.page}</span>
            ${s.url ? `<a class="intro-video-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">▶ 觀看影片 ↗</a>` : ""}
          </div>
          <h3 class="intro-slide-title">${esc(s.title)}</h3>
          <p class="intro-slide-desc">${esc(s.desc)}</p>
        </div>
      </div>`).join("");

    const topicCards = DATA.topics.map((t) => {
      const aw = t.projects.filter((p) => p.hasAward).length;
      return `
        <button type="button" class="topic-nav-card" style="--topic-color:${esc(t.color)};" data-nav="#${esc(t.id)}">
          <img class="topic-card-thumb" src="${esc(t.coverImage)}" alt="${esc(t.title)}" loading="lazy" />
          <div class="topic-card-body">
            <div class="topic-card-meta"><span>${esc(t.pagesLabel)}</span><span>${t.projects.length} 件獨立作品</span></div>
            <h3 class="topic-card-title">${esc(t.title)}</h3>
            <p class="topic-card-desc">${esc(t.description)}</p>
            <div class="topic-card-footer">
              ${aw ? `<span class="topic-award-pill">🏆 ${aw} 件獲獎剖析</span>` : `<span></span>`}
              <span class="topic-card-cta">進入主題目錄 →</span>
            </div>
          </div>
        </button>`;
    }).join("");

    const cohortRows = ov.cohorts.map((c) => `<tr><td>${c.year}</td><td>第 ${c.cohort} 屆</td><td>${esc(c.teachers)}</td><td>${esc(c.studentsRaw)}</td><td>${esc(c.projectsRaw)}</td><td>${c.awards}</td><td>${c.rate}%</td></tr>`).join("");
    const catRows = ov.categories.map((c) => `<tr><td>${esc(c.category)}</td><td>${c.projects}</td><td>${c.profSupport}</td><td>${c.profRate}%</td><td>${c.awards}</td><td>${c.awardRate}%</td></tr>`).join("");
    const compRows = ov.competitions.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.first || "—"}</td><td>${c.second || "—"}</td><td>${c.third || "—"}</td><td>${c.fourth || "—"}</td><td>${c.finalist || "—"}</td><td><strong>${c.total}</strong></td></tr>`).join("");

    mainEl.innerHTML = `
      <section class="overview-hero">
        <div>
          <span class="hero-kicker">P.1 – P.13 &amp; P.500 · 500 頁完整版典藏教學系統</span>
          <h2 class="hero-title">${esc(ov.heroTitle)}</h2>
          <p class="hero-teacher-line"><span>授課／指導教師：<strong>林獻升老師、郭瓊華老師</strong>（臺北市立麗山高中生物科）</span></p>
          <p class="hero-desc">${esc(ov.heroSubtitle)}</p>
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-num">172</div><div class="kpi-label">歷屆指導專題件數</div></div>
            <div class="kpi-card"><div class="kpi-num">163</div><div class="kpi-label">國內外科展獲獎項次</div></div>
            <div class="kpi-card"><div class="kpi-num">${allProjects.length}</div><div class="kpi-label">本館獨立作品小分頁</div></div>
            <div class="kpi-card"><div class="kpi-num">${awardCount}</div><div class="kpi-label">含評審得獎原因剖析</div></div>
          </div>
        </div>
        <div class="hero-cover-frame" data-intro-idx="0">
          <img src="assets/slides/p001.jpg" alt="麗山高中生物專題研究與科展競賽封面" />
          <div class="hero-cover-caption"><span>點擊放大原封面／播放介紹投影片</span><span>P.1 / 500</span></div>
        </div>
      </section>

      <section class="section-block portal-links-section" aria-label="多元學習與原始資料入口">
        <div class="section-header">
          <h2 class="section-title">多元學習與原始資料入口</h2>
          <p class="section-subtitle">搭配教學影片、500 頁有聲導覽簡報與歷屆原始報告書，完整延伸查詢與自學</p>
        </div>
        <div class="portal-links-grid">
          <a class="portal-card is-video" href="https://youtu.be/6iPntHz3w50?si=EU-3FWOFcoLAMYUn" target="_blank" rel="noopener noreferrer">
            <div class="portal-card-top">
              <span class="portal-icon" aria-hidden="true">▶</span>
              <span class="portal-kicker">YOUTUBE 教學影片</span>
            </div>
            <h3 class="portal-title">生物專題研究教學影片</h3>
            <p class="portal-desc">透過影音導覽快速掌握課程架構、歷屆研究脈絡與代表性專題重點（新分頁開啟）。</p>
            <span class="portal-cta">立即觀看影片 ↗</span>
          </a>
          <a class="portal-card is-audio" href="https://froglssh.github.io/lssh-bio-research-topics-full-2026/" target="_blank" rel="noopener noreferrer">
            <div class="portal-card-top">
              <span class="portal-icon" aria-hidden="true">🔊</span>
              <span class="portal-kicker">公開免密碼 · 500 頁有聲網頁</span>
            </div>
            <h3 class="portal-title">有聲版簡報網頁</h3>
            <p class="portal-desc">完整 500 頁投影片逐頁搭配臺灣女聲旁白（曉臻），支援自動播放、跳頁與語速調整。</p>
            <span class="portal-cta">開啟有聲簡報 ↗</span>
          </a>
          <a class="portal-card is-report" href="https://drive.google.com/drive/u/0/folders/0B5e4KVIrWG40Zno1c2dOWTRIU28?resourcekey=0-jwxapucMIodWijm-TMe0QQ" target="_blank" rel="noopener noreferrer">
            <div class="portal-card-top">
              <span class="portal-icon" aria-hidden="true">📁</span>
              <span class="portal-kicker">GOOGLE 雲端總資料夾</span>
            </div>
            <h3 class="portal-title">歷屆專題成果報告書</h3>
            <p class="portal-desc">直接開啟原始專題成果報告書雲端資料夾，深入查閱學生完整研究報告電子檔。</p>
            <span class="portal-cta">查看原始報告書 ↗</span>
          </a>
        </div>
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">十大研究主題分頁總覽</h2>
          <p class="section-subtitle">先選主題進入「作品目錄牆」，點擊任一作品即開啟該作品的<strong>專屬獨立小分頁</strong></p>
        </div>
        <div class="topic-cards-grid">${topicCards}</div>
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">麗山生物專題環境、師資團隊與三年課程藍圖（P.1–P.9）</h2>
          <p class="section-subtitle">點擊任一投影片即可全螢幕放大檢視細節</p>
        </div>
        <div class="intro-grid">${introCards}</div>
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">課程與科展競賽數據視覺化（P.10–P.13）</h2>
          <p class="section-subtitle">離線互動 SVG 圖表，滑鼠懸停可檢視數值</p>
        </div>
        <div class="charts-grid">
          <div class="chart-card full-span">
            <h3>歷屆生物專題課程指導件數與競賽得獎率（92–114 學年度）</h3>
            <p class="chart-note">涵蓋第 3–25 屆（獻升與瓊華老師指導）修課規模與競賽得獎率變化</p>
            ${buildCohortsSvg(ov.cohorts)}
          </div>
          <div class="chart-card">
            <h3>研究題目類別分布與得獎率（172 件）</h3>
            <p class="chart-note">動物與植物為大宗；醫學、生化、微生物與工程環境高度結合校外大學實驗室</p>
            ${buildCategoriesSvg(ov.categories)}
          </div>
          <div class="chart-card">
            <h3>國內外科展競賽獲獎分布（163 項）</h3>
            <p class="chart-note">含北市科展、全國科展、TISF 臺灣國際科展、旺宏科學獎與國外科展競賽</p>
            ${buildCompetitionsSvg(ov.competitions)}
          </div>
        </div>
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">原始統計總表（P.10–P.13）</h2>
          <p class="section-subtitle">點擊展開核對原始簡報數據表格</p>
        </div>
        <div class="tables-accordion">
          <details class="data-details" open><summary>表一：歷屆生物專題研究課程統計（P.10–P.11）</summary><div class="table-scroll"><table class="stat-table"><thead><tr><th>學年度</th><th>屆別</th><th>指導教師</th><th>修課人數</th><th>指導件數</th><th>得獎件數</th><th>得獎率</th></tr></thead><tbody>${cohortRows}</tbody></table></div></details>
          <details class="data-details"><summary>表二：研究題目類別統計（P.12）</summary><div class="table-scroll"><table class="stat-table"><thead><tr><th>類別</th><th>指導件數</th><th>教授支援</th><th>支援率</th><th>得獎件數</th><th>得獎率</th></tr></thead><tbody>${catRows}</tbody><tfoot><tr><td>件數總計</td><td>172</td><td>58</td><td>34%</td><td>60</td><td>35%</td></tr></tfoot></table></div></details>
          <details class="data-details"><summary>表三：科展競賽成果統計（P.13）</summary><div class="table-scroll"><table class="stat-table"><thead><tr><th>競賽種類</th><th>第一名</th><th>第二名</th><th>第三名</th><th>第四名／佳作</th><th>入圍／發表</th><th>總計</th></tr></thead><tbody>${compRows}</tbody><tfoot><tr><td>總計</td><td>38 (16%)</td><td>13 (8%)</td><td>31 (23%)</td><td>48 (31%)</td><td>33 (22%)</td><td>163</td></tr></tfoot></table></div></details>
        </div>
      </section>

      <section class="closing-banner">
        <div>
          <h3>探尋繽紛美妙的生物・編織幸福圓滿的生命</h3>
          <p>Love biology · Love yourself · Love nature life —— 從金面山自然生態到國際科展殿堂，500 頁完整見證麗山高中生物專題二十五屆的研究傳承與科學創造力。</p>
        </div>
        <div class="closing-thumb" id="closing-thumb-btn">
          <img src="assets/slides/p500.jpg" alt="結語頁 P.500" loading="lazy" />
        </div>
      </section>
    `;

    mainEl.querySelectorAll("[data-nav]").forEach((el) => el.addEventListener("click", () => navigate(el.dataset.nav)));
    mainEl.querySelectorAll("[data-intro-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        const list = ov.introSlides.map((s) => ({ src: s.src, page: s.page, role: "intro", title: s.title, caption: s.desc }));
        openLightbox(list, Number(el.dataset.introIdx), false);
      });
    });
    document.getElementById("closing-thumb-btn").addEventListener("click", () => {
      openLightbox([{ src: "assets/slides/p500.jpg", page: 500, role: "intro", title: "結語", caption: "Love biology · Love yourself · Love nature life" }], 0, false);
    });
  }

  /* ==================== Layer 2: Project Index Cards ==================== */
  function buildIndexCard(p, displayNum, showTopicBadge = false) {
    const thumb = (p.images.find((i) => i.role === "poster") || p.images[0] || {}).src || "";
    const metaLine = [p.cohort, p.students ? `學生：${p.students}` : ""].filter(Boolean).join(" ｜ ") || "點擊查看完整研究內容與圖片";
    const awardLine = p.hasAward && p.awards && p.awards.length ? p.awards[0] : "";
    const tagsHtml = (p.methodTags || []).slice(0, 3).map((tg) => `<span class="mini-tag">${esc(tg)}</span>`).join("");
    const resList = p.resources || [];
    const hasReport = resList.some((r) => r.type === "report");
    const hasFolder = resList.some((r) => r.type === "folder");
    const hasVideo = resList.some((r) => r.type === "video");
    const resBadge = hasReport
      ? `<span class="mini-tag resource-report">📄 成果電子檔</span>`
      : hasFolder
        ? `<span class="mini-tag resource-folder">📁 雲端資料夾</span>`
        : hasVideo
          ? `<span class="mini-tag resource-video">▶ 影音紀錄</span>`
          : "";

    return `
      <button type="button" class="index-card ${p.hasAward ? "awarded" : ""}" style="--topic-color:${esc(p._topic.color)};" data-open-proj="${esc(p.id)}">
        <div class="index-card-media">
          <img src="${esc(thumb)}" alt="${esc(p.title)}" loading="lazy" />
          ${p.hasAward ? `<span class="index-card-award-ribbon">🏆 得獎作品</span>` : ""}
        </div>
        <div class="index-card-body">
          <div class="index-card-top">
            <span class="index-card-num">${showTopicBadge ? esc(p._topic.shortTitle) : `#${String(displayNum).padStart(2, "0")}`}</span>
            <span>${fmtPages(p.pages)} · ${p.images.length} 張圖</span>
          </div>
          <h3 class="index-card-title">${esc(p.title)}</h3>
          <div class="index-card-meta">${esc(metaLine)}</div>
          <div class="index-card-tags">
            ${awardLine ? `<span class="mini-tag award">★ ${esc(awardLine.length > 26 ? awardLine.slice(0, 26) + "…" : awardLine)}</span>` : ""}
            ${resBadge}
            ${tagsHtml}
          </div>
          <div class="index-card-cta">開啟獨立小分頁閱讀詳細解說 →</div>
        </div>
      </button>`;
  }

  function renderTopicDirectory(topicId) {
    const topic = topicMap.get(topicId);
    if (!topic) return renderOverview();

    const baseProjects = topic.projects.map((p) => projectMap.get(p.id));
    const methodCounts = new Map();
    baseProjects.forEach((p) => (p.methodTags || []).forEach((m) => methodCounts.set(m, (methodCounts.get(m) || 0) + 1)));
    const allMethods = Array.from(methodCounts.keys()).sort((a, b) => methodCounts.get(b) - methodCounts.get(a) || a.localeCompare(b, "zh-Hant"));
    const awardCount = baseProjects.filter((p) => p.hasAward).length;
    const profCount = baseProjects.filter((p) => Boolean(p.professors)).length;
    const resCount = baseProjects.filter((p) => (p.resources || []).length > 0).length;

    const filtered = baseProjects.filter((p) => {
      if (state.topicFilter === "award" && !p.hasAward) return false;
      if (state.topicFilter === "prof" && !p.professors) return false;
      if (state.topicFilter === "resource" && !(p.resources || []).length) return false;
      if (state.methodFilter !== "all" && !(p.methodTags || []).includes(state.methodFilter)) return false;
      return true;
    });

    const methodChips = allMethods.length > 14
      ? `<label style="display:inline-flex;align-items:center;gap:6px;font-size:0.84rem;color:var(--muted);">關鍵方法篩選：
          <select id="method-select" class="sibling-select" style="max-width:260px;">
            <option value="all" ${state.methodFilter === "all" ? "selected" : ""}>全部方法（共 ${allMethods.length} 種標籤）</option>
            ${allMethods.map((m) => `<option value="${esc(m)}" ${state.methodFilter === m ? "selected" : ""}>${esc(m)}（${methodCounts.get(m)}）</option>`).join("")}
          </select>
        </label>`
      : allMethods.length > 1
        ? `<button type="button" class="filter-chip ${state.methodFilter === "all" ? "active" : ""}" data-method="all">全部方法</button>` +
          allMethods.map((m) => `<button type="button" class="filter-chip ${state.methodFilter === m ? "active" : ""}" data-method="${esc(m)}">${esc(m)}</button>`).join("")
        : "";

    mainEl.innerHTML = `
      <section class="topic-banner" style="--topic-color:${esc(topic.color)};">
        <div class="topic-banner-cover" id="topic-cover-zoom">
          <img src="${esc(topic.coverImage)}" alt="${esc(topic.title)}" />
        </div>
        <div>
          <span class="topic-banner-kicker">${esc(topic.pagesLabel)} · 本主題收錄 ${topic.projects.length} 件獨立作品（點擊任一卡片進入獨立小分頁）</span>
          <h2 class="topic-banner-title">${esc(topic.title)}</h2>
          <p class="topic-banner-desc">${esc(topic.description)}</p>
          <div class="filter-bar" style="margin-bottom:8px;">
            <button type="button" class="filter-chip ${state.topicFilter === "all" ? "active" : ""}" data-filter="all">全部 (${baseProjects.length})</button>
            <button type="button" class="filter-chip ${state.topicFilter === "award" ? "active" : ""}" data-filter="award">🏆 獲獎作品 (${awardCount})</button>
            <button type="button" class="filter-chip ${state.topicFilter === "resource" ? "active" : ""}" data-filter="resource">📄 含成果電子檔 (${resCount})</button>
            <button type="button" class="filter-chip ${state.topicFilter === "prof" ? "active" : ""}" data-filter="prof">校外教授指導 (${profCount})</button>
          </div>
          ${methodChips ? `<div class="filter-bar">${methodChips}</div>` : ""}
        </div>
      </section>

      <div class="project-index-grid">
        ${filtered.length ? filtered.map((p, i) => buildIndexCard(p, p._indexInTopic + 1, false)).join("") : '<div class="empty-state" style="grid-column:1/-1;">目前篩選條件下無符合作品。</div>'}
      </div>
    `;

    mainEl.querySelectorAll("[data-filter]").forEach((btn) => btn.addEventListener("click", () => { state.topicFilter = btn.dataset.filter; renderTopicDirectory(topicId); }));
    mainEl.querySelectorAll("[data-method]").forEach((btn) => btn.addEventListener("click", () => { state.methodFilter = btn.dataset.method; renderTopicDirectory(topicId); }));
    const methodSel = document.getElementById("method-select");
    if (methodSel) methodSel.addEventListener("change", (ev) => { state.methodFilter = ev.target.value; renderTopicDirectory(topicId); });
    mainEl.querySelectorAll("[data-open-proj]").forEach((btn) => btn.addEventListener("click", () => navigate(`#project/${btn.dataset.openProj}`)));
    document.getElementById("topic-cover-zoom").addEventListener("click", () => {
      openLightbox([{ src: topic.coverImage, page: topic.coverPage, role: "intro", title: topic.title, caption: "章節封面投影片" }], 0, false);
    });
  }

  function renderAwardsHub() {
    const awarded = allProjects.filter((p) => p.hasAward);
    mainEl.innerHTML = `
      <section class="topic-banner" style="--topic-color:#A83822;">
        <div class="topic-banner-cover" style="background:linear-gradient(135deg,#A83822,#C47622);color:#fff;padding:24px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;">
          <div style="font-size:2.6rem;">🏆</div>
          <div style="font-family:var(--font-mono);font-size:1.5rem;font-weight:700;">${awarded.length} 件</div>
          <div style="font-size:0.82rem;opacity:0.9;">具完整得獎原因剖析</div>
        </div>
        <div>
          <span class="topic-banner-kicker">SCIENCE FAIR HONORS &amp; JUDGE ANALYSIS</span>
          <h2 class="topic-banner-title">科展競賽獲獎作品榮譽榜</h2>
          <p class="topic-banner-desc">集結所有臺北市科展、全國科展、TISF 臺灣國際科展、旺宏科學獎、青少年發明展與國外科展獲獎作品。點擊任一作品進入獨立小分頁，即可閱讀「評審視角：創意、深度與為何能得獎」完整剖析！</p>
        </div>
      </section>
      <div class="project-index-grid">
        ${awarded.map((p, i) => buildIndexCard(p, i + 1, true)).join("")}
      </div>
    `;
    mainEl.querySelectorAll("[data-open-proj]").forEach((btn) => btn.addEventListener("click", () => navigate(`#project/${btn.dataset.openProj}`)));
  }

  /* ==================== Layer 3: Single Project Dedicated Sub-page ==================== */
  function renderProjectDetail(projectId) {
    const p = projectMap.get(projectId);
    if (!p) return renderOverview();

    const topic = p._topic;
    const siblings = topic.projects;
    const idx = p._indexInTopic;
    const prevProj = idx > 0 ? siblings[idx - 1] : null;
    const nextProj = idx < siblings.length - 1 ? siblings[idx + 1] : null;

    const optionsHtml = siblings.map((s, i) =>
      `<option value="${esc(s.id)}" ${s.id === p.id ? "selected" : ""}>#${String(i + 1).padStart(2, "0")} ${esc(s.title.length > 22 ? s.title.slice(0, 22) + "…" : s.title)}</option>`
    ).join("");

    const dossierItems = [
      { label: "屆別", value: p.cohort || "詳見原簡報圖覽" },
      { label: "研究學生", value: p.students || "原頁未具名" },
      { label: "校內指導教師", value: p.teachers || "麗山高中生物科教師群" },
      { label: "校外教授／機構", value: p.professors || "校內獨立完成" }
    ];
    if (p.competitions && p.competitions.length) {
      dossierItems.push({ label: "參加比賽項目", value: p.competitions.join("、") });
    }

    const awardsBox = p.hasAward && p.awards && p.awards.length
      ? `
        <section class="awards-showcase">
          <h3>🏆 參賽項目與競賽得獎榮譽紀錄</h3>
          <ul class="award-list">
            ${p.awards.map((a) => `<li><span>★</span><span>${esc(a)}</span></li>`).join("")}
          </ul>
        </section>`
      : "";

    const resIconMap = { report: "📄", folder: "📁", video: "▶" };
    const resourcesBox = p.resources && p.resources.length
      ? `
        <section class="resources-box">
          <div class="resources-head">
            <h3>📎 完整專題成果報告電子檔與雲端資源</h3>
            <span class="resources-note">點擊按鈕將開啟外部 Google 雲端／YouTube 連結（來源：原 500 頁簡報內嵌連結）</span>
          </div>
          <div class="resources-actions">
            ${p.resources.map((r) => `
              <a class="resource-btn is-${esc(r.type)}" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">
                <span class="resource-btn-icon">${resIconMap[r.type] || "🔗"}</span>
                <span class="resource-btn-label">${esc(r.label)}</span>
                <span class="resource-btn-meta">P.${r.page} ↗</span>
              </a>`).join("")}
          </div>
        </section>`
      : "";

    const g = p.guide || {};
    const guideHtml = `
      <section class="guide-section">
        <h3>📖 詳細研究解說（寫給同學看的深度導讀）</h3>
        <div class="guide-grid">
          <div class="guide-block"><h4>① 研究背景與問題意識</h4><p>${esc(g.background || "")}</p></div>
          <div class="guide-block"><h4>② 實驗設計與研究方法</h4><p>${esc(g.method || "")}</p></div>
          <div class="guide-block"><h4>③ 主要發現與科學結論</h4><p>${esc(g.findings || "")}</p></div>
          <div class="guide-block"><h4>④ 給學弟妹的探究啟發</h4><p>${esc(g.takeaway || "")}</p></div>
        </div>
      </section>`;

    const aa = p.awardAnalysis;
    const judgeHtml = p.hasAward && aa
      ? `
        <section class="judge-analysis">
          <h3>🏅 評審視角深度剖析：為什麼這件作品能得獎？</h3>
          <p class="judge-subtitle">依據科展三大評分向度（創意、研究深度、表達與應用價值）解析本作品之脫穎而出關鍵</p>
          <div class="judge-grid">
            <div class="judge-card"><h4>💡 創意與選題巧思</h4><p>${esc(aa.creativity || "")}</p></div>
            <div class="judge-card"><h4>🔬 研究深度與方法嚴謹度</h4><p>${esc(aa.depth || "")}</p></div>
            <div class="judge-card"><h4>🚀 應用價值與表達亮點</h4><p>${esc(aa.impact || "")}</p></div>
          </div>
          <div class="judge-verdict">評審總評：${esc(aa.verdict || "")}</div>
        </section>`
      : "";

    const galleryHtml = p.images.map((im, i) => `
      <figure class="slide-figure" data-proj-img-idx="${i}">
        <img src="${esc(im.src)}" alt="${esc(p.title)} - ${esc(im.caption)}" loading="lazy" />
        <figcaption class="slide-figcaption">
          <span class="role-badge role-${esc(im.role || "poster")}">${esc(ROLE_LABEL[im.role] || "簡報圖覽")}</span>
          <span style="flex:1;">${esc(im.caption)}</span>
          <span class="slide-page-tag">P.${im.page}</span>
        </figcaption>
      </figure>`).join("");

    mainEl.innerHTML = `
      <div style="--topic-color:${esc(topic.color)};">
        <nav class="project-nav-bar" aria-label="作品獨立分頁導覽">
          <div class="breadcrumb">
            <button type="button" data-nav="#overview">總整理</button>
            <span>›</span>
            <button type="button" data-nav="#${esc(topic.id)}">${esc(topic.shortTitle)}</button>
            <span>›</span>
            <span>作品 #${String(idx + 1).padStart(2, "0")}</span>
          </div>
          <div class="project-nav-controls">
            <button type="button" class="nav-action-btn" id="prev-proj-btn" ${prevProj ? "" : "disabled"}>← 上一件</button>
            <select class="jump-select" id="sibling-jump-select" aria-label="快速切換同主題其他作品">${optionsHtml}</select>
            <button type="button" class="nav-action-btn" id="next-proj-btn" ${nextProj ? "" : "disabled"}>下一件 →</button>
            <button type="button" class="nav-action-btn primary" id="play-proj-slides-btn">▶ 播放本作品簡報</button>
            <button type="button" class="nav-action-btn" id="print-proj-btn">🖨 列印導讀</button>
          </div>
        </nav>

        <article class="detail-hero">
          <div class="detail-badges">
            <span class="detail-kicker">${esc(topic.shortTitle)} · #${String(idx + 1).padStart(2, "0")}</span>
            <span class="project-pages-badge" style="font-family:var(--font-mono);font-size:0.76rem;padding:3px 10px;border-radius:999px;background:var(--bg-paper);border:1px solid var(--border-linen);color:var(--ink-muted);">${fmtPages(p.pages)} · 共 ${p.images.length} 張原圖</span>
            ${(p.methodTags || []).map((t) => `<span class="mini-tag">${esc(t)}</span>`).join("")}
          </div>
          <h2 class="detail-title">${esc(p.title)}</h2>
          <div class="dossier-grid">
            ${dossierItems.map((it) => `<div class="dossier-item"><div class="dossier-label">${esc(it.label)}</div><div class="dossier-value">${esc(it.value)}</div></div>`).join("")}
          </div>
        </article>

        ${awardsBox}
        ${resourcesBox}
        ${guideHtml}
        ${judgeHtml}

        <section class="detail-gallery-section">
          <div class="detail-gallery-header">
            <h3>🖼️ 原始簡報、海報與得獎紀錄圖覽（${p.images.length} 張）</h3>
            <span style="font-size:0.84rem;color:var(--ink-muted);">點擊任一圖片可全螢幕放大原圖並左右切換</span>
          </div>
          <div class="detail-media-grid ${p.images.length === 1 ? "single" : ""}">
            ${galleryHtml}
          </div>
        </section>
      </div>
    `;

    mainEl.querySelectorAll("[data-nav]").forEach((btn) => btn.addEventListener("click", () => navigate(btn.dataset.nav)));
    document.getElementById("prev-proj-btn").addEventListener("click", () => { if (prevProj) navigate(`#project/${prevProj.id}`); });
    document.getElementById("next-proj-btn").addEventListener("click", () => { if (nextProj) navigate(`#project/${nextProj.id}`); });
    document.getElementById("sibling-jump-select").addEventListener("change", (e) => navigate(`#project/${e.target.value}`));
    document.getElementById("print-proj-btn").addEventListener("click", () => window.print());

    const projSlides = p.images.map((im) => ({ ...im, title: p.title }));
    document.getElementById("play-proj-slides-btn").addEventListener("click", () => openLightbox(projSlides, 0, true));
    mainEl.querySelectorAll("[data-proj-img-idx]").forEach((fig) => {
      fig.addEventListener("click", () => openLightbox(projSlides, Number(fig.dataset.projImgIdx), false));
    });
  }

  /* ==================== Search ==================== */
  function renderSearchResults() {
    const q = state.searchQuery.trim().toLowerCase();
    const matches = allProjects.filter((p) => {
      const hay = [
        p.title, p.cohort, p.students, p.teachers, p.professors,
        (p.competitions || []).join(" "),
        (p.awards || []).join(" "),
        (p.methodTags || []).join(" "),
        p.guide ? Object.values(p.guide).join(" ") : "",
        p.awardAnalysis ? Object.values(p.awardAnalysis).join(" ") : "",
        p.pages.map((pg) => `p.${pg} p${pg} ${pg}`).join(" "),
        p._topic.title
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });

    mainEl.innerHTML = `
      <div class="search-status-bar">
        <span><strong>全站搜尋結果：</strong>「${esc(state.searchQuery)}」共找到 <strong>${matches.length}</strong> 件獨立作品</span>
        <button id="search-clear-inline" type="button" class="filter-chip">清除搜尋返回</button>
      </div>
      <div class="project-index-grid">
        ${matches.length ? matches.map((p, i) => buildIndexCard(p, i + 1, true)).join("") : `<div class="empty-state" style="grid-column:1/-1;">找不到符合「${esc(state.searchQuery)}」的作品，建議改搜生物名稱、學生姓名、教授姓氏、比賽名稱或頁碼。</div>`}
      </div>
    `;
    document.getElementById("search-clear-inline").addEventListener("click", () => { clearSearch(); renderTabs(); renderMain(); });
    mainEl.querySelectorAll("[data-open-proj]").forEach((btn) => btn.addEventListener("click", () => { clearSearch(); navigate(`#project/${btn.dataset.openProj}`); }));
  }

  /* ==================== Lightbox / Slideshow Player ==================== */
  function stopAutoplay() {
    if (state.lbTimer) {
      clearInterval(state.lbTimer);
      state.lbTimer = null;
    }
    lbAutoplayBtn.classList.remove("playing");
    lbAutoplayBtn.textContent = "▶ 自動播放";
    lbProgressBar.style.width = "0%";
  }

  function startAutoplay() {
    stopAutoplay();
    lbAutoplayBtn.classList.add("playing");
    lbAutoplayBtn.textContent = "⏸ 暫停播放";
    let elapsed = 0;
    const dur = 4500;
    state.lbTimer = setInterval(() => {
      elapsed += 250;
      lbProgressBar.style.width = `${Math.min(100, (elapsed / dur) * 100)}%`;
      if (elapsed >= dur) {
        elapsed = 0;
        if (state.lbIdx < state.lbList.length - 1) {
          state.lbIdx++;
        } else {
          state.lbIdx = 0;
        }
        updateLightbox();
      }
    }, 250);
  }

  function openLightbox(list, idx = 0, autoStart = false) {
    if (!list || !list.length) return;
    state.lbList = list;
    state.lbIdx = Math.max(0, Math.min(idx, list.length - 1));
    state.lbZoomed = false;
    updateLightbox();
    lbEl.hidden = false;
    document.body.style.overflow = "hidden";
    if (autoStart && list.length > 1) startAutoplay();
  }

  function closeLightbox() {
    stopAutoplay();
    if (document.fullscreenElement === lbEl) {
      document.exitFullscreen?.().catch(() => {});
    }
    lbEl.hidden = true;
    document.body.style.overflow = "";
  }

  function updateLightbox() {
    const it = state.lbList[state.lbIdx];
    if (!it) return;
    lbImgEl.src = it.src;
    lbImgEl.alt = it.title || "";
    lbPageBadgeEl.textContent = `P.${it.page}`;
    if (it.role && ROLE_LABEL[it.role]) {
      lbRoleBadgeEl.hidden = false;
      lbRoleBadgeEl.textContent = ROLE_LABEL[it.role];
    } else {
      lbRoleBadgeEl.hidden = true;
    }
    lbTitleEl.textContent = it.title || "";
    lbCaptionEl.textContent = it.caption || "";
    lbCounterEl.textContent = `${state.lbIdx + 1} / ${state.lbList.length}`;
    lbPrevBtn.disabled = state.lbIdx <= 0;
    lbNextBtn.disabled = state.lbIdx >= state.lbList.length - 1;
    lbStageEl.classList.toggle("zoomed", state.lbZoomed);
    lbZoomBtn.textContent = state.lbZoomed ? "符合視窗" : "放大原圖";
  }

  lbAutoplayBtn.addEventListener("click", () => {
    if (state.lbTimer) stopAutoplay();
    else if (state.lbList.length > 1) startAutoplay();
  });
  lbZoomBtn.addEventListener("click", () => { state.lbZoomed = !state.lbZoomed; updateLightbox(); });
  lbPrevBtn.addEventListener("click", () => { stopAutoplay(); if (state.lbIdx > 0) { state.lbIdx--; updateLightbox(); } });
  lbNextBtn.addEventListener("click", () => { stopAutoplay(); if (state.lbIdx < state.lbList.length - 1) { state.lbIdx++; updateLightbox(); } });
  lbFsBtn.addEventListener("click", () => toggleFullscreen(lbEl));
  lbCloseBtn.addEventListener("click", closeLightbox);
  lbEl.querySelectorAll('[data-close="true"]').forEach((el) => el.addEventListener("click", closeLightbox));

  document.addEventListener("keydown", (e) => {
    if (lbEl.hidden) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft" && state.lbIdx > 0) { stopAutoplay(); state.lbIdx--; updateLightbox(); }
    if (e.key === "ArrowRight" && state.lbIdx < state.lbList.length - 1) { stopAutoplay(); state.lbIdx++; updateLightbox(); }
    if (e.key === " ") {
      e.preventDefault();
      if (state.lbTimer) stopAutoplay();
      else if (state.lbList.length > 1) startAutoplay();
    }
  });

  /* ==================== Global Events ==================== */
  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    clearSearchBtn.hidden = !state.searchQuery;
    renderTabs();
    renderMain();
  });
  clearSearchBtn.addEventListener("click", () => { clearSearch(); renderTabs(); renderMain(); searchInput.focus(); });
  window.addEventListener("hashchange", handleRouteChange);

  function renderMain() {
    if (state.searchQuery.trim()) return renderSearchResults();
    if (state.route.view === "awards") return renderAwardsHub();
    if (state.route.view === "topic") return renderTopicDirectory(state.route.topicId);
    if (state.route.view === "project") return renderProjectDetail(state.route.projectId);
    return renderOverview();
  }

  applyFontScale();
  applyTheme();
  state.route = parseHash();
  renderTabs();
  renderMain();
})();
