// Client REST per la Core API 2.0 di Trimble Connect.
// NB: i nomi dei campi sono quelli della Core API 2.0 ("legacy"); vanno verificati
// sul primo progetto reale (vedi README, sezione "Da verificare").

/** URL base per regione del progetto (project.location della Workspace API) */
const REGION_BASE: Record<string, string> = {
  europe: "https://app21.connect.trimble.com/tc/api/2.0",
  northamerica: "https://app.connect.trimble.com/tc/api/2.0",
  asia: "https://app31.connect.trimble.com/tc/api/2.0",
  australia: "https://app32.connect.trimble.com/tc/api/2.0",
};

export function apiBaseFor(location: string): string {
  const override = import.meta.env.VITE_TC_API_BASE as string | undefined;
  if (override) return override;
  return REGION_BASE[location.toLowerCase()] ?? REGION_BASE.europe;
}

export interface TcUser {
  id?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

export interface TcItem {
  id: string;
  name: string;
  type: "FILE" | "FOLDER" | string;
  size?: number; // byte
  createdOn?: string;
  modifiedOn?: string;
  createdBy?: TcUser;
  modifiedBy?: TcUser;
  /** numero di revisione dell'ultima versione, se l'API lo fornisce */
  revision?: number;
  versionId?: string;
  /** aggiunto da noi durante la visita: percorso della cartella */
  path?: string;
  /** aggiunto da noi: tutte le versioni del file (compresa l'ultima) */
  versions?: TcVersion[];
}

/** Una versione caricata: ogni versione è un caricamento */
export interface TcVersion {
  size: number;
  date?: string;
  user?: TcUser;
}

export interface TcActivity {
  id: string;
  action?: string;
  objectType?: string;
  createdOn?: string;
  timestamp?: string;
  user?: TcUser;
  createdBy?: TcUser;
  [k: string]: unknown;
}

export class TcClient {
  constructor(private base: string, private getToken: () => string) {}

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(this.base + path, {
      headers: { Authorization: `Bearer ${this.getToken()}`, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`GET ${path} → ${res.status} ${res.statusText}`);
    return res.json() as Promise<T>;
  }

  getProject(projectId: string) {
    return this.get<{ id: string; name: string; rootId: string; footprint?: number; size?: number; [k: string]: unknown }>(
      `/projects/${projectId}`,
    );
  }

  listFolderItems(folderId: string) {
    return this.get<TcItem[]>(`/folders/${folderId}/items`);
  }

  /** Visita tutte le cartelle a partire dalla radice, con un limite di richieste in parallelo. */
  async listAllFiles(rootId: string, onProgress?: (folders: number, files: number) => void, concurrency = 6): Promise<TcItem[]> {
    const files: TcItem[] = [];
    const queue: { id: string; path: string }[] = [{ id: rootId, path: "" }];
    let foldersDone = 0;

    const worker = async () => {
      while (queue.length) {
        const folder = queue.shift()!;
        const items = await this.listFolderItems(folder.id);
        for (const it of items) {
          if (it.type === "FOLDER") queue.push({ id: it.id, path: `${folder.path}/${it.name}` });
          else files.push({ ...it, path: folder.path || "/" });
        }
        foldersDone++;
        onProgress?.(foldersDone, files.length);
      }
    };
    // i worker ripartono finché la coda si svuota anche dopo che altri hanno aggiunto cartelle
    let running: Promise<void>[] = [];
    do {
      running = Array.from({ length: Math.min(concurrency, Math.max(queue.length, 1)) }, worker);
      await Promise.all(running);
    } while (queue.length);
    return files;
  }

  listVersions(fileId: string) {
    return this.get<TcItem[]>(`/files/${fileId}/versions`);
  }

  /**
   * Aggiunge a ogni file l'elenco delle sue versioni.
   * Se l'API indica revision = 1 il file ha una sola versione e la richiesta si salta.
   * Se la lettura delle versioni fallisce, il file resta con la sola ultima versione.
   */
  async attachVersions(files: TcItem[], onProgress?: (done: number, total: number) => void, concurrency = 8): Promise<void> {
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < files.length) {
        const f = files[next++];
        if (f.revision !== undefined && f.revision <= 1) {
          f.versions = [latestAsVersion(f)];
        } else {
          try {
            const vs = await this.listVersions(f.id);
            f.versions = vs.length
              ? vs.map((v) => ({ size: v.size ?? 0, date: v.modifiedOn ?? v.createdOn, user: v.modifiedBy ?? v.createdBy }))
              : [latestAsVersion(f)];
          } catch {
            f.versions = [latestAsVersion(f)];
          }
        }
        done++;
        if (done % 10 === 0 || done === files.length) onProgress?.(done, files.length);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
  }

  /** Attività del progetto, pagine da 25 (parametro lastId), fino alla data "since". */
  async listActivities(projectId: string, since: Date, maxPages = 40): Promise<TcActivity[]> {
    const out: TcActivity[] = [];
    let lastId: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const qs = new URLSearchParams({ projectId });
      if (lastId) qs.set("lastId", lastId);
      const batch = await this.get<TcActivity[]>(`/activities?${qs}`);
      if (!batch.length) break;
      out.push(...batch);
      lastId = batch[batch.length - 1].id;
      const oldest = activityDate(batch[batch.length - 1]);
      if (oldest && oldest < since) break;
    }
    return out;
  }
}

export function latestAsVersion(f: TcItem): TcVersion {
  return { size: f.size ?? 0, date: f.modifiedOn ?? f.createdOn, user: f.modifiedBy ?? f.createdBy };
}

export function activityDate(a: TcActivity): Date | undefined {
  const raw = a.createdOn ?? a.timestamp;
  return raw ? new Date(raw) : undefined;
}

export function userName(u?: TcUser): string {
  if (!u) return "Sconosciuto";
  const full = [u.firstName, u.lastName].filter(Boolean).join(" ");
  return full || u.email || u.id || "Sconosciuto";
}
