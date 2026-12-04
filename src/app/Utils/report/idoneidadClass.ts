/**
 * Clasificación cualitativa de idoneidad (fuente única). El índice se MUESTRA en
 * 0–100 %, pero las CLASES corresponden a los enteros del score 1–5 del modelo:
 *   raw 5 → 100 %  ·  4 → 75 %  ·  3 → 50 %  ·  2 → 25 %  ·  1 → 0 %
 * Por eso los cortes por defecto caen en los puntos medios (12.5/37.5/62.5/87.5):
 * cada clase cubre un entero del modelo. Los cortes son EDITABLES en admin →
 * Calibración (`class_cuts`). Además de las 5 clases hay dos estados especiales:
 * «Excluida» (zona vetada, score −1) e «Información insuficiente» (sin dato).
 */
export type IdoneidadClass = { key: string; label: string; color: string };

// Orden de MAYOR a MENOR favorabilidad (índice 0 = la más alta).
export const IDONEIDAD_CLASSES: readonly IdoneidadClass[] = [
  { key: "muy-favorable", label: "Muy favorable", color: "#16a34a" },
  { key: "favorable", label: "Favorable", color: "#65a30d" },
  { key: "moderada", label: "Moderadamente favorable", color: "#f59e0b" },
  { key: "poco", label: "Poco favorable", color: "#ea580c" },
  { key: "muy-poco", label: "Muy poco favorable", color: "#dc2626" },
];

export const IDONEIDAD_NA: IdoneidadClass = {
  key: "na",
  label: "Información insuficiente",
  color: "#9ca3af",
};

export const IDONEIDAD_EXCLUIDA: IdoneidadClass = {
  key: "excluida",
  label: "Excluida",
  color: "#6b21a8",
};

/** 4 cortes (0–100 %) que separan las 5 clases. Puntos medios del score 1–5. */
export const DEFAULT_CLASS_CUTS: readonly number[] = [12.5, 37.5, 62.5, 87.5];

/**
 * Clase de idoneidad para un valor PORCENTUAL (0–100). `null`/NaN → N/A. Los
 * `cuts` (4, ascendentes) salen de Calibración; si no se pasan, usa los default.
 */
export function classifyIdoneidad(
  pct: number | null | undefined,
  cuts: readonly number[] = DEFAULT_CLASS_CUTS,
): IdoneidadClass {
  if (pct == null || Number.isNaN(pct)) return IDONEIDAD_NA;
  const [c1, c2, c3, c4] = cuts.length === 4 ? cuts : DEFAULT_CLASS_CUTS;
  if (pct >= c4) return IDONEIDAD_CLASSES[0];
  if (pct >= c3) return IDONEIDAD_CLASSES[1];
  if (pct >= c2) return IDONEIDAD_CLASSES[2];
  if (pct >= c1) return IDONEIDAD_CLASSES[3];
  return IDONEIDAD_CLASSES[4];
}
