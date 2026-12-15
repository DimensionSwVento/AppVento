/**
 * ════════════════════════════════════════════════════════════════════════
 *  DOC MAESTRO DE VALORES DEL PROYECTO
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ ESTOS VALORES SON SOLO PARA EL MODO TEMPLATE / MODO DE PRUEBA. ⚠️
 * EN MODO BACKEND (USE_BACKEND) LOS DATOS REALES VIENEN DEL BACKEND/BD Y ESTOS
 * PLACEHOLDER NO SE USAN. SIRVEN ÚNICAMENTE COMO SEMILLA/FALLBACK PARA PROBAR LA
 * APP SIN BACKEND — NO SON DATOS REALES DEL PROYECTO.
 *
 * Única fuente de los valores del proyecto que dependen del equipo de
 * investigación / cliente. TODOS son PLACEHOLDER hasta que entreguen los
 * reales — para ajustarlos (en modo template), editar SÓLO este archivo.
 *
 * Valores placeholder relacionados que viven cerca de su lógica (consumen de
 * aquí o se migrarán aquí cuando lleguen los reales):
 *  - `Utils/variables/variableWeights.ts` → pesos signados por variable.
 *  - `Utils/report/heatmapPalette.ts`     → scores placeholder por (dim, hex).
 *  - `Utils/variables/variablesCatalog.ts`→ catálogo de variables/dimensiones.
 */

export type CategoriaAeroId = "S" | "M" | "L";

/** Área media de un hexágono H3 de resolución 8 (km²). Base del cálculo de área
 *  (distribución tipo grid de turbinas por hex, lineamiento D. Técnica). */
export const AREA_HEX_RES8_KM2 = 0.737;

/**
 * Especificaciones por categoría de aerogenerador (valores oficiales de D. Técnica,
 * oct-2026). En modo BACKEND vienen de `catalog_turbine` (editables en admin).
 *
 * - `potenciaKw`: potencia nominal por turbina (kW) → nº de turbinas del proyecto.
 * - `rotorDm` / `hubHm`: diámetro de rotor y altura de buje (m), informativos.
 * - `elegibMinMw` / `elegibMaxMw`: rango de capacidad de PROYECTO (MW) para el que
 *   este tipo es seleccionable (`elegibMaxMw === 0` = sin tope superior). Los rangos
 *   SE SOLAPAN a propósito (p.ej. 0.5–1 MW permite S y M).
 * - `turbinasPorHex`: nº que caben en un hex H3 res8 (grid simplificado) → área.
 * - `maxTurbinasProyecto`: tope duro por proyecto (`0` = sin tope).
 */
export const AEROGENERADORES: Record<
  CategoriaAeroId,
  {
    label: string;
    detail: string;
    potenciaKw: number;
    rotorDm: number;
    hubHm: number;
    elegibMinMw: number;
    elegibMaxMw: number;
    turbinasPorHex: number;
    maxTurbinasProyecto: number;
  }
> = {
  S: {
    label: "S",
    detail: "Turbina pequeña · 29 kW · rotor 8 m · buje 19 m",
    potenciaKw: 29,
    rotorDm: 8,
    hubHm: 19,
    elegibMinMw: 0,
    elegibMaxMw: 1,
    turbinasPorHex: 100,
    maxTurbinasProyecto: 30,
  },
  M: {
    label: "M",
    detail: "Turbina mediana · 582 kW · rotor 45 m · buje 55 m",
    potenciaKw: 582,
    rotorDm: 45,
    hubHm: 55,
    elegibMinMw: 0.5,
    elegibMaxMw: 25,
    turbinasPorHex: 8,
    maxTurbinasProyecto: 0,
  },
  L: {
    // Potencia 2.66 MW (el cliente escribió "2.66 KW" pero con rotor de 103 m es
    // 2.66 MW; con kW el nº de turbinas sería absurdo). Confirmar si cambia.
    label: "L",
    detail: "Turbina grande · 2.66 MW · rotor 103 m · buje 108 m",
    potenciaKw: 2660,
    rotorDm: 103,
    hubHm: 108,
    elegibMinMw: 20,
    elegibMaxMw: 0,
    turbinasPorHex: 2,
    maxTurbinasProyecto: 0,
  },
};

/** Potencia nominal (MW) de una categoría (kW → MW). */
export function turbinePotenciaMW(
  spec: (typeof AEROGENERADORES)[CategoriaAeroId],
): number {
  return spec.potenciaKw / 1000;
}

/** Categorías de turbina ELEGIBLES para una capacidad de proyecto (MW). Vacío si
 *  la capacidad no es válida o ningún tipo la cubre. */
export function eligibleCategorias(
  capacidadMW: number,
  specs: typeof AEROGENERADORES = AEROGENERADORES,
): CategoriaAeroId[] {
  if (!Number.isFinite(capacidadMW) || capacidadMW <= 0) return [];
  return (["S", "M", "L"] as CategoriaAeroId[]).filter((id) => {
    const s = specs[id];
    return capacidadMW >= s.elegibMinMw && (s.elegibMaxMw === 0 || capacidadMW <= s.elegibMaxMw);
  });
}

/** ¿`categoria` es seleccionable para esa capacidad de proyecto? */
export function isCategoriaEligible(
  capacidadMW: number,
  categoria: CategoriaAeroId | null,
  specs: typeof AEROGENERADORES = AEROGENERADORES,
): boolean {
  return categoria != null && eligibleCategorias(capacidadMW, specs).includes(categoria);
}

/**
 * Nº de aerogeneradores del proyecto = ceil(capacidad ÷ potencia por turbina), con
 * el tope duro del tipo (p.ej. máx. 30 turbinas pequeñas). Lineamiento D. Técnica:
 * la cantidad se determina por la capacidad nominal, no por el área.
 */
export function calcNumAerogeneradores(
  capacidadMW: number,
  categoria: CategoriaAeroId | null,
  /** Specs override (viene de `catalog_turbine` en backend); default = template. */
  specs: typeof AEROGENERADORES = AEROGENERADORES,
): number {
  if (!categoria || !Number.isFinite(capacidadMW) || capacidadMW <= 0) return 0;
  const s = specs[categoria];
  let n = Math.ceil(capacidadMW / turbinePotenciaMW(s));
  if (s.maxTurbinasProyecto > 0) n = Math.min(n, s.maxTurbinasProyecto);
  return Math.max(1, n);
}

/**
 * Rango de ÁREA (km²) esperado para una capacidad nominal. Lineamiento D. Técnica
 * (grid simplificado): nº de hexes H3 res8 necesarios = ceil(nº turbinas ÷ turbinas
 * por hex), × área de un hex res8. Banda de tolerancia [0.6×, 1.6×]. Sin categoría
 * usa "M" como referencia.
 */
export function areaRangeForCapacity(
  capacidadMW: number,
  categoria: CategoriaAeroId | null,
  /** Specs override (viene de `catalog_turbine` en backend); default = template. */
  specs: typeof AEROGENERADORES = AEROGENERADORES,
): { min: number; max: number; esperada: number } | null {
  if (!Number.isFinite(capacidadMW) || capacidadMW <= 0) return null;
  const cat = categoria ?? "M";
  const spec = specs[cat];
  const turbinas = calcNumAerogeneradores(capacidadMW, cat, specs);
  const porHex = spec.turbinasPorHex > 0 ? spec.turbinasPorHex : 1;
  const hexes = Math.max(1, Math.ceil(turbinas / porHex));
  const esperada = hexes * AREA_HEX_RES8_KM2;
  return { min: esperada * 0.6, max: esperada * 1.6, esperada };
}

/** Distancia máxima (km) entre un hex nuevo y la selección (restricción del mapa). */
export const MAX_SELECTION_GAP_KM = 50;

/**
 * Máximo de informes guardados en el histórico (rotación del más viejo).
 * En backend (Postgres) el almacenamiento no es la restricción; el tope es de
 * UX (lista agrupada + buscador). Los `hexes` se guardan compactados
 * (`compactHexes`) → mismo formato, más liviano tanto en local como al backend.
 */
export const MAX_HISTORIAL_ENTRIES = 100;

/**
 * Resolución H3 mínima (más fina) a la que se permite SELECCIONAR hexágonos.
 * Por debajo de esta resolución (zoom lejano) los hexes son solo-visualización
 * y NO clicables: así se evita el bug de selección anidada al cruzar niveles de
 * zoom (un hex grande seleccionado que luego muestra sus hijos finos dentro).
 * El usuario debe acercarse hasta esta resolución para poder seleccionar.
 *
 * Referencia zoom→res (ver `Utils/h3/mapGeo.ts:zoomToH3Res`):
 *   res 7 ≈ zoom ≥ 10 · res 8 ≈ zoom ≥ 12.
 */
export const MIN_SELECTION_H3_RES = 7;

/**
 * Capas FIJAS del mapa (FB5): IDs de variable que arrancan ENCENDIDAS por
 * defecto en el menú "Capas del mapa" de Dimensiones, a diferencia del resto
 * (modelo opt-in: todo apagado hasta que el usuario las prenda). Editar esta
 * lista para definir qué capas deben verse siempre sin que el usuario tenga
 * que buscarlas y activarlas manualmente. Vacía por defecto (ningún cambio de
 * comportamiento hasta que se decida cuáles son esas capas).
 */
export const FIXED_MAP_LAYER_IDS: readonly string[] = [];

/**
 * Hexágonos PROHIBIDOS / vetados — zonas totalmente inviables para el proyecto.
 * Se pintan en gris sólido y NO son seleccionables.
 *
 * ⚠️ PLACEHOLDER / TEMPLATE: hoy está vacío porque faltan los datos reales del
 * equipo de datos. Cuando lleguen, poblar este set con los índices H3
 * (a resolución `MIN_SELECTION_H3_RES`) de las celdas vetadas — el render gris y
 * el bloqueo de selección ya están cableados y funcionarán sin tocar más código.
 *
 * Ejemplo de formato (índices H3 res-7):
 *   new Set(["871f1d489ffffff", "871f1d48bffffff"])
 */
export const BANNED_HEXES: ReadonlySet<string> = new Set<string>([
  // ← poblar con datos reales del equipo de datos.
]);

/**
 * Placeholder determinista de zonas excluidas (gris, no seleccionable) — SOLO en
 * modo template (demo). La master ya trae la exclusión real por hex (columna
 * `excluido` → `tipo_celda="excluida"`), así que en modo backend NO se usa el
 * placeholder: las excluidas salen del dato real. Sin mixtura.
 */
export const SHOW_PLACEHOLDER_EXCLUDED =
  process.env.NEXT_PUBLIC_USE_BACKEND !== "true";

/**
 * Motivos de exclusión (TEMPLATE). Mientras no haya un campo "motivo" por hex
 * en los datos reales, la leyenda de una zona excluida muestra uno de estos de
 * forma determinista por zona (ver `bannedReason` en `hexClassification.ts`).
 * Cuando la API entregue el motivo real, se reemplaza la fuente ahí — la UI de
 * la leyenda no cambia.
 */
export const EXCLUSION_REASONS = [
  "Área protegida",
  "Humedal (RAMSAR)",
  "Parque nacional natural",
  "Zona de reserva forestal",
  "Resguardo indígena",
  "Territorio de comunidades negras",
  "Zona de exclusión aeronáutica",
] as const;

/**
 * ════════════════════════════════════════════════════════════════════════
 *  DESPLIEGUE POR FASES
 * ════════════════════════════════════════════════════════════════════════
 * `USE_BACKEND = false` (por defecto) → **modo template SIN API**: el histórico
 * usa cache local (localStorage) y scores/heatmap/detalle usan placeholders, sin
 * llamar al backend. Ideal para la **fase 1** del despliegue (solo frontend).
 * `true` → backend conectado (BFF `/api/tiles/*` + `/api/historico`).
 *
 * Se controla por entorno: `NEXT_PUBLIC_USE_BACKEND=true` para la fase con API.
 * No borra nada — solo cambia el modo.
 */
export const USE_BACKEND = process.env.NEXT_PUBLIC_USE_BACKEND === "true";

// Log de arranque del MODO — sin mixtura: o todo BACKEND (API real) o todo
// TEMPLATE (demo). En modo backend las lecturas del seam NO caen a template: si
// el backend falla, lanzan (para no mezclar datos reales con placeholder).
if (typeof console !== "undefined") {
  console.log(
    `[VENTO] MODO: ${USE_BACKEND ? "BACKEND (API real, sin fallback a template)" : "TEMPLATE (demo, sin backend)"}`,
  );
}

/**
 * Modo emplazamiento por DATO (mar/tierra) — sprint 3.
 * `true` → cada hex sabe si es offshore (mar) o onshore (tierra) por el dato
 * `es_offshore` de la master; la selección NO permite mezclar mar+tierra y el
 * emplazamiento se muestra según la naturaleza del área. Hoy TEMPLATE: la
 * fuente es la geometría (`hexType`) hasta que llegue la columna real; se apaga
 * poniendo `false` (como el modo template). Ver `isOffshoreHex`/`selectionNature`.
 */
export const USE_API_EMPLAZAMIENTO = true;

/**
 * ════════════════════════════════════════════════════════════════════════
 *  PLACEHOLDERS — ELIMINAR AL CONECTAR DATOS REALES
 * ════════════════════════════════════════════════════════════════════════
 * Interruptor maestro de los datos placeholder. **DERIVADO de `USE_BACKEND`**:
 * con el env `NEXT_PUBLIC_USE_BACKEND=true` el fallback se apaga solo (la UI
 * muestra SOLO lo real; lo que la API no entregue queda vacío/—). En modo
 * template (env sin setear) el fallback queda `true` y todo usa marcadores.
 * Así **un solo env** cambia de template → real. Al subir a prod con datos:
 *   1. Poner `NEXT_PUBLIC_USE_BACKEND=true` (apaga template automáticamente).
 *   2. Verificar que todo viene del backend.
 *   3. ELIMINAR los placeholders del inventario de abajo (y este bloque).
 *
 * Inventario a eliminar (todo lo placeholder está referenciado desde aquí):
 *   - `Utils/report/heatmapPalette.ts` → `dimensionHexScore` / `dimensionScore`
 *     / `generalScore` (scores fake por hash). Conservar `viridis` (paleta real).
 *   - `Utils/variables/variableWeights.ts` → pesos WLC placeholder.
 *   - `Utils/variables/informativeVariables.tsx` → conversión de valores placeholder.
 *   - Este archivo: `SHOW_PLACEHOLDER_EXCLUDED` + specs placeholder de `AEROGENERADORES`.
 *   - Fallbacks que consumen lo anterior: `useSelectionScores`, `useAreaScores`,
 *     `useInformeHeatmapLayer` (rama placeholder).
 */
export const USE_PLACEHOLDER_FALLBACK = !USE_BACKEND;
