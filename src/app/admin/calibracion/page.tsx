"use client";

import { useCallback, useEffect, useState } from "react";
import SideBar from "../../Components/layout/SideBar";
import AdminNav from "../../Components/Admin/AdminNav";
import { useToast } from "../../Components/ui/Toast";
import { USE_BACKEND } from "../../Utils/projectData";
import { IDONEIDAD_CLASSES } from "../../Utils/report/idoneidadClass";
import {
  fetchIntervals,
  updateInterval,
  recomputeInterval,
  restoreIntervalAnchor,
  fetchCalibration,
  updateCalibration,
  CALIBRATION_DEFAULTS,
  type VarInterval,
  type CalibrationParams,
} from "../../Utils/admin/catalogApi";

// Etiqueta legible de cada "uso" (parquet_column.usos) → chips en cada fila.
const USO_LABELS: Record<string, string> = {
  mapa: "Mapa",
  heatmap: "Calor",
  score: "Modelo",
  informe: "Informe",
  detalle: "Detalle",
};

// Grupo "por dónde/cómo se usa": prioriza cómo se DIBUJA (mapKind) y, si no, el
// uso declarado. Así los intervalos se editan junto a los que se comportan igual.
function groupOf(iv: VarInterval): { key: string; label: string; order: number } {
  const usos = iv.usos.split(",").map((s) => s.trim()).filter(Boolean);
  if (iv.mapKind === "calor" || usos.includes("heatmap"))
    return { key: "calor", label: "Mapa · Calor (heatmap)", order: 1 };
  if (iv.mapKind === "escala")
    return { key: "escala", label: "Mapa · Escala de color (choropleth)", order: 2 };
  if (iv.mapKind === "area")
    return { key: "area", label: "Mapa · Área (presencia)", order: 3 };
  if (iv.mapKind === "interconectado")
    return { key: "interc", label: "Mapa · Interconectado", order: 4 };
  if (iv.enMapa || usos.includes("mapa"))
    return { key: "mapa", label: "Mapa (otras capas)", order: 5 };
  if (usos.includes("score"))
    return { key: "score", label: "Modelo (score precomputado)", order: 6 };
  if (usos.includes("informe") || usos.includes("detalle"))
    return { key: "informe", label: "Informe / detalle", order: 7 };
  return { key: "otros", label: "Sin uso declarado", order: 8 };
}

export default function AdminCalibracionPage() {
  const toast = useToast();
  const [rows, setRows] = useState<VarInterval[]>([]);
  const [calib, setCalib] = useState<CalibrationParams>({ ...CALIBRATION_DEFAULTS });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [iv, cb] = await Promise.all([fetchIntervals(), fetchCalibration()]);
      setRows(iv);
      setCalib(cb);
    } catch {
      toast.error("No se pudieron cargar los datos de calibración");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Refleja en memoria el intervalo actualizado de una fila (sin recargar todo).
  const applyRow = (variable: string, vmin: number, vmax: number) =>
    setRows((rs) => rs.map((r) => (r.variable === variable ? { ...r, vmin, vmax } : r)));

  // Agrupa por uso y conserva el orden de grupos.
  const groups = (() => {
    const m = new Map<string, { label: string; order: number; items: VarInterval[] }>();
    for (const iv of rows) {
      const g = groupOf(iv);
      const bucket = m.get(g.key) ?? { label: g.label, order: g.order, items: [] };
      bucket.items.push(iv);
      m.set(g.key, bucket);
    }
    return [...m.values()].sort((a, b) => a.order - b.order);
  })();

  return (
    <main className="flex h-screen w-full">
      <SideBar>
        <div className="flex h-full w-full flex-col" />
      </SideBar>
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-6xl px-8 py-10">
          <h1 className="text-2xl font-semibold text-gray-800">Administración</h1>
          <AdminNav />

          <div className="mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Calibración de la herramienta</h2>
            <p className="text-sm text-gray-500">
              Ajusta cómo se <b>normaliza</b> y se <b>presenta</b> cada variable. Están
              agrupados por <b>cómo se usan</b> para evitar imprecisiones.
            </p>
          </div>

          {/* Aviso: esto NO recalcula el índice del modelo. */}
          <div className="mb-5 flex items-start gap-2 rounded-lg border-l-4 border-[#165170] bg-[#cce1ee]/40 px-3 py-2 text-[12px] leading-snug text-[#165170]">
            <span aria-hidden="true">ℹ️</span>
            <span>
              Los <b>intervalos</b> normalizan el valor crudo a 0–1 para el <b>color/escala</b>{" "}
              de cada capa; las <b>bandas</b> y el <b>umbral</b> afectan la presentación. <b>No</b>{" "}
              recalculan el índice de idoneidad (ese se calibra con <b>pesos y polaridad</b> en{" "}
              <i>Variables y datasets</i>, y viene precomputado de la máster).
            </span>
          </div>

          {!USE_BACKEND && (
            <div className="mb-5 rounded-lg border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-[12px] text-amber-700">
              ⚠️ Modo template (sin backend): los intervalos viven en la BD. Conecta el backend
              (<code>NEXT_PUBLIC_USE_BACKEND=true</code>) para ver y editar la calibración real.
            </div>
          )}

          {/* ── Parámetros globales ──────────────────────────────────────── */}
          <GlobalParams
            calib={calib}
            onSaved={(c) => {
              setCalib(c);
              toast.success("Parámetros de calibración guardados");
            }}
          />

          {/* ── Intervalos por variable, agrupados por uso ───────────────── */}
          {loading ? (
            <p className="mt-6 text-sm text-gray-500">Cargando intervalos…</p>
          ) : rows.length === 0 ? (
            <p className="mt-6 text-sm text-gray-500">
              No hay intervalos cargados. Se generan al <b>ingerir la máster</b>.
            </p>
          ) : (
            groups.map((g) => (
              <section key={g.label} className="mt-6">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#165170]">
                  {g.label}
                  <span className="rounded-full bg-[#cce1ee]/60 px-2 py-0.5 text-[11px] font-semibold text-[#165170]">
                    {g.items.length}
                  </span>
                </h3>
                <div className="overflow-hidden rounded-lg border border-gray-200">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-3 py-2">Variable</th>
                        <th className="px-3 py-2 w-28">vmin</th>
                        <th className="px-3 py-2 w-28">vmax</th>
                        <th className="px-3 py-2">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.items.map((iv) => (
                        <IntervalRow key={iv.variable} iv={iv} onApply={applyRow} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </main>
  );
}

// ── Panel de parámetros globales (bandas + umbral) ────────────────────────────
function GlobalParams({
  calib,
  onSaved,
}: {
  calib: CalibrationParams;
  onSaved: (c: CalibrationParams) => void;
}) {
  const toast = useToast();
  // 4 cortes ascendentes (0–100 %) que separan las 5 clases de idoneidad.
  const [cuts, setCuts] = useState<string[]>(calib.class_cuts.map(String));
  const [thr, setThr] = useState(String(calib.heatmap_threshold));
  const [saving, setSaving] = useState(false);

  // Re-sincroniza cuando cambia el prop `calib` (tras cargar/guardar). Patrón
  // "ajustar estado en render" (sin effect) → no dispara set-state-in-effect.
  const [prevCalib, setPrevCalib] = useState(calib);
  if (prevCalib !== calib) {
    setPrevCalib(calib);
    setCuts(calib.class_cuts.map(String));
    setThr(String(calib.heatmap_threshold));
  }

  const setCut = (i: number, v: string) =>
    setCuts((cs) => cs.map((c, j) => (j === i ? v : c)));

  const save = async () => {
    const nums = cuts.map((c) => parseFloat(c));
    const t = parseFloat(thr);
    const ok =
      nums.length === 4 &&
      !nums.some((n) => Number.isNaN(n)) &&
      0 < nums[0] && nums[0] < nums[1] && nums[1] < nums[2] && nums[2] < nums[3] && nums[3] < 100;
    if (!ok) {
      toast.error("Los 4 cortes deben ser ascendentes y estar entre 0 y 100");
      return;
    }
    if (!(t >= 0)) {
      toast.error("El umbral del heatmap no puede ser negativo");
      return;
    }
    setSaving(true);
    try {
      const out = await updateCalibration({ class_cuts: nums, heatmap_threshold: t });
      onSaved(out);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#165170]";

  // Etiqueta del corte i: límite entre las dos clases adyacentes.
  // IDONEIDAD_CLASSES está en orden favorable→poco favorable; los límites suben
  // de izquierda a derecha, así que las clases a cada lado son [4-i] y [3-i].
  const cutLabel = (i: number) =>
    `${IDONEIDAD_CLASSES[4 - i].label} → ${IDONEIDAD_CLASSES[3 - i].label}`;

  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <h3 className="text-sm font-bold uppercase tracking-wide text-[#165170]">
        Clases de idoneidad y umbral
      </h3>
      <p className="mt-0.5 text-[12px] text-gray-500">
        Los <b>4 cortes</b> (0–100 %) definen las <b>5 clases</b> del índice de idoneidad (se
        muestra en %, pero cada clase corresponde a un nivel del modelo 1–5). Más el umbral por
        defecto del heatmap.
      </p>
      {/* Vista previa de las 5 clases con su color. */}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {IDONEIDAD_CLASSES.map((c) => (
          <span
            key={c.key}
            className="flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-600"
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
            {c.label}
          </span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cuts.map((val, i) => (
          <label key={i} className="block">
            <span className="mb-1 block text-xs font-medium text-gray-600">
              Corte {i + 1}: {cutLabel(i)} (≥ %)
            </span>
            <input
              type="number"
              step="any"
              min={0}
              max={100}
              value={val}
              onChange={(e) => setCut(i, e.target.value)}
              className={inputCls}
            />
          </label>
        ))}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">
            Umbral heatmap (por defecto)
          </span>
          <input type="number" step="any" min={0} value={thr} onChange={(e) => setThr(e.target.value)} className={inputCls} />
        </label>
      </div>
      <div className="mt-3 flex justify-end">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-md px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
          style={{ backgroundColor: "#165170" }}
        >
          {saving ? "Guardando…" : "Guardar parámetros"}
        </button>
      </div>
    </div>
  );
}

// ── Fila de intervalo editable ────────────────────────────────────────────────
function IntervalRow({
  iv,
  onApply,
}: {
  iv: VarInterval;
  onApply: (variable: string, vmin: number, vmax: number) => void;
}) {
  const toast = useToast();
  const [vmin, setVmin] = useState(String(iv.vmin));
  const [vmax, setVmax] = useState(String(iv.vmax));
  const [busy, setBusy] = useState(false);

  const dirty = vmin !== String(iv.vmin) || vmax !== String(iv.vmax);
  const usos = iv.usos.split(",").map((s) => s.trim()).filter(Boolean);

  const save = async () => {
    const lo = parseFloat(vmin);
    const hi = parseFloat(vmax);
    if (!(lo < hi)) {
      toast.error("vmin debe ser menor que vmax");
      return;
    }
    setBusy(true);
    try {
      const out = await updateInterval(iv.variable, lo, hi);
      onApply(iv.variable, out.vmin, out.vmax);
      setVmin(String(out.vmin));
      setVmax(String(out.vmax));
      toast.success("Intervalo actualizado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  const recompute = async () => {
    setBusy(true);
    try {
      const out = await recomputeInterval(iv.variable);
      onApply(iv.variable, out.vmin, out.vmax);
      setVmin(String(out.vmin));
      setVmax(String(out.vmax));
      toast.success(`Ajustado al rango real: ${out.vmin} – ${out.vmax}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo recalcular");
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      const out = await restoreIntervalAnchor(iv.variable);
      onApply(iv.variable, out.vmin, out.vmax);
      setVmin(String(out.vmin));
      setVmax(String(out.vmax));
      toast.success("Ancla oficial restaurada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restaurar");
    } finally {
      setBusy(false);
    }
  };

  const numCls =
    "w-24 rounded border border-gray-200 bg-white px-2 py-1 text-sm tabular-nums outline-none focus:border-[#165170]";

  return (
    <tr className="border-t border-gray-100">
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-gray-800">{iv.label}</span>
          {iv.dimensionLabel && (
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">
              {iv.dimensionLabel}
            </span>
          )}
          {usos.map((u) => (
            <span key={u} className="rounded bg-[#cce1ee]/50 px-1.5 py-0.5 text-[10px] font-semibold text-[#165170]">
              {USO_LABELS[u] ?? u}
            </span>
          ))}
        </div>
        <code className="text-[11px] text-gray-400">{iv.variable}</code>
      </td>
      <td className="px-3 py-2.5">
        <input type="number" step="any" value={vmin} onChange={(e) => setVmin(e.target.value)} className={numCls} />
      </td>
      <td className="px-3 py-2.5">
        <input type="number" step="any" value={vmax} onChange={(e) => setVmax(e.target.value)} className={numCls} />
      </td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={save}
            disabled={busy || !dirty}
            className="rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            style={{ backgroundColor: "#165170" }}
          >
            Guardar
          </button>
          <button
            onClick={recompute}
            disabled={busy}
            title="Fija el intervalo al rango real de los datos"
            className="rounded-md border border-[#165170] px-3 py-1.5 text-xs font-semibold text-[#165170] hover:bg-[#cce1ee]/40 disabled:opacity-40"
          >
            Usar datos
          </button>
          <button
            onClick={restore}
            disabled={busy || !iv.hasAnchor}
            title={iv.hasAnchor ? "Restaura el ancla oficial (minmax_anchors)" : "Sin ancla oficial para esta variable"}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
          >
            Restaurar ancla
          </button>
        </div>
      </td>
    </tr>
  );
}
