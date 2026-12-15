export type NormaCategoriaId = "incentivos" | "tecnica" | "social" | "ambiental";

export const NORMA_CATEGORIAS: {
  id: NormaCategoriaId;
  label: string;
  description: string;
}[] = [
  { id: "incentivos", label: "Regulación - Incentivos", description: "Leyes, decretos y resoluciones sobre incentivos, conexión, mercado y comunidades energéticas." },
  { id: "tecnica",    label: "Regulación - Técnica",    description: "Condiciones técnicas de localización y operación de proyectos." },
  { id: "social",     label: "Regulación - Social",     description: "Normas sobre territorio, comunidades, consulta previa y contexto social." },
  { id: "ambiental",  label: "Regulación - Ambiental",  description: "Áreas protegidas, páramos y otras restricciones ambientales." },
];

/** Bloques de un masterId: SOC-016-SR → { prefijo: "SOC", numero: 16, sufijo: "SR" } */
export interface MasterIdParts {
  prefijo: string;        // letras iniciales, en mayúscula
  numero: number | null;  // se compara como número: "016" === "16"
  sufijo: string;         // letras finales (puede ser "")
}

export function parseMasterId(raw: string): MasterIdParts | null {
  // Separa por cualquier cosa que no sea letra/dígito, y también por
  // transiciones letra↔dígito ("SOC016SR" → SOC, 016, SR).
  const tokens = String(raw ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([A-Z])(\d)/g, "$1 $2")
    .replace(/(\d)([A-Z])/g, "$1 $2")
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

  if (tokens.length === 0) return null;

  const [prefijo, ...resto] = tokens;
  if (!/^[A-Z]+$/.test(prefijo)) return null;

  const numTok = resto.find((t) => /^\d+$/.test(t));
  const sufTok = resto.filter((t) => /^[A-Z]+$/.test(t)).join("");

  return {
    prefijo,
    numero: numTok !== undefined ? parseInt(numTok, 10) : null,
    sufijo: sufTok,
  };
}

/**
 * Regla por categoría. Se evalúa por bloques, no por string:
 *  - prefijo: obligatorio.
 *  - numeros: si se omite, aplica a cualquier número del prefijo.
 *  - sufijo:  si se omite, aplica a cualquier sufijo.
 * Las reglas más específicas (con número/sufijo) se evalúan primero.
 */
interface Regla {
  prefijo: string;
  numeros?: number[];
  sufijo?: string;
  categoria: NormaCategoriaId;
}

const REGLAS: Regla[] = [
  // Excepciones específicas primero (ejemplos: si SOC-016-SR debiera ir a otra
  // categoría, se declara aquí antes de la regla general de SOC).
  // { prefijo: "SOC", numeros: [16], sufijo: "SR", categoria: "ambiental" },

  // Reglas generales por prefijo
  { prefijo: "REG", categoria: "incentivos" },
  { prefijo: "SOC", categoria: "social" },
  { prefijo: "TEC", categoria: "tecnica" },
  { prefijo: "AMB", categoria: "ambiental" },
];

function coincide(p: MasterIdParts, r: Regla): boolean {
  if (p.prefijo !== r.prefijo) return false;
  if (r.numeros && (p.numero === null || !r.numeros.includes(p.numero))) return false;
  if (r.sufijo && p.sufijo !== r.sufijo) return false;
  return true;
}

export function categoriaDeNorma(masterId: string): NormaCategoriaId | null {
  const parts = parseMasterId(masterId);
  if (!parts) return null;
  // Orden: reglas con más condiciones primero (más específicas).
  const ordenadas = [...REGLAS].sort(
    (a, b) =>
      Number(!!b.numeros) + Number(!!b.sufijo) -
      (Number(!!a.numeros) + Number(!!a.sufijo)),
  );
  return ordenadas.find((r) => coincide(parts, r))?.categoria ?? null;
}

export const normaCategoriaVarId = (c: NormaCategoriaId) => `normacat:${c}`;