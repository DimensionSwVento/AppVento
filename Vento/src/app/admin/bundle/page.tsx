"use client";

import { useCallback, useState } from "react";
import SideBar from "../../Components/layout/SideBar";
import AdminNav from "../../Components/Admin/AdminNav";
import QuickGuide from "../../Components/Admin/QuickGuide";
import { useToast } from "../../Components/ui/Toast";
import {
  fetchBundlePlan,
  reconcileColumn,
  fetchChunkPlan,
  applyChunk,
  finalizeBundle,
  startBackground,
  uploadBundle,
  ApiError,
  COLUMN_KINDS,
  type BundlePlan,
  type ChunkPlan,
  type ColumnDesc,
  type PlanColumn,
} from "../../Utils/admin/bundleApi";
import { USE_BACKEND } from "../../Utils/projectData";

// label + estilo + ÍCONO (no depender solo del color, M-07) + HINT (qué hacer, M-02).
const ESTADO_META: Record<
  PlanColumn["estado"],
  { label: string; cls: string; icon: string; hint: string }
> = {
  ok: { label: "OK", cls: "bg-emerald-100 text-emerald-700", icon: "✓", hint: "Conciliada." },
  propuesto: {
    label: "Propuesto",
    cls: "bg-blue-100 text-blue-700",
    icon: "◐",
    hint: "Clase sugerida automáticamente — revísala y pulsa Guardar para confirmar.",
  },
  pendiente: {
    label: "Pendiente",
    cls: "bg-red-100 text-red-700",
    icon: "⚠",
    hint: "Completa Clase y Uso para conciliar.",
  },
};

// Registro por LOTE (paquete) y resultado final de la ingesta por paquetes.
type ChunkRow = {
  file: string;
  rowGroup: number;
  rows: number;
  ms: number;
  ok: boolean;
  error?: string;
  variables?: ColumnDesc[]; // qué variables (clase + metadata) trajo el lote
};
type IngestResult = {
  ok: boolean;
  totalRows: number;
  totalMs: number;
  failed: number;
  totalChunks: number;
};

const fmtN = new Intl.NumberFormat("es-CO");
const fmtDur = (ms: number) =>
  ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;

// Resumen compacto de las variables de un lote: clase (modelo/informativa/…) y si
// a alguna variable modelo/informativa le falta metadata (fuente/unidad/descripción).
function ChunkVariables({ vars }: { vars: ColumnDesc[] }) {
  const modelo = vars.filter((v) => v.clase === "variable_modelo").length;
  const inf = vars.filter((v) => v.clase === "variable_informativa").length;
  const faltan = vars.filter((v) => v.metadata === "falta");
  return (
    <details className="text-[11px]">
      <summary className="cursor-pointer text-gray-600">
        {vars.length} var
        {modelo > 0 ? ` · ${modelo} modelo` : ""}
        {inf > 0 ? ` · ${inf} inf` : ""}
        {faltan.length > 0 && (
          <span className="ml-1 font-semibold text-amber-600">· ⚠️ {faltan.length} sin metadata</span>
        )}
      </summary>
      <ul className="mt-1 space-y-0.5 pl-1">
        {vars.map((v) => (
          <li key={v.name} className="flex flex-wrap items-center gap-1">
            <span className="font-mono text-gray-700">{v.label || v.name}</span>
            <span className="rounded bg-gray-100 px-1 text-[10px] text-gray-500">{v.clase_label}</span>
            {v.metadata === "falta" && (
              <span className="text-[10px] text-amber-600">
                ⚠️ falta {(v.faltan || []).join(", ")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function AdminBundlePage() {
  const toast = useToast();
  const [root, setRoot] = useState("");
  const [emplazamiento, setEmplazamiento] = useState<"onshore" | "offshore">("onshore");
  const [plan, setPlan] = useState<BundlePlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  // Distingue el REINTENTO de fallidos de la primera carga (mensaje del botón, #4).
  const [retrying, setRetrying] = useState(false);
  // Otra ingesta corre en el server (candado 409): aviso persistente para que el
  // admin sepa que debe esperar a que termine antes de guardar esta máster.
  const [ingestBusy, setIngestBusy] = useState(false);
  // Ingesta en 2º plano: popup cerrable de concurrencia (otro admin ya subiendo) y
  // flag de "lanzada" (el progreso lo muestra la barra global del layout admin).
  const [concurrencyMsg, setConcurrencyMsg] = useState<string | null>(null);
  const [bgStarted, setBgStarted] = useState(false);
  // Ingesta por PAQUETES: progreso (filas), registro por lote y resultado final.
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [chunkLog, setChunkLog] = useState<ChunkRow[]>([]);
  const [result, setResult] = useState<IngestResult | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // % de subida (null = no hay subida en curso). Da feedback real en bundles
  // grandes; al llegar a 100 el server aún procesa (montaje) → "Procesando…".
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  // Archivos elegidos/arrastrados que esperan el botón "Enviar" (no se suben
  // solos: el admin confirma qué manda antes de arrancar la subida).
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  // Nombres/rutas de lo que el admin ELIGIÓ subir (para avisar cuáles quedan
  // fuera de la ingesta). Se compara con lo que el chunk plan realmente procesa.
  const [uploadedNames, setUploadedNames] = useState<string[]>([]);
  // Confirmación pre-ingesta: qué archivos entran (`ingested`) y cuáles no
  // (`leftOut`). El chunk plan ya obtenido se guarda para continuar tras confirmar.
  const [confirmIngest, setConfirmIngest] = useState<{
    chunkPlan: ChunkPlan;
    ingested: string[];
    leftOut: string[];
  } | null>(null);

  // FASE 2: clasifica las columnas del bundle ya subido. `root` es interno (lo
  // fija la subida), nunca se escribe a mano.
  const verPlan = useCallback(
    async (bundleRoot: string) => {
      setLoading(true);
      try {
        const p = await fetchBundlePlan(bundleRoot);
        setPlan(p);
        if (p.error) toast.error(p.error);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "No se pudo leer el plan");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  // Poner archivos EN ESPERA (arrastrados o elegidos): no se suben solos; el
  // admin revisa cuántos son y confirma con el botón "Enviar".
  const elegir = useCallback((files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setPendingFiles(list);
    setUploadError(null);
    setPlan(null);
  }, []);

  // FASE 1: subir al server los parquets EN ESPERA → se montan → enseguida se
  // clasifican (plan). Una sola característica; sin rutas.
  const subir = useCallback(async () => {
    if (pendingFiles.length === 0) return;
    setUploading(true);
    setUploadError(null);
    setUploadPct(0);
    setPlan(null);
    try {
      // Nombres/rutas de lo que se ELIGIÓ (para comparar luego con lo que la
      // ingesta realmente procesa y avisar qué queda fuera).
      const chosen = pendingFiles.map(
        (f) =>
          (f as File & { webkitRelativePath?: string }).webkitRelativePath ||
          f.name,
      );
      const r = await uploadBundle(pendingFiles, setUploadPct);
      setRoot(r.root);
      setPendingFiles([]);
      setUploadedNames(chosen);
      toast.success(`${r.files} archivos subidos`);
      await verPlan(r.root);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No se pudo subir";
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      setUploadPct(null);
    }
  }, [pendingFiles, toast, verPlan]);

  // Ingesta POR PAQUETES (loop real): ingiere de forma CONSECUTIVA cada row-group
  // del chunk plan YA obtenido, con progreso y registro por lote; al final, un
  // resumen + registro de versión. Se separa de `aplicar` para poder confirmar
  // antes (modal de archivos que quedan fuera).
  const runIngest = useCallback(
    async (r: string, chunkPlan: ChunkPlan) => {
      setApplying(true);
      setIngestBusy(false);
      setBgStarted(false); // F-04: no mezclar con el aviso de "2º plano iniciada"
      setResult(null);
      setChunkLog([]);
      setProgress({ done: 0, total: chunkPlan.total_rows });
      const log: ChunkRow[] = [];
      let doneRows = 0;
      let failed = 0;
      const t0 = performance.now();
      try {
        for (const ch of chunkPlan.chunks) {
          const cs = performance.now();
          try {
            const res = await applyChunk(r, ch.file, ch.row_group, emplazamiento);
            const ms = Math.round(performance.now() - cs);
            doneRows += res.processed;
            log.push({ file: ch.file, rowGroup: ch.row_group, rows: res.processed, ms, ok: true, variables: res.variables });
          } catch (e) {
            const ms = Math.round(performance.now() - cs);
            if (e instanceof ApiError && e.status === 409) setIngestBusy(true);
            failed += 1;
            log.push({
              file: ch.file,
              rowGroup: ch.row_group,
              rows: ch.rows,
              ms,
              ok: false,
              error: e instanceof Error ? e.message : "falló",
            });
          }
          setChunkLog([...log]);
          setProgress({ done: doneRows, total: chunkPlan.total_rows });
        }
        const totalMs = Math.round(performance.now() - t0);
        setResult({ ok: failed === 0, totalRows: doneRows, totalMs, failed, totalChunks: chunkPlan.chunks.length });
        if (doneRows > 0) {
          try {
            const fin = await finalizeBundle(r, emplazamiento);
            toast.success(`Versión de máster registrada: ${fin.version}`);
          } catch {
            /* no crítico: los datos ya entraron, solo no se estampó la versión */
          }
        }
        if (failed === 0) {
          toast.success(`Ingesta OK: ${fmtN.format(doneRows)} hexágonos en ${chunkPlan.chunks.length} lotes`);
        } else {
          toast.error(`Ingesta con ${failed} lote(s) fallido(s) — revisa el detalle`);
        }
      } finally {
        setApplying(false);
        setProgress(null);
      }
    },
    [emplazamiento, toast],
  );

  // Antes de ingerir: pide el plan de paquetes y AVISA cuáles de los archivos que
  // ELEGISTE realmente entran a la actualización y cuáles quedan FUERA (la ingesta
  // procesa solo un subconjunto de los parquets subidos). Así nadie cree que "se
  // actualiza todo". Con archivos fuera → modal de confirmación; sin fuera → directo.
  const aplicar = useCallback(async () => {
    setIngestBusy(false);
    const r = root.trim();
    let chunkPlan: ChunkPlan;
    try {
      chunkPlan = await fetchChunkPlan(r);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setIngestBusy(true);
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar la ingesta");
      return;
    }
    const base = (p: string) => p.split("/").pop() ?? p;
    // Archivos que SÍ entran (basenames del chunk plan) vs lo que se eligió subir.
    const ingested = [...new Set(chunkPlan.chunks.map((c) => base(c.file)))];
    const ingestedSet = new Set(ingested);
    const leftOut = uploadedNames.filter((n) => !ingestedSet.has(base(n)));
    if (leftOut.length > 0) {
      setConfirmIngest({ chunkPlan, ingested, leftOut });
      return;
    }
    await runIngest(r, chunkPlan);
  }, [root, uploadedNames, toast, runIngest]);

  // Ingesta en 2º PLANO (server-side): lanza el subproceso y vuelve al instante.
  // La subida sigue aunque se cierre esta web; el progreso lo muestra la barra
  // global (todos los admins). 409 → popup de concurrencia (otro admin ya subiendo).
  const runBackground = useCallback(async () => {
    const r = root.trim();
    if (!r) return;
    // F-04: limpiar el estado de la ingesta CLÁSICA (en-pestaña) para que su banner
    // "Ingesta completada" y su barra "Guardando…%" no coexistan con la barra global
    // del 2º plano (se contradecían). El progreso del 2º plano lo muestra solo la barra.
    setResult(null);
    setProgress(null);
    setChunkLog([]);
    try {
      await startBackground(r, emplazamiento);
      setBgStarted(true);
      toast.success(
        "Actualización lanzada en 2º plano. Puedes cerrar esta página: el progreso aparece en la barra superior.",
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConcurrencyMsg(e.message);
      } else {
        toast.error(e instanceof Error ? e.message : "No se pudo lanzar la ingesta");
      }
    }
  }, [root, emplazamiento, toast]);

  // Reintenta SOLO los lotes que fallaron (idempotente por h3_index).
  const reintentarFallidos = useCallback(async () => {
    const fails = chunkLog.filter((c) => !c.ok);
    if (fails.length === 0) return;
    setApplying(true);
    setRetrying(true);
    const r = root.trim();
    const byKey = new Map(chunkLog.map((c) => [`${c.file}#${c.rowGroup}`, c]));
    for (const f of fails) {
      const cs = performance.now();
      try {
        const res = await applyChunk(r, f.file, f.rowGroup, emplazamiento);
        byKey.set(`${f.file}#${f.rowGroup}`, {
          file: f.file, rowGroup: f.rowGroup, rows: res.processed,
          ms: Math.round(performance.now() - cs), ok: true, variables: res.variables,
        });
      } catch (e) {
        byKey.set(`${f.file}#${f.rowGroup}`, {
          ...f, ms: Math.round(performance.now() - cs),
          error: e instanceof Error ? e.message : "falló",
        });
      }
      setChunkLog([...byKey.values()]);
    }
    const merged = [...byKey.values()];
    const failed = merged.filter((c) => !c.ok).length;
    const totalRows = merged.filter((c) => c.ok).reduce((a, c) => a + c.rows, 0);
    setResult({ ok: failed === 0, totalRows, totalMs: 0, failed, totalChunks: merged.length });
    setApplying(false);
    setRetrying(false);
    if (failed === 0) toast.success("Reintento OK: todos los lotes subieron");
  }, [chunkLog, root, emplazamiento, toast]);

  const pendientes = plan?.summary.pendientes ?? 0;
  // Pendientes primero para conciliar rápido.
  const columnas = plan
    ? [...plan.columns].sort(
        (a, b) =>
          (a.estado === "pendiente" ? 0 : 1) - (b.estado === "pendiente" ? 0 : 1),
      )
    : [];

  return (
    <main className="flex h-screen w-full">
      <SideBar>
        <div className="flex h-full w-full flex-col" />
      </SideBar>
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-5xl px-8 py-10">
          <h1 className="text-2xl font-semibold text-gray-800">Administración</h1>
          <AdminNav />

          <h2 className="mt-2 text-lg font-semibold text-gray-800">
            Subir la master (modelo)
          </h2>
          <p className="text-sm text-gray-500">
            Sube los datos del modelo <b>arrastrando los archivos</b> desde tu
            computador. La herramienta los revisa, te avisa si encuentra algo que no
            reconoce para que lo confirmes, y luego los guarda. No necesitas escribir
            ninguna ruta.
          </p>

          {/* MODO TEMPLATE: demo para probar la estética del flujo en 2º plano
              (barra global, progreso, cancelar, popup) sin backend. */}
          {!USE_BACKEND && (
            <div className="mt-3 rounded-xl border-2 border-dashed border-[#165170]/50 bg-[#cce1ee]/20 p-3 text-[12px]">
              <p className="mb-2 font-semibold text-[#165170]">
                Modo template (demo visual, sin servidor)
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await startBackground("demo", emplazamiento);
                    setBgStarted(true);
                    toast.success("Demo lanzada — mira la barra superior (progreso, cancelar, final).");
                  } catch (e) {
                    if (e instanceof ApiError && e.status === 409) setConcurrencyMsg(e.message);
                  }
                }}
                className="rounded-full bg-[#165170ff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e6a8c]"
              >
                ▶ Probar barra de actualización en 2º plano
              </button>
              <span className="ml-2 text-gray-500">
                Púlsalo dos veces para ver el popup de concurrencia.
              </span>
            </div>
          )}

          {/* Guía rápida en carrusel + léeme */}
          <QuickGuide
            intro="Cómo subir la master"
            steps={[
              {
                titulo: "1 · Qué es esto",
                texto: (
                  <>El <b>dato por hexágono</b> del modelo (scores + valores crudos).
                  Los <b>metadatos</b> de las variables (nombre, fuente, regulatoria…)
                  se suben en la pestaña <b>Metadatos</b>, no aquí.</>
                ),
              },
              {
                titulo: "2 · Qué archivos",
                texto: (
                  <>Un árbol de <code>.h3.parquet</code> (carpetas con cualquier nombre;
                  importan los nombres de <b>archivo</b>): <code>variables</code>,
                  <code> criterios</code>/<code>subcriterios</code>/<code>mcda_agregado</code>,
                  <code> variables_pon</code> y <code>minmax_anchors.json</code>. Cada
                  parquet con columna <code>h3_index</code>.</>
                ),
              },
              {
                titulo: "3 · Cómo se sube",
                texto: (
                  <>Arrastras la carpeta. Se ingiere por <b>paquetes</b> (row-groups)
                  con barra de progreso → memoria acotada, no tumba el backend. Si hay
                  una columna que no reconoce, la deja <b>pendiente</b> y te la muestra
                  antes de aplicar.</>
                ),
              },
              {
                titulo: "4 · Qué guarda",
                texto: (
                  <>Crudas → <code>hexagon.variables</code>; scores →
                  <code> hexagon.scores</code>/<code>score_general</code>; ponderadas →
                  <code> hexagon_variables_pon</code>; anclas →
                  <code> hexagon_meta</code>. Al final <b>estampa la versión</b>
                  (fecha + archivos).</>
                ),
              },
              {
                titulo: "5 · Másters muy pesadas",
                texto: (
                  <>Mejor por <b>consola</b>: <code>python -m tools.ingest_bundle
                  &lt;carpeta&gt;</code> (destructiva con respaldo + swap; imprime la
                  clase de cada columna). Aísla la memoria del backend.</>
                ),
              },
            ]}
            detalle={
              <ul className="ml-4 list-disc space-y-0.5">
                <li><code>variables.h3.parquet</code> → crudos + <code>excluido</code>/<code>alerta</code> → <code>hexagon.variables</code>/<code>tipo_celda</code>.</li>
                <li><code>criterios</code>/<code>subcriterios</code>/<code>mcda_agregado</code> → <code>hexagon.scores</code> + <code>score_general</code>.</li>
                <li><code>variables_pon.h3.parquet</code> → <code>hexagon_variables_pon</code> (mismos códigos, valor ponderado; para el descargar crudos del informe).</li>
                <li><code>minmax_anchors.json</code> → rangos oficiales → <code>hexagon_meta</code>.</li>
              </ul>
            }
          />

          {/* FASE 1 — Arrastrar los parquets (nunca se escribe una ruta) */}
          <section className="mt-5 rounded-2xl border border-gray-100 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-700">1 · Subir archivos</h3>
              <label className="text-xs text-gray-500">
                Emplazamiento{" "}
                <select
                  value={emplazamiento}
                  onChange={(e) => setEmplazamiento(e.target.value as "onshore" | "offshore")}
                  className="rounded-md border border-gray-200 px-2 py-1 text-xs outline-none focus:border-[#165170ff]"
                >
                  <option value="onshore">onshore</option>
                  <option value="offshore">offshore</option>
                </select>
              </label>
            </div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files.length) elegir(e.dataTransfer.files);
              }}
              className={`mt-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                dragOver ? "border-[#165170ff] bg-[#cce1ee]/30" : "border-gray-300 bg-gray-50"
              }`}
            >
              <p className="text-sm font-medium text-gray-700">
                {uploading
                  ? uploadPct !== null && uploadPct < 100
                    ? `Subiendo… ${uploadPct}%`
                    : "Procesando en el servidor…"
                  : loading
                    ? "Revisando columnas…"
                    : pendingFiles.length > 0
                      ? `${pendingFiles.length} archivo(s) en espera`
                      : "Arrastra aquí los archivos del modelo"}
              </p>
              {uploading && (
                <>
                  <div className="mx-auto mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-gray-200">
                    <div
                      className="h-full rounded-full bg-[#165170ff] transition-all duration-200"
                      style={{ width: `${uploadPct ?? 0}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-gray-400">
                    Bundles grandes pueden tardar varios minutos. No cierres esta página.
                  </p>
                </>
              )}
              {!uploading && (
                <p className="mt-1 text-[11px] text-gray-500">o elige una carpeta / archivos:</p>
              )}
              <div className="mt-2 flex justify-center gap-2">
                <label className="cursor-pointer rounded-full border border-[#165170ff] px-3 py-1.5 text-xs font-semibold text-[#165170ff] hover:bg-[#cce1ee]/40">
                  Elegir carpeta
                  <input
                    type="file"
                    hidden
                    multiple
                    // @ts-expect-error webkitdirectory no está tipado en React
                    webkitdirectory=""
                    onChange={(e) => e.target.files && elegir(e.target.files)}
                  />
                </label>
                <label className="cursor-pointer rounded-full border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100">
                  Elegir archivos
                  <input
                    type="file"
                    hidden
                    multiple
                    onChange={(e) => e.target.files && elegir(e.target.files)}
                  />
                </label>
              </div>

              {/* Botón EXPLÍCITO de envío: la subida no arranca hasta pulsarlo. */}
              {pendingFiles.length > 0 && !uploading && (
                <div className="mt-3 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={subir}
                    className="rounded-full bg-[#165170ff] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1e6a8c]"
                  >
                    Enviar {pendingFiles.length} archivo(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingFiles([])}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-700"
                  >
                    Quitar
                  </button>
                </div>
              )}

              <p className="mt-2 text-[10px] text-gray-400">
                Para conjuntos muy grandes, pídeselo al equipo técnico. El arrastre sirve
                para subidas normales.
              </p>
              {uploadError && (
                <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                  No se pudo subir: {uploadError}.{" "}
                  {/Error 404|not found/i.test(uploadError)
                    ? "El servidor aún no acepta subidas (falta desplegar/actualizar el backend). Avisa al equipo técnico."
                    : "Reintenta o avisa al equipo técnico."}
                </p>
              )}
            </div>
          </section>

          {plan && !plan.error && (
            <section className="mt-4 rounded-2xl border border-gray-100 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-700">
                2 · Revisar y confirmar
              </h3>
              {/* Resumen */}
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <Badge label={`${plan.summary.total} columnas`} cls="bg-gray-100 text-gray-700" />
                <Badge label={`${plan.summary.conocidas} ok`} cls="bg-emerald-100 text-emerald-700" />
                <Badge label={`${plan.summary.propuestas} propuestas`} cls="bg-blue-100 text-blue-700" />
                <Badge label={`${plan.summary.pendientes} pendientes`} cls="bg-red-100 text-red-700" />
                <Badge label={`${plan.files.length} archivos`} cls="bg-gray-100 text-gray-700" />
              </div>

              {/* M-04: leyenda de estados/colores de la tabla de columnas. */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
                <span className="font-semibold text-gray-600">Cómo leer la tabla:</span>
                <span><span className="text-red-600">⚠ Pendiente</span> — falta elegir Clase/Uso.</span>
                <span><span className="text-blue-600">◐ Propuesto</span> — clase sugerida, confírmala.</span>
                <span><span className="text-emerald-600">✓ OK</span> — conciliada.</span>
                <span className="rounded bg-amber-50 px-1.5 ring-1 ring-amber-300">Resaltado ámbar</span>
                <span>= campo por completar antes de guardar.</span>
              </div>

              {/* Columnas */}
              <div className="mt-2 overflow-x-auto rounded-2xl border border-gray-100 shadow-sm">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-400">
                      <th className="px-4 py-3">Columna</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">
                        Clase <span className="text-red-500" title="Obligatoria">*</span>
                      </th>
                      <th className="px-4 py-3">Usos</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {columnas.map((c) => (
                      <ColumnRow
                        key={c.name}
                        col={c}
                        onSaved={() => verPlan(root)}
                        toastErr={toast.error}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              {/* FASE 3 — Aplicar la ingesta a la BD */}
              <h3 className="mt-6 text-sm font-semibold text-gray-700">
                3 · Guardar los datos
              </h3>
              {ingestBusy && (
                <p className="mt-2 flex items-start gap-2 rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2.5 text-[12px] leading-snug text-amber-800">
                  <svg className="mt-0.5 h-4 w-4 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle className="opacity-30" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z" />
                  </svg>
                  <span>
                    <strong>Hay otra carga en proceso.</strong> El servidor solo procesa
                    una máster a la vez para no sobrecargarse. Espera a que termine la
                    ingesta anterior y vuelve a pulsar “Guardar los datos”.
                  </span>
                </p>
              )}
              {bgStarted && (
                <p className="mt-2 rounded-lg border-l-4 border-emerald-400 bg-emerald-50 px-3 py-2.5 text-[12px] leading-snug text-emerald-800">
                  <strong>Actualización en 2º plano iniciada.</strong> La ingesta corre en el
                  servidor y sigue aunque cierres esta página. El progreso aparece en la barra
                  superior (lo ven todos los admins).
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {/* PRIMARIO: ingesta en 2º plano (server-side, resiliente). */}
                <button
                  type="button"
                  onClick={runBackground}
                  disabled={bgStarted || pendientes > 0}
                  className="inline-flex items-center gap-2 rounded-full bg-[#165170ff] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1e6a8c] disabled:opacity-40"
                  title="La subida corre en el servidor y sigue aunque cierres la web"
                >
                  Actualizar en 2º plano
                </button>
                {/* SECUNDARIO: ingesta clásica en esta pestaña (se corta si cierras la web). */}
                <button
                  type="button"
                  onClick={aplicar}
                  disabled={applying || pendientes > 0}
                  className="inline-flex items-center gap-2 rounded-full border border-[#165170] px-5 py-2.5 text-sm font-semibold text-[#165170] hover:bg-[#cce1ee]/40 disabled:opacity-40"
                  title="Ingesta en esta pestaña — no cierres la página hasta terminar"
                >
                  {applying && (
                    <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle className="opacity-30" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.4 0 0 5.4 0 12h4z" />
                    </svg>
                  )}
                  {applying
                    ? retrying
                      ? "Resubiendo lotes…"
                      : progress && progress.total > 0
                        ? `Guardando… ${Math.round((progress.done / progress.total) * 100)}%`
                        : "Preparando lotes…"
                    : "Guardar en esta pestaña"}
                </button>
                {pendientes > 0 && (
                  <span className="text-xs text-red-600">
                    Confirma los {pendientes} campos pendientes antes de guardar.
                  </span>
                )}
              </div>

              {/* Barra de progreso por lotes (paquetes consecutivos) */}
              {applying && progress && (
                <div className="mt-2">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                    <div
                      className="h-full rounded-full bg-[#165170ff] transition-all duration-200"
                      style={{
                        width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {fmtN.format(progress.done)} / {fmtN.format(progress.total)} hexágonos · lote{" "}
                    {chunkLog.length}. No cierres esta página.
                  </p>
                </div>
              )}

              {/* Resumen del resultado — permanece hasta el próximo intento */}
              {result && (
                <div
                  className={`mt-3 rounded-lg border-l-4 px-3 py-2.5 text-[12px] ${
                    result.ok
                      ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                      : "border-amber-400 bg-amber-50 text-amber-800"
                  }`}
                >
                  {result.ok ? (
                    <span>
                      <strong>Ingesta completada.</strong> {fmtN.format(result.totalRows)} hexágonos en{" "}
                      {result.totalChunks} lotes
                      {result.totalMs ? ` · ${fmtDur(result.totalMs)}` : ""}.
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        <strong>{result.failed} lote(s) fallaron</strong> de {result.totalChunks}. Los
                        demás ({fmtN.format(result.totalRows)} hex) sí se guardaron.
                      </span>
                      <button
                        type="button"
                        onClick={reintentarFallidos}
                        disabled={applying}
                        className="rounded-full border border-amber-500 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-40"
                      >
                        {retrying ? "Resubiendo lotes…" : "Reintentar los fallidos"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Registro PERMANENTE por lote: qué subió, cuánto tardó, estado */}
              {chunkLog.length > 0 && (
                <div className="mt-3 max-h-56 overflow-auto rounded-lg border border-gray-100">
                  <table className="w-full min-w-[420px] text-[11px]">
                    <thead className="sticky top-0 bg-gray-50 text-left text-gray-400">
                      <tr>
                        <th className="px-3 py-1.5 font-semibold">Archivo</th>
                        <th className="px-3 py-1.5 font-semibold">Lote</th>
                        <th className="px-3 py-1.5 font-semibold">Hex</th>
                        <th className="px-3 py-1.5 font-semibold">Variables</th>
                        <th className="px-3 py-1.5 font-semibold">Tiempo</th>
                        <th className="px-3 py-1.5 font-semibold">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chunkLog.map((c, i) => {
                        // Las variables son iguales en todos los row-groups de un
                        // archivo → se muestran solo en el PRIMER lote de cada archivo.
                        const firstOfFile = i === 0 || chunkLog[i - 1].file !== c.file;
                        return (
                        <tr key={`${c.file}#${c.rowGroup}`} className="border-t border-gray-50">
                          <td className="px-3 py-1.5 font-mono text-gray-700">{c.file}</td>
                          <td className="px-3 py-1.5 text-gray-500">{c.rowGroup}</td>
                          <td className="px-3 py-1.5 text-gray-700">{fmtN.format(c.rows)}</td>
                          <td className="px-3 py-1.5 align-top">
                            {firstOfFile && c.variables && c.variables.length > 0 ? (
                              <ChunkVariables vars={c.variables} />
                            ) : (
                              <span className="text-gray-300" title={firstOfFile ? "" : "mismo archivo"}>
                                {firstOfFile ? "—" : "↑"}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-gray-500">{fmtDur(c.ms)}</td>
                          <td className="px-3 py-1.5">
                            {c.ok ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                                OK
                              </span>
                            ) : (
                              <span
                                className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700"
                                title={c.error}
                              >
                                Falló
                              </span>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Resumen de HUECOS de metadata: variables modelo/informativa que
                  entraron pero NO tienen fuente/unidad/descripción → a completar. */}
              {(() => {
                const faltan = [
                  ...new Map(
                    chunkLog
                      .flatMap((c) => c.variables ?? [])
                      .filter((v) => v.metadata === "falta")
                      .map((v) => [v.name, v] as const),
                  ).values(),
                ];
                return faltan.length > 0 ? (
                  <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                    ⚠️ {faltan.length} variable(s) con metadata faltante:{" "}
                    {faltan.map((v) => v.label || v.name).join(", ")}. Complétala en Admin →
                    Metadatos.
                  </p>
                ) : null;
              })()}
            </section>
          )}
        </div>
      </div>

      {/* Popup CERRABLE de concurrencia: otro admin ya tiene una actualización en
          curso (guard server-side 409). No se puede lanzar otra hasta que termine. */}
      {concurrencyMsg && (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setConcurrencyMsg(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="flex items-center gap-2 text-base font-bold text-[#165170ff]">
              ⏳ Actualización en curso
            </h3>
            <p className="mt-2 text-[13px] leading-snug text-gray-700">{concurrencyMsg}</p>
            <p className="mt-2 text-[12px] text-gray-500">
              El progreso de la actualización en curso aparece en la barra superior. Vuelve a
              intentar cuando termine.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setConcurrencyMsg(null)}
                className="rounded-full bg-[#165170ff] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1e6a8c]"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso pre-ingesta: qué archivos entran a la actualización y cuáles NO.
          Evita que se crea que "se actualiza todo" cuando la ingesta procesa
          solo un subconjunto de lo subido. */}
      {confirmIngest && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setConfirmIngest(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-gray-100 px-5 py-4">
              <h3 className="text-base font-bold text-[#165170ff]">
                No se actualizarán todos los archivos
              </h3>
              <p className="mt-1 text-[12px] leading-snug text-gray-600">
                De los <b>{uploadedNames.length}</b> archivos que subiste, la
                actualización procesará <b>{confirmIngest.ingested.length}</b>. Los
                otros <b>{confirmIngest.leftOut.length}</b> quedarán <b>fuera</b> de
                esta ingesta. Revísalos antes de continuar.
              </p>
            </div>
            <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto px-5 py-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                  Se actualizarán ({confirmIngest.ingested.length})
                </p>
                <ul className="mt-1 space-y-0.5 text-[12px]">
                  {confirmIngest.ingested.map((f) => (
                    <li key={f} className="truncate font-mono text-gray-700" title={f}>
                      ✓ {f}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                  Quedan fuera ({confirmIngest.leftOut.length})
                </p>
                <ul className="mt-1 space-y-0.5 text-[12px]">
                  {confirmIngest.leftOut.map((f) => (
                    <li key={f} className="truncate font-mono text-gray-400" title={f}>
                      ✕ {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-gray-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setConfirmIngest(null)}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const ci = confirmIngest;
                  setConfirmIngest(null);
                  void runIngest(root.trim(), ci.chunkPlan);
                }}
                className="rounded-md bg-[#165170ff] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e6a8c]"
              >
                Actualizar solo estos {confirmIngest.ingested.length}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function Badge({ label, cls }: { label: string; cls: string }) {
  return <span className={`rounded-full px-2.5 py-1 font-semibold ${cls}`}>{label}</span>;
}

/** Fila de columna con conciliación inline (clase + usos + guardar). */
function ColumnRow({
  col,
  onSaved,
  toastErr,
}: {
  col: PlanColumn;
  onSaved: () => void;
  toastErr: (msg: string) => void;
}) {
  const [kind, setKind] = useState<string>(col.kind ?? "variable_informativa");
  const [usos, setUsos] = useState<string>(col.usos ?? "");
  const [targetRef, setTargetRef] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // `campo` (atributo de otra variable, ej. AMB_005_revisada) y `bandera` por
  // variable necesitan saber A QUÉ entidad se adjuntan.
  const needsTarget = kind === "campo" || kind === "bandera";

  // M-03: el botón solo hace algo si hay CAMBIOS (o si está pendiente de conciliar).
  // Así no "parece activo pero no hace nada" en filas ya conciliadas.
  const dirty =
    kind !== (col.kind ?? "variable_informativa") ||
    usos !== (col.usos ?? "") ||
    (needsTarget && targetRef.trim() !== "");
  const isPend = col.estado === "pendiente";
  const canSave = isPend || dirty;

  const save = async () => {
    setSaving(true);
    try {
      await reconcileColumn(col.name, {
        kind,
        usos,
        estado: "ok",
        ...(needsTarget ? { targetRef } : {}),
      });
      onSaved();
    } catch (e) {
      toastErr(e instanceof Error ? e.message : "No se pudo conciliar");
    } finally {
      setSaving(false);
    }
  };

  const em = ESTADO_META[col.estado];
  return (
    <tr className={`border-b border-gray-50 last:border-0 ${isPend ? "bg-red-50/40" : ""}`}>
      <td className="px-4 py-2 font-mono text-[12px] text-gray-800">{col.name}</td>
      <td className="px-4 py-2 text-[11px] uppercase text-gray-400">{col.tipo_dato}</td>
      <td className="px-4 py-2">
        {/* M-01: estilo de campo EDITABLE (no gris "deshabilitado") + Clase obligatoria. */}
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="Clase (obligatoria)"
          className={`rounded-md border bg-white px-2 py-1 text-xs text-gray-800 outline-none focus:border-[#165170ff] ${
            isPend ? "border-amber-400 ring-1 ring-amber-200" : "border-[#165170]/50"
          }`}
        >
          {COLUMN_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        {needsTarget && (
          <input
            type="text"
            value={targetRef}
            onChange={(e) => setTargetRef(e.target.value)}
            placeholder="adjuntar a… (ej. AMB_005)"
            className="mt-1 block w-40 rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-xs outline-none focus:border-[#165170ff]"
          />
        )}
      </td>
      <td className="px-4 py-2">
        <input
          type="text"
          value={usos}
          onChange={(e) => setUsos(e.target.value)}
          placeholder="mapa,informe…"
          className="w-32 rounded-md border border-[#165170]/40 bg-white px-2 py-1 text-xs text-gray-800 outline-none focus:border-[#165170ff]"
        />
      </td>
      <td className="px-4 py-2">
        {/* M-07: ícono + texto (no solo color). M-02: tooltip con qué hacer. */}
        <span
          title={em.hint}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${em.cls}`}
        >
          <span aria-hidden="true">{em.icon}</span>
          {em.label}
        </span>
      </td>
      <td className="px-4 py-2 text-right">
        {/* M-03: deshabilitado (visual) si no hay cambios y no está pendiente. */}
        <button
          type="button"
          onClick={save}
          disabled={saving || !canSave}
          title={!canSave ? "Sin cambios que guardar" : undefined}
          className="rounded-full border border-[#165170ff] px-3 py-1 text-xs font-semibold text-[#165170ff] hover:bg-[#cce1ee]/40 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? "…" : isPend ? "Conciliar" : "Guardar"}
        </button>
      </td>
    </tr>
  );
}
