const SEVERITIES = ["Critical", "High", "Medium", "Low", "Trivial"];
const PROGRESS_STAGES = [
  "Not Started",
  "In Development",
  "In Code Review",
  "In QA",
  "Ready for Release",
  "Live"
];

const SEVERITY_COLORS = {
  Critical: "#c92a2a",
  High: "#e67700",
  Medium: "#2f80ed",
  Low: "#2f9e44",
  Trivial: "#8a63d2"
};

const PROGRESS_COLORS = {
  "Not Started": "#7d8fa3",
  "In Development": "#2f80ed",
  "In Code Review": "#8a63d2",
  "In QA": "#e67700",
  "Ready for Release": "#126e82",
  Live: "#2f9e44"
};

const state = {
  bugs: [],
  progressEvents: [],
  reporters: [],
  filters: {
    progress: new Set(),
    severity: new Set(),
    date: "all",
    reporter: "all"
  }
};

const elements = {
  form: document.querySelector("#bugForm"),
  formMessage: document.querySelector("#formMessage"),
  bugTableBody: document.querySelector("#bugTableBody"),
  bugCount: document.querySelector("#bugCount"),
  openWorkCount: document.querySelector("#openWorkCount"),
  progressFilters: document.querySelector("#progressFilters"),
  severityFilters: document.querySelector("#severityFilters"),
  dateFilter: document.querySelector("#dateFilter"),
  reporterFilter: document.querySelector("#reporterFilter"),
  clearFiltersButton: document.querySelector("#clearFiltersButton"),
  refreshButton: document.querySelector("#refreshButton"),
  emptyState: document.querySelector("#emptyState"),
  pageTitle: document.querySelector("#pageTitle"),
  totalBugsMetric: document.querySelector("#totalBugsMetric"),
  urgentBugsMetric: document.querySelector("#urgentBugsMetric"),
  avgDevToLiveMetric: document.querySelector("#avgDevToLiveMetric"),
  pieChart: document.querySelector("#pieChart"),
  stackedBarChart: document.querySelector("#stackedBarChart"),
  funnelChart: document.querySelector("#funnelChart"),
  navTabs: Array.from(document.querySelectorAll(".nav-tab")),
  views: {
    bugs: document.querySelector("#bugsView"),
    analytics: document.querySelector("#analyticsView")
  }
};

function optionMarkup(values) {
  return values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function initFormDefaults() {
  elements.form.severity.innerHTML = optionMarkup(SEVERITIES);
  elements.form.progress.innerHTML = optionMarkup(PROGRESS_STAGES);
  elements.form.dateReported.value = new Date().toISOString().slice(0, 10);
}

function renderFilterChips(container, values, groupName) {
  container.innerHTML = values.map((value) => `
    <label class="chip">
      <input type="checkbox" name="${groupName}" value="${escapeHtml(value)}">
      <span>${escapeHtml(value)}</span>
    </label>
  `).join("");
}

async function fetchData() {
  const response = await fetch("/api/bugs");
  if (!response.ok) {
    throw new Error("Could not load bugs.");
  }
  const data = await response.json();
  state.bugs = data.bugs || [];
  state.progressEvents = data.progressEvents || [];
  state.reporters = data.reporters || [];
  renderReporterFilter();
  render();
}

function renderReporterFilter() {
  const current = state.filters.reporter;
  elements.reporterFilter.innerHTML = `
    <option value="all">All reporters</option>
    ${state.reporters.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")}
  `;
  elements.reporterFilter.value = state.reporters.includes(current) ? current : "all";
  state.filters.reporter = elements.reporterFilter.value;
}

function filterBugs() {
  const now = startOfDay(new Date());
  return state.bugs.filter((bug) => {
    if (state.filters.progress.size && !state.filters.progress.has(bug.progress)) return false;
    if (state.filters.severity.size && !state.filters.severity.has(bug.severity)) return false;
    if (state.filters.reporter !== "all" && bug.reporterName !== state.filters.reporter) return false;

    if (state.filters.date !== "all") {
      const reported = parseDate(bug.dateReported);
      if (!reported) return false;
      if (state.filters.date === "week" && reported < startOfWeek(now)) return false;
      if (state.filters.date === "2weeks" && reported < daysAgo(now, 13)) return false;
      if (state.filters.date === "month" && reported < new Date(now.getFullYear(), now.getMonth(), 1)) return false;
    }

    return true;
  });
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(date) {
  const day = date.getDay();
  const distanceFromMonday = day === 0 ? 6 : day - 1;
  return daysAgo(date, distanceFromMonday);
}

function daysAgo(date, days) {
  const clone = new Date(date);
  clone.setDate(clone.getDate() - days);
  return clone;
}

function parseDate(value) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function render() {
  const filtered = filterBugs();
  renderBugTable(filtered);
  renderSummary(filtered);
  renderAnalytics(filtered);
}

function renderBugTable(bugs) {
  elements.bugCount.textContent = bugs.length;
  elements.emptyState.classList.toggle("hidden", bugs.length > 0);
  elements.bugTableBody.innerHTML = bugs.map((bug) => `
    <tr>
      <td class="bug-title">${escapeHtml(bug.title)}</td>
      <td><span class="badge ${bug.severity.toLowerCase()}">${escapeHtml(bug.severity)}</span></td>
      <td>
        <select class="progress-select" data-bug-id="${bug.id}" aria-label="Progress for ${escapeHtml(bug.title)}">
          ${PROGRESS_STAGES.map((stage) => `<option value="${escapeHtml(stage)}" ${stage === bug.progress ? "selected" : ""}>${escapeHtml(stage)}</option>`).join("")}
        </select>
      </td>
      <td>${escapeHtml(bug.reporterName)}</td>
      <td>${Number(bug.estimatedFixHours).toFixed(2)}</td>
      <td>${formatDate(bug.dateReported)}</td>
    </tr>
  `).join("");
}

function renderSummary(bugs) {
  const openWork = state.bugs.filter((bug) => bug.progress !== "Live").length;
  const urgent = bugs.filter((bug) => bug.severity === "Critical" || bug.severity === "High").length;
  elements.openWorkCount.textContent = openWork;
  elements.totalBugsMetric.textContent = bugs.length;
  elements.urgentBugsMetric.textContent = urgent;
  elements.avgDevToLiveMetric.textContent = formatHours(averageDevToLiveHours(bugs));
}

function formatDate(value) {
  const date = parseDate(value);
  if (!date) return value;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function averageDevToLiveHours(bugs) {
  const visibleBugIds = new Set(bugs.map((bug) => bug.id));
  const grouped = new Map();
  state.progressEvents.forEach((event) => {
    if (!visibleBugIds.has(event.bugId)) return;
    if (!grouped.has(event.bugId)) grouped.set(event.bugId, []);
    grouped.get(event.bugId).push(event);
  });

  const durations = [];
  grouped.forEach((events) => {
    const inDevelopment = events.find((event) => event.progress === "In Development");
    if (!inDevelopment) return;
    const start = new Date(inDevelopment.changedAt.replace(" ", "T"));
    const live = events.find((event) => event.progress === "Live" && new Date(event.changedAt.replace(" ", "T")) >= start);
    if (!live) return;
    const end = new Date(live.changedAt.replace(" ", "T"));
    durations.push((end - start) / 36e5);
  });

  if (!durations.length) return null;
  return durations.reduce((sum, value) => sum + value, 0) / durations.length;
}

function formatHours(value) {
  if (value === null) return "--";
  if (value < 1) return `${Math.round(value * 60)}m`;
  return `${value.toFixed(1)}h`;
}

function renderAnalytics(bugs) {
  renderPieChart(bugs);
  renderStackedBarChart(bugs);
  renderFunnelChart(bugs);
}

function countBy(values, keyGetter) {
  return values.reduce((acc, item) => {
    const key = keyGetter(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function renderPieChart(bugs) {
  if (!bugs.length) {
    elements.pieChart.textContent = "No data available.";
    return;
  }

  const counts = countBy(bugs, (bug) => bug.progress);
  const total = bugs.length;
  let offset = 25;
  const slices = PROGRESS_STAGES.filter((stage) => counts[stage]).map((stage) => {
    const value = counts[stage];
    const dash = (value / total) * 100;
    const circle = `<circle r="80" cx="115" cy="115" fill="transparent" stroke="${PROGRESS_COLORS[stage]}" stroke-width="48" stroke-dasharray="${dash} ${100 - dash}" stroke-dashoffset="${offset}" />`;
    offset -= dash;
    return circle;
  }).join("");

  elements.pieChart.innerHTML = `
    <div>
      <svg viewBox="0 0 500 250" role="img" aria-label="Pie chart showing distribution of bugs by progress">
        <g transform="rotate(-90 115 115)">${slices}</g>
        <circle r="48" cx="115" cy="115" fill="#fff"></circle>
        <text x="115" y="110" text-anchor="middle" font-size="26" font-weight="800" fill="#172033">${total}</text>
        <text x="115" y="132" text-anchor="middle" font-size="12" fill="#667085">bugs</text>
        ${PROGRESS_STAGES.map((stage, index) => legendSvgItem(stage, PROGRESS_COLORS[stage], 250, 38 + index * 29, counts[stage] || 0)).join("")}
      </svg>
    </div>
  `;
}

function legendSvgItem(label, color, x, y, value) {
  return `
    <rect x="${x}" y="${y - 11}" width="12" height="12" rx="3" fill="${color}"></rect>
    <text x="${x + 18}" y="${y}" font-size="13" fill="#46576b">${escapeHtml(label)}: ${value}</text>
  `;
}

function renderStackedBarChart(bugs) {
  if (!bugs.length) {
    elements.stackedBarChart.textContent = "No data available.";
    return;
  }

  const weeks = buildWeeklyBuckets(bugs);
  const maxTotal = Math.max(...weeks.map((week) => SEVERITIES.reduce((sum, severity) => sum + week.counts[severity], 0)), 1);
  const chartHeight = 220;
  const chartTop = 25;
  const chartLeft = 55;
  const barWidth = Math.max(28, Math.min(54, 410 / weeks.length));
  const gap = 18;
  const width = chartLeft + weeks.length * (barWidth + gap) + 80;
  const height = 330;

  const bars = weeks.map((week, weekIndex) => {
    const x = chartLeft + weekIndex * (barWidth + gap);
    let y = chartTop + chartHeight;
    const segments = SEVERITIES.map((severity) => {
      const count = week.counts[severity];
      if (!count) return "";
      const h = (count / maxTotal) * chartHeight;
      y -= h;
      return `<rect x="${x}" y="${y}" width="${barWidth}" height="${h}" fill="${SEVERITY_COLORS[severity]}"></rect>`;
    }).join("");
    return `
      ${segments}
      <text x="${x + barWidth / 2}" y="${chartTop + chartHeight + 21}" text-anchor="middle" font-size="11" fill="#667085">${escapeHtml(week.label)}</text>
    `;
  }).join("");

  elements.stackedBarChart.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Stacked bar chart showing weekly bug count by severity">
      <line x1="${chartLeft - 12}" y1="${chartTop + chartHeight}" x2="${width - 26}" y2="${chartTop + chartHeight}" stroke="#d9e1ea"></line>
      <line x1="${chartLeft - 12}" y1="${chartTop}" x2="${chartLeft - 12}" y2="${chartTop + chartHeight}" stroke="#d9e1ea"></line>
      <text x="12" y="${chartTop + 8}" font-size="11" fill="#667085">${maxTotal}</text>
      <text x="18" y="${chartTop + chartHeight}" font-size="11" fill="#667085">0</text>
      ${bars}
      ${SEVERITIES.map((severity, index) => legendSvgItem(severity, SEVERITY_COLORS[severity], 55 + index * 115, 308, "")).join("")}
    </svg>
  `;
}

function buildWeeklyBuckets(bugs) {
  const buckets = new Map();
  bugs.forEach((bug) => {
    const date = parseDate(bug.dateReported);
    if (!date) return;
    const start = startOfWeek(date);
    const key = start.toISOString().slice(0, 10);
    if (!buckets.has(key)) {
      buckets.set(key, {
        label: `${start.getMonth() + 1}/${start.getDate()}`,
        start,
        counts: Object.fromEntries(SEVERITIES.map((severity) => [severity, 0]))
      });
    }
    buckets.get(key).counts[bug.severity] += 1;
  });

  return Array.from(buckets.values()).sort((a, b) => a.start - b.start);
}

function renderFunnelChart(bugs) {
  if (!bugs.length) {
    elements.funnelChart.textContent = "No data available.";
    return;
  }

  const counts = countBy(bugs, (bug) => bug.progress);
  const max = Math.max(...Object.values(counts), 1);
  const center = 450;
  const topWidth = 780;
  const rowHeight = 56;
  const top = 28;

  const rows = PROGRESS_STAGES.map((stage, index) => {
    const count = counts[stage] || 0;
    const width = Math.max(180, (count / max) * topWidth);
    const nextCount = counts[PROGRESS_STAGES[index + 1]] || 0;
    const nextWidth = index === PROGRESS_STAGES.length - 1 ? width * 0.86 : Math.max(160, (nextCount / max) * topWidth);
    const y = top + index * rowHeight;
    const points = [
      `${center - width / 2},${y}`,
      `${center + width / 2},${y}`,
      `${center + nextWidth / 2},${y + rowHeight - 8}`,
      `${center - nextWidth / 2},${y + rowHeight - 8}`
    ].join(" ");
    return `
      <polygon points="${points}" fill="${PROGRESS_COLORS[stage]}" opacity="${0.95 - index * 0.08}"></polygon>
      <text x="${center}" y="${y + 32}" text-anchor="middle" font-size="15" font-weight="800" fill="#ffffff">${escapeHtml(stage)}: ${count}</text>
    `;
  }).join("");

  elements.funnelChart.innerHTML = `
    <svg viewBox="0 0 900 390" role="img" aria-label="Funnel chart showing bug count at each progress stage">
      ${rows}
    </svg>
  `;
}

async function createBug(event) {
  event.preventDefault();
  const formData = new FormData(elements.form);
  const payload = {
    title: formData.get("title"),
    severity: formData.get("severity"),
    progress: formData.get("progress"),
    reporterName: formData.get("reporterName"),
    estimatedFixHours: formData.get("estimatedFixHours"),
    dateReported: formData.get("dateReported")
  };

  elements.formMessage.textContent = "Saving...";
  const response = await fetch("/api/bugs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();

  if (!response.ok) {
    elements.formMessage.textContent = result.error || "Could not save bug.";
    return;
  }

  elements.form.reset();
  initFormDefaults();
  elements.formMessage.textContent = "Bug logged.";
  await fetchData();
}

async function updateProgress(select) {
  const bugId = select.dataset.bugId;
  const response = await fetch(`/api/bugs/${bugId}/progress`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ progress: select.value })
  });
  if (!response.ok) {
    alert("Could not update bug progress.");
  }
  await fetchData();
}

function switchView(viewName) {
  elements.navTabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.view === viewName));
  Object.entries(elements.views).forEach(([name, view]) => view.classList.toggle("active", name === viewName));
  elements.pageTitle.textContent = viewName === "analytics" ? "Bug Analytics" : "Bug Intake and Triage";
}

function bindEvents() {
  elements.form.addEventListener("submit", createBug);
  elements.refreshButton.addEventListener("click", fetchData);
  elements.clearFiltersButton.addEventListener("click", () => {
    state.filters.progress.clear();
    state.filters.severity.clear();
    state.filters.date = "all";
    state.filters.reporter = "all";
    document.querySelectorAll(".chip input").forEach((input) => { input.checked = false; });
    elements.dateFilter.value = "all";
    elements.reporterFilter.value = "all";
    render();
  });

  elements.progressFilters.addEventListener("change", (event) => updateSetFilter(event, "progress"));
  elements.severityFilters.addEventListener("change", (event) => updateSetFilter(event, "severity"));
  elements.dateFilter.addEventListener("change", () => {
    state.filters.date = elements.dateFilter.value;
    render();
  });
  elements.reporterFilter.addEventListener("change", () => {
    state.filters.reporter = elements.reporterFilter.value;
    render();
  });
  elements.bugTableBody.addEventListener("change", (event) => {
    if (event.target.matches(".progress-select")) updateProgress(event.target);
  });
  elements.navTabs.forEach((tab) => tab.addEventListener("click", () => switchView(tab.dataset.view)));
}

function updateSetFilter(event, key) {
  if (!event.target.matches("input[type='checkbox']")) return;
  if (event.target.checked) {
    state.filters[key].add(event.target.value);
  } else {
    state.filters[key].delete(event.target.value);
  }
  render();
}

initFormDefaults();
renderFilterChips(elements.progressFilters, PROGRESS_STAGES, "progress-filter");
renderFilterChips(elements.severityFilters, SEVERITIES, "severity-filter");
bindEvents();
fetchData().catch((error) => {
  elements.formMessage.textContent = error.message;
});
