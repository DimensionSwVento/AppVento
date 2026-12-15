/**
 * Cliente del MOTOR DE INGESTA POR CLASES (docs/spec/ingesta-clases-conciliacion.md).
 * BFF `/api/admin/bundle/*` → FastAPI. Requiere backend (inspecciona parquets del
 * servidor); sin `USE_BACKEND` devuelve un plan vacío con aviso.
 */
import { USE_BACKEND } from "../projectData";

const BASE = "/api/admin/bundle";

/** Clases posibles de una columna (paleta; extensible por conciliación). */
export const COLUMN_KINDS = [
  "variable_modelo",
  "variable_informativa",
  "alerta",
  "excluyente",
  "criterio",
  "subcriterio",
  "global",
  "bandera",
  "campo",
  "clave",
  "ignorar",
] as const;
export type ColumnKind = (typeof COLUMN_KINDS)[number] | string;

export type ColumnEstado = "ok" | "propuesto" | "pendiente";

export interface PlanColumn {
  name: string;
  tipo_dato: string;
  kind: ColumnKind | null;
  estado: ColumnEstado;
  match: string | null;
  destino: string | null;
  usos: string;
}

export interface PlanFile {
  path: string;
  rows?: number;
  columns?: number;
  error?: string;
}

export interface BundlePlan {
  root: string;
  files: PlanFile[];
  columns: PlanColumn[];
  summary: { total: number; conocidas: number; propuestas: number; pendientes: number };
  error?: string;
}

export interface RegistryColumn {
  name: string;
  baseCode: string;
  kind: ColumnKind;
  targetRef: string;
  usos: string;
  tipoDato: string;
  estado: "ok" | "pendiente" | "ignorada";
  nota: string;
}

export interface ApplyResult {
  rows: number;
  emplazamiento: string;
  files: string[];
}

/** Error de API que conserva el status HTTP (p.ej. 409 = ingesta en curso). */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(err.detail || err.error || `Error ${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

const EMPTY_PLAN: BundlePlan = {
  root: "",
  files: [],
  columns: [],
  summary: { total: 0, conocidas: 0, propuestas: 0, pendientes: 0 },
  error: "Requiere backend conectado (USE_BACKEND) para inspeccionar los parquets.",
};

/**
 * Sube los archivos ARRASTRADOS desde el PC del admin al servidor (multipart) y
 * devuelve la carpeta temporal (`root`) donde quedaron, para pasarla a /plan y
 * /apply. Preserva la ruta relativa (carpetas) vía `webkitRelativePath`.
 */
export async function uploadBundle(
  files: FileList | File[],
  onProgress?: (pct: number) => void,
): Promise<{ root: string; files: number }> {
  const fd = new FormData();
  for (const f of Array.from(files)) {
    fd.append("files", f);
    // ruta relativa si vino de una carpeta; si no, el nombre suelto.
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
    fd.append("paths", rel && rel.length > 0 ? rel : f.name);
  }
  // XHR (no fetch) para reportar PROGRESO real de subida: en bundles grandes
  // (cientos de MB) el botón giraba "a ciegas" sin decir si avanzaba. Con
  // upload.onprogress mostramos el % subido; onload/onerror dan feedback claro.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE}/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error("Respuesta inválida del servidor tras subir."));
        }
        return;
      }
      let msg = `Error ${xhr.status}`;
      try {
        const e = JSON.parse(xhr.responseText);
        msg = e.detail || e.error || msg;
      } catch {
        /* respuesta no-JSON (p.ej. 413 de nginx) */
        if (xhr.status === 413) msg = "El archivo excede el tamaño permitido por el servidor (413).";
      }
      reject(new Error(msg));
    };
    xhr.onerror = () =>
      reject(new Error("No se pudo conectar con el servidor (revisa tamaño máximo / timeout del proxy)."));
    xhr.ontimeout = () => reject(new Error("La subida tardó demasiado (timeout)."));
    xhr.send(fd);
  });
}

/** FASE A: clasifica las columnas del bundle en `root` (carpeta del servidor). */
export async function fetchBundlePlan(root: string): Promise<BundlePlan> {
  if (!USE_BACKEND) return EMPTY_PLAN;
  return api<BundlePlan>(`/plan`, { method: "POST", body: JSON.stringify({ root }) });
}

// ── Ingesta POR PAQUETES (lotes consecutivos con progreso) ────────────────────

export interface ChunkItem {
  index: number;
  file: string;
  row_group: number;
  rows: number;
}
/** Descriptor de una columna del bundle: clase, destino y —si es variable de
 *  modelo/informativa— su label y si tiene metadata (fuente/unidad/descripción). */
export interface ColumnDesc {
  name: string;
  clase: string;            // variable_modelo | variable_informativa | alerta | …
  clase_label: string;      // etiqueta legible ("Modelo (puntúa)", "Informativa"…)
  destino: string | null;   // columna de hexagon a la que va
  label?: string | null;    // solo variables modelo/informativa
  metadata?: "ok" | "falta"; // solo variables modelo/informativa
  faltan?: string[];        // qué metadata falta (fuente/unidad/descripción)
}
export interface ChunkFileDesc {
  file: string;
  variables: ColumnDesc[];
}
export interface ChunkPlan {
  root: string;
  chunks: ChunkItem[];
  total_chunks: number;
  total_rows: number;
  files?: ChunkFileDesc[];     // preview por archivo (qué variables/clases trae)
  meta_faltante?: string[];    // variables modelo/informativa con hueco de metadata
}
export interface ChunkResult {
  processed: number;
  file: string;
  row_group: number;
  provided: string[];
  variables?: ColumnDesc[];    // qué variables (con clase + metadata) trajo el lote
}

/** Estado de la ingesta de máster en 2º plano (subproceso server-side, estado en
 *  BD). Lo ven TODOS los admins para la barra "actualización en curso". */
export interface IngestJob {
  id: string;
  status: "running" | "done" | "error" | "canceled";
  started_by: string;
  emplazamiento: string;
  total_chunks: number;
  done_chunks: number;
  total_rows: number;
  done_rows: number;
  current_file: string;
  error: string;
  summary: { files?: ChunkFileDesc[]; meta_faltante?: string[] };
  started_at: string | null;
  updated_at: string | null;
  finished_at: string | null;
}

/** Plan de paquetes (un row-group por lote) para ingerir consecutivamente. */
export async function fetchChunkPlan(root: string): Promise<ChunkPlan> {
  return api<ChunkPlan>(`/chunks`, { method: "POST", body: JSON.stringify({ root }) });
}

/** Ingiere UN paquete (rápido, memoria acotada). Idempotente por h3_index. */
export async function applyChunk(
  root: string,
  file: string,
  rowGroup: number,
  emplazamiento: "onshore" | "offshore" = "onshore",
): Promise<ChunkResult> {
  return api<ChunkResult>(`/apply-chunk`, {
    method: "POST",
    body: JSON.stringify({ root, file, row_group: rowGroup, emplazamiento }),
  });
}

// ── Simulación en modo TEMPLATE (sin backend) ────────────────────────────────
// Permite probar la ESTÉTICA y UX del flujo en 2º plano (barra global, progreso,
// cancelar, popup de concurrencia, estados finales) sin servidor. El job falso vive
// en `window` para compartirse SÍ O SÍ entre la PÁGINA (lo lanza) y la BARRA (lo
// muestra), que están en árboles distintos (layout vs page) → sin depender de que
// el bundler comparta la misma instancia de módulo.
let _tplTimer: ReturnType<typeof setInterval> | null = null;

function _tplGet(): IngestJob | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { __ventoDemoJob?: IngestJob | null }).__ventoDemoJob ?? null;
}
function _tplSet(j: IngestJob | null): void {
  if (typeof window !== "undefined") {
    (window as unknown as { __ventoDemoJob?: IngestJob | null }).__ventoDemoJob = j;
  }
}

function _tplDemoSummary(): IngestJob["summary"] {
  return {
    files: [
      {
        file: "variables.h3.parquet",
        variables: [
          { name: "tec_001_t", clase: "variable_modelo", clase_label: "Modelo (puntúa)", destino: "variables", label: "Velocidad del viento", metadata: "ok", faltan: [] },
          { name: "amb_005_s", clase: "variable_modelo", clase_label: "Modelo (puntúa)", destino: "variables", label: "Áreas protegidas", metadata: "falta", faltan: ["fuente", "unidad"] },
          { name: "soc_010_se", clase: "variable_informativa", clase_label: "Informativa", destino: "variables", label: "Densidad poblacional", metadata: "ok", faltan: [] },
          { name: "amb_excl_01", clase: "excluyente", clase_label: "Excluyente", destino: "tipo_celda" },
        ],
      },
      {
        file: "criterios.h3.parquet",
        variables: [
          { name: "tec", clase: "criterio", clase_label: "Criterio", destino: "scores" },
          { name: "global", clase: "global", clase_label: "Score general", destino: "score_general" },
        ],
      },
    ],
    meta_faltante: ["amb_005_s"],
  };
}

function _tplStart(emplazamiento: string): IngestJob {
  const job: IngestJob = {
    id: `tpl-${Date.now()}`, status: "running", started_by: "tú (demo)",
    emplazamiento, total_chunks: 24, done_chunks: 0,
    total_rows: 600_000, done_rows: 0, current_file: "variables.h3.parquet",
    error: "", summary: _tplDemoSummary(),
    started_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    finished_at: null,
  };
  _tplSet(job);
  if (_tplTimer) clearInterval(_tplTimer);
  // 24 lotes × 1.5 s ≈ 36 s → tiempo de sobra para revisar la estética.
  _tplTimer = setInterval(() => {
    const j = _tplGet();
    if (!j || j.status !== "running") {
      if (_tplTimer) clearInterval(_tplTimer);
      _tplTimer = null;
      return;
    }
    j.done_chunks = Math.min(j.total_chunks, j.done_chunks + 1);
    j.done_rows = Math.min(j.total_rows, Math.round((j.done_chunks / j.total_chunks) * j.total_rows));
    j.current_file = j.done_chunks <= j.total_chunks / 2 ? "variables.h3.parquet" : "criterios.h3.parquet";
    j.updated_at = new Date().toISOString();
    if (j.done_chunks >= j.total_chunks) {
      j.status = "done";
      j.finished_at = new Date().toISOString();
      if (_tplTimer) clearInterval(_tplTimer);
      _tplTimer = null;
    }
    _tplSet(j);
  }, 1500);
  return job;
}

/** Lanza la ingesta en 2º PLANO (subproceso server-side): sigue aunque se cierre
 *  la web. 409 si ya hay una en curso (→ popup de concurrencia). En template:
 *  job simulado para probar la UI. */
export async function startBackground(
  root: string,
  emplazamiento: "onshore" | "offshore" = "onshore",
): Promise<IngestJob> {
  if (!USE_BACKEND) {
    const cur = _tplGet();
    if (cur && cur.status === "running") {
      throw new ApiError(
        "Ya hay una actualización en curso (demo, por tú (demo)). Espera a que termine antes de subir otra.",
        409,
      );
    }
    return _tplStart(emplazamiento);
  }
  return api<IngestJob>(`/start-background`, {
    method: "POST",
    body: JSON.stringify({ root, emplazamiento }),
  });
}

/** Estado del job de ingesta en 2º plano (para la barra de todos los admins). */
export async function fetchIngestJob(): Promise<{ job: IngestJob | null }> {
  // Clon superficial: nueva referencia en cada lectura → la barra re-renderiza
  // aunque el job se mute en sitio (si no, React hace bail-out por Object.is).
  if (!USE_BACKEND) {
    const j = _tplGet();
    return { job: j ? { ...j } : null };
  }
  return api<{ job: IngestJob | null }>(`/job`, { method: "GET" });
}

/** Cancela la ingesta en 2º plano en curso (marca 'canceled' + detiene el subproceso). */
export async function cancelIngest(): Promise<{ canceled: boolean }> {
  if (!USE_BACKEND) {
    const j = _tplGet();
    if (j && j.status === "running") {
      j.status = "canceled";
      j.error = "cancelada (demo)";
      j.finished_at = new Date().toISOString();
      _tplSet(j);
    }
    if (_tplTimer) {
      clearInterval(_tplTimer);
      _tplTimer = null;
    }
    return { canceled: true };
  }
  return api<{ canceled: boolean }>(`/cancel`, { method: "POST" });
}

/** Cierra la ingesta por paquetes: registra la nueva versión de la máster
 *  (version++ + fecha + archivo de origen) y actualiza la fuente de datos. */
export async function finalizeBundle(
  root: string,
  emplazamiento: "onshore" | "offshore" = "onshore",
): Promise<{ version: string; appliedAt: string; source: string; hex_count: number }> {
  return api(`/finalize`, {
    method: "POST",
    body: JSON.stringify({ root, emplazamiento }),
  });
}

/** Ingesta DESTRUCTIVA en SUBPROCESO AISLADO (memoria propia): para másters
 *  pesadas que en el worker tumbarían la API por OOM. Devuelve el pid al
 *  instante; el estado se sigue en "Fuentes de datos" (data_source 'bundle':
 *  updating → ok). Blue-green: la app no se frena durante la carga. */
export async function applyBundleDetached(
  root: string,
  emplazamiento: "onshore" | "offshore" = "onshore",
): Promise<{ pid: number; status: string; log: string; mem_cap_mb: number | null }> {
  return api(`/apply-detached`, {
    method: "POST",
    body: JSON.stringify({ root, emplazamiento }),
  });
}

/** Registro columna→clase. `estado` opcional: ok|pendiente|ignorada. */
export async function fetchRegistryColumns(estado?: string): Promise<RegistryColumn[]> {
  if (!USE_BACKEND) return [];
  const qs = estado ? `?estado=${encodeURIComponent(estado)}` : "";
  return api<RegistryColumn[]>(`/columns${qs}`);
}

/** Concilia/crea una columna del registro. Lanza si falla (aviso en el panel). */
export async function reconcileColumn(
  name: string,
  patch: Partial<Omit<RegistryColumn, "name" | "baseCode">>,
): Promise<RegistryColumn> {
  return api<RegistryColumn>(`/columns/${encodeURIComponent(name)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** Renombra una columna del registro (la fuente cambió el nombre de columna). */
export async function renameColumn(
  name: string,
  newName: string,
): Promise<RegistryColumn> {
  return api<RegistryColumn>(`/columns/${encodeURIComponent(name)}/rename`, {
    method: "POST",
    body: JSON.stringify({ newName }),
  });
}

/** Ingesta UPSERT del bundle (interfaz; no destructiva). Lanza si hay pendientes. */
export async function applyBundle(
  root: string,
  emplazamiento: "onshore" | "offshore" = "onshore",
): Promise<ApplyResult> {
  return api<ApplyResult>(`/apply`, {
    method: "POST",
    body: JSON.stringify({ root, emplazamiento }),
  });
}
