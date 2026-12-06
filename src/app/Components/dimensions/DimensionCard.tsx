"use client";

import { useState } from "react";
import VariableSwitch from "./VariableSwitch";
import { useVariables } from "../../Utils/contexts/VariablesContext";
import { dimensionBaseColor } from "../../Utils/variables/dimensionColors";
import {
  CRITERIO_DESCRIPTIONS,
  SUBCRITERIO_DESCRIPTIONS,
  groupByCriterio,
  isScorableDimension,
  type Dimension,
  type Variable,
} from "../../Utils/variables/variablesCatalog";

interface DimensionCardProps {
  dimension: Dimension;
  variables: Variable[];
  defaultOpen?: boolean;
  /** Acción extra dentro de la card (bajo los switches): p.ej. el botón que abre
   *  el modal de económica/regulatoria. Va DENTRO de la card, no como fila aparte. */
  footer?: React.ReactNode;
  /** Abre el detalle de una variable (click sobre su nombre en la lista). */
  onOpenDetail?: (id: string) => void;
}

export default function DimensionCard({
  dimension,
  variables,
  defaultOpen = false,
  footer,
  onOpenDetail,
}: DimensionCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  // Sincroniza con `defaultOpen` SIN effect (patrón "ajustar estado en render"
  // de React): al escribir en el buscador (defaultOpen→true) la card se ABRE
  // para mostrar las variables que matchean; al limpiar, colapsa. Sin esto, la
  // card montada colapsada no se reabría al filtrar.
  const [prevDefaultOpen, setPrevDefaultOpen] = useState(defaultOpen);
  if (defaultOpen !== prevDefaultOpen) {
    setPrevDefaultOpen(defaultOpen);
    setOpen(defaultOpen);
  }
  // El contador se deriva de la lista DINÁMICA que realmente se renderiza
  // (prop `variables`, que viene de fetchMenuVariables), no del catálogo
  // estático — si no, el "activas/total" no coincide con lo mostrado.
  const { isActive } = useVariables();
  const total = variables.length;
  const active = variables.filter((v) => isActive(v.id)).length;
  // Regulatoria pasó a ser informativa (US-FB3-05 / feedback item 11): sus
  // variables se pueden seleccionar como contexto pero no puntúan en el score.
  const informative = !isScorableDimension(dimension.id);
  // US04-AC1/AC3: color de la dimensión (swatch + barra) y % de progreso.
  const dimColor = dimensionBaseColor(dimension.id);
  const pct = total > 0 ? (active / total) * 100 : 0;

  // Separa informativas (configurables) de las del MODELO (required → siempre
  // activas, no configurables). Opción B: informativas arriba, modelo plegado.
  const modelVars = variables.filter((v) => v.required);
  const infoVars = variables.filter((v) => !v.required);

  // Render de un grupo de variables agrupadas por criterio → subcriterio.
  const renderGroups = (vars: Variable[]) =>
    groupByCriterio(vars).map((g) => (
      <div key={g.criterio} className="mt-2">
        <h4
          className="text-[11px] font-bold uppercase tracking-wide text-gray-600"
          title={CRITERIO_DESCRIPTIONS[g.criterio]}
        >
          {g.criterio}
        </h4>
        {g.subgrupos.map((sg) => (
          <div key={sg.subcriterio ?? "_none"} className="mt-1">
            {sg.subcriterio && (
              <h5
                className="pl-2 text-[10px] font-semibold text-gray-500"
                title={SUBCRITERIO_DESCRIPTIONS[sg.subcriterio]}
              >
                {sg.subcriterio}
              </h5>
            )}
            <div className="divide-y divide-gray-100">
              {sg.variables.map((v) => (
                <VariableSwitch
                  key={v.id}
                  variable={v}
                  // Las 4 categorías de regulación no llevan ℹ️: sus normas se
                  // ven desplegadas debajo (footer) cada una con su propio ℹ️.
                  onOpenDetail={
                    v.id.startsWith("normacat:") ? undefined : onOpenDetail
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    ));

  if (variables.length === 0) return null;

  return (
    <div className="rounded-md bg-white shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`dim-${dimension.id}-body`}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-3"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-[#383838]">
          {/* Swatch de color de la dimensión (US04-AC1) */}
          <span
            aria-hidden="true"
            className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/5"
            style={{ backgroundColor: dimColor }}
          />
          <span>
            {dimension.label} -{" "}
            <span className="text-gray-500 font-normal">
              {active}/{total} activas
            </span>
          </span>
          {informative && (
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-gray-500">
              informativa · no puntúa
            </span>
          )}
        </span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 text-gray-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      {/* Barra de progreso por categoría (US04-AC3): variables activas/total. */}
      <div
        className="mx-3 mb-1 h-1 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={active}
        aria-label={`${active} de ${total} variables activas en ${dimension.label}`}
      >
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: dimColor }}
        />
      </div>
      {open && (
        <div id={`dim-${dimension.id}-body`} className="px-3 pb-2">
          {dimension.description && (
            <p className="pb-1 pt-1 text-[11px] leading-snug text-gray-500">
              {dimension.description}
            </p>
          )}
          {/* Informativas primero (lo que el usuario configura). La banda solo se
              muestra cuando la card es MIXTA (hay también variables del modelo). */}
          {infoVars.length > 0 && (
            <>
              {modelVars.length > 0 && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="rounded bg-[#cce1eeff] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#165170ff]">
                    Informativas
                  </span>
                  <span className="text-[10px] text-gray-500">
                    tú eliges cuáles analizar · no puntúan
                  </span>
                  <span className="h-px flex-1 bg-gray-100" />
                </div>
              )}
              {renderGroups(infoVars)}
            </>
          )}

          {/* Variables del MODELO: plegadas (siempre activas, no configurables) →
              menos scroll; se abren solo si el usuario quiere ver sus detalles. */}
          {modelVars.length > 0 && (
            <details className="group mt-3 border-t border-gray-100 pt-2">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold text-[#165170ff]">
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-3 w-3 transition-transform group-open:rotate-90"
                  aria-hidden="true"
                >
                  <path d="M7 5l6 5-6 5V5z" />
                </svg>
                Consideradas en el modelo ({modelVars.length} · siempre activas)
              </summary>
              <div className="mt-1">{renderGroups(modelVars)}</div>
            </details>
          )}

          {/* Acción del módulo (económica/regulatoria): DENTRO de la card, bajo
              los switches — el botón que abre su modal. */}
          {footer && <div className="mt-3">{footer}</div>}
        </div>
      )}
    </div>
  );
}