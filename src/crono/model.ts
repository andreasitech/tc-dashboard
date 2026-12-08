// Lettura del modello dal visualizzatore 3D: oggetti, classe IFC, piano e quantità.
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import { catByKey, classify } from "./rules";

export interface ModelElement {
  modelId: string;
  id: number; // runtime id nel visualizzatore
  cat: string; // chiave categoria
  storey: string;
  storeyZ: number; // quota del piano, per ordinare dal basso
  qty: number; // nell'unità della categoria
  estimated: boolean; // quantità stimata dall'ingombro perché mancante nel modello
}

type Api = WorkspaceAPI.WorkspaceAPI;
type Props = WorkspaceAPI.ObjectProperties;

// codici di WorkspaceAPI PropertyType
const T_LENGTH = 0, T_AREA = 1, T_VOLUME = 2;

function findQty(p: Props, kind: "volume" | "area" | "length"): number | undefined {
  const type = kind === "volume" ? T_VOLUME : kind === "area" ? T_AREA : T_LENGTH;
  const order =
    kind === "volume" ? [/^NetVolume$/i, /^GrossVolume$/i, /Volume/i]
    : kind === "area" ? [/^NetArea$/i, /^NetSideArea$/i, /^GrossArea$/i, /^GrossSideArea$/i, /Area/i]
    : [/^Length$/i, /Length/i];
  const all = (p.properties ?? []).flatMap((s) => s.properties ?? []).filter((x) => x.type === type);
  for (const re of order) {
    const hit = all.find((x) => re.test(x.name) && Number(x.value) > 0);
    if (hit) return kind === "length" ? Number(hit.value) / 1000 : Number(hit.value); // lunghezze in mm
  }
  return undefined;
}

function isLoadBearing(p: Props): boolean {
  for (const s of p.properties ?? []) {
    const v = s.properties?.find((x) => /^LoadBearing$/i.test(x.name))?.value;
    if (v !== undefined) return v === 1 || v === "1" || String(v).toLowerCase() === "true";
  }
  return false;
}

/** Quantità stimata dall'ingombro (metri) quando il modello non la fornisce */
function fromBox(b: WorkspaceAPI.Box3, kind: string): number {
  const dx = Math.abs(b.max.x - b.min.x), dy = Math.abs(b.max.y - b.min.y), dz = Math.abs(b.max.z - b.min.z);
  if (kind === "volume") return dx * dy * dz;
  if (kind === "area") return dz < Math.max(dx, dy) / 4 ? dx * dy : Math.max(dx, dy) * dz; // orizzontale o verticale
  if (kind === "length") return Math.max(dx, dy, dz);
  return 1;
}

const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

export async function readModel(api: Api, progress: (msg: string) => void): Promise<{ elements: ModelElement[]; unclassified: number }> {
  const models = await api.viewer.getModels("loaded");
  if (!models.length) throw new Error("Nessun modello caricato nel visualizzatore: apri un modello e premi Aggiorna.");

  const elements: ModelElement[] = [];
  let unclassified = 0;

  for (const m of models) {
    const objs = (await api.viewer.getObjects({ modelObjectIds: [{ modelId: m.id }] })).flatMap((mo) => mo.objects);
    const ids = objs.map((o) => o.id);
    const props: Props[] = [];
    for (const [i, part] of chunks(ids, 400).entries()) {
      progress(`${m.name}: lettura proprietà ${Math.min((i + 1) * 400, ids.length)} di ${ids.length}`);
      props.push(...(await api.viewer.getObjectProperties(m.id, part)));
    }

    // piani: oggetti IfcBuildingStorey e i loro contenuti
    const storeyOf = new Map<number, { name: string; z: number }>();
    const storeys = props.filter((p) => /STOREY/i.test(p.class ?? ""));
    const byId = new Map(props.map((p) => [p.id, p]));
    for (const s of storeys) {
      let children: WorkspaceAPI.HierarchyEntity[] = [];
      for (const ht of [2, 1]) { // SpatialContainment, poi SpatialHierarchy
        try {
          children = await api.viewer.getHierarchyChildren(m.id, [s.id], ht as unknown as WorkspaceAPI.HierarchyType, true);
        } catch { children = []; }
        if (children.length) break;
      }
      const zs = children.map((c) => byId.get(c.id)?.position?.z).filter((z): z is number => typeof z === "number");
      const info = { name: s.product?.name || `Piano ${storeys.indexOf(s) + 1}`, z: zs.length ? median(zs) : s.position?.z ?? storeys.indexOf(s) };
      for (const c of children) storeyOf.set(c.id, info);
    }

    const missing: { el: ModelElement; kind: string }[] = [];
    for (const p of props) {
      const cat = classify(p.class ?? "", isLoadBearing(p));
      if (!cat) { if (p.class && !/STOREY|BUILDING|SITE|PROJECT|SPACE|OPENING|ANNOTATION|GRID|ZONE/i.test(p.class)) unclassified++; continue; }
      const kind = catByKey.get(cat)!.qty;
      // senza piani nel modello si raggruppa per quota (fasce da 3 m)
      const st = storeyOf.get(p.id) ?? (() => {
        const z = Math.floor((p.position?.z ?? 0) / 3) * 3;
        return { name: `Quota ${z >= 0 ? "+" : ""}${z.toFixed(2)}`, z };
      })();
      const q = kind === "count" ? 1 : findQty(p, kind);
      const el: ModelElement = { modelId: m.id, id: p.id, cat, storey: st.name, storeyZ: st.z, qty: q ?? 0, estimated: q === undefined };
      elements.push(el);
      if (q === undefined) missing.push({ el, kind });
    }

    for (const [i, part] of chunks(missing, 400).entries()) {
      progress(`${m.name}: stima quantità mancanti ${Math.min((i + 1) * 400, missing.length)} di ${missing.length}`);
      const boxes = await api.viewer.getObjectBoundingBoxes(m.id, part.map((x) => x.el.id));
      const boxOf = new Map(boxes.map((b) => [b.id, b.boundingBox]));
      for (const x of part) {
        const b = boxOf.get(x.el.id);
        if (b) x.el.qty = fromBox(b, x.kind);
      }
    }
  }
  return { elements, unclassified };
}
