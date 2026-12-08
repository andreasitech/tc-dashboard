// Collegamento con Trimble Connect for Browser tramite la Workspace API.
// L'estensione gira in un iframe: Connect le passa progetto e token d'accesso.
import * as WorkspaceAPI from "trimble-connect-workspace-api";

export interface TcSession {
  api: WorkspaceAPI.WorkspaceAPI;
  projectId: string;
  projectName: string;
  location: string; // es. "europe"
  getToken: () => string;
}

/** true quando la pagina è dentro l'iframe di Trimble Connect */
export function isEmbedded(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true; // accesso a window.top bloccato = siamo in un iframe cross-origin
  }
}

export async function connectToTrimble(onTokenRefresh?: () => void): Promise<TcSession> {
  let token = "";
  let resolveToken: (t: string) => void = () => {};
  const firstToken = new Promise<string>((r) => (resolveToken = r));

  const api = await WorkspaceAPI.connect(
    window.parent,
    ((event: string, args: { data?: unknown }) => {
      // Connect emette questo evento dopo il consenso e a ogni rinnovo del token
      if (event === "extension.accessToken" && typeof args?.data === "string") {
        const isRefresh = token !== "";
        token = args.data;
        resolveToken(token);
        if (isRefresh) onTokenRefresh?.();
      }
    }) as unknown as WorkspaceAPI.WorkspaceEventCallback,
    30000,
  );

  // Menu nella barra di navigazione sinistra del progetto
  await api.ui.setMenu({ title: "Dashboard", icon: new URL("icon.svg", location.href).href, command: "tc-dashboard" });

  // "pending" mentre l'utente dà il consenso, poi il token; "denied" se rifiuta
  const perm = await api.extension.requestPermission("accesstoken");
  if (perm === "denied") throw new Error("Accesso negato: serve il consenso all'uso del token per leggere i dati del progetto.");
  if (perm !== "pending" && perm.length > 20) {
    token = perm;
    resolveToken(perm);
  }
  await firstToken;

  const project = await api.project.getProject();
  return {
    api,
    projectId: project.id,
    projectName: project.name ?? "Progetto",
    location: project.location ?? "europe",
    getToken: () => token,
  };
}
