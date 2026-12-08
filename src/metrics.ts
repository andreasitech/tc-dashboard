// Calcoli della dashboard: tutto parte dalle liste di file e attività.
import { activityDate, userName, type TcActivity, type TcItem } from "./api";

export const MB = 1024 * 1024;

export interface DashboardData {
  totalBytes: number;
  fileCount: number;
  uploadedBytesInRange: number;
  uploadedFilesInRange: number;
  activitiesInRange: number;
  activeUsersInRange: number;
  days: string[]; // yyyy-mm-dd
  uploadsMbPerDay: number[];
  activitiesPerDay: number[];
  bytesByType: { type: string; bytes: number }[];
  topUsers: { name: string; files: number; bytes: number }[];
  topFiles: TcItem[];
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

export function computeDashboard(files: TcItem[], activities: TcActivity[], rangeDays: number): DashboardData {
  const days = lastDays(rangeDays);
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  const uploads = new Array(days.length).fill(0);
  const acts = new Array(days.length).fill(0);

  let totalBytes = 0;
  let uploadedBytesInRange = 0;
  let uploadedFilesInRange = 0;
  const byType = new Map<string, number>();
  const byUser = new Map<string, { files: number; bytes: number }>();

  for (const f of files) {
    const size = f.size ?? 0;
    totalBytes += size;
    byType.set(extOf(f.name), (byType.get(extOf(f.name)) ?? 0) + size);

    // data di caricamento dell'ultima versione (modifiedOn), altrimenti creazione
    const when = f.modifiedOn ?? f.createdOn;
    const idx = when ? dayIndex.get(dayKey(new Date(when))) : undefined;
    if (idx !== undefined) {
      uploads[idx] += size / MB;
      uploadedBytesInRange += size;
      uploadedFilesInRange++;
      const who = userName(f.modifiedBy ?? f.createdBy);
      const u = byUser.get(who) ?? { files: 0, bytes: 0 };
      u.files++;
      u.bytes += size;
      byUser.set(who, u);
    }
  }

  const activeUsers = new Set<string>();
  let activitiesInRange = 0;
  for (const a of activities) {
    const d = activityDate(a);
    const idx = d ? dayIndex.get(dayKey(d)) : undefined;
    if (idx === undefined) continue;
    acts[idx]++;
    activitiesInRange++;
    activeUsers.add(userName(a.user ?? a.createdBy));
  }

  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]);
  const top = types.slice(0, 7).map(([type, bytes]) => ({ type, bytes }));
  const rest = types.slice(7).reduce((s, [, b]) => s + b, 0);
  if (rest > 0) top.push({ type: "altri", bytes: rest });

  return {
    totalBytes,
    fileCount: files.length,
    uploadedBytesInRange,
    uploadedFilesInRange,
    activitiesInRange,
    activeUsersInRange: activeUsers.size,
    days,
    uploadsMbPerDay: uploads.map((v) => Math.round(v * 10) / 10),
    activitiesPerDay: acts,
    bytesByType: top,
    topUsers: [...byUser.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 8),
    topFiles: [...files].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).slice(0, 10),
  };
}
