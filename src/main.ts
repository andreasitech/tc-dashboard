import "./style.css";
import {
  Chart, BarController, BarElement, LineController, LineElement, PointElement,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from "chart.js";
import { connectToTrimble, isEmbedded, type TcSession } from "./tc";
import { TcClient, apiBaseFor, userName, type TcActivity, type TcItem } from "./api";
import { availableFilters, computeDashboard, toCsv, MB, type DashboardData, type Filters } from "./metrics";
import { mockActivities, mockFiles } from "./mock";

Chart.register(BarController, BarElement, LineController, LineElement, PointElement,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $("status");
const rangeEl = $<HTMLSelectElement>("range");
const folderEl = $<HTMLSelectElement>("folder");
const userEl = $<HTMLSelectElement>("user");
const setStatus = (msg: string, error = false) => {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", error);
};

const fmtBytes = (bytes: number) =>
  bytes >= 1024 * MB ? `${(bytes / 1024 / MB).toFixed(2)} GB` : `${(bytes / MB).toFixed(1)} MB`;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

let session: TcSession | null = null;
let client: TcClient | null = null;
let files: TcItem[] = [];
let activities: TcActivity[] = [];
let activitiesSince = new Date();
let current: DashboardData | null = null;
const charts: Chart[] = [];

const filters = (): Filters => ({ rangeDays: Number(rangeEl.value), folder: folderEl.value, user: userEl.value });
const sinceFor = (days: number) => new Date(Date.now() - days * 86400000);

async function loadActivities() {
  const since = sinceFor(Number(rangeEl.value));
  if (session && client) {
    setStatus("Lettura attività…");
    activities = await client.listActivities(session.projectId, since, 200);
  }
  activitiesSince = since;
}

async function loadAll() {
  if (!session) {
    files = mockFiles();
    activities = mockActivities();
    activitiesSince = sinceFor(365);
    return;
  }
  client ??= new TcClient(apiBaseFor(session.location), session.getToken);
  setStatus("Lettura del progetto…");
  const project = await client.getProject(session.projectId);
  files = await client.listAllFiles(project.rootId, (folders, n) =>
    setStatus(`Lettura cartelle… ${folders} cartelle, ${n} file`),
  );
  await client.attachVersions(files, (done, total) => setStatus(`Lettura versioni… ${done} di ${total} file`));
  await loadActivities();
}

function fillSelect(el: HTMLSelectElement, values: string[], allLabel: string) {
  const keep = el.value;
  el.innerHTML = `<option value="">${allLabel}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join("");
  el.value = values.includes(keep) ? keep : "";
}

const accent = "#0063a3";
const palette = ["#0063a3", "#2e8bc9", "#5fb0e5", "#0e8a7d", "#4cb5a7", "#e2a400", "#c25b00", "#9aa5b1", "#7a5cb8", "#b8577a"];
const noLegend = { legend: { display: false } };
const base = { maintainAspectRatio: false, animation: { duration: 250 } } as const;

function render(d: DashboardData) {
  const avg = d.activitiesInRange / d.days.length;
  $("kpis").innerHTML = [
    ["Spazio occupato", fmtBytes(d.totalBytes), `${d.fileCount} file · ${d.versionCount} versioni`],
    ["Di cui versioni precedenti", fmtBytes(d.oldVersionsBytes), d.totalBytes ? `${Math.round((d.oldVersionsBytes / d.totalBytes) * 100)}% dello spazio` : "—"],
    ["Caricati nel periodo", fmtBytes(d.uploadedBytesInRange), `${d.uploadsInRange} caricamenti`],
    ["Attività nel periodo", String(d.activitiesInRange), `${avg.toFixed(1)} al giorno`],
    ["Utenti attivi", String(d.activeUsersInRange), "nel periodo"],
  ].map(([label, value, sub]) =>
    `<div class="kpi"><span class="label">${label}</span><span class="value">${value}</span><span class="sub">${sub}</span></div>`,
  ).join("");

  charts.splice(0).forEach((c) => c.destroy());
  const labels = d.days.map(fmtDay);
  const canvas = (id: string) => $<HTMLCanvasElement>(id);

  charts.push(new Chart(canvas("chart-uploads"), {
    type: "bar",
    data: { labels, datasets: [{ label: "MB", data: d.uploadsMbPerDay, backgroundColor: accent, borderRadius: 3 }] },
    options: { ...base, plugins: noLegend, scales: { y: { beginAtZero: true, title: { display: true, text: "MB" } } } },
  }));

  charts.push(new Chart(canvas("chart-growth"), {
    type: "line",
    data: { labels, datasets: [{ label: "GB", data: d.storageGbPerDay, borderColor: "#0e8a7d", backgroundColor: "rgba(14,138,125,.12)", fill: true, stepped: true, pointRadius: 0 }] },
    options: { ...base, plugins: { ...noLegend, tooltip: { callbacks: { label: (c) => `${c.raw} GB` } } }, scales: { y: { title: { display: true, text: "GB" } } } },
  }));

  charts.push(new Chart(canvas("chart-activity"), {
    type: "line",
    data: { labels, datasets: [{ label: "Attività", data: d.activitiesPerDay, borderColor: accent, backgroundColor: "rgba(0,99,163,.12)", fill: true, tension: 0.25, pointRadius: 2 }] },
    options: { ...base, plugins: noLegend, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
  }));

  charts.push(new Chart(canvas("chart-activity-types"), {
    type: "bar",
    data: { labels: d.activityTypes.map((t) => t.label), datasets: [{ data: d.activityTypes.map((t) => t.count), backgroundColor: accent, borderRadius: 3 }] },
    options: { ...base, indexAxis: "y", plugins: noLegend, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } },
  }));

  charts.push(new Chart(canvas("chart-types"), {
    type: "doughnut",
    data: {
      labels: d.bytesByType.map((t) => t.type.toUpperCase()),
      datasets: [{ data: d.bytesByType.map((t) => Math.round(t.bytes / MB)), backgroundColor: palette, borderWidth: 1 }],
    },
    options: { ...base, plugins: { legend: { position: "right" }, tooltip: { callbacks: { label: (c) => `${c.label}: ${c.raw} MB` } } } },
  }));

  charts.push(new Chart(canvas("chart-folders"), {
    type: "bar",
    data: {
      labels: d.bytesByFolder.map((f) => f.folder),
      datasets: [{ data: d.bytesByFolder.map((f) => Math.round((f.bytes / 1024 / MB) * 100) / 100), backgroundColor: "#2e8bc9", borderRadius: 3 }],
    },
    options: {
      ...base, indexAxis: "y", plugins: { ...noLegend, tooltip: { callbacks: { label: (c) => `${c.raw} GB` } } },
      scales: { x: { beginAtZero: true, title: { display: true, text: "GB" } } },
      // clic su una barra = filtra per quella cartella
      onClick: (_e, els) => {
        if (!els.length || folderEl.value) return; // i filtri arrivano al primo livello
        folderEl.value = d.bytesByFolder[els[0].index].folder;
        update();
      },
      onHover: (e, els) => ((e.native?.target as HTMLElement).style.cursor = els.length && !folderEl.value ? "pointer" : "default"),
    },
  }));

  $("top-users").querySelector("tbody")!.innerHTML = d.topUsers.map((u) =>
    `<tr data-user="${esc(u.name)}" class="clickable"><td>${esc(u.name)}</td><td class="num">${u.uploads}</td><td class="num">${(u.bytes / MB).toFixed(1)}</td></tr>`,
  ).join("") || `<tr><td colspan="3" class="muted">Nessun caricamento nel periodo</td></tr>`;

  $("top-files").querySelector("tbody")!.innerHTML = d.topFiles.map((r) =>
    `<tr><td>${esc(r.file.name)}</td><td class="muted">${esc(r.file.path ?? "")}</td><td class="num">${r.versions}</td>` +
    `<td class="num">${(r.latestBytes / MB).toFixed(1)}</td><td class="num">${(r.allBytes / MB).toFixed(1)}</td>` +
    `<td>${r.file.modifiedOn ? new Date(r.file.modifiedOn).toLocaleDateString("it-IT") : ""} · ${esc(userName(r.file.modifiedBy ?? r.file.createdBy))}</td></tr>`,
  ).join("");
}

function update() {
  current = computeDashboard(files, activities, filters());
  render(current);
}

function readyMessage() {
  setStatus(session
    ? `Aggiornato alle ${new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
    : "Modalità demo: dati di esempio (la pagina non è dentro Trimble Connect)");
}

async function run(task: () => Promise<void>) {
  try {
    await task();
    const opts = availableFilters(files, activities);
    fillSelect(folderEl, opts.folders, "Tutte");
    fillSelect(userEl, opts.users, "Tutti");
    update();
    readyMessage();
  } catch (e) {
    console.error(e);
    setStatus(`Errore: ${(e as Error).message}`, true);
  }
}

function exportCsv() {
  if (!current) return;
  const blob = new Blob([toCsv(current.rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  const name = ($("project-name").textContent ?? "progetto").replace(/[^\p{L}\p{N}_-]+/gu, "_");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}_file_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function start() {
  if (isEmbedded()) {
    try {
      session = await connectToTrimble();
      $("project-name").textContent = session.projectName;
    } catch (e) {
      setStatus(`Errore di connessione: ${(e as Error).message}`, true);
      return;
    }
  }
  $("refresh").addEventListener("click", () => run(loadAll));
  $("export").addEventListener("click", exportCsv);
  folderEl.addEventListener("change", update);
  userEl.addEventListener("change", update);
  $("top-users").addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("tr[data-user]");
    if (!row) return;
    userEl.value = userEl.value === row.dataset.user ? "" : row.dataset.user!;
    update();
  });
  // un periodo più lungo di quello già scaricato richiede di leggere altre attività
  rangeEl.addEventListener("change", () => {
    if (sinceFor(Number(rangeEl.value)) < activitiesSince) run(loadActivities);
    else update();
  });
  await run(loadAll);
}

start();
