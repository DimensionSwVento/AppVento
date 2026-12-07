"use client";

import { createPortal } from "react-dom";
import { useState } from "react";
import type { ReactNode, RefObject } from "react";
import ReportConfigPanel from "./ReportConfigPanel";
import type { ReportConfig } from "../../Utils/report/reportConfig";

// Tamaño de hoja A4 @96dpi (coincide con ReportSheet).
const SHEET_W = 794;
const SHEET_H = 1123;

/**
 * Ventana de pantalla completa para configurar y previsualizar el informe
 * (US06-03/04). Grid de 2 columnas: 65% con el título + la vista en MALLA de las
 * hojas, 35% con las opciones cliqueables + Cancelar / Descargar. Se abre tanto
 * al "Previsualizar" como al "Descargar" desde la fase informe.
 */
export default function ReportBuilder({
  region,
  totalSheets,
  sheets,
  scale,
  mallaRef,
  config,
  scorableDims,
  onPatch,
  onToggleDim,
  onCancel,
  onDownload,
  isExporting,
}: {
  region?: string | null;
  totalSheets: number;
  sheets: ReactNode[];
  scale: number;
  mallaRef: RefObject<HTMLDivElement | null>;
  config: ReportConfig;
  scorableDims: { id: string; label: string }[];
  onPatch: (patch: Partial<ReportConfig>) => void;
  onToggleDim: (id: string) => void;
  onCancel: () => void;
  onDownload: () => void;
  isExporting: boolean;
}) {
  if (typeof document === "undefined") return null;

  return <ReportBuilderInner
    region={region} totalSheets={totalSheets} sheets={sheets} scale={scale}
    mallaRef={mallaRef} config={config} scorableDims={scorableDims}
    onPatch={onPatch} onToggleDim={onToggleDim} onCancel={onCancel}
    onDownload={onDownload} isExporting={isExporting}
  />;
}

// Zoom del preview: `scale` es el auto-fit; `zoom` lo multiplica. Al acercar, el
// contenedor con overflow-auto permite DESPLAZAR (pan) — ya no es estático.
const ZMIN = 0.5;
const ZMAX = 3;
const ZSTEP = 0.25;

function ReportBuilderInner({
  region,
  totalSheets,
  sheets,
  scale,
  mallaRef,
  config,
  scorableDims,
  onPatch,
  onToggleDim,
  onCancel,
  onDownload,
  isExporting,
}: {
  region?: string | null;
  totalSheets: number;
  sheets: ReactNode[];
  scale: number;
  mallaRef: RefObject<HTMLDivElement | null>;
  config: ReportConfig;
  scorableDims: { id: string; label: string }[];
  onPatch: (patch: Partial<ReportConfig>) => void;
  onToggleDim: (id: string) => void;
  onCancel: () => void;
  onDownload: () => void;
  isExporting: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const eff = scale * zoom;
  const btn =
    "flex h-6 w-6 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 disabled:opacity-40";

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-gray-100">
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[65%_35%]">
        {/* ── Izquierda (65%): título + malla de hojas ── */}
        <div className="flex min-h-0 flex-col">
          <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-gray-400">
                Informe de idoneidad
              </p>
              <h2 className="text-base font-bold text-[#165170ff]">
                Idoneidad eólica{region ? ` — ${region}` : ""}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-500">
                {totalSheets} {totalSheets === 1 ? "hoja" : "hojas"}
              </span>
              {/* Zoom del preview (acercar/alejar; pan con el scroll). */}
              <div className="flex items-center gap-0.5 rounded-full border border-gray-200 px-1 py-0.5">
                <button
                  type="button"
                  aria-label="Alejar"
                  className={btn}
                  disabled={zoom <= ZMIN}
                  onClick={() => setZoom((z) => Math.max(ZMIN, +(z - ZSTEP).toFixed(2)))}
                >
                  −
                </button>
                <button
                  type="button"
                  title="Ajustar a la ventana"
                  className="min-w-[44px] rounded-full px-1 text-center text-xs font-semibold text-gray-600 hover:bg-gray-100"
                  onClick={() => setZoom(1)}
                >
                  {Math.round(eff * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Acercar"
                  className={btn}
                  disabled={zoom >= ZMAX}
                  onClick={() => setZoom((z) => Math.min(ZMAX, +(z + ZSTEP).toFixed(2)))}
                >
                  +
                </button>
              </div>
              {/* B7: cierre VISIBLE de la previsualización, arriba a la derecha. */}
              <button
                type="button"
                onClick={onCancel}
                aria-label="Cerrar previsualización"
                title="Cerrar previsualización"
                className="flex items-center gap-1 rounded-full border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
                Cerrar
              </button>
            </div>
          </header>
          <div className="flex-1 overflow-auto p-6">
            <div
              ref={mallaRef}
              className="flex flex-wrap content-start justify-center gap-5"
            >
              {sheets.map((sheet, i) => (
                <div
                  key={i}
                  className="shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10"
                  style={{ width: SHEET_W * eff, height: SHEET_H * eff }}
                >
                  <div
                    style={{
                      width: SHEET_W,
                      height: SHEET_H,
                      transform: `scale(${eff})`,
                      transformOrigin: "top left",
                    }}
                  >
                    {sheet}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Derecha (35%): opciones + acciones ── */}
        <aside className="flex min-h-0 flex-col border-l border-gray-200 bg-white">
          <div className="border-b border-gray-200 px-5 py-3">
            <h3 className="text-sm font-bold text-[#165170ff]">
              Configuración del informe
            </h3>
            <p className="text-[11px] text-gray-500">
              Marca qué incluir; la vista se actualiza al instante.
            </p>
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            <ReportConfigPanel
              vertical
              config={config}
              scorableDims={scorableDims}
              onPatch={onPatch}
              onToggleDim={onToggleDim}
            />
          </div>
          <div className="flex items-center gap-3 border-t border-gray-200 p-4">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={onDownload}
              disabled={isExporting}
              className="flex-1 rounded-full bg-[#165170ff] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e6a8c] disabled:opacity-50"
            >
              {isExporting ? "Generando…" : "Descargar PDF"}
            </button>
          </div>
        </aside>
      </div>
    </div>,
    document.body,
  );
}
