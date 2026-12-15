"use client";

import { useEffect, useState } from "react";
import { fetchIngestJob, cancelIngest, type IngestJob } from "../../Utils/admin/bundleApi";
import { USE_BACKEND } from "../../Utils/projectData";
import { useIsAdmin } from "../../Utils/useIsAdmin";
import ConfirmDialog from "../ui/ConfirmDialog";

// En template (demo) se sondea más seguido para ver la animación del job simulado.
const POLL_MS = USE_BACKEND ? 3000 : 800;

/**
 * Barra GLOBAL de "actualización de datos en curso" para TODOS los admins. Sondea
 * el estado de la ingesta de máster en 2º plano (`/admin/bundle/job`): mientras
 * corre muestra una barra de progreso; al terminar, un aviso (verde/rojo) cerrable.
 * Como el estado vive en BD, la barra aparece aunque el admin NO sea quien lanzó la
 * subida (y sobrevive a recargar/navegar).
 */
export default function IngestJobBar() {
  const isAdmin = useIsAdmin();
  const [job, setJob] = useState<IngestJob | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const confirmCancel = async () => {
    setCanceling(true);
    try {
      await cancelIngest();
    } catch {
      /* el poll reflejará el estado real */
    } finally {
      setCanceling(false);
      setConfirmOpen(false);
    }
  };

  useEffect(() => {
    // Solo los ADMINS sondean/ven la barra (gate de rol; el backend además exige
    // admin en /job y /cancel). En template `fetchIngestJob` devuelve el job demo.
    if (!isAdmin) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetchIngestJob();
        if (alive) setJob(res.job);
      } catch {
        /* silencioso: el poll no debe romper la app */
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [isAdmin]);

  // Solo admins ven la barra (defensa extra aunque se monte en el layout raíz).
  if (!isAdmin || !job) return null;
  const running = job.status === "running";
  // El resultado FINAL (done/error) se muestra hasta que el admin lo cierra.
  const finalKey = `${job.id}:${job.status}`;
  if (!running && dismissed === finalKey) return null;

  const pct =
    job.total_rows > 0
      ? Math.min(100, Math.round((job.done_rows / job.total_rows) * 100))
      : 0;
  const nf = new Intl.NumberFormat("es-CO");

  if (running) {
    return (
      <>
        <div className="fixed inset-x-0 top-0 z-[200] border-b border-[#165170]/30 bg-[#cce1ee]/95 px-4 py-2 shadow-sm backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 text-[12px] text-[#123f57]">
            <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[#165170]/40 border-t-[#165170]" />
            <span className="font-semibold">Actualización de datos en curso…</span>
            <span className="shrink-0">
              {pct}% · {nf.format(job.done_rows)}/{nf.format(job.total_rows)} filas
              {job.total_chunks ? ` · lote ${job.done_chunks}/${job.total_chunks}` : ""}
            </span>
            {job.started_by && (
              <span className="truncate text-[#165170]/70">por {job.started_by}</span>
            )}
            <div className="h-1.5 w-40 shrink-0 overflow-hidden rounded-full bg-white/60">
              <div
                className="h-full rounded-full bg-[#165170] transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={canceling}
              className="shrink-0 rounded-full border border-[#165170]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#165170] hover:bg-white/60 disabled:opacity-50"
            >
              {canceling ? "Cancelando…" : "Cancelar"}
            </button>
          </div>
        </div>
        {confirmOpen && (
          <ConfirmDialog
            title="Cancelar actualización de datos"
            message="¿Seguro que quieres cancelar la actualización en curso? Los lotes ya aplicados quedan guardados, pero no se registra la nueva versión de la máster (ni se refrescan las vistas)."
            confirmLabel="Sí, cancelar"
            cancelLabel="Seguir actualizando"
            variant="danger"
            loading={canceling}
            onConfirm={confirmCancel}
            onCancel={() => setConfirmOpen(false)}
          />
        )}
      </>
    );
  }

  // Terminal: done (verde) · canceled (ámbar) · error (rojo).
  const ok = job.status === "done";
  const canceled = job.status === "canceled";
  const tone = ok
    ? "border-emerald-300 bg-emerald-50"
    : canceled
      ? "border-amber-300 bg-amber-50"
      : "border-red-300 bg-red-50";
  const textTone = ok ? "text-emerald-800" : canceled ? "text-amber-800" : "text-red-800";
  return (
    <div className={`fixed inset-x-0 top-0 z-[200] border-b px-4 py-2 shadow-sm ${tone}`}>
      <div className="mx-auto flex max-w-5xl items-center gap-2 text-[12px]">
        <span className={textTone}>
          {ok ? (
            <>
              <strong>✓ Actualización de datos completada.</strong>{" "}
              {nf.format(job.done_rows)} filas.
            </>
          ) : canceled ? (
            <>
              <strong>⊘ Actualización cancelada.</strong> Los lotes ya aplicados quedaron; no
              se registró la nueva versión.
            </>
          ) : (
            <>
              <strong>⚠️ La actualización de datos falló.</strong>{" "}
              {job.error || "revisa el log del servidor."}
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => setDismissed(finalKey)}
          className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            ok
              ? "text-emerald-700 hover:bg-emerald-100"
              : canceled
                ? "text-amber-700 hover:bg-amber-100"
                : "text-red-700 hover:bg-red-100"
          }`}
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}
