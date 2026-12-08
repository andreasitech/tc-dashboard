// Calcoli della dashboard: tutto parte dalle liste di file (con versioni) e attività.
import { activityDate, latestAsVersion, userName, type TcActivity, type TcItem, type TcVersion } from "./api";

export const MB = 1024 * 1024;

export interface Filters {
  rangeDays: number;
  folder: string; // "" = tutte; altrimenti cartella di primo livello, es. "/Strutture"
  user: string; // "" = tutti
}

export interface FileRow {
  file: TcItem;
  versions: number;
  latestBytes: number;
  allBytes: number;
}

export interface DashboardData {
  totalBytes: number; // tutte le versioni
  latestBytes: number; // solo ultime versioni
  oldVersionsBytes: number;
  fileCount: number;
  versionCount: number;
  uploadedBytesInRange: number;
  uploadsInRange: number;
  activitiesInRange: number;
  activeUsersInRange: number;
  days: string[]; // yyyy-mm-dd
  uploadsMbPerDay: number[];
  storageGbPerDay: number[]; // spazio cumulativo a fine giornata
  activitiesPerDay: number[];
  activityTypes: { label: string; count: number }[];
  bytesByType: { type: string; bytes: number }[];
  bytesByFolder: { folder: string; bytes: number }[];
  topUsers: { name: string; uploads: number; bytes: number }[];
  topFiles: FileRow[];
  rows: FileRow[]; // tutte le righe filtrate, per l'esportazione
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

function lastDays(n: number): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    out.push(dayKey(d));
  }
  return out;
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "altro";
}

/** Con una cartella selezionata, il raggruppamento scende alle sue sottocartelle */
function groupFolder(path: string | undefined, selected: string): string {
  if (!selected) return topFolder(path);
  const segs = (path ?? "/").split("/").filter(Boolean);
  return segs.length > 1 ? `${selected}/${segs[1]}` : `${selected} (file diretti)`;
}

/** Cartella di primo livello di un file: "/Strutture/Travi" → "/Strutture" */
export function topFolder(path?: string): string {
  const seg = (path ?? "/").split("/").filter(Boolean)[0];
  return seg ? `/${seg}` : "/ (radice)";
}

const versionsOf = (f: TcItem): TcVersion[] => (f.versions?.length ? f.versions : [latestAsVersion(f)]);

/** Nomi leggibili per i codici di attività più comuni; gli altri restano com'erano */
const ACTION_LABELS: [RegExp, string][] = [
  [/DOWNLOAD/i, "Download"],
  [/(ADD|UPLOAD|CREAT).*FILE|FILE.*(ADD|UPLOAD|CREAT)/i, "File caricati"],
  [/(UPDAT|VERSION).*FILE|FILE.*(UPDAT|VERSION)/i, "Nuove versioni"],
  [/(DELET|REMOV).*FILE|FILE.*(DELET|REMOV)/i, "File eliminati"],
  [/(MOV|RENAM)/i, "Spostati / rinominati"],
  [/FOLDER/i, "Cartelle"],
  [/COMMENT/i, "Commenti"],
  [/TODO|ISSUE|TOPIC/i, "To-do e issue"],
  [/VIEW/i, "Viste"],
  [/USER|MEMBER|INVIT/i, "Utenti"],
  [/SHARE/i, "Condivisioni"],
  [/RELEASE/i, "Release"],
];

export function activityLabel(a: TcActivity): string {
  const code = `${a.objectType ?? ""}_${a.action ?? ""}`;
  for (const [re, label] of ACTION_LABELS) if (re.test(code)) return label;
  return a.action ?? "Altro";
}

export function availableFilters(files: TcItem[], activities: TcActivity[]) {
  const folders = new Set<string>();
  const users = new Set<string>();
  for (const f of files) {
    folders.add(topFolder(f.path));
    for (const v of versionsOf(f)) users.add(userName(v.user));
  }
  for (const a of activities) users.add(userName(a.user ?? a.createdBy));
  return {
    folders: [...folders].sort((a, b) => a.localeCompare(b, "it")),
    users: [...users].sort((a, b) => a.localeCompare(b, "it")),
  };
}

export function computeDashboard(allFiles: TcItem[], allActivities: TcActivity[], flt: Filters): DashboardData {
  const days = lastDays(flt.rangeDays);
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  const firstDay = days[0];
  const uploads = new Array(days.length).fill(0);
  const storageAdded = new Array(days.length).fill(0);
  const acts = new Array(days.length).fill(0);

  const files = flt.folder ? allFiles.filter((f) => topFolder(f.path) === flt.folder) : allFiles;

  let totalBytes = 0;
  let latestBytes = 0;
  let versionCount = 0;
  let storageBeforeRange = 0;
  let uploadedBytesInRange = 0;
  let uploadsInRange = 0;
  const byType = new Map<string, number>();
  const byFolder = new Map<string, number>();
  const byUser = new Map<string, { uploads: number; bytes: number }>();
  const rows: FileRow[] = [];

  for (const f of files) {
    const versions = versionsOf(f);
    const allBytes = versions.reduce((s, v) => s + v.size, 0);
    const latest = f.size ?? versions[versions.length - 1]?.size ?? 0;
    rows.push({ file: f, versions: versions.length, latestBytes: latest, allBytes });

    // il filtro utente vale per i caricamenti; lo spazio occupato resta quello della cartella
    totalBytes += allBytes;
    latestBytes += latest;
    versionCount += versions.length;
    byType.set(extOf(f.name), (byType.get(extOf(f.name)) ?? 0) + allBytes);
    const g = groupFolder(f.path, flt.folder);
    byFolder.set(g, (byFolder.get(g) ?? 0) + allBytes);

    for (const v of versions) {
      const key = v.date ? dayKey(new Date(v.date)) : undefined;
      if (!key || key < firstDay) storageBeforeRange += v.size;
      else {
        const i = dayIndex.get(key);
        if (i !== undefined) storageAdded[i] += v.size;
      }
      const who = userName(v.user);
      if (flt.user && who !== flt.user) continue;
      const idx = key ? dayIndex.get(key) : undefined;
      if (idx === undefined) continue;
      uploads[idx] += v.size / MB;
      uploadedBytesInRange += v.size;
      uploadsInRange++;
      const u = byUser.get(who) ?? { uploads: 0, bytes: 0 };
      u.uploads++;
      u.bytes += v.size;
      byUser.set(who, u);
    }
  }

  let running = storageBeforeRange;
  const storageGbPerDay = storageAdded.map((b) => {
    running += b;
    return Math.round((running / 1024 / MB) * 100) / 100;
  });

  const activeUsers = new Set<string>();
  const byAction = new Map<string, number>();
  let activitiesInRange = 0;
  for (const a of allActivities) {
    const who = userName(a.user ?? a.createdBy);
    if (flt.user && who !== flt.user) continue;
    const d = activityDate(a);
    const idx = d ? dayIndex.get(dayKey(d)) : undefined;
    if (idx === undefined) continue;
    acts[idx]++;
    activitiesInRange++;
    activeUsers.add(who);
    const label = activityLabel(a);
    byAction.set(label, (byAction.get(label) ?? 0) + 1);
  }

  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]);
  const topTypes = types.slice(0, 7).map(([type, bytes]) => ({ type, bytes }));
  const rest = types.slice(7).reduce((s, [, b]) => s + b, 0);
  if (rest > 0) topTypes.push({ type: "altri", bytes: rest });

  return {
    totalBytes,
    latestBytes,
    oldVersionsBytes: totalBytes - latestBytes,
    fileCount: files.length,
    versionCount,
    uploadedBytesInRange,
    uploadsInRange,
    activitiesInRange,
    activeUsersInRange: activeUsers.size,
    days,
    uploadsMbPerDay: uploads.map((v) => Math.round(v * 10) / 10),
    storageGbPerDay,
    activitiesPerDay: acts,
    activityTypes: [...byAction.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    bytesByType: topTypes,
    bytesByFolder: [...byFolder.entries()].map(([folder, bytes]) => ({ folder, bytes })).sort((a, b) => b.bytes - a.bytes).slice(0, 10),
    topUsers: [...byUser.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.bytes - a.bytes).slice(0, 8),
    topFiles: [...rows].sort((a, b) => b.allBytes - a.allBytes).slice(0, 10),
    rows,
  };
}

/** CSV con separatore ";" (si apre correttamente in Excel con impostazioni italiane) */
export function toCsv(rows: FileRow[]): string {
  const q = (v: string | number) => {
    const s = typeof v === "number" ? v.toLocaleString("it-IT", { maximumFractionDigits: 2, useGrouping: false }) : v;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["File", "Cartella", "Tipo", "Versioni", "MB ultima versione", "MB tutte le versioni", "Caricato il", "Caricato da", "Ultima modifica", "Modificato da"];
  const lines = rows
    .sort((a, b) => b.allBytes - a.allBytes)
    .map((r) => [
      r.file.name,
      r.file.path ?? "",
      extOf(r.file.name).toUpperCase(),
      r.versions,
      r.latestBytes / MB,
      r.allBytes / MB,
      r.file.createdOn ? new Date(r.file.createdOn).toLocaleString("it-IT") : "",
      userName(r.file.createdBy),
      r.file.modifiedOn ? new Date(r.file.modifiedOn).toLocaleString("it-IT") : "",
      userName(r.file.modifiedBy ?? r.file.createdBy),
    ].map(q).join(";"));
  return "﻿" + [head.join(";"), ...lines].join("\r\n");
}
