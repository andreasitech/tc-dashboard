// Dati finti per lavorare in locale (npm run dev) fuori da Trimble Connect.
import type { TcActivity, TcItem } from "./api";

const users = [
  { id: "u1", firstName: "Giulia", lastName: "Rossi" },
  { id: "u2", firstName: "Marco", lastName: "Bianchi" },
  { id: "u3", firstName: "Sara", lastName: "Conti" },
  { id: "u4", firstName: "Luca", lastName: "Ferri" },
];
const names = ["Pianta_PT", "Sezione_AA", "Strutture", "Impianti_MEP", "Relazione", "Computo", "Foto_cantiere", "Modello_ARC"];
const exts = ["ifc", "dwg", "pdf", "rvt", "xlsx", "jpg", "nwd", "tekla"];
const folders = ["/Architettonico", "/Strutture", "/Impianti", "/Documenti", "/Cantiere/Foto"];

// generatore pseudo-casuale deterministico: stessi dati a ogni ricarica
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

export function mockFiles(): TcItem[] {
  return Array.from({ length: 240 }, (_, i) => {
    const ext = pick(exts);
    const heavy = ["ifc", "rvt", "nwd", "tekla"].includes(ext);
    const daysAgo = Math.floor(rnd() * rnd() * 120);
    const date = new Date(Date.now() - daysAgo * 86400000).toISOString();
    const user = pick(users);
    return {
      id: `f${i}`,
      name: `${pick(names)}_${String(i).padStart(3, "0")}.${ext}`,
      type: "FILE",
      size: Math.round((heavy ? 20 + rnd() * 380 : 0.2 + rnd() * 12) * 1024 * 1024),
      createdOn: date,
      modifiedOn: date,
      createdBy: user,
      modifiedBy: user,
      path: pick(folders),
    };
  });
}

export function mockActivities(): TcActivity[] {
  const actions = ["FILE_ADDED", "FILE_UPDATED", "FILE_DOWNLOADED", "TODO_CREATED", "COMMENT_ADDED", "VIEW_CREATED"];
  return Array.from({ length: 900 }, (_, i) => {
    const daysAgo = Math.floor(rnd() * 100);
    const d = new Date(Date.now() - daysAgo * 86400000);
    // meno attività nel fine settimana
    if ((d.getDay() === 0 || d.getDay() === 6) && rnd() < 0.8) d.setDate(d.getDate() - 2);
    return { id: `a${i}`, action: pick(actions), objectType: "FILE", createdOn: d.toISOString(), user: pick(users) };
  });
}
