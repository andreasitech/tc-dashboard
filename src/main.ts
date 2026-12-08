import "./style.css";
import {
  Chart, BarController, BarElement, LineController, LineElement, PointElement,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from "chart.js";
import { connectToTrimble, isEmbedded, type TcSession } from "./tc";
import { TcClient, apiBaseFor, userName, type TcActivity, type TcItem } from "./api";
import { computeDashboard, MB, type DashboardData } from "./metrics";
import { mockActivities, mockFiles } from "./mock";

Chart.register(BarController, BarElement, LineController, LineElement, PointElement,
  DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $("status");
const rangeEl = $<HTMLSelectElement>("range");
const setStatus = (msg: string, error = false) => {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", error);
};

const fmtMB = (bytes: number) =>
  bytes >= 1024 * MB ? `${(bytes / 1024 / MB).toFixed(2)} GB` : `${(bytes / MB).toFixed(1)} MB`;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short" });

let session: TcSession | null = null;
let files: TcItem[] = [];
let activities: TcActivity[] = [];
const charts: Chart[] = [];

async function loadData() {
  const range = Number(rangeEl.value);
  if (!session) {
    files = mockFiles();
    activities = mockActivities();
    return;
  }
  const client = new TcClient(apiBaseFor(session.location), session.getToken);
  setStatus("Lettura del progetto…");
  const project = await client.getProject(session.projectId);
  files = await client.listAllFiles(project.rootId, (folders, n) =>
    setStatus(`Lettura cartelle… ${folders} cartelle, ${n} file`),
  );
  setStatus("Lettura attività…");
  const since = new Date(Date.now() - range * 86400000);
  activities = await client.listActivities(session.projectId, since);
}

function render(d: DashboardData) {
  $("kpis").innerHTML = [
    ["Spazio occupato", fmtMB(d.totalBytes), `${d.fileCount} file`],
    ["Caricati nel periodo", fmtMB(d.uploadedBytesInRange), `${d.uploadedFilesInRange} file`],
    ["Attività nel periodo", String(d.activitiesInRange), `${(d.activitiesInRange / d.days.length).toFixed(1)} al giorno`],
    ["Utenti attivi", String(d.activeUsersInRange), "nel periodo"],
  ].map(([label, value, sub]) =>
    `<div class="kpi"><span class="label">${label}</span><span class="value">${value}</span><span class="sub">${sub}</span></div>`,
  ).join("");

  charts.splice(0).forEach((c) => c.destroy());
  const labels = d.days.map(fmtDay);
  const accent = "#0063a3";
  const noLegend = { legend: { display: false } };

  charts.push(new Chart($<HTMLCanvasElement>("chart-uploads"), {
    type: "bar",
    data: { labels, datasets: [{ label: "MB", data: d.uploadsMbPerDay, backgroundColor: accent, borderRadius: 3 }] },
    options: { plugins: noLegend, scales: { y: { beginAtZero: true, title: { display: true, text: "MB" } } }, maintainAspectRatio: false },
  }));

  charts.push(new Chart($<HTMLCanvasElement>("chart-activity"), {
    type: "line",
    data: { labels, datasets: [{ label: "Attività", data: d.activitiesPerDay, borderColor: accent, backgroundColor: "rgba(0,99,163,.12)", fill: true, tension: 0.25, pointRadius: 2 }] },
    options: { plugins: noLegend, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }, maintainAspectRatio: false },
  }));

  const palette = ["#0063a3", "#2e8bc9", "#5fb0e5", "#0e8a7d", "#4cb5a7", "#e2a400", "#c25b00", "#9aa5b1"];
  charts.push(new Chart($<HTMLCanvasElement>("chart-types"), {
    type: "doughnut",
    data: {
      labels: d.bytesByType.map((t) => t.type.toUpperCase()),
      datasets: [{ data: d.bytesByType.map((t) => Math.round(t.bytes / MB)), backgroundColor: palette, borderWidth: 1 }],
    },
    options: {
      plugins: { legend: { position: "right" }, tooltip: { callbacks: { label: (c) => `${c.label}: ${c.raw} MB` } } },
      maintainAspectRatio: false,
    },
  }));

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  $("top-users").querySelector("tbody")!.innerHTML = d.topUsers.map((u) =>
    `<tr><td>${esc(u.name)}</td><td class="num">${u.files}</td><td class="num">${(u.bytes / MB).toFixed(1)}</td></tr>`,
  ).join("") || `<tr><td colspan="3" class="muted">Nessun caricamento nel periodo</td></tr>`;

  $("top-files").querySelector("tbody")!.innerHTML = d.topFiles.map((f) =>
    `<tr><td>${esc(f.name)}</td><td class="muted">${esc(f.path ?? "")}</td><td class="num">${((f.size ?? 0) / MB).toFixed(1)}</td>` +
    `<td>${f.createdOn ? new Date(f.createdOn).toLocaleDateString("it-IT") : ""} · ${esc(userName(f.createdBy))}</td></tr>`,
  ).join("");
}

async function refresh(reload: boolean) {
  try {
    if (reload) await loadData();
    render(computeDashboard(files, activities, Number(rangeEl.value)));
    setStatus(session
      ? `Aggiornato alle ${new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
      : "Modalità demo: dati di esempio (la pagina non è dentro Trimble Connect)");
  } catch (e) {
    console.error(e);
    setStatus(`Errore: ${(e as Error).message}`, true);
  }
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
  $("refresh").addEventListener("click", () => refresh(true));
  // allargare il periodo richiede di scaricare più attività
  rangeEl.addEventListener("change", () => refresh(session !== null));
  await refresh(true);
}

start();
