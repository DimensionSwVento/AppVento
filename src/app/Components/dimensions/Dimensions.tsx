"use client";

import { useEffect, useMemo, useState } from "react";
import DimensionCard from "./DimensionCard";
import { InfoPopover } from "./SelectedVariablesChips";
import EconomicModal from "./EconomicModal";
import {
  NORMA_CATEGORIAS,
  categoriaDeNorma,
  normaCategoriaVarId,
} from "../../Utils/variables/normasCategorias";
import type { NormaCategoriaId } from "../../Utils/variables/normasCategorias";
import RegulatoryModal from "./RegulatoryModal";
import { fetchMenuVariables, fetchNormas } from "../../Utils/admin/catalogApi";
import NextStepButton from "../ui/NextStepButton";
import {
  DIMENSIONS,
  OPTIONAL_VARIABLES,
  VARIABLES,
  isScorableDimension,
  variableAppliesToNature,
} from "../../Utils/variables/variablesCatalog";
import type { Dimension, Variable } from "../../Utils/variables/variablesCatalog";
import { useVariables } from "../../Utils/contexts/VariablesContext";
import { useActiveEconomicVariables } from "../../Utils/contexts/EconomicContext";
import { useAprincipal } from "../../Utils/contexts/AccionPrincipalContext";
import { selectionNature } from "../../Utils/h3/hexClassification";
import { USE_API_EMPLAZAMIENTO } from "../../Utils/projectData";

function matches(query: string, v: Variable): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    v.label.toLowerCase().includes(q) ||
    v.description.toLowerCase().includes(q)
  );
}

export default function Dimensions() {
  const [query, setQuery] = useState("");
  // Detalle de variable (lo que abría la modal "Variables seleccionadas"): se abre
  // al hacer click sobre una variable en la lista de su dimensión.
  const [infoVarId, setInfoVarId] = useState<string | null>(null);
  const [econOpen, setEconOpen] = useState(false);
  const [regOpen, setRegOpen] = useState(false);
  // 10.3: "Conoce más sobre las variables" despliega el detalle de tipos.
  const [showVarHelp, setShowVarHelp] = useState(false);
  const { selectedHexes } = useAprincipal();

  // Naturaleza mar/tierra de la selección (modo API emplazamiento): oculta las
  // variables que no aplican al emplazamiento (p.ej. batimetría en tierra).
  const nature = useMemo(
    () => (USE_API_EMPLAZAMIENTO ? selectionNature(selectedHexes) : "mixta"),
    [selectedHexes],
  );

  // Variables informativas del menú desde el catálogo de admin (catalogApi):
  // así lo que se crea/edita en /admin/variables (habilitar, ver en menú) se
  // refleja aquí. Semilla = las de hoy (OPTIONAL_VARIABLES) → sin parpadeo.
  const [menuVars, setMenuVars] = useState<Variable[]>(OPTIONAL_VARIABLES);
  useEffect(() => {
    let alive = true;
    fetchMenuVariables()
      .then((v) => alive && setMenuVars(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Normas crudas del backend. Se agrupan en 4 switches (uno por categoría).
  const [normas, setNormas] = useState<Awaited<ReturnType<typeof fetchNormas>>>([]);
  useEffect(() => {
    let alive = true;
    fetchNormas()
      .then((ns) => {
        if (!alive) return;
        setNormas(ns);
        ns.forEach((n) => {
          if (!categoriaDeNorma(String(n.id))) console.warn("Norma sin categoría:", n.id);
        });
      })
      .catch((e) => console.error("fetchNormas", e));
    return () => {
      alive = false;
    };
  }, []);

  // 4 variables informativas, una por categoría con al menos una norma.
  // Sin botón ℹ️ (lo quita DimensionCard para ids "normacat:*").
  const normaVars: Variable[] = useMemo(
    () =>
      NORMA_CATEGORIAS.flatMap((cat) => {
        const incluidas = normas.filter(
          (n) => categoriaDeNorma(String(n.id)) === cat.id,
        );
        if (incluidas.length === 0) return [];
        return [
          {
            id: normaCategoriaVarId(cat.id),
            masterId: normaCategoriaVarId(cat.id),
            dimension: "regulatoria" as const,
            criterio: "Marco normativo nacional",
            label: cat.label,
            description: cat.description,
            noCalculo: true,
            iconKey: "lucide:Scale",
          },
        ];
      }),
    [normas],
  );

  // Normas individuales por categoría: solo se MUESTRAN (no switchables) bajo
  // la categoría activa, cada una con su ℹ️.
  const normaItemsByCat = useMemo(() => {
    const map = new Map<NormaCategoriaId, Variable[]>();
    for (const n of normas) {
      const cat = categoriaDeNorma(String(n.id));
      if (!cat) continue;
      // Campos extra que pinta el detalle (pestaña "Fuente de datos"), si la
      // norma los trae desde la BD.
      const raw = n as unknown as Record<string, unknown>;
      const extra: Record<string, unknown> = {};
      for (const k of ["fuente", "licencia", "url", "periodo", "cobertura"]) {
        if (typeof raw[k] === "string" && raw[k]) extra[k] = raw[k];
      }
      const item: Variable = {
        id: `norma:${n.id}`,
        masterId: n.id,
        dimension: "regulatoria" as const,
        criterio: "Marco normativo nacional",
        label: n.nombre,
        description: n.descripcion,
        noCalculo: true,
        iconKey: "lucide:Scale",
        ...extra,
      };
      map.set(cat, [...(map.get(cat) ?? []), item]);
    }
    return map;
  }, [normas]);

  // Categorías plegadas (por defecto desplegadas al activarse).
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const toggleCat = (id: string) =>
    setCollapsedCats((s) => ({ ...s, [id]: !s[id] }));

  // catalogReady: en modo backend, `VARIABLES` se hidrata desde BD; al cambiar,
  // recomputamos el menú para reflejar el catálogo vivo.
  const { catalogReady, isActive } = useVariables();
  const econActive = useActiveEconomicVariables();

  // Menú completo = variables de MODELO (switch BLOQUEADO, siempre activas) +
  // informativas (toggleables) + normas (regulatoria). Cada variable tiene su
  // switch; las del modelo salen como obligatorias (no se pueden desactivar),
  // petición cliente. Dedup: si una informativa duplica el masterId de una del
  // modelo, se omite (gana la del modelo, que es la que puntúa).
  const allVars = useMemo(() => {
    const modelReq: Variable[] = VARIABLES.map((v) =>
      v.required ? v : { ...v, required: true },
    );
    const modelMasters = new Set(
      VARIABLES.map((v) => v.masterId).filter((m) => m && m !== "NA"),
    );
    const infoUnique = menuVars.filter(
      (v) => v.masterId === "NA" || !modelMasters.has(v.masterId),
    );
    return [...modelReq, ...infoUnique, ...normaVars];
    // `catalogReady` fuerza recomputo tras hidratar `VARIABLES` desde BD.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuVars, normaVars, catalogReady]);

  const filteredByDimension = useMemo(() => {
    const map = new Map<string, Variable[]>();
    for (const d of DIMENSIONS) {
      map.set(
        d.id,
        allVars.filter(
          (v) =>
            v.dimension === d.id &&
            matches(query, v) &&
            variableAppliesToNature(v, nature),
        ),
      );
    }
    return map;
  }, [allVars, query, nature]);

  return (
    <div className="flex flex-col h-full">
      {/* Contenedor scrollable con scrollbar siempre visible */}
      <div
        className="flex-1 flex flex-col gap-3 px-4 pb-4 overflow-y-scroll"
        style={{ scrollbarGutter: "stable" }}
      >
        <h2 className="text-lg font-bold text-[#393939ff] mt-[60px]">
          Configura las variables de interés por cada dimensión
        </h2>

        {/* Aviso PERSISTENTE (10.3 / US-FB4): caja azul clara + BOMBILLA, mensaje
            corto de la referencia y enlace "Conoce más" que DESPLIEGA el detalle de
            los tipos de variable (aclara que las informativas no modifican el índice). */}
        <div className="rounded-lg border border-[#bcdcee] bg-[#e8f2fb] px-3 py-2.5 text-[12px] leading-snug text-gray-700">
          <div className="flex items-start gap-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth={1.8} aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
            </svg>
            <div>
              <span>
                Las variables puntuables de las dimensiones{" "}
                <strong>ambiental, técnica y social</strong> se activan por defecto,
                según la categoría de tu proyecto (tierra o mar).
              </span>{" "}
              <button
                type="button"
                onClick={() => setShowVarHelp((v) => !v)}
                aria-expanded={showVarHelp}
                className="font-semibold text-[#165170ff] underline underline-offset-2 hover:text-[#1e6a8c]"
              >
                Conoce más sobre las variables {showVarHelp ? "↑" : "→"}
              </button>
            </div>
          </div>

          {showVarHelp && (
            <div className="mt-2.5 border-t border-[#bcdcee] pt-2.5">
              <p className="mb-2 font-semibold text-[#165170ff]">
                ¿Qué tipo de variables puedes activar?
              </p>
              <ul className="flex flex-col gap-2">
                <li>
                  <span className="font-semibold text-emerald-700">● Puntuables:</span>{" "}
                  participan en el cálculo del índice de idoneidad. Están activas por
                  defecto según la categoría de tu proyecto (tierra o mar).
                </li>
                <li>
                  <span className="font-semibold text-violet-700">● Informativas:</span>{" "}
                  tú eliges cuáles analizar. No <strong>puntúan</strong>: aportan contexto
                  y <strong>no modifican el índice de idoneidad</strong>. Puedes incluirlas
                  en el informe y visualizar algunas en el mapa; también activar las
                  proyecciones económicas y el marco normativo.
                </li>
                <li>
                  <span className="font-semibold text-red-700">● Excluyentes:</span>{" "}
                  no se pueden seleccionar para el análisis, porque aplican restricciones
                  al área.
                </li>
                <li>
                  <span className="font-semibold text-gray-700">
                    Ver detalle de una variable:
                  </span>{" "}
                  haz clic en el ícono de información para ver la definición, fuente,
                  unidad y otros detalles.
                </li>
                <li className="rounded-md bg-emerald-50 px-2 py-1.5 text-emerald-800">
                  <strong>Recuerda:</strong> las variables informativas{" "}
                  <strong>no modifican el índice de idoneidad</strong>, pero te ayudan a
                  tener un análisis más completo del territorio.
                </li>
              </ul>
            </div>
          )}
        </div>

        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar variables"
            aria-label="Buscar variables"
            className="w-full rounded-md bg-white px-3 py-2 pr-9 text-sm text-[#393939ff] placeholder:text-gray-400 shadow-sm outline-none"
          />
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          >
            <path
              fillRule="evenodd"
              d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.32 4.16l3.26 3.26a1 1 0 01-1.42 1.42l-3.26-3.26A6 6 0 012 8z"
              clipRule="evenodd"
            />
          </svg>
        </div>

        {USE_API_EMPLAZAMIENTO && (nature === "mar" || nature === "tierra") && (
          <p className="rounded-md bg-white/70 px-3 py-1.5 text-[11px] leading-snug text-gray-600">
            Emplazamiento{" "}
            <strong className="text-[#165170ff]">
              {nature === "mar" ? "en el mar (offshore)" : "en tierra (onshore)"}
            </strong>
            : se ocultan las variables que no aplican a este emplazamiento.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {DIMENSIONS.map((d) => {
            const vars = filteredByDimension.get(d.id) ?? [];
            // Con búsqueda: una dimensión sin coincidencias desaparece.
            if (query.trim() && vars.length === 0) return null;
            // Sin búsqueda pero sin variables (regulatoria pendiente, o dimensión
            // vaciada por el filtro mar/tierra): se muestra igual para que las 5
            // dimensiones estén siempre presentes en el menú (requisito de UX).
            if (vars.length === 0) {
              return <EmptyDimensionCard key={d.id} dimension={d} nature={nature} />;
            }
            // Botón del módulo DENTRO de la card (petición cliente): económica y
            // regulatoria llevan el disparador de su modal bajo sus switches.
            const footer =
              // Económica (H14/H15): el disparador SIEMPRE se muestra; queda INACTIVO
              // si no hay ≥1 variable económica activa, con label + ℹ️ que explica qué
              // hacer (antes se ocultaba y el usuario no sabía cómo habilitarlo).
              d.id === "macroeconomica" ? (
                <div className="flex flex-col gap-1.5">
                  <ModuleButton
                    onClick={() => setEconOpen(true)}
                    label="Ver análisis prospectivo"
                    icon="M4 19V5m0 14h16M8 15l3-3 2 2 4-5"
                    disabled={econActive.length === 0}
                    title={
                      econActive.length === 0
                        ? "Activa al menos una variable económica para generar las proyecciones"
                        : undefined
                    }
                  />
                  {econActive.length === 0 && (
                    <p className="flex items-start gap-1 text-[10px] leading-snug text-gray-500">
                      <span aria-hidden="true">ℹ️</span>
                      Activa al menos una variable económica para generar las proyecciones.
                    </p>
                  )}
                </div>
              ) : d.id === "regulatoria" ? (
                <div className="flex flex-col gap-2">
                  {/* Por cada categoría ACTIVA: las normas que la componen, con ℹ️,
                      sin switch y con flecha para plegar/desplegar. */}
                  {NORMA_CATEGORIAS.filter(
                    (cat) =>
                      normaItemsByCat.has(cat.id) &&
                      isActive(normaCategoriaVarId(cat.id)),
                  ).map((cat) => {
                    const items = normaItemsByCat.get(cat.id) ?? [];
                    const open = !collapsedCats[cat.id];
                    return (
                      <div
                        key={cat.id}
                        className="rounded-md border border-gray-200 bg-gray-50"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCat(cat.id)}
                          aria-expanded={open}
                          className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#165170ff]"
                        >
                          <span>
                            {cat.label} · {items.length} norma
                            {items.length === 1 ? "" : "s"}
                          </span>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                            className={`h-4 w-4 transition-transform ${
                              open ? "rotate-180" : ""
                            }`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                        {open && (
                          <ul className="flex flex-col gap-1 px-2.5 pb-2">
                            {items.map((n) => (
                              <li
                                key={n.id}
                                className="flex items-start justify-between gap-2 text-[11px] leading-snug text-gray-700"
                              >
                                <span>{n.label}</span>
                                <button
                                  type="button"
                                  onClick={() => setInfoVarId(n.id)}
                                  aria-label={`Información de ${n.label}`}
                                  className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-gray-400 text-[9px] font-bold italic text-gray-500 hover:border-[#165170ff] hover:text-[#165170ff]"
                                >
                                  i
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                  <ModuleButton
                    onClick={() => setRegOpen(true)}
                    label="Ver marco normativo"
                    icon="M3 21h18M6 21V9l6-4 6 4v12M9 21v-6h6v6"
                  />
                </div>
              ) : undefined;
            return (
              <DimensionCard
                key={d.id}
                dimension={d}
                variables={vars}
                defaultOpen
                footer={footer}
                onOpenDetail={setInfoVarId}
              />
            );
          })}
        </div>
      </div>

      {econOpen && <EconomicModal onClose={() => setEconOpen(false)} />}
      {regOpen && <RegulatoryModal onClose={() => setRegOpen(false)} />}

      {/* Detalle de variable (ex-modal "Variables seleccionadas"): navegable.
          Incluye también las normas individuales de las categorías. */}
      {infoVarId && (
        <InfoPopover
          variableId={infoVarId}
          variables={[
            ...[...filteredByDimension.values()].flat(),
            ...[...normaItemsByCat.values()].flat(),
          ]}
          onNavigate={setInfoVarId}
          onClose={() => setInfoVarId(null)}
        />
      )}

      {/* Botón Siguiente paso fijo al fondo, sin bordes redondeados, sin padding/margen */}
      <div className="shrink-0">
        {/* H21: recordatorio NO bloqueante antes de ir al informe — sugiere activar
            al menos una proyección económica o un marco regulatorio para enriquecerlo. */}
        {econActive.length === 0 &&
          normaVars.filter((n) => isActive(n.id)).length === 0 && (
            <p className="mb-2 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-800">
              <span aria-hidden="true">⚠️</span>
              <span>
                Para enriquecer el informe, activa al menos una <b>proyección económica</b> o
                un <b>marco regulatorio</b> (opcional: puedes continuar igual).
              </span>
            </p>
          )}
        <NextStepButton />
      </div>
    </div>
  );
}

/**
 * Botón del módulo (económica/regulatoria) que abre su modal. Va DENTRO de la
 * DimensionCard, bajo los switches (petición cliente) — no como fila aparte.
 */
function ModuleButton({
  onClick,
  label,
  icon,
  disabled = false,
  title,
}: {
  onClick: () => void;
  label: string;
  icon: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#165170ff]/30 py-1.5 text-[12px] font-semibold text-[#165170ff] hover:bg-[#165170ff]/5 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400 disabled:hover:bg-transparent"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
      </svg>
      {label} →
    </button>
  );
}

/**
 * Card mínima para una dimensión SIN variables visibles: regulatoria pendiente
 * o una dimensión vaciada por el filtro de emplazamiento (mar/tierra). Mantiene
 * las 5 dimensiones presentes en el menú.
 */
function EmptyDimensionCard({
  dimension,
  nature,
}: {
  dimension: Dimension;
  nature: "mar" | "tierra" | "mixta" | "vacia";
}) {
  const informative = !isScorableDimension(dimension.id);
  // Solo se muestra una nota cuando es INFORMACIÓN útil para el usuario: explicar
  // que el emplazamiento (mar/tierra) oculta variables. Nada de estado interno.
  const nota =
    nature === "mar" || nature === "tierra"
      ? `Sin variables aplicables al emplazamiento ${
          nature === "mar" ? "en el mar" : "en tierra"
        }.`
      : "";
  return (
    <div className="rounded-md bg-white shadow-sm">
      <div className="flex items-center gap-2 px-3 py-3">
        <span className="text-sm font-bold text-[#383838]">{dimension.label}</span>
        {informative && (
          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-gray-500">
            informativa · no puntúa
          </span>
        )}
      </div>
      {nota && (
        <p className="px-3 pb-3 text-[11px] italic leading-snug text-gray-400">
          {nota}
        </p>
      )}
    </div>
  );
}