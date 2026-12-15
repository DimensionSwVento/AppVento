/**
 * Resolución de íconos por variable. El `iconKey` del catálogo es
 * `lucide:<PascalName>` → ícono de `lucide-react`. (Los sets dibujados a mano
 * `tabler:`/`svg:` se eliminaron: todos los iconos son lucide ahora.)
 *
 * Si el cliente entrega su propia librería de íconos, basta con cambiar este
 * archivo: el catálogo y los consumidores no se tocan.
 */
import { createElement, type ComponentType, type SVGProps } from "react";
import * as lucide from "lucide-react";
import { getVariableById } from "./variablesCatalog";

export type VariableIconComponent = ComponentType<SVGProps<SVGSVGElement>>;

/** Fallback cuando no se reconoce la `iconKey` o la variable. */
const FALLBACK_ICON: VariableIconComponent = lucide.Info as VariableIconComponent;

/** Resuelve el componente de ícono para una `iconKey` `lucide:<PascalName>`. */
export function getIconByKey(iconKey: string): VariableIconComponent {
  const [lib, name] = iconKey.split(":");
  if (lib === "lucide" && name) {
    const reg = lucide as unknown as Record<string, VariableIconComponent>;
    return reg[name] ?? FALLBACK_ICON;
  }
  return FALLBACK_ICON;
}

/** Resuelve el ícono de una variable a partir de su id. */
export function getIconByVariableId(variableId: string): VariableIconComponent {
  const v = getVariableById(variableId);
  if (!v) return FALLBACK_ICON;
  return getIconByKey(v.iconKey);
}

/**
 * Componente estático que resuelve y renderiza el ícono de una variable.
 * Úsalo en vez de `const Icon = getIconByVariableId(...)` dentro de un
 * render: asignar componentes durante el render dispara la regla
 * react-hooks/static-components. Internamente usa createElement porque el
 * componente resuelto sale de mapas estáticos (no se crea en cada render).
 */
export function VariableIcon({
  variableId,
  ...svgProps
}: { variableId: string } & SVGProps<SVGSVGElement>) {
  return createElement(getIconByVariableId(variableId), svgProps);
}

/** Renderiza un ícono directamente por su `iconKey` (selector de admin). */
export function IconByKey({
  iconKey,
  ...svgProps
}: { iconKey: string } & SVGProps<SVGSVGElement>) {
  return createElement(getIconByKey(iconKey), svgProps);
}

/**
 * Íconos que el admin puede asignar a la CAPA DE MAPA de una variable. Todos son
 * `lucide` (existen en la librería); si alguno no se resolviera, cae al fallback.
 */
/**
 * TODOS los nombres de ícono de lucide (PascalCase), para el BUSCADOR del admin →
 * cualquier variable puede usar un ícono de LIBRERÍA (consistente), sin dibujarlos a
 * mano ni subir imágenes. Se filtran los alias `*Icon` y exportaciones que no son
 * íconos (createLucideIcon, icons…, por el regex PascalCase).
 */
export const LUCIDE_ICON_NAMES: readonly string[] = Object.keys(lucide)
  .filter((k) => /^[A-Z][A-Za-z0-9]+$/.test(k) && !k.endsWith("Icon") && k !== "Icon")
  .sort();

export const MAP_ICON_CHOICES: readonly string[] = [
  "lucide:MapPin", "lucide:Leaf", "lucide:Droplet", "lucide:Fish", "lucide:Bird",
  "lucide:TreePine", "lucide:Mountain", "lucide:Waves", "lucide:Wind", "lucide:Zap",
  "lucide:Factory", "lucide:Anchor", "lucide:Landmark", "lucide:Users", "lucide:House",
  "lucide:Sprout", "lucide:Flag", "lucide:Radar", "lucide:Gauge", "lucide:Sun",
  "lucide:Cloud", "lucide:Flower2", "lucide:Bug", "lucide:Shell", "lucide:Tent",
  "lucide:Pickaxe", "lucide:Route", "lucide:Plug", "lucide:Building2", "lucide:Trees",
];

/** Un `iconKey` aleatorio de la lista (botón "aleatorio" del admin). */
export function randomMapIconKey(): string {
  return MAP_ICON_CHOICES[Math.floor(Math.random() * MAP_ICON_CHOICES.length)];
}

/**
 * Un `iconKey` aleatorio que NO esté ya en uso (M-05: evita íconos repetidos entre
 * variables). Prioriza la paleta `MAP_ICON_CHOICES`; si toda la paleta está tomada,
 * busca en TODA la librería lucide; si aun así no queda ninguno libre, cae a uno al
 * azar de la paleta (mejor repetir que no asignar nada).
 */
export function randomUnusedMapIconKey(used: Iterable<string>): string {
  const taken = new Set(used);
  const freePalette = MAP_ICON_CHOICES.filter((k) => !taken.has(k));
  if (freePalette.length > 0) {
    return freePalette[Math.floor(Math.random() * freePalette.length)];
  }
  const freeLib = LUCIDE_ICON_NAMES
    .map((n) => `lucide:${n}`)
    .filter((k) => !taken.has(k));
  if (freeLib.length > 0) {
    return freeLib[Math.floor(Math.random() * freeLib.length)];
  }
  return randomMapIconKey();
}
