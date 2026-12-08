// Dati finti per lavorare in locale (npm run dev) fuori da Trimble Connect.
import type { TcActivity, TcItem, TcVersion } from "./api";

const users = [
  { id: "u1", firstName: "Giulia", lastName: "Rossi" },
  { id: "u2", firstName: "Marco", lastName: "Bianchi" },
  { id: "u3", firstName: "Sara", lastName: "Conti" },
  { id: "u4", firstName: "Luca", lastName: "Ferri" },
];
const names = ["Pianta_PT", "Sezione_AA", "Strutture", "Impianti_MEP", "Relazione", "Computo", "Foto_cantiere", "Modello_ARC"];
const exts = ["ifc", "dwg", "pdf", "rvt", "xlsx", "jpg", "nwd", "tekla"];
const folders = ["/Architettonico", "/Architettonico/Dettagli", "/Strutture", "/Strutture/Calcoli", "/Impianti", "/Documenti", "/Cantiere/Foto"];

// generatore pseudo-casuale deterministico: stessi dati a ogni ricarica
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

export function mockFiles(): TcItem[] {
  return Array.from({ length: 240 }, (_, i) => {
    const ext = pick(exts);
    const heavy = ["ifc", "rvt", "nwd", "tekla"].includes(ext);
    const baseMb = heavy ? 20 + rnd() * 300 : 0.2 + rnd() * 10;
    // i modelli vengono revisionati spesso, i documenti poco
    const nVersions = 1 + Math.floor(rnd() * (heavy ? 6 : 2));
    let daysAgo = Math.floor(rnd() * 150);
    const versions: TcVersion[] = [];
    for (let v = 0; v < nVersions && daysAgo >= 0; v++) {
      versions.push({
        size: Math.round(baseMb * (0.85 + rnd() * 0.3) * 1024 * 1024),
        date: new Date(Date.now() - daysAgo * 86400000).toISOString(),
        user: pick(users),
      });
      daysAgo -= 1 + Math.floor(rnd() * 25);
    }
    const first = versions[0];
    const last = versions[versions.length - 1];
    return {
      id: `f${i}`,
      name: `${pick(names)}_${String(i).padStart(3, "0")}.${ext}`,
      type: "FILE",
      size: last.size,
      revision: versions.length,
      createdOn: first.date,
      modifiedOn: last.date,
      createdBy: first.user,
      modifiedBy: last.user,
      path: pick(folders),
      versions,
    };
  });
}

export function mockActivities(): TcActivity[] {
  const actions = ["FILE_ADDED", "FILE_UPDATED", "FILE_DOWNLOADED", "FILE_DOWNLOADED", "FILE_DOWNLOADED", "TODO_CREATED", "COMMENT_ADDED", "VIEW_CREATED", "FOLDER_CREATED"];
  return Array.from({ length: 900 }, (_, i) => {
    const daysAgo = Math.floor(rnd() * 100);
    const d = new Date(Date.now() - daysAgo * 86400000);
    // meno attività nel fine settimana
    if ((d.getDay() === 0 || d.getDay() === 6) && rnd() < 0.8) d.setDate(d.getDate() - 2);
    return { id: `a${i}`, action: pick(actions), createdOn: d.toISOString(), user: pick(users) };
  });
}
