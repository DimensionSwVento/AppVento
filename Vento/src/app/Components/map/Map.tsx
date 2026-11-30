"use client";

/**
 * Map — versión esencial del contrato:
 *   - Mapa base de Colombia (MapLibre + CartoDB Positron)
 *   - Cuadrícula H3 generada client-side a partir del polígono de Colombia
 *   - Renderizado por tiles (DeckGL TileLayer) — solo dibuja lo visible
 *   - Click en hexágono → toggle de selección
 *   - Sin API, sin heatmap
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Map as MapGL, type MapRef } from "react-map-gl/maplibre";
import { DeckGL } from "@deck.gl/react";
import { WebMercatorViewport } from "@deck.gl/core";
import { TileLayer, H3HexagonLayer } from "@deck.gl/geo-layers";
import { PolygonLayer, IconLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import { Crosshair, Home, Trash2 } from "lucide-react";
import { luma } from "@luma.gl/core";
import { webgl2Adapter } from "@luma.gl/webgl";
import {
  cellToBoundary,
  cellToLatLng,
  cellsToMultiPolygon,
  polygonToCells,
  cellToParent,
  cellToChildren,
  getResolution,
  gridDisk,
} from "h3-js";
import { useAprincipal } from "../../Utils/contexts/AccionPrincipalContext";
import { useVariables } from "../../Utils/contexts/VariablesContext";
import { useHeatmapDimension } from "../../Utils/contexts/HeatmapDimensionContext";
import { INITIAL_VIEW_STATE, MAX_BOUNDS, COLOMBIA_POLYGONS, SNAPSHOT_KEY, MAP_STYLE } from "../../Utils/h3/h3Resolution";
import { useCachedImage } from "../../Utils/useCachedImage";
import { zoomToH3Res, tileToBBox, isInColombia, resForHexBudget, snapBboxOutward } from "../../Utils/h3/mapGeo";
import { isHexBanned, bannedReason, setBannedData, selectionNature } from "../../Utils/h3/hexClassification";
import { MAX_SELECTION_GAP_KM, MIN_SELECTION_H3_RES, USE_BACKEND, USE_API_EMPLAZAMIENTO } from "../../Utils/projectData";
import { useToast } from "../ui/Toast";
import HexValuesTooltip from "./HexValuesTooltip";
import HeatmapDimensionSwitches from "./HeatmapDimensionSwitches";
import HeatmapLegend from "./HeatmapLegend";
import InformativeVariablesList from "./InformativeVariablesList";
import AreaDisplay from "./AreaDisplay";
import MapSearchBox from "./MapSearchBox";
import NextStepFloatingCard from "./NextStepFloatingCard";
import LoadingOverlay from "../ui/LoadingOverlay";
import { useInformeHeatmapLayer } from "./useInformeHeatmapLayer";
import { useAreaHexData } from "../../Utils/report/useAreaHexData";
import {
  MAP_SYMBOLS,
  symbolPaths,
  type SymbolPath,
} from "../../Utils/map/mapSymbols";
import MapSymbolsLegend from "./MapSymbolsLegend";
import { useMapSelection } from "./useMapSelection";
import { fetchMapDisabledIds } from "../../Utils/admin/catalogApi";
import {
  fetchMapLayerCells,
  fetchCatalogCells,
  fetchVariableCellsBBox,
  fetchExcludedCells,
  fetchWindCells,
  fetchVariableQuantiles,
  windValueForHex,
  WIND_THRESHOLD,
  type MapLayerCell,
} from "../../Utils/map/mapLayerData";
import {
  regionalTemplateValue,
  vividBorder,
  rampForColor,
  quantileBandIndex,
} from "../../Utils/map/colorScale";
import MapScaleLegend from "./MapScaleLegend";
import MiniMap from "./MiniMap";
import { viridis } from "../../Utils/report/heatmapPalette";
import { getVariableById } from "../../Utils/variables/variablesCatalog";
import { compositePin } from "../../Utils/map/iconRender";
import {
  genericMapVariables,
  mapComponent,
  variableAppliesToNatureById,
} from "../../Utils/map/mapCatalogVariables";
import { AUDIT_DB } from "../../Utils/audit";
import "maplibre-gl/dist/maplibre-gl.css";

try { luma.registerAdapters([webgl2Adapter]); } catch { /* ok */ }

const MIN_ZOOM = 5;
const MAX_ZOOM = 14;

// gris azulado
const SELECTED_FILL: [number, number, number, number] = [224, 215, 221, 100];
const SELECTED_BORDER: [number, number, number, number] = [22, 81, 112, 200]; // brand #165170
// Grid de la cuadrícula H3 — alpha reducido para que no sature offshore.
// Transparencia COMPARTIDA del relleno de datos: el calor (viridis) y la escala de
// color usan el MISMO alpha para que se vean igual de tenues sobre el basemap
// (petición cliente: la escala "ligeramente más transparente, misma que el calor").
const HEAT_FILL_ALPHA = 51;
// Malla hexagonal GRIS del grid: solo se dibuja en la fase de SELECCIÓN DE ÁREA
// (para ver las celdas que se pueden clicar). En las demás fases (dimensiones,
// informe, características) va transparente (petición cliente). Alpha moderado.
const GRID_BORDER: [number, number, number, number] = [130, 130, 130, 110];
// Borde territorio colombiano — distintivo pero no invasivo
const TERRITORY_BORDER: [number, number, number, number] = [22, 81, 112, 160];
// hover — misma familia que selected pero más tenue (alpha bajo) para distinguirse
const HOVER_FILL: [number, number, number, number] = [224, 215, 221, 60];
const HOVER_BORDER: [number, number, number, number] = [70, 90, 120, 120];

/** "#165170" → [22,81,112] (para relleno suave de las capas de variable `area`). */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Ninguna variable puede ser NEGRA (ni casi): si el color es muy oscuro, se
// sustituye por un azul de paleta. Evita capas negras en el mapa.
function safeColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return r + g + b < 60 ? "#2563eb" : hex;
}

// RESUMEN por resolución de las CAPAS DE ÁREA: cada hex más FINO que `displayRes`
// se agrega a su ANCESTRO a esa resolución (resumen res mayor→menor), y se
// deduplica. Es la MISMA lógica que el grid y la selección (`selectedArr`) → así
// las áreas de variable siguen el zoom en vez de quedarse siempre en res 8
// (hexágonos chicos) al alejar. Al acercar (displayRes ≥ res del dato) se dejan
// como están (no se subdividen: el dato es res8 y expandir sería caro).
function summarizeCells(hexes: string[], displayRes: number): string[] {
  const out = new Set<string>();
  for (const h of hexes) {
    const r = getResolution(h);
    out.add(r > displayRes ? cellToParent(h, displayRes) : h);
  }
  return [...out];
}

// Agrupa hexes en ÁREAS = componentes CONEXAS (hexágonos contiguos por adyacencia
// H3 `gridDisk`). Se usa para poner UN icono por área (no uno por hexágono). BFS.
function areaClusters(hexes: string[]): string[][] {
  const set = new Set(hexes);
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const start of hexes) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const h = stack.pop()!;
      comp.push(h);
      for (const n of gridDisk(h, 1)) {
        if (n !== h && set.has(n) && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    out.push(comp);
  }
  return out;
}

// Hex más cercano al CENTROIDE de un clúster → coloca el icono "al centro" del área.
function clusterAnchor(comp: string[]): string {
  if (comp.length === 1) return comp[0];
  let sLat = 0;
  let sLng = 0;
  for (const h of comp) {
    const [la, lo] = cellToLatLng(h);
    sLat += la;
    sLng += lo;
  }
  const cLat = sLat / comp.length;
  const cLng = sLng / comp.length;
  let best = comp[0];
  let bestD = Infinity;
  for (const h of comp) {
    const [la, lo] = cellToLatLng(h);
    const d = (la - cLat) ** 2 + (lo - cLng) ** 2;
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

// (Sin tope de capas que pintan: se pintan TODAS las áreas activas. La limitación
// por RENDIMIENTO se definirá más adelante — ver memoria map-layers-rework.)

// ANIDADO CONCÉNTRICO de áreas que se SOLAPAN en un mismo hex: la 1ª (rank 0) pinta
// el hex completo; las siguientes se dibujan MÁS PEQUEÑAS y centradas (como la yema
// de un huevo) vía `coverage` de H3HexagonLayer → cada capa superpuesta queda
// visible dentro de la anterior. Índice = rank de la capa en ese hex (0..4).
const AREA_COVERAGE = [1, 0.68, 0.46, 0.3, 0.19];

/**
 * Aristas de RED para capas `interconectado`: conecta cada punto con el MÁS
 * CERCANO (grafo vecino-más-cercano, deduplicado). O(n²), pero n es pequeño (≤12).
 */
function nearestNeighborEdges(
  pts: { lng: number; lat: number }[],
): { path: [number, number][] }[] {
  const edges: { path: [number, number][] }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < pts.length; i++) {
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < pts.length; j++) {
      if (i === j) continue;
      const d =
        (pts[i].lat - pts[j].lat) ** 2 + (pts[i].lng - pts[j].lng) ** 2;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    if (best < 0) continue;
    const key = i < best ? `${i}-${best}` : `${best}-${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({
      path: [
        [pts[i].lng, pts[i].lat],
        [pts[best].lng, pts[best].lat],
      ],
    });
  }
  return edges;
}

/**
 * Agrega valores res8 (0–1) a la resolución `res` del render (resumen de padres,
 * misma tecnología que el grid):
 *  - res < 8 → cada padre = promedio de sus hijos res8 presentes.
 *  - res == 8 → tal cual.
 *  - res > 8 → cada hijo hereda el valor de su padre res8.
 * Devuelve `Map<cellAtRes, value>` para colorear la rejilla como heatmap.
 */
function aggregateValuesToRes(
  res8: Map<string, number>,
  res: number,
): Map<string, number> {
  if (res === 8) return res8;
  const acc = new Map<string, { s: number; n: number }>();
  const add = (cell: string, v: number) => {
    const a = acc.get(cell) ?? { s: 0, n: 0 };
    a.s += v;
    a.n += 1;
    acc.set(cell, a);
  };
  for (const [h8, v] of res8) {
    try {
      if (res < 8) add(cellToParent(h8, res), v);
      else for (const c of cellToChildren(h8, res)) add(c, v);
    } catch {
      /* celda inválida → ignorar */
    }
  }
  const out = new Map<string, number>();
  for (const [cell, { s, n }] of acc) out.set(cell, s / n);
  return out;
}
// Zonas EXCLUIDAS / inviables — no seleccionables. SIEMPRE rellenas de morado
// viridis(0) semioscuro (banda EXTERNA del hexágono); las variables activas pintan
// bandas concéntricas RELLENAS hacia adentro encima. Como cada banda es opaca y se
// pinta de fuera hacia dentro (mayor coverage primero), no se apila alpha ni
// ennegrece. Fuentes: score global −1 (tipo_celda="excluida", vía bannedStore).
const BANNED_FILL: [number, number, number, number] = [68, 1, 84, 205];
const BANNED_BORDER: [number, number, number, number] = [59, 1, 74, 235];
interface HexCell { h: string; banned?: boolean; owned?: boolean; value?: number; }

export default function MapView() {
  const [viewState, setViewState] = useState(INITIAL_VIEW_STATE);
  const { accion, selectedHexes, setSelectedHexes, focusNonce } =
    useAprincipal();
  const { activeVariables, shownOnMap, toggleShownOnMap } = useVariables();
  const { activeDimension, setActiveDimension } = useHeatmapDimension();
  const toast = useToast();
  const canSelect = accion === "seleccion-area";
  // En fase de selección pero con el zoom demasiado lejano: los hexes son
  // solo-visualización (res < MIN_SELECTION_H3_RES) y no se pueden seleccionar.
  // Dispara el aviso "acércate" y ajusta el cursor.
  const selectionZoomTooFar =
    canSelect && zoomToH3Res(viewState.zoom) < MIN_SELECTION_H3_RES;
  const heatmapActive = accion === "informe" && activeDimension !== null;
  // El VIENTO (velocidad/densidad) ya NO se pinta sobre el grid: pasó a ser una
  // opción del desplegable "Visualización en el mapa" del Informe, recortado al
  // área seleccionada (ver `useInformeHeatmapLayer` + `HeatmapDimensionSwitches`).
  const [mapReady, setMapReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [hoveredHex, setHoveredHex] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  // True mientras DeckGL termina de cargar los tiles del nuevo viewport tras un
  // flyTo del search box. Se baja en `onViewportLoad` del TileLayer.
  const [isTilesLoading, setIsTilesLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapRef>(null);
  // Variable de CALOR activa que colorea la rejilla (ver `activeHeatVarId`). Se lee
  // por REF dentro del `getTileData` async del grid (definido antes); `heatVersion`
  // bumpea al cambiarla para remontar el TileLayer y refetchear los tiles.
  const activeHeatRef = useRef<string | null>(null);
  const [heatVersion, setHeatVersion] = useState(0);
  // #6: al togglear calor el grid REMONTA (parpadeo). No desacoplamos el fetch;
  // mostramos el pill "cargando mapa" durante el remonte para que se lea como carga.
  const [heatLoading, setHeatLoading] = useState(false);
  // DECOPLE malla↔backend (directiva): la rejilla se pinta con geometría de
  // cliente sin esperar al backend. Los datos de backend se aplican sin bloquear:
  //  - `heatCacheRef`: valores de calor por tile `${var}:${z}/${x}/${y}` → color.
  //  - `heatInflightRef`: evita disparar el mismo fetch de calor dos veces.
  //  - `heatBumpTimerRef`: un ÚNICO re-render diferido cuando llega el calor
  //    (evita cascada de remounts por cada tile que termina).
  const heatCacheRef = useRef<Map<string, Map<string, number>>>(new Map());
  const heatInflightRef = useRef<Set<string>>(new Set());
  const heatBumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Detecta mobile (< 768px = md breakpoint de Tailwind)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // Capa de EXCLUIDOS en UNA sola petición al montar (no por tile). Alimenta el
  // bannedStore → `isHexBanned` los marca en toda la malla, sin pedir `get_tile`
  // por cada tile. Si falla, cae al placeholder local sin romper el mapa.
  useEffect(() => {
    let alive = true;
    fetchExcludedCells().then((cells) => {
      if (alive && cells.length > 0) {
        setBannedData(cells.map((h) => [h, true] as [string, boolean]));
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const clampViewState = useCallback((vs: typeof INITIAL_VIEW_STATE) => {
    const [west, south, east, north] = MAX_BOUNDS;
    return {
      ...vs,
      longitude: Math.max(west, Math.min(east, vs.longitude)),
      latitude: Math.max(south, Math.min(north, vs.latitude)),
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, vs.zoom)),
    };
  }, []);

  // Selección de hexágonos + fly-to del buscador (comparten searchHexesRef).
  const {
    toggleHex,
    selectPolygon,
    handlePlaceSelect,
    isFlyingRef,
    resetSearch,
    searchOutcome,
    dismissSearchOutcome,
  } = useMapSelection({
    canSelect,
    viewState,
    selectedHexes,
    setViewState,
    clampViewState,
    setSelectedHexes,
    onRejectFar: () =>
      toast.info(
        `Solo puedes seleccionar hexágonos cercanos entre sí (máx ${MAX_SELECTION_GAP_KM} km). Acércate al área que ya elegiste.`,
      ),
  });

  // Selección por POLÍGONO (US03-04): el usuario pone puntos en el mapa (clic,
  // estilo Google Maps) o por coordenadas desde el buscador → al aplicar, los
  // hexágonos dentro del polígono quedan seleccionados.
  const [polygonMode, setPolygonMode] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState<[number, number][]>([]);
  const polygonActive = polygonMode && canSelect;
  const togglePolygonMode = useCallback(() => {
    setPolygonMode((m) => {
      const next = !m;
      if (!next) setPolygonPoints([]); // apagar → limpiar puntos
      return next;
    });
  }, [setPolygonMode, setPolygonPoints]);
  const applyPolygon = useCallback(() => {
    if (polygonPoints.length < 3) return;
    const n = selectPolygon(polygonPoints);
    setPolygonPoints([]);
    setPolygonMode(false);
    if (n > 0) toast.success(`${n} hexágonos seleccionados`);
    else toast.error("El polígono no cubrió hexágonos seleccionables");
  }, [polygonPoints, selectPolygon, toast, setPolygonMode, setPolygonPoints]);
  // Añade un vértice por COORDENADA (desde el buscador) y vuela ahí. Activa el
  // modo polígono para que se dibuje y se pueda aplicar.
  const addPolygonCoordinate = useCallback(
    (lng: number, lat: number) => {
      setPolygonMode(true);
      setPolygonPoints((pts) => [...pts, [lng, lat]]);
      setViewState((v) => clampViewState({ ...v, longitude: lng, latitude: lat }));
    },
    [clampViewState, setPolygonMode, setPolygonPoints, setViewState],
  );

  // Al SALIR de la fase de selección hacia una fase "congelada" (dimensiones,
  // características, informe), encuadrar la selección: centrar + zoom a una
  // resolución que muestre toda el área, para que no quede perdida en el mapa.
  const prevAccionRef = useRef(accion);
  useEffect(() => {
    const prev = prevAccionRef.current;
    prevAccionRef.current = accion;
    if (prev !== "seleccion-area" || accion === "seleccion-area") return;
    if (selectedHexes.size === 0) return;

    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    for (const h of selectedHexes) {
      const [lat, lng] = cellToLatLng(h);
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const pad = 1.6; // margen alrededor del área
    const zLng = Math.log2(360 / Math.max(0.01, (maxLng - minLng) * pad));
    const zLat = Math.log2(170 / Math.max(0.01, (maxLat - minLat) * pad));
    const zoom = Math.min(zLng, zLat);
    // Encuadre del mapa a la selección al salir de la fase de selección —
    // sincroniza el viewport (sistema externo) con el estado de la selección.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewState((v) =>
      clampViewState({
        ...v,
        longitude: (minLng + maxLng) / 2,
        latitude: (minLat + maxLat) / 2,
        zoom,
      }),
    );
  }, [accion, selectedHexes, clampViewState]);

  // Snapshot del mapa para el informe (sprint 3): compone TODOS los <canvas>
  // del contenedor (basemap MapLibre + capas deck/hexes) en uno solo y lo
  // cachea con SNAPSHOT_KEY. El informe lo muestra como <img> (screenshot real
  // del mapa, no un dibujo aparte). Porta el patrón de la demo previa; requiere
  // preserveDrawingBuffer en ambos canvas.
  const { saveToCache, clearCache } = useCachedImage();
  const captureSnapshot = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    // Ignora canvas de tamaño 0 (deck a veces expone uno transitorio en un
    // frame malo → provocaba "deck.gl: assertion failed" al leerlo).
    const all = Array.from(
      container.querySelectorAll<HTMLCanvasElement>("canvas"),
    ).filter((c) => c.width > 0 && c.height > 0);
    if (all.length === 0) return;
    // Componer en orden VISUAL, no de DOM: basemap (MapLibre) al fondo y las
    // capas de deck (hexes) ENCIMA. querySelectorAll ignora el z-index; si el
    // basemap opaco se dibuja al final, tapa los hexes (solo salía el fondo).
    const mapCanvas = container.querySelector<HTMLCanvasElement>(
      "canvas.maplibregl-canvas",
    );
    const base = mapCanvas ?? all[0];
    const ordered: HTMLCanvasElement[] = [
      ...(mapCanvas ? [mapCanvas] : []),
      ...all.filter((c) => c !== mapCanvas),
    ];
    // Cap de resolución: en pantallas retina el canvas del mapa es 2× → un PNG
    // enorme que luego hace lentísima la captura del informe (html2canvas). Se
    // reduce a un ancho máximo razonable manteniendo la relación de aspecto.
    const MAX_SNAPSHOT_W = 1400;
    const scaleDown = base.width > MAX_SNAPSHOT_W ? MAX_SNAPSHOT_W / base.width : 1;
    const composite = document.createElement("canvas");
    composite.width = Math.round(base.width * scaleDown);
    composite.height = Math.round(base.height * scaleDown);
    const ctx = composite.getContext("2d");
    if (!ctx) return;
    let drewOverlay = false;
    for (const c of ordered) {
      try {
        ctx.drawImage(c, 0, 0, composite.width, composite.height);
        if (c !== mapCanvas) drewOverlay = true;
      } catch {
        /* un canvas puede fallar en un frame concreto; se omite ese canvas */
      }
    }
    // Si no se pudo pintar la capa de deck (hexes), NO guardamos: evita dejar
    // en cache una captura "solo fondo" que luego se ve como imagen vieja.
    if (!drewOverlay) return;
    try {
      await saveToCache(composite.toDataURL("image/png"), SNAPSHOT_KEY);
    } catch {
      /* best-effort */
    }
  }, [saveToCache]);

  // Snapshot del informe: en fase de SELECCIÓN se limpia el cache (para que el
  // informe no muestre una captura anterior tras borrar/rehacer la selección);
  // al entrar al INFORME se captura el mapa ya reencuadrado (rAF + delay para
  // que deck termine de pintar tiles/heatmap antes del toDataURL).
  useEffect(() => {
    if (accion === "seleccion-area") {
      void clearCache(SNAPSHOT_KEY);
      return;
    }
    // Solo capturar con el heatmap efectivamente activo: evita el screenshot de
    // un mapa sin coloreo (y el "deck.gl: assertion failed" al leer un estado
    // en transición).
    if (accion !== "informe" || !heatmapActive) return;
    const id = setTimeout(() => {
      requestAnimationFrame(() => void captureSnapshot());
    }, 1200);
    return () => clearTimeout(id);
  }, [accion, heatmapActive, selectedHexes, activeDimension, captureSnapshot, clearCache]);

  // Al entrar al informe SIEMPRE debe haber una dimensión activa — el heatmap
  // no debe quedar apagado. Corrige el caso de volver al informe (desde otra
  // fase) y ver el área sin colorear.
  useEffect(() => {
    if (accion === "informe" && activeDimension === null) {
      setActiveDimension("general");
    }
  }, [accion, activeDimension, setActiveDimension]);

  // Limpiar el hover al cambiar de fase: en selección/dimensiones el grid es
  // pickable, así que `hoveredHex` podía quedar STALE (un hex fuera del área) y
  // el popup del informe / la leyenda de exclusión se mostraban con ese hex
  // viejo hasta mover el ratón. Reset → el popup solo reaparece al hover real.
  useEffect(() => {
    // Reset del hover al cambiar de fase (evita popup/leyenda con hex stale).
    /* eslint-disable react-hooks/set-state-in-effect */
    setHoveredHex(null);
    setHoverPos(null);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [accion]);

  // capa de cuadrícula con tiles — solo renderiza lo visible, cachea por tile.
  // Cuando el heatmap del informe está activo, oculto la malla entera para
  // no superponer bordes de hexágonos sobre el mapa de calor.
  // Fase B2: a zoom alejado hay miles de hexágonos pequeños en pantalla; dibujar
  // el borde de cada uno es costo de GPU/vértices que no aporta legibilidad a esa
  // escala. Umbral (no el zoom continuo) para que el memo de abajo solo recalcule
  // al CRUZAR el nivel, no en cada frame de zoom.
  const showHexBorders = viewState.zoom >= 7;
  // Malla gris CLICABLE: solo en selección de área y SOLO cuando ya se está lo bastante
  // cerca para seleccionar (res ≥ MIN_SELECTION_H3_RES, i.e. no `selectionZoomTooFar`).
  // Respeta la regla de "acércate para seleccionar" y las escalas de resolución: el
  // grid ya se dibuja a la res del zoom, así que la malla sale a la res correcta.
  const gridMeshVisible = canSelect && !selectionZoomTooFar;
  // isFlyingRef.current SOLO se lee dentro de onViewportLoad (callback de deck.gl
  // que corre DESPUÉS del render), no durante el render; el plugin react-hooks no
  // distingue el momento de ejecución y marca tanto el acceso como el ref en deps.
  // Se mantiene en deps por identidad estable (satisface exhaustive-deps) y se
  // desactiva react-hooks/refs en bloque (el disable de una línea no casa con el
  // punto donde el plugin reporta).
  /* eslint-disable react-hooks/refs */
  const gridTileLayer = useMemo(() => new TileLayer<HexCell>({
    // El id incluye `heatVersion`: al cambiar la variable de calor, el TileLayer se
    // remonta y refetchea los tiles con los nuevos valores (viridis).
    id: `colombia-grid-tiles-${heatVersion}`,
    visible: !heatmapActive,
    minZoom: 2,
    maxZoom: 14,
    tileSize: 512,
    // Más tiles retenidos en memoria del NAVEGADOR (no del servidor): menos
    // recomputar `polygonToCells`/`cellToBoundary` al volver a una zona ya vista.
    maxCacheSize: 128,
    maxRequests: 4,
    refinementStrategy: "best-available",
    onViewportLoad: () => {
      setHeatLoading(false); // #6: terminó el remonte por toggle de calor
      // Durante el slide del search, mantener el overlay visible hasta el
      // final del slide; el handler lo baja al terminar la fase 3.
      if (isFlyingRef.current) return;
      setIsTilesLoading(false);
    },
    getTileData: (tile) => {
      const { x, y, z } = tile.index;
      const res = zoomToH3Res(z);
      const [west, south, east, north] = tileToBBox(z, x, y);
      const latMargin = (north - south) * 0.1;
      const lngMargin = (east - west) * 0.1;
      // Sólo se calculan los cells del bbox del tile y se valida cada uno
      // con point-in-polygon contra COLOMBIA_POLYGONS. Sin cache global de
      // Colombia: filosofía "sólo lo visible" — ver ADR-014.
      const tilePolygon: [number, number][] = [
        [west - lngMargin, south - latMargin],
        [east + lngMargin, south - latMargin],
        [east + lngMargin, north + latMargin],
        [west - lngMargin, north + latMargin],
        [west - lngMargin, south - latMargin],
      ];
      const tileKey = `${z}/${x}/${y}`;
      // EXCLUIDOS: ya NO se piden por tile con `get_tile` (ese endpoint, a zoom bajo,
      // barría millones de filas por cada tile). Ahora la capa COMPLETA de excluidos
      // llega en UNA sola petición al montar el mapa (`fetchExcludedCells` →
      // bannedStore); aquí solo se lee con `isHexBanned`, sin tocar el backend.
      // CALOR (backend): capa de datos APARTE de la malla. Lee de caché (sync); si
      // no está, dispara el fetch en 2º plano (1 vez por tile) y programa UN solo
      // re-render diferido para colorear. Si el fetch falla, el calor "falla solo":
      // la malla ya quedó pintada. Template: `windValueForHex` (sin fetch).
      const heatVar = activeHeatRef.current;
      let heatByCell: Map<string, number> | null = null;
      if (heatVar && USE_BACKEND) {
        const ck = `${heatVar}:${tileKey}`;
        const cached = heatCacheRef.current.get(ck);
        if (cached) {
          heatByCell = cached;
        } else if (!heatInflightRef.current.has(ck)) {
          heatInflightRef.current.add(ck);
          fetchVariableCellsBBox(
            heatVar,
            {
              west: west - lngMargin,
              south: south - latMargin,
              east: east + lngMargin,
              north: north + latMargin,
            },
            res,
          )
            .then((real) => {
              if (real) heatCacheRef.current.set(ck, aggregateValuesToRes(real, res));
            })
            .catch(() => {}) // el calor falla solo; no rompe la malla
            .finally(() => {
              heatInflightRef.current.delete(ck);
              // UN solo re-render diferido: colorea los tiles ya pintados sin una
              // cascada de remounts (cada tile que termina reprograma el timer).
              if (heatBumpTimerRef.current) clearTimeout(heatBumpTimerRef.current);
              heatBumpTimerRef.current = setTimeout(() => setHeatVersion((v) => v + 1), 300);
            });
        }
      }
      const tileCells = polygonToCells(tilePolygon, res, true);
      const result: HexCell[] = [];
      for (const h of tileCells) {
        const [lat, lng] = cellToLatLng(h);
        if (!isInColombia(lat, lng)) continue;
        // `owned`: el hex pertenece a ESTE tile si su centro cae en el bbox
        // EXACTO (sin el margen del 10%). El margen hace que los tiles vecinos
        // repitan los hex del borde → con relleno translúcido eso duplicaba el
        // alpha en las costuras ("pilares" oscuros). Rellenamos solo los owned.
        const owned = lat >= south && lat < north && lng >= west && lng < east;
        // `banned` = excluido por dato (bannedStore, ya incluye los del backend)
        // o placeholder local. Se pinta con BORDE morado (BANNED_BORDER), no seleccionable.
        const banned = isHexBanned(h);
        let value: number | undefined;
        if (heatVar) {
          const v = USE_BACKEND
            ? heatByCell?.get(h)
            : windValueForHex(heatVar, h, null);
          if (v != null && v >= WIND_THRESHOLD) value = v;
        }
        result.push({ h, banned, owned, value });
      }
      return result as unknown as HexCell;
    },
    renderSubLayers: (props) => {
      const data = props.data as unknown as HexCell[] | null;
      if (!data || data.length === 0) return null;
      return new PolygonLayer<HexCell>({
        id: `${props.id}-grid`,
        data,
        getPolygon: (d) => cellToBoundary(d.h, true),
        // Relleno: prohibidos → gris sólido; con CALOR activo, cada hex se pinta
        // con `viridis(valor)` (mismo palette+alpha 51 que el heatmap del informe),
        // solo los `owned` para no duplicar alpha en las costuras; el resto sin
        // relleno (el BORDE es la malla normal). Ver `activeHeatVarId`.
        getFillColor: (d) => {
          // Excluido: SIEMPRE relleno morado viridis(0) (banda externa). Las capas
          // de variable pintan bandas concéntricas rellenas encima (más pequeñas).
          if (d.banned) return BANNED_FILL;
          if (d.value != null && d.owned) {
            const c = viridis(Math.max(0, Math.min(1, d.value)));
            return [c[0], c[1], c[2], HEAT_FILL_ALPHA];
          }
          return [0, 0, 0, 0];
        },
        // Malla hexagonal gris: SOLO cuando se puede seleccionar área y ya estás cerca
        // (`gridMeshVisible` = canSelect && res ≥ MIN_SELECTION_H3_RES) → ver las celdas
        // clicables a la res del zoom; en las demás fases/lejos las celdas normales NO
        // llevan borde (solo las EXCLUIDAS conservan su borde siempre). Petición cliente.
        getLineColor: (d) =>
          d.banned ? BANNED_BORDER : gridMeshVisible ? GRID_BORDER : [0, 0, 0, 0],
        getLineWidth: (d) => (d.banned ? 2 : gridMeshVisible ? 1 : 0),
        lineWidthMinPixels: 1,
        filled: true,
        // Fase B2: el trazo solo corre a zoom cercano (perf); ahí solo pinta el
        // borde de las excluidas (el resto es transparente → sin malla gris).
        stroked: showHexBorders || gridMeshVisible,
        // En informe SOLO el heatmap debe ser pickable. El grid usa resolución
        // por zoom (hexágonos grandes) y sus sublayers no heredan el
        // visible:false del TileLayer para el picking → el hover enganchaba un
        // hex enorme del grid en vez del hex fino pintado en el heatmap.
        pickable: !heatmapActive,
        // IMPRESCINDIBLE: el TileLayer CACHEA los sublayers por tile. Sin estos
        // updateTriggers, al pasar de "seleccion-area" a dimensiones/informe el
        // getLineColor/Width no se recalcula y la MALLA GRIS se queda pegada en los
        // tiles ya renderizados. Al depender de `gridMeshVisible`, se refresca.
        updateTriggers: {
          getFillColor: [heatmapActive, heatVersion],
          getLineColor: [gridMeshVisible],
          getLineWidth: [gridMeshVisible],
        },
      });
    },
  }), [heatmapActive, isFlyingRef, heatVersion, showHexBorders, gridMeshVisible]);
  /* eslint-enable react-hooks/refs */

  // Capa de borde del territorio colombiano (continente + archipiélago).
  // Pasa los polígonos sin relleno, solo contorno, para que el usuario vea hasta
  // dónde puede seleccionar en mar adentro e islas.
  const territoryBorderLayer = useMemo(() => new PolygonLayer<{ polygon: [number, number][] }>({
    id: "colombia-territory-border",
    data: COLOMBIA_POLYGONS.map((polygon) => ({ polygon })),
    getPolygon: (d) => d.polygon,
    getFillColor: [0, 0, 0, 0],
    getLineColor: TERRITORY_BORDER,
    getLineWidth: 2,
    lineWidthMinPixels: 1.5,
    lineWidthMaxPixels: 3,
    filled: false,
    stroked: true,
    pickable: false,
  }), []);

  // SOLO PARA DIBUJAR: normaliza los hex seleccionados a la MISMA resolución que
  // el grid muestra a este zoom. Sin esto, un hex elegido a res7 seguía pintándose
  // grande al acercar a res8 (se veía "encima" de sus hijos → selección anidada que
  // "persiste" al cambiar de escala). NO toca el grid (rendimiento intacto) ni el
  // set real `selectedHexes` (la consulta al backend sigue igual): solo el relleno.
  const displayRes = Math.max(0, Math.min(15, zoomToH3Res(viewState.zoom)));
  // Bbox del VIEWPORT (debounced) para acotar las capas de variable a lo VISIBLE →
  // el backend escanea el viewport, no el país entero (mató los scans de ~5 min que
  // apilaban los hilos). Se actualiza 400ms tras asentarse el paneo/zoom; las capas
  // refetchean con el nuevo bbox (y la caché por bbox redondeado evita refetch en
  // paneos chicos).
  const [viewBox, setViewBox] = useState<
    { west: number; south: number; east: number; north: number } | null
  >(null);
  const lastBoxKeyRef = useRef(""); // dedupe: evita re-render si el bbox redondeado no cambió
  useEffect(() => {
    const t = setTimeout(() => {
      const b = mapRef.current?.getMap?.()?.getBounds?.();
      if (!b) return;
      // Redondea HACIA AFUERA a una grilla fija de 0.15° (nunca recorta el
      // viewport real, solo lo extiende hasta el borde de la celda): paneos
      // cortos dentro de la misma celda producen el MISMO bbox exacto →
      // cache-hit 100% en el store de capas (`_layerStore`/`bboxKey`) sin
      // refetch, en vez de depender de que el bbox crudo coincida al redondear
      // (antes: Fase B1).
      const box = snapBboxOutward({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      });
      const k = `${box.west},${box.south},${box.east},${box.north}`;
      if (k === lastBoxKeyRef.current) return;
      lastBoxKeyRef.current = k;
      setViewBox(box);
    }, 400);
    return () => clearTimeout(t);
  }, [viewState]);
  // Presupuesto de hexágonos en pantalla (N): el mapa SIEMPRE pide ~N hexágonos
  // por petición de capas de variable, sin importar el zoom. Reemplaza la tabla
  // fija zoom→res para las consultas al backend (`/tiles/variable[s-bulk]`):
  // antes el área leída dependía solo del zoom, no de cuántos hexágonos caían
  // realmente en el viewport — eso permitía escaneos de cientos de miles de
  // filas y tumbaba `variables-bulk` a partir de ~10 peticiones concurrentes
  // (ver benchmark-carga-h3). Calibrar con `tools/loadtest.py` por servidor.
  // N = hexágonos resumidos en pantalla (cliente): ~50. El zoom pasa a la res
  // inferior fija en cuanto se superan → se ven siempre ~50 hex, más área a menor
  // resolución (la capa padre resume). Bulk responde normal con ~50 por vista.
  const HEX_SCREEN_BUDGET = 50;
  // Res de las CAPAS de variable (símbolos/catálogo) y del heatmap del informe:
  // se deriva del ÁREA REAL del viewport (viewBox), no del zoom — así una misma
  // resolución nunca escanea más de ~N hexágonos, independientemente de qué tan
  // alejado esté el zoom. Antes de tener el primer viewBox, cae a `displayRes`
  // (tabla por zoom) para no bloquear la primera carga.
  // Piso de resolución = 4: las vistas materializadas (resumen por parent) cubren
  // la escalera res4..res7 (migraciones 0019/0020); res4 es la resolución MÍNIMA que
  // usa el mapa (más alejado). Por debajo no hay MV ni se pide. El zoom-in (res 8,
  // bbox chico) cae a `stream_bbox` del dato nativo (liviano).
  const MV_MIN_RES = 4;
  const layerRes = viewBox
    ? Math.max(MV_MIN_RES, Math.min(8, resForHexBudget(viewBox, HEX_SCREEN_BUDGET)))
    : Math.max(MV_MIN_RES, Math.min(8, displayRes));
  // Contador de cargas de capas en vuelo → pill "Cargando capas del mapa…" (no
  // bloquea la vista, solo avisa arriba). >0 = hay un fetch de capas activo.
  const [layersLoading, setLayersLoading] = useState(0);
  const selectedArr = useMemo<HexCell[]>(() => {
    const norm = new Set<string>();
    for (const h of selectedHexes) {
      const r = getResolution(h);
      if (r === displayRes) norm.add(h);
      else if (r > displayRes) norm.add(cellToParent(h, displayRes));
      else for (const c of cellToChildren(h, displayRes)) norm.add(c);
    }
    return Array.from(norm, (h) => ({ h }));
  }, [selectedHexes, displayRes]);

  // Capa de seleccionados — relleno visible en seleccion/dimensiones/caracteristicas
  // (US03-AC12 punto 3). Se oculta cuando el heatmap del informe está activo
  // para no superponer el gris sobre la malla Viridis.
  // Heatmap multivariable definitivo vive en US06-HEAT (Informe), con
  // gradiente radial desde el centroide.
  const selectedLayer = useMemo(() => new PolygonLayer<HexCell>({
    id: "selected-hexes",
    visible: !heatmapActive,
    data: selectedArr,
    getPolygon: (d) => cellToBoundary(d.h, true),
    getFillColor: SELECTED_FILL,
    filled: true,
    stroked: false,
    pickable: false,
  }), [selectedArr, heatmapActive]);

  // Heatmap del informe (US06-HEAT) — ver useInformeHeatmapLayer.
  // US-FB3-03 (feedback item 8): el hook marca esta capa como la única
  // `pickable` durante el informe para que el tooltip por hexágono aparezca.
  const informeHeatmapLayer = useInformeHeatmapLayer(
    heatmapActive,
    selectedHexes,
    activeDimension,
    layerRes, // MISMA res que grid/capas → el heatmap se resume por zoom (no fijo res8)
  );

  // Datos reales por hex del backend (mismo fetch cacheado que el heatmap) para
  // que el tooltip de hover muestre scores/variables reales en modo API.
  const areaData = useAreaHexData(selectedHexes, heatmapActive);

  // #19: muesca de la leyenda viridis = idoneidad (%) del hex MENOS y MÁS apto de
  // la selección (igual que en el informe). Solo en modo informe (areaData cargado).
  const heatNotch = useMemo(() => {
    if (!areaData || areaData.size === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const info of areaData.values()) {
      const s = info.score_general;
      if (typeof s !== "number") continue;
      const pct = s * 100;
      if (pct < min) min = pct;
      if (pct > max) max = pct;
    }
    return min <= max ? { min, max } : null;
  }, [areaData]);

  // Símbolos informativos en el mapa (círculo + ícono) para variables con
  // "mostrar en mapa" (nodos, infra, áreas protegidas, resguardos). La leyenda
  // (abajo-izq) actúa como interruptor: por defecto todas apagadas. No depende
  // del menú de dimensiones. Datos/iconos TEMPLATE — ver `Utils/map/mapSymbols.ts`.
  // Arrancan TODAS apagadas para no saturar el mapa; el usuario enciende las
  // capas que quiera ver desde la leyenda "Capas del mapa".
  const [activeSymbols, setActiveSymbols] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleSymbol = useCallback((id: string) => {
    setActiveSymbols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  // Toggle desde la leyenda "Capas del mapa" (solo capas de área/punto —
  // multi-selección). El viento ya no se togglea aquí (vive en el desplegable
  // del Informe), así que este handler solo enciende/apaga símbolos.
  const handleSymbolToggle = toggleSymbol;
  // En DIMENSIONES el menú "Capas del mapa" controla la VISIBILIDAD en el mapa,
  // NO el estado de la variable: mostrar/ocultar una capa NUNCA toca su switch
  // (las de modelo son obligatorias y no deben romperse).
  // Modelo OPT-IN: TODAS las capas arrancan APAGADAS (set vacío) y el usuario
  // enciende las que quiera. Antes se sembraba un set de "ocultas" solo con las
  // curadas no-calor → las variables GENÉRICAS de catálogo y las de CALOR se
  // colaban ENCENDIDAS por defecto (bug: deben estar inactivas). Ahora `shownLayers`
  // guarda SOLO las que el usuario prendió. (Informe también arranca off vía
  // `activeSymbols`.)
  // "Ver en el mapa" vive en VariablesContext (`shownOnMap`/`toggleShownOnMap`): lo
  // controla el 2º switch de cada variable en la card de Dimensiones (y el menú de
  // capas). Opt-in, independiente de la selección del modelo (las obligatorias
  // también se pueden mostrar). La lógica de "un solo calor a la vez" vive en el
  // contexto. `shownLayers` es un alias local para no renombrar todos los usos.
  const shownLayers = shownOnMap;
  const toggleDimLayer = toggleShownOnMap;
  // Variables con "ver en mapa" desactivado en admin (US08-01): sus símbolos se
  // ocultan de la leyenda y del mapa. Semilla vacía → nada oculto por defecto.
  const [mapDisabledIds, setMapDisabledIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let alive = true;
    fetchMapDisabledIds()
      .then((s) => alive && setMapDisabledIds(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Naturaleza mar/tierra del área seleccionada → filtra en el menú de capas las
  // variables que no aplican (p.ej. pastos marinos no sale si la selección es tierra).
  const mapNature = useMemo(
    () => (USE_API_EMPLAZAMIENTO ? selectionNature(selectedHexes) : "mixta"),
    [selectedHexes],
  );

  // Celdas res8 por capa de variable activa (V0 "verse en el mapa"): se cargan
  // desde el seam `mapLayerData` (placeholder hoy → `/api/tiles/variable` con la
  // máster). Se pintan como hexágonos res8: `area` relleno suave, `heat` viridis
  // + umbral. Ver contrato en memoria `map-res8-contract`.
  const [symbolCells, setSymbolCells] = useState<Record<string, MapLayerCell[]>>(
    {},
  );

  // Blink SEGURO de los iconos de capa: alterna la opacidad de los IconLayer.
  // GATE en `mapReady`: la causa del crash anterior era actualizar el IconLayer
  // antes de que el device (GPU) estuviera listo (`device.limits undefined`);
  // arrancar el intervalo solo tras `mapReady` lo evita. Solo con capas visibles.
  // #6: se eliminó el blink de iconos (parpadeo a 800 ms) — en la fase de baja
  // opacidad los iconos se veían "negros". Ahora opacidad constante (ver IconLayer).
  // Capas de variable EFECTIVAS (las que se pintan):
  //  - Informe: las controla el menú "Capas del mapa" (`activeSymbols`).
  //  - Dimensiones: una capa se pinta solo si la variable está activa (switch) Y
  //    el usuario la PRENDIÓ en el menú de capas (`shownLayers`, opt-in). Así nada
  //    arranca encendido y mostrar/ocultar no toca el switch (no rompe obligatorias).
  const effectiveSymbols = useMemo(
    () =>
      accion === "dimensiones"
        ? new Set([...activeVariables].filter((id) => shownLayers.has(id)))
        : activeSymbols,
    [accion, activeVariables, shownLayers, activeSymbols],
  );
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController(); // aborta el bulk en vuelo al cambiar capas / salir (#24)
    // En backend, espera a tener el bbox del viewport antes de pedir (si no, la 1ª
    // carga pediría el país entero → el scan de 5 min que estamos matando).
    if (USE_BACKEND && !viewBox) return;
    // Solo las variables de ÁREA cargan hex de cobertura; el viento (`heat`) es
    // un mapa de calor que colorea los hex del grid (no un set propio).
    const wanted = MAP_SYMBOLS.filter(
      (s) =>
        s.kind !== "heat" &&
        effectiveSymbols.has(s.variableId) &&
        !mapDisabledIds.has(s.variableId) &&
        variableAppliesToNatureById(s.variableId, mapNature), // filtro mar/tierra
    );
    // Sin setState SÍNCRONO en el effect (regla React Compiler): el caso vacío se
    // resuelve por el camino async (bulk con [] → vacío → setSymbolCells({})).
    const hasWork = wanted.length > 0;
    // setState fuera del cuerpo del effect (regla React Compiler): en un microtask.
    // #19: el contador de "cargando capas" se desbalanceaba (incrementaba pero al
    // abortar/cambiar deps NO decrementaba por el guard `alive`) → el pill de
    // "cargando mapa" se quedaba pegado aunque todo hubiera resuelto. Ahora inc/dec
    // se atan a `counted`: si llegó a incrementar, SIEMPRE decrementa al terminar.
    let counted = false;
    if (hasWork)
      queueMicrotask(() => {
        if (alive) {
          counted = true;
          setLayersLoading((n) => n + 1);
        }
      });
    const done = () => {
      if (counted) setLayersLoading((n) => Math.max(0, n - 1));
    };
    if (USE_BACKEND) {
      // Por variable vía `/tiles/variable` (el camino del CALOR, que sí funciona) —
      // ya NO `variables-bulk`. Cada petición acota el bbox+res; `fetchWindCells`
      // cachea por scope, así no se apilan scans.
      Promise.all(
        wanted.map(async (s) => {
          const cm = await fetchWindCells(s.variableId, viewBox ?? undefined, layerRes);
          return [s.variableId, cm ? Array.from(cm, ([h, value]) => ({ h, value })) : []] as [string, MapLayerCell[]];
        }),
      )
        .then((pairs) => {
          if (alive) setSymbolCells(Object.fromEntries(pairs));
        })
        .catch(() => {})
        .finally(done);
    } else {
      // Template: placeholder por variable (síncrono, sin servidor).
      Promise.all(
        wanted.map(async (s) => [s.variableId, await fetchMapLayerCells(s)] as [string, MapLayerCell[]]),
      )
        .then((pairs) => {
          if (alive) setSymbolCells(Object.fromEntries(pairs));
        })
        .catch(() => {})
        .finally(done);
    }
    return () => {
      alive = false;
      ctrl.abort(); // mata el bulk en vuelo (no apilar scans; respiro al back)
    };
  }, [effectiveSymbols, mapDisabledIds, mapNature, layerRes, viewBox]);

  // Orden GLOBAL de las capas de variable que pintan hex (zonas de símbolo primero,
  // luego catálogo) → cada una un ANILLO concéntrico (coverage decreciente). Así, en
  // `symbolLayers` ahora SOLO trae las REDES de puntos curadas (`point`). El ÁREA
  // (anidada) y los ICONOS (pines) de TODAS las capas (curadas + genéricas) se arman
  // en `catalogLayers` (UNIFICADO) → todas usan el mismo mecanismo y se funden entre
  // sí (nada queda con el "mecanismo viejo").
  const symbolLayers = useMemo(() => {
    const bands = MAP_SYMBOLS.filter(
      (s) =>
        s.kind === "point" &&
        effectiveSymbols.has(s.variableId) &&
        !mapDisabledIds.has(s.variableId) &&
        variableAppliesToNatureById(s.variableId, mapNature),
    ).map(
      (s) =>
        new PathLayer<SymbolPath>({
          id: `map-net-${s.variableId}`,
          data: symbolPaths(s),
          getPath: (d) => d.path,
          getColor: (d) => d.color,
          getWidth: 2,
          widthUnits: "pixels",
          capRounded: true,
          jointRounded: true,
          pickable: false,
          parameters: { depthCompare: "always" },
        }),
    );
    return {
      bands,
      icons: [] as IconLayer<{ lng: number; lat: number }>[],
    };
  }, [effectiveSymbols, mapDisabledIds, mapNature]);

  // ── N1a-mapa 2b: capas GENÉRICAS de catálogo ────────────────────────────────
  // Variables enMapa (área/interconectado, NO calor) que NO están en la lista
  // curada `MAP_SYMBOLS` → capa aislada: hexes REALES del backend coloreados con
  // el color de la variable + icono asignado en admin. Aditivo: no toca el
  // pipeline curado. `calor` va por el heatmap (no aquí). FUENTE ÚNICA compartida
  // con la modal de capas (`genericMapVariables`) → mismo predicado (incluye el
  // filtro mar/tierra), así mapa y modal no divergen.
  // `calor` solo entra en Dimensiones (en Informe va por su desplegable).
  const extraMapVars = useMemo(
    () =>
      genericMapVariables(
        effectiveSymbols,
        mapDisabledIds,
        mapNature,
        accion === "dimensiones",
      ),
    [effectiveSymbols, mapDisabledIds, mapNature, accion],
  );

  const [extraCells, setExtraCells] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController(); // aborta el bulk en vuelo al cambiar capas / salir (#24)
    // En backend, espera al bbox del viewport (no pedir el país entero en la 1ª carga).
    if (USE_BACKEND && !viewBox) return;
    // `calor` no usa celdas de área (colorea la rejilla) → no se fetchea aquí.
    const vars = extraMapVars.filter((x) => x.kind !== "calor");
    // Sin setState SÍNCRONO (regla React Compiler): el caso vacío se resuelve por el
    // camino async (bulk con [] → vacío → setExtraCells({})).
    const hasWork = vars.length > 0;
    // setState fuera del cuerpo del effect (regla React Compiler): en un microtask.
    // #19: el contador de "cargando capas" se desbalanceaba (incrementaba pero al
    // abortar/cambiar deps NO decrementaba por el guard `alive`) → el pill de
    // "cargando mapa" se quedaba pegado aunque todo hubiera resuelto. Ahora inc/dec
    // se atan a `counted`: si llegó a incrementar, SIEMPRE decrementa al terminar.
    let counted = false;
    if (hasWork)
      queueMicrotask(() => {
        if (alive) {
          counted = true;
          setLayersLoading((n) => n + 1);
        }
      });
    const done = () => {
      if (counted) setLayersLoading((n) => Math.max(0, n - 1));
    };
    if (USE_BACKEND) {
      // BULK: una sola petición para todas las capas de catálogo (1 scan del bbox).
      // Por variable vía `/tiles/variable` (camino del calor), NO `variables-bulk`.
      // Para `area` solo interesa la PRESENCIA (claves del mapa de valores).
      Promise.all(
        vars.map(async (x) => {
          const m = await fetchWindCells(x.id, viewBox ?? undefined, layerRes);
          return [x.id, [...(m?.keys() ?? [])]] as [string, string[]];
        }),
      )
        .then((pairs) => {
          if (alive) setExtraCells(Object.fromEntries(pairs));
        })
        .catch(() => {})
        .finally(done);
    } else {
      // Template: placeholder por variable.
      Promise.all(vars.map(async (x) => [x.id, await fetchCatalogCells(x.id)] as [string, string[]]))
        .then((pairs) => alive && setExtraCells(Object.fromEntries(pairs)))
        .catch(() => {})
        .finally(done);
    }
    return () => {
      alive = false;
      ctrl.abort(); // mata el bulk en vuelo (no apilar scans; respiro al back)
    };
  }, [extraMapVars, layerRes, viewBox]);

  // ── ESCALA DE COLOR (choropleth por cuantiles) — informativas continuas ──────
  // Capa SEPARADA y ADITIVA: NO toca el render de `area`/`calor`. Trae valores por
  // `/tiles/variable` (como el calor, SIN variables-bulk) y los cortes de cuantil
  // del backend (`/tiles/variable-quantiles`). En template, campo placeholder
  // (`windValueForHex`) + cortes uniformes. Las `escala` se EXCLUYEN del path de
  // `area` de abajo (no se dibujan dos veces).
  const [escalaData, setEscalaData] = useState<Record<string, Map<string, number>>>({});
  const [escalaMeta, setEscalaMeta] = useState<
    Record<string, { cuts: number[]; min: number; max: number }>
  >({});
  useEffect(() => {
    let alive = true;
    if (USE_BACKEND && !viewBox) return;
    const vars = extraMapVars.filter((x) => x.kind === "escala");
    if (vars.length === 0) return;
    if (USE_BACKEND) {
      Promise.all(
        vars.map(async (x) => [x.id, (await fetchWindCells(x.id, viewBox ?? undefined, layerRes)) ?? new Map<string, number>()] as const),
      )
        .then((pairs) => alive && setEscalaData(Object.fromEntries(pairs)))
        .catch(() => {});
      for (const x of vars) {
        fetchVariableQuantiles(x.id).then(
          (q) => alive && q && setEscalaMeta((prev) => ({ ...prev, [x.id]: q })),
        );
      }
    }
    return () => {
      alive = false;
    };
  }, [extraMapVars, layerRes, viewBox]);

  const escalaLayers = useMemo(() => {
    const out: (
      | PolygonLayer<{ h: string; value: number }>
      | PolygonLayer<{ rings: number[][][] }>
    )[] = [];
    for (const x of extraMapVars) {
      if (x.kind !== "escala") continue;
      const color = safeColor(mapComponent(x.id).color);
      let data: { h: string; value: number }[] = [];
      if (USE_BACKEND) {
        const m = escalaData[x.id];
        if (m) data = [...m.entries()].map(([h, value]) => ({ h, value }));
      } else if (viewBox) {
        const poly: [number, number][] = [
          [viewBox.west, viewBox.south],
          [viewBox.east, viewBox.south],
          [viewBox.east, viewBox.north],
          [viewBox.west, viewBox.north],
        ];
        for (const h of polygonToCells(poly, layerRes, true)) {
          const [lat, lng] = cellToLatLng(h);
          if (!isInColombia(lat, lng)) continue;
          // Campo REGIONAL (no corredores de viento): divide Colombia por zonas de
          // color, como el choropleth real (mapasocial). Ver `regionalTemplateValue`.
          data.push({ h, value: regionalTemplateValue(lat, lng) });
        }
      }
      if (!data.length) continue;
      const cuts = escalaMeta[x.id]?.cuts ?? [0.2, 0.4, 0.6, 0.8];
      const ramp = rampForColor(color, 5);
      const bandOf = (v: number) => Math.min(quantileBandIndex(v, cuts), ramp.length - 1);
      const bandByHex = new Map(data.map((d) => [d.h, bandOf(d.value)]));

      // Relleno con la MISMA transparencia que el calor (HEAT_FILL_ALPHA): lo que
      // diferencia las bandas ahora son los TONOS distintos de la ramp + el borde por
      // área, no la opacidad (petición cliente: "ligeramente más transparente").
      out.push(
        new PolygonLayer<{ h: string; value: number }>({
          id: `escala-${x.id}`,
          data,
          getPolygon: (d) => cellToBoundary(d.h, true),
          getFillColor: (d) => {
            const c = ramp[bandByHex.get(d.h) ?? 0];
            return [c[0], c[1], c[2], HEAT_FILL_ALPHA];
          },
          filled: true,
          stroked: false,
          pickable: false,
          updateTriggers: { getFillColor: [cuts, color] },
        }),
      );

      // BORDE POR ÁREA: disuelve los hexes de CADA cuartil en el contorno de su UNIÓN
      // (cellsToMultiPolygon) y dibuja solo esa frontera → una línea alrededor de TODA
      // la zona del cuartil, no cada hexágono. Color contrastante con el relleno.
      for (let b = 0; b < ramp.length; b++) {
        const bandHexes = data.filter((d) => bandByHex.get(d.h) === b).map((d) => d.h);
        if (bandHexes.length === 0) continue;
        let polys: number[][][][];
        try {
          polys = cellsToMultiPolygon(bandHexes, true) as number[][][][];
        } catch {
          continue;
        }
        // Borde SÓLIDO y MUY BRILLANTE (tono puro, opaco) → los límites de cada área
        // contrastan nítido sobre el relleno semitransparente (petición cliente).
        const bc = vividBorder(ramp[b]);
        out.push(
          new PolygonLayer<{ rings: number[][][] }>({
            id: `escala-${x.id}-border-b${b}`,
            data: polys.map((p) => ({ rings: p })),
            getPolygon: (d) => d.rings,
            filled: false,
            stroked: true,
            getLineColor: [bc[0], bc[1], bc[2], 255],
            getLineWidth: 2.2,
            lineWidthUnits: "pixels",
            lineWidthMinPixels: 1.5,
            pickable: false,
            parameters: { depthCompare: "always" },
          }),
        );
      }
    }
    return out;
  }, [extraMapVars, escalaData, escalaMeta, viewBox, layerRes]);

  // ids de las variables de ESCALA activas → leyenda (bandas + rangos por cuantiles).
  const escalaVarIds = useMemo(
    () => extraMapVars.filter((x) => x.kind === "escala").map((x) => x.id),
    [extraMapVars],
  );

  // Sets de hex por variable activa (símbolos + catálogo) para lookup O(1) en el
  // hover → tooltip de variable (nombre+descripción). Se recalcula solo al cambiar
  // las celdas (no en cada hover).
  const layerHexSets = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const [id, cells] of Object.entries(symbolCells)) {
      m.set(id, new Set(cells.map((c) => c.h)));
    }
    for (const [id, cells] of Object.entries(extraCells)) {
      const s = m.get(id) ?? new Set<string>();
      for (const h of cells) s.add(h);
      m.set(id, s);
    }
    return m;
  }, [symbolCells, extraCells]);

  // Variables activas que cubren un hex (para el tooltip de hover). Las celdas están
  // a `layerRes` (resumen de padres) → si el hex es más fino, se compara su padre.
  const variablesAtHex = useCallback(
    (hex: string | null): { id: string; label: string; description: string }[] => {
      if (!hex) return [];
      const parent = getResolution(hex) > layerRes ? cellToParent(hex, layerRes) : hex;
      const out: { id: string; label: string; description: string }[] = [];
      for (const [id, set] of layerHexSets) {
        if (set.has(hex) || set.has(parent)) {
          const v = getVariableById(id);
          if (v) out.push({ id, label: v.label, description: v.description });
        }
      }
      return out;
    },
    [layerHexSets, layerRes],
  );

  // Variable de CALOR activa (la primera): su valor por hex COLOREA la rejilla del
  // grid como heatmap viridis (resumen de padres por zoom, `gridTileLayer`). El
  // heatmap muestra UNA variable a la vez, como el desplegable del informe.
  const activeHeatVarId = useMemo(
    () => extraMapVars.find((x) => x.kind === "calor")?.id ?? null,
    [extraMapVars],
  );
  // Sincroniza el ref que lee el grid + remonta el TileLayer (bump de versión)
  // cuando cambia la variable de calor activa → refetch con los nuevos valores.
  useEffect(() => {
    if (activeHeatRef.current === activeHeatVarId) return;
    activeHeatRef.current = activeHeatVarId;
    setHeatVersion((n) => n + 1);
    setHeatLoading(true); // #6: pill "cargando mapa" mientras el grid remonta
  }, [activeHeatVarId]);

  // Centroide del área seleccionada — para que las capas `interconectado` tracen
  // una línea desde el centro del área a cada punto (además de la red vecinal).
  const selectionCenter = useMemo(() => {
    if (selectedHexes.size === 0) return null;
    let sLat = 0;
    let sLng = 0;
    for (const h of selectedHexes) {
      const [lat, lng] = cellToLatLng(h);
      sLat += lat;
      sLng += lng;
    }
    return { lat: sLat / selectedHexes.size, lng: sLng / selectedHexes.size };
  }, [selectedHexes]);

  // PINTADO UNIFICADO de todas las capas de variable (CURADAS + GENÉRICAS): mismo
  // mecanismo para todas → nada usa "el viejo". Áreas con ANIDADO concéntrico
  // (coverByHex global), iconos = PIN por área FUNDIDOS por hex (compuesto si varias
  // coinciden), y redes `interconectado`. Así curadas y genéricas también anidan y
  // sus pines se funden entre sí. (`symbolLayers` ya solo trae las redes de puntos.)
  const catalogLayers = useMemo(() => {
    type Area = {
      id: string;
      color: string;
      hexes: string[];
      interconnect: boolean;
    };
    const areas: Area[] = [];
    // Curadas de tipo `zone`.
    for (const s of MAP_SYMBOLS) {
      if (s.kind !== "zone") continue;
      if (!effectiveSymbols.has(s.variableId) || mapDisabledIds.has(s.variableId))
        continue;
      if (!variableAppliesToNatureById(s.variableId, mapNature)) continue;
      const hexes = summarizeCells(
        (symbolCells[s.variableId] ?? []).map((c) => c.h),
        layerRes,
      );
      if (hexes.length)
        areas.push({
          id: s.variableId,
          color: safeColor(mapComponent(s.variableId).color),
          hexes,
          interconnect: false,
        });
    }
    // Genéricas de catálogo (area/interconectado; el calor va por el grid).
    for (const { id, kind } of extraMapVars) {
      if (kind === "calor" || kind === "escala") continue; // escala → capa aparte (choropleth)
      const hexes = summarizeCells(extraCells[id] ?? [], layerRes);
      if (hexes.length)
        areas.push({
          id,
          color: safeColor(mapComponent(id).color),
          hexes,
          interconnect: kind === "interconectado",
        });
    }

    // hex → áreas que lo cubren (orden de pintado) → RANK para el anidado.
    const coverByHex = new Map<string, string[]>();
    for (const a of areas)
      for (const h of a.hexes) {
        const arr = coverByHex.get(h);
        if (arr) arr.push(a.id);
        else coverByHex.set(h, [a.id]);
      }

    const bands: (
      | H3HexagonLayer<{ h: string }>
      | PathLayer<{ path: [number, number][] }>
    )[] = [];
    // FILL anidado (transparente + borde del color fuerte → la yema se ve por el
    // contorno concéntrico sin ennegrecer al apilar).
    for (const a of areas) {
      const [br, bg, bb] = hexToRgb(a.color);
      const byRank = new Map<number, string[]>();
      for (const h of a.hexes) {
        const rank = Math.min(
          coverByHex.get(h)?.indexOf(a.id) ?? 0,
          AREA_COVERAGE.length - 1,
        );
        const g = byRank.get(rank);
        if (g) g.push(h);
        else byRank.set(rank, [h]);
      }
      for (const [rank, hexes] of byRank) {
        bands.push(
          new H3HexagonLayer<{ h: string }>({
            id: `area-${a.id}-r${rank}`,
            data: hexes.map((h) => ({ h })),
            getHexagon: (d) => d.h,
            coverage: AREA_COVERAGE[rank],
            extruded: false,
            stroked: true,
            filled: true,
            getFillColor: [br, bg, bb, rank === 0 ? 45 : 70],
            getLineColor: [br, bg, bb, 255],
            getLineWidth: 1.8,
            lineWidthUnits: "pixels",
            lineWidthMinPixels: 1.5,
            pickable: false,
            updateTriggers: {
              getFillColor: [a.color, rank],
              getLineColor: [a.color],
            },
          }),
        );
      }
    }
    // `interconectado`: red vecino-más-cercano + línea al centro del área.
    for (const a of areas) {
      if (!a.interconnect) continue;
      const step = Math.max(1, Math.ceil(a.hexes.length / 12));
      const pts = a.hexes
        .filter((_, i) => i % step === 0)
        .slice(0, 12)
        .map((h) => {
          const [lat, lng] = cellToLatLng(h);
          return { lng, lat };
        });
      if (pts.length < 2) continue;
      const [br, bg, bb] = hexToRgb(a.color);
      const edges = nearestNeighborEdges(pts);
      if (selectionCenter)
        for (const p of pts)
          edges.push({
            path: [
              [selectionCenter.lng, selectionCenter.lat],
              [p.lng, p.lat],
            ],
          });
      bands.push(
        new PathLayer<{ path: [number, number][] }>({
          id: `net-${a.id}`,
          data: edges,
          getPath: (d) => d.path,
          getColor: () => [br, bg, bb, 170],
          getWidth: 2,
          widthUnits: "pixels",
          capRounded: true,
          jointRounded: true,
          pickable: false,
          parameters: { depthCompare: "always" },
        }),
      );
    }

    // ICONOS: pin por ÁREA (clúster), FUNDIDOS por hex (curadas + genéricas + las
    // curadas `point`). Un pin simple o de cabeza ancha (varias) por hex. Una sola
    // IconLayer con icono compuesto por dato.
    const iconByHex = new Map<string, string[]>();
    const addIconsFor = (variableId: string, hexes: string[]) => {
      for (const comp of areaClusters(hexes)) {
        const h = clusterAnchor(comp);
        const arr = iconByHex.get(h);
        if (arr) arr.push(variableId);
        else iconByHex.set(h, [variableId]);
      }
    };
    for (const a of areas) addIconsFor(a.id, a.hexes);
    // Curadas `point` (nodos, vial, portuaria): también llevan icono (pin).
    for (const s of MAP_SYMBOLS) {
      if (s.kind !== "point") continue;
      if (!effectiveSymbols.has(s.variableId) || mapDisabledIds.has(s.variableId))
        continue;
      if (!variableAppliesToNatureById(s.variableId, mapNature)) continue;
      const hexes = summarizeCells(
        (symbolCells[s.variableId] ?? []).map((c) => c.h),
        layerRes,
      );
      if (hexes.length) addIconsFor(s.variableId, hexes);
    }
    const iconData = [...iconByHex.entries()].map(([h, ids]) => {
      const [lat, lng] = cellToLatLng(h);
      const spec = compositePin(
        ids.map((id) => {
          const c = mapComponent(id);
          return { iconKey: c.icon, color: c.color };
        }),
      );
      return { lng, lat, ...spec };
    });
    const icons = [
      new IconLayer<(typeof iconData)[number]>({
        id: "map-pins",
        data: iconData,
        getPosition: (d) => [d.lng, d.lat],
        getIcon: (d) => ({
          id: d.id,
          url: d.url,
          width: d.width,
          height: d.height,
          anchorX: d.anchorX,
          anchorY: d.anchorY,
          mask: false,
        }),
        getSize: (d) => d.height,
        sizeUnits: "pixels",
        opacity: 1,
        pickable: false,
        parameters: { depthCompare: "always" },
      }),
    ];

    return { bands, icons };
  }, [
    extraMapVars,
    extraCells,
    selectionCenter,
    displayRes,
    layerRes,
    effectiveSymbols,
    mapDisabledIds,
    mapNature,
    symbolCells,
  ]);

  // Dibujo del POLÍGONO en curso (US03-04): vértices (puntos) + contorno. Se
  // materializa en hexágonos al "Aplicar" (ver `applyPolygon`).
  const polygonDrawLayers = useMemo(() => {
    if (polygonPoints.length === 0) return [];
    const out: (PathLayer | ScatterplotLayer)[] = [];
    if (polygonPoints.length >= 2) {
      const path =
        polygonPoints.length >= 3
          ? [...polygonPoints, polygonPoints[0]]
          : polygonPoints;
      out.push(
        new PathLayer<{ path: [number, number][] }>({
          id: "polygon-draw-path",
          data: [{ path }],
          getPath: (d) => d.path,
          getColor: [22, 81, 112, 220],
          getWidth: 2,
          widthUnits: "pixels",
          pickable: false,
          parameters: { depthCompare: "always" },
        }),
      );
    }
    out.push(
      new ScatterplotLayer<[number, number]>({
        id: "polygon-draw-points",
        data: polygonPoints,
        getPosition: (d) => d,
        getRadius: 5,
        radiusUnits: "pixels",
        getFillColor: [22, 81, 112, 255],
        getLineColor: [255, 255, 255, 255],
        lineWidthUnits: "pixels",
        getLineWidth: 1.5,
        stroked: true,
        pickable: false,
        parameters: { depthCompare: "always" },
      }),
    );
    return out;
  }, [polygonPoints]);

  // Bordes de la selección — comportamiento condicional por fase:
  // - En "seleccion-area": cada hex tiene su borde completo (grid de selección)
  // - En otras fases: sólo el contorno exterior (perímetro) del conjunto, usando
  //   `cellsToMultiPolygon` para fusionar bordes contiguos en una sola línea
  const selectedBordersLayer = useMemo(() => {
    if (selectedArr.length === 0) return null;
    if (canSelect) {
      return new PolygonLayer<HexCell>({
        id: "selected-hex-borders",
        data: selectedArr,
        getPolygon: (d) => cellToBoundary(d.h, true),
        getLineColor: SELECTED_BORDER,
        getLineWidth: 1,
        lineWidthMinPixels: 1.5,
        filled: false,
        stroked: true,
        pickable: false,
      });
    }
    // Fuera de selección: outline exterior del conjunto fusionado
    const polygons = cellsToMultiPolygon(
      selectedArr.map((c) => c.h),
      true,
    );
    const rings = polygons.flatMap((p) =>
      p.map((ring) => ({ polygon: ring as [number, number][] })),
    );
    return new PolygonLayer<{ polygon: [number, number][] }>({
      id: "selected-outline",
      data: rings,
      getPolygon: (d) => d.polygon,
      getLineColor: SELECTED_BORDER,
      getLineWidth: 2,
      lineWidthMinPixels: 2,
      filled: false,
      stroked: true,
      pickable: false,
    });
    // `heatmapActive` en deps: aunque el contenido del contorno no dependa de
    // él, forzamos una INSTANCIA de capa nueva al cambiar de fase (informe ↔
    // otras). Sin esto, la memo reutiliza la misma instancia entre fases y
    // deck.gl assertaba al recibir una capa ya finalizada (rompía el render →
    // heatmap despintado al volver a informe).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dep intencional
  }, [selectedArr, canSelect, heatmapActive]);

  // capa de hover — relleno gris transparente del hex bajo el cursor.
  // Sólo en fase "seleccion-area"; en otras fases no hay interacción que sugerir.
  const hoverFillLayer = useMemo(() => {
    // Sin hover cuando el zoom es demasiado lejano (nada seleccionable) ni
    // sobre zonas prohibidas — así el hover sólo sugiere lo que sí es clicable.
    if (!canSelect || !hoveredHex || isMobile || selectionZoomTooFar) return null;
    if (isHexBanned(hoveredHex)) return null;
    return new PolygonLayer<HexCell>({
      id: "hover-fill",
      data: [{ h: hoveredHex }],
      getPolygon: (d) => cellToBoundary(d.h, true),
      getFillColor: HOVER_FILL,
      getLineColor: HOVER_BORDER,
      getLineWidth: 1,
      lineWidthMinPixels: 2,
      filled: true,
      stroked: true,
      pickable: false,
    });
  }, [canSelect, hoveredHex, isMobile, selectionZoomTooFar]);

  // El "+" en el hex hovered se removió: el `TextLayer` recreado por cada
  // cambio de hoveredHex disparaba un race en luma.gl
  // (`getUniformBlockIndex: Argument 1 is not an object`). El `hoverFillLayer`
  // de arriba (fill gris) sigue siendo el feedback de hover. Si se necesita
  // reintroducir el "+", usar PolygonLayer con dos rectángulos cruzados o
  // un IconLayer con SVG inline en vez de TextLayer.

  const zoomIn = () => setViewState((v) => clampViewState({ ...v, zoom: v.zoom + 1 }));
  const zoomOut = () => setViewState((v) => clampViewState({ ...v, zoom: v.zoom - 1 }));

  const hasSelection = selectedHexes.size > 0;

  // Zoom a la selección: fit view al bounding box de los hexes
  // seleccionados. El bbox se calcula sobre los vértices reales de cada hex
  // (cellToBoundary en formato GeoJSON [lng, lat]) y WebMercatorViewport.fitBounds
  // deriva center+zoom; se clampa a los límites/zoom permitidos del mapa.
  const zoomToSelection = useCallback(() => {
    if (selectedHexes.size === 0) return;
    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    for (const h of selectedHexes) {
      for (const [lng, lat] of cellToBoundary(h, true)) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    const el = containerRef.current;
    const width = el?.clientWidth || 800;
    const height = el?.clientHeight || 600;
    try {
      const { longitude, latitude, zoom } = new WebMercatorViewport({
        width,
        height,
      }).fitBounds(
        [[minLng, minLat], [maxLng, maxLat]],
        { padding: 80 },
      );
      setViewState((v) => clampViewState({ ...v, longitude, latitude, zoom }));
    } catch {
      // Fallback si fitBounds no puede resolver (p.ej. width/height 0):
      // centrar en el punto medio del bbox conservando el zoom actual.
      setViewState((v) =>
        clampViewState({
          ...v,
          longitude: (minLng + maxLng) / 2,
          latitude: (minLat + maxLat) / 2,
        }),
      );
    }
  }, [selectedHexes, clampViewState]);

  // Enfoque bajo demanda (misma acción que el botón de enfoque): al abrir un
  // informe guardado desde el histórico, `requestMapFocus()` incrementa
  // `focusNonce` y aquí se reencuadra la selección. Así el mapa (y la captura
  // del informe/PDF, que ocurre después) muestran la zona correcta y no la
  // localización anterior. Guard por ref → solo dispara cuando cambia el nonce.
  const focusNonceRef = useRef(focusNonce);
  useEffect(() => {
    if (focusNonce === focusNonceRef.current) return;
    focusNonceRef.current = focusNonce;
    if (selectedHexes.size === 0) return;
    const id = requestAnimationFrame(() => zoomToSelection());
    return () => cancelAnimationFrame(id);
  }, [focusNonce, selectedHexes, zoomToSelection]);

  // Al ENTRAR al informe, reencuadra al ÁREA seleccionada antes de la captura del
  // snapshot: la imagen del informe/PDF debe mostrar la zona, no el zoom que el
  // usuario dejó. Solo en la TRANSICIÓN a "informe" (no re-encuadra si luego
  // paneó/zoomeó para inspeccionar). El delay de la captura (1200 ms) da tiempo a
  // que deck repinte en el nuevo encuadre (fitBounds fija el viewState al vuelo).
  const prevAccionZoomRef = useRef(accion);
  useEffect(() => {
    const entering =
      accion === "informe" && prevAccionZoomRef.current !== "informe";
    prevAccionZoomRef.current = accion;
    if (!entering || selectedHexes.size === 0) return;
    const id = requestAnimationFrame(() => zoomToSelection());
    return () => cancelAnimationFrame(id);
  }, [accion, selectedHexes, zoomToSelection]);

  // US-FB3-02 AC2 — Reset a Colombia: vuelve a la vista inicial (INITIAL_VIEW_STATE).
  const resetView = useCallback(() => {
    setViewState(INITIAL_VIEW_STATE);
  }, []);

  // Borrar selección: limpia por completo selectedHexes. También
  // resetea los refs del search para que no queden hexes "huérfanos" del buscador
  // pendientes de deseleccionar por un cambio de resolución H3 posterior.
  const clearSelection = useCallback(() => {
    setSelectedHexes(new Set());
    resetSearch();
  }, [setSelectedHexes, resetSearch]);

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) { el.requestFullscreen(); setFullscreen(true); }
    else { document.exitFullscreen(); setFullscreen(false); }
  };

  return (
    <div ref={containerRef} className={`relative h-full w-full ${fullscreen ? "bg-black" : ""}`}>
      {/* AUDITORÍA (temporal): el mapa es CÁLCULO → se deja igual, con la lista
          de datos (BD) que usa. Quitar poniendo AUDIT_DB=false. */}
      {AUDIT_DB && (
        <div className="pointer-events-none absolute bottom-0 left-0 z-20 w-full bg-yellow-300/95 px-2 py-1 text-center text-[9px] font-bold uppercase tracking-wide text-yellow-900">
          MAPA USA (BD): score_general/heatmap por hex (master · global.parquet) · tipo_celda (columna excluido) · mar/tierra (derivado batimetría) · capas de variable (/api/tiles/variable)
        </div>
      )}
      {!mapReady && <LoadingOverlay />}
      {/* Durante el fly-to: overlay translúcido (deja ver la animación por
          detrás, para que no parezca bugueado) + spinner brand estilizado.
          El slide es lento a propósito (carga tiles sin reventar el navegador). */}
      {mapReady && isTilesLoading && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex cursor-wait items-center justify-center bg-white/10 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 shadow-lg">
            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 animate-spin text-[#165170ff]">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
              <path d="M22 12a10 10 0 00-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="text-sm font-medium text-[#165170ff]">Buscando ubicación…</span>
          </div>
        </div>
      )}

      {/* Pill NO bloqueante "cargando capas del mapa": avisa arriba mientras las
          capas de variable/cobertura cargan (no tapa el mapa, se puede seguir
          navegando). Se oculta solo cuando terminan (layersLoading vuelve a 0). */}
      {mapReady && (layersLoading > 0 || heatLoading) && !selectionZoomTooFar && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full bg-white/95 px-3.5 py-1.5 shadow-md ring-1 ring-black/5">
            <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 animate-spin text-[#165170ff]">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
              <path d="M22 12a10 10 0 00-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="text-xs font-medium text-[#165170ff]">Cargando capas del mapa…</span>
          </div>
        </div>
      )}

      {/* Aviso "acércate para seleccionar": aparece en fase de selección
          cuando el zoom es demasiado lejano (hexes solo-visualización) y
          desaparece solo al acercarse a la resolución seleccionable. */}
      {mapReady && selectionZoomTooFar && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full bg-white/95 px-3.5 py-1.5 shadow-md ring-1 ring-black/5">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 text-[#165170ff]">
              <circle cx="11" cy="11" r="7" />
              <path d="M11 8v6M8 11h6M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span className="text-xs font-medium text-[#165170ff]">
              Acércate para seleccionar el área
            </span>
          </div>
        </div>
      )}

      {/* Widgets fijos del mapa — visibles sólo en las fases donde aportan,
          para evitar superposición con paneles flotantes de cada fase
          (chips, leyenda heatmap, dropdown de dimensiones). */}
      {mapReady &&
        (accion === "seleccion-area" || accion === "caracteristicas") && (
          <div className="absolute top-3 right-3 z-10 flex w-[210px] flex-col gap-2 max-md:top-12">
            <AreaDisplay />
            {/* El menú "Capas del mapa" ya NO va en la vista inicial: se movió
                al Informe (instrucción cliente Sprint 4). Aquí solo el área km². */}
          </div>
        )}
      {mapReady && accion === "seleccion-area" && (
        <MapSearchBox
          onSelect={handlePlaceSelect}
          outcome={searchOutcome}
          onDismissOutcome={dismissSearchOutcome}
          polygonPoints={polygonPoints}
          onAddCoordinate={addPolygonCoordinate}
          onRemovePoint={(i) =>
            setPolygonPoints((p) => p.filter((_, j) => j !== i))
          }
          onApplyPolygon={applyPolygon}
        />
      )}
      {/* Aviso viridis (sprint 3): explica que los hexágonos morados = idoneidad
          nula (zonas no aptas), coherente con la paleta del heatmap. */}
      {mapReady && canSelect && (
        <div className="pointer-events-none absolute bottom-4 right-4 z-10 max-w-[230px] rounded-md bg-white/95 px-3 py-2 shadow-md ring-1 ring-black/5 max-md:hidden">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-sm"
              style={{ backgroundColor: "rgb(68,1,84)" }}
            />
            <p className="text-[11px] font-semibold text-[#5b2a86]">
              Zonas no idóneas
            </p>
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-gray-600">
            En la escala viridis, los hexágonos morados representan idoneidad 0:
            áreas no aptas bajo ninguna circunstancia (no seleccionables).
          </p>
        </div>
      )}
      {mapReady && <NextStepFloatingCard />}

      {/* Botones del mapa: SOLO en selección de área o en informe (sprint 3). */}
      {mapReady && (canSelect || accion === "informe") && (
        <>
          {/* Fullscreen mobile (top-derecha): solo en selección — en informe
              chocaría con el panel de variables/informativas (top-3 right-3). */}
          {canSelect && (
            <button
              onClick={toggleFullscreen}
              className="absolute top-3 right-3 z-10 flex h-6 w-6 items-center justify-center rounded text-white shadow bg-[#165170ff] md:hidden"
              title={fullscreen ? "Salir" : "Pantalla completa"}
            >
              {fullscreen ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 1v4H2M10 1v4h4M6 15v-4H2M10 15v-4h4" /></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
              )}
            </button>
          )}
          {/* Botones de zoom/vista: el cartel "Siguiente paso" ahora va abajo-
              IZQUIERDA (pequeño) y la leyenda de excluidas abajo-derecha, así que
              este grupo va centrado abajo en selección. En informe, abajo-izquierda
              (no hay cartel) para no cruzarse con el panel de variables. */}
          <div className={`absolute z-10 flex items-center gap-2 ${canSelect ? "bottom-4 left-1/2 -translate-x-1/2" : "bottom-3 left-4"}`}>
            <button
              onClick={zoomToSelection}
              disabled={!hasSelection}
              aria-label="Zoom a la selección"
              title={hasSelection ? "Zoom a la selección" : "Selecciona hexágonos para hacer zoom"}
              className="flex h-8 w-8 items-center justify-center rounded text-white shadow bg-[#165170ff] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Crosshair size={16} />
            </button>
            {/* Reset a Colombia + Borrar selección: SOLO en selección de área.
                En informe se quitan (sprint 3): ya no se selecciona ni se
                reencuadra a Colombia desde aquí. */}
            {canSelect && (
              <>
                <button
                  onClick={resetView}
                  aria-label="Reset a Colombia"
                  title="Reset a Colombia"
                  className="flex h-8 w-8 items-center justify-center rounded text-white shadow bg-[#165170ff]"
                >
                  <Home size={16} />
                </button>
                <button
                  onClick={clearSelection}
                  disabled={!hasSelection}
                  aria-label="Borrar selección"
                  title={hasSelection ? "Borrar selección" : "No hay selección para borrar"}
                  className="flex h-8 w-8 items-center justify-center rounded text-white shadow bg-[#165170ff] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 size={16} />
                </button>
                {/* Polígono (US03-04): pon puntos en el mapa → selecciona los
                    hexágonos dentro (estilo Google Maps). */}
                <button
                  onClick={togglePolygonMode}
                  aria-pressed={polygonMode}
                  aria-label="Selección por polígono"
                  title={
                    polygonMode
                      ? "Polígono activo — toca el mapa para poner puntos"
                      : "Polígono: pon puntos y selecciona el área"
                  }
                  className={`flex h-8 w-8 items-center justify-center rounded shadow ${
                    polygonMode
                      ? "bg-white text-[#165170ff] ring-2 ring-[#165170ff]"
                      : "bg-[#165170ff] text-white"
                  }`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l8 5-3 9H7L4 8z" />
                    <circle cx="12" cy="3" r="1.6" fill="currentColor" /><circle cx="20" cy="8" r="1.6" fill="currentColor" /><circle cx="4" cy="8" r="1.6" fill="currentColor" /><circle cx="7" cy="17" r="1.6" fill="currentColor" /><circle cx="17" cy="17" r="1.6" fill="currentColor" />
                  </svg>
                </button>
                {polygonMode && (
                  <>
                    <button
                      onClick={() => setPolygonPoints((p) => p.slice(0, -1))}
                      disabled={polygonPoints.length === 0}
                      title="Deshacer último punto"
                      className="flex h-8 items-center rounded px-2.5 text-[11px] font-semibold text-white shadow bg-gray-500 disabled:opacity-40"
                    >
                      Deshacer
                    </button>
                    <button
                      onClick={applyPolygon}
                      disabled={polygonPoints.length < 3}
                      title={
                        polygonPoints.length < 3
                          ? "Pon al menos 3 puntos"
                          : "Seleccionar hexágonos dentro del polígono"
                      }
                      className="flex h-8 items-center rounded px-2.5 text-[11px] font-semibold text-white shadow bg-emerald-600 disabled:opacity-40"
                    >
                      Aplicar ({polygonPoints.length})
                    </button>
                  </>
                )}
              </>
            )}

            {/* Separador vertical entre la toolbar de selección y el zoom */}
            <div className="h-6 w-px bg-white/50 mx-0.5 max-md:hidden" />

            {/* Zoom + fullscreen: solo desktop — misma fila y altura */}
            <div className="flex items-center gap-2 max-md:hidden">
              <button onClick={toggleFullscreen} className="flex h-8 w-8 items-center justify-center rounded text-white shadow bg-[#165170ff]" title={fullscreen ? "Salir" : "Pantalla completa"}>
                {fullscreen ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 1v4H2M10 1v4h4M6 15v-4H2M10 15v-4h4" /></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
                )}
              </button>
              <button onClick={zoomIn} className="flex h-8 w-8 items-center justify-center rounded text-lg font-bold text-white shadow bg-[#165170ff]" title="Acercar">+</button>
              <button onClick={zoomOut} className="flex h-8 w-8 items-center justify-center rounded text-lg font-bold text-white shadow bg-[#165170ff]" title="Alejar">-</button>
            </div>
          </div>
        </>
      )}

      {/* Tooltip de valores per-hex: SÓLO sobre el heatmap del informe.
          En otras fases el hex hover no aporta info (no hay valores aún). */}
      {!isMobile && heatmapActive && (
        <HexValuesTooltip
          hex={hoveredHex}
          x={hoverPos?.x ?? null}
          y={hoverPos?.y ?? null}
          areaData={areaData}
        />
      )}

      {/* Tooltip de hover (fuera del heatmap del informe): muestra el motivo de
          EXCLUSIÓN (si el hex está vetado) y/o las VARIABLES del mapa que lo cubren
          (nombre + descripción), como pidió el cliente. Ambos pueden convivir (un
          humedal excluido con capas activas encima). */}
      {(() => {
        if (isMobile || heatmapActive || !hoverPos || !hoveredHex) return null;
        const banned = isHexBanned(hoveredHex);
        const vars = variablesAtHex(hoveredHex);
        if (!banned && vars.length === 0) return null;
        return (
          <div
            role="tooltip"
            aria-label="Detalle del hexágono"
            style={{ left: hoverPos.x + 12, top: hoverPos.y + 12 }}
            className="pointer-events-none absolute z-20 max-w-[230px] rounded-md border border-[#e2d3ee] bg-white px-2.5 py-1.5 shadow-lg"
          >
            {banned && (
              <>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-[#5b2a86]">
                  Zona excluida
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-gray-700">
                  {bannedReason(hoveredHex)}
                </p>
                <p className="mt-0.5 text-[10px] text-gray-400">
                  0% idoneidad · no seleccionable
                </p>
              </>
            )}
            {vars.map((v, i) => (
              <div key={v.id} className={banned || i > 0 ? "mt-1.5 border-t border-gray-100 pt-1.5" : ""}>
                <p className="text-[11px] font-semibold text-gray-800">{v.label}</p>
                {v.description && (
                  <p className="mt-0.5 text-[10px] leading-snug text-gray-500">{v.description}</p>
                )}
              </div>
            ))}
          </div>
        );
      })()}

      {/* Capas del mapa en DIMENSIONES (petición cliente): a la IZQUIERDA. Lista
          solo las variables seleccionadas (switches) con representación en el mapa.
          Togglear aquí controla la VISIBILIDAD de la capa (`shownLayers`, opt-in:
          todo apagado por defecto), NO el switch de la variable → no rompe las
          obligatorias del modelo. */}
      {accion === "dimensiones" && (
        <div className="absolute top-3 left-3 z-10 w-44">
          <MapSymbolsLegend
            active={effectiveSymbols}
            onToggle={toggleDimLayer}
            disabled={mapDisabledIds}
            selected={activeVariables}
            nature={mapNature}
            includeHeat
          />
        </div>
      )}

      {/* Navegación del mapa (Dimensiones): abajo-derecha, en fila y compactos.
          Ver el país (vista completa) / centrar en la selección / alejar / acercar. */}
      {accion === "dimensiones" && (
        <div className="absolute bottom-4 right-4 z-10 flex flex-row gap-1">
          <button
            onClick={resetView}
            title="Ver el país (vista completa)"
            aria-label="Ver el país"
            className="flex h-7 w-7 items-center justify-center rounded bg-white text-[#165170ff] shadow ring-1 ring-[#165170ff]/30 transition-colors hover:bg-[#cce1ee]/40"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18M12 3c-2.5 2.5-2.5 15 0 18" />
            </svg>
          </button>
          {selectedHexes.size > 0 && (
            <button
              onClick={zoomToSelection}
              title="Centrar en la selección"
              aria-label="Centrar en la selección"
              className="flex h-7 w-7 items-center justify-center rounded bg-white text-[#165170ff] shadow ring-1 ring-[#165170ff]/30 transition-colors hover:bg-[#cce1ee]/40"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="7" />
                <path strokeLinecap="round" d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
              </svg>
            </button>
          )}
          <button
            onClick={zoomOut}
            title="Alejar"
            aria-label="Alejar"
            className="flex h-7 w-7 items-center justify-center rounded bg-[#165170ff] text-base font-bold text-white shadow transition-colors hover:bg-[#1e6a8c]"
          >
            −
          </button>
          <button
            onClick={zoomIn}
            title="Acercar"
            aria-label="Acercar"
            className="flex h-7 w-7 items-center justify-center rounded bg-[#165170ff] text-base font-bold text-white shadow transition-colors hover:bg-[#1e6a8c]"
          >
            +
          </button>
        </div>
      )}

      {/* El viento reusa la leyenda de idoneidad del Informe (`HeatmapLegend`),
          así que se retiró la mini-leyenda `WindHeatmapLegend` (era redundante:
          otro termómetro de color) — instrucción cliente Sprint 4. */}

      {/* #19: leyenda viridis también en DIMENSIONES cuando hay un mapa de calor de
          variable activo (ahí es el valor de la variable, no idoneidad → sin muesca). */}
      {/* Leyendas apiladas ABAJO-DERECHA: calor de dimensiones (valor %) + escala de
          color (bandas + rangos por cuantil). Juntas para liberar la esquina izquierda. */}
      {(accion === "informe" || accion === "dimensiones") &&
        ((accion === "dimensiones" && activeHeatVarId) || escalaVarIds.length > 0) && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex flex-col items-end gap-2">
            {accion === "dimensiones" && activeHeatVarId && <HeatmapLegend title="Valor (%)" />}
            {escalaVarIds.length > 0 && (
              <MapScaleLegend escalaVarIds={escalaVarIds} meta={escalaMeta} />
            )}
          </div>
        )}

      {/* Mini-mapa locator (modal flotante) ARRIBA-DERECHA: sincronizado con el mapa
          grande EXCEPTO el zoom (marco fijo de Colombia + marcador que sigue el paneo)
          → el usuario se ubica mientras ve el grande en calor / escala de color. */}
      {(accion === "informe" || accion === "dimensiones") && (
        <div className="absolute top-3 right-3 z-[9] max-md:hidden">
          <MiniMap center={{ lng: viewState.longitude, lat: viewState.latitude }} />
        </div>
      )}

      {accion === "informe" && (
        <>
          <div className="absolute top-3 left-3 z-10">
            <HeatmapLegend notch={heatNotch} />
          </div>
          <div className="absolute top-3 right-3 z-10 flex w-44 flex-col gap-3">
            <HeatmapDimensionSwitches />
            <div className="max-h-[40vh] overflow-y-auto">
              <InformativeVariablesList />
            </div>
            {/* Menú "Capas del mapa" (área/punto): movido aquí, al final, junto
                al mapa de calor (instrucción cliente Sprint 4). */}
            <MapSymbolsLegend
              active={activeSymbols}
              onToggle={handleSymbolToggle}
              disabled={mapDisabledIds}
              selected={activeVariables}
              nature={mapNature}
            />
          </div>
        </>
      )}

      <DeckGL
        style={{ position: "relative", width: "auto", height: "100%" }}
        viewState={viewState}
        onViewStateChange={({ viewState: vs }) => setViewState(clampViewState(vs as typeof INITIAL_VIEW_STATE))}
        // Pincel: al pintar se desactiva el paneo por arrastre (dragPan) para que
        // el arrastre pinte hexes en vez de mover el mapa. El resto (zoom, etc.) sigue.
        controller={true}
        // Las capas de símbolo (área/punto) se pintan en Informe Y en Dimensiones
        // (petición cliente): en Informe las controla el menú "Capas del mapa";
        // en Dimensiones, los switches de las cards. En las demás fases no.
        layers={[gridTileLayer, territoryBorderLayer, informeHeatmapLayer, selectedLayer, selectedBordersLayer, hoverFillLayer, ...(accion === "informe" || accion === "dimensiones" ? [...escalaLayers, ...symbolLayers.bands, ...catalogLayers.bands, ...symbolLayers.icons, ...catalogLayers.icons] : []), ...polygonDrawLayers]}
        // US-FB3-03 (feedback item 8): nunca "not-allowed". Fuera de la fase de
        // selección el hex NO es inerte — en el informe se consulta con el
        // tooltip —, y el cursor de "prohibido" (muy marcado en Firefox/Windows)
        // se leía como "el mapa está bloqueado". El cursor ahora refleja qué se
        // puede hacer sobre la capa pickable: "pointer" si el hex responde
        // (selección o tooltip del informe), "default" si sólo es decorativo.
        getCursor={({ isHovering }) => {
          if (polygonActive) return "crosshair";
          if (!isHovering) return "grab";
          // Zoom lejano: invita a acercarse en vez de sugerir que es clicable.
          if (selectionZoomTooFar) return "zoom-in";
          // US-FB3-03 (item 8): nunca "not-allowed" — en el informe el hex se
          // consulta con tooltip y las zonas excluidas se explican con leyenda,
          // no se leen como "bloqueado". "pointer" si es seleccionable o
          // consultable en el heatmap; "grab" en el resto.
          return canSelect || heatmapActive ? "pointer" : "grab";
        }}
        onHover={(info) => {
          const cell = info.object as HexCell | undefined;
          setHoveredHex(cell ? cell.h : null);
          setHoverPos(
            cell && typeof info.x === "number" && typeof info.y === "number"
              ? { x: info.x, y: info.y }
              : null,
          );
        }}
        onClick={(info) => {
          // Modo POLÍGONO: cada clic añade un vértice (estilo Google Maps). El
          // área se materializa en hexágonos al "Aplicar".
          if (polygonActive) {
            const c = info.coordinate as [number, number] | undefined;
            if (c) setPolygonPoints((pts) => [...pts, [c[0], c[1]]]);
            return;
          }
          // Zoom demasiado lejano para seleccionar: el click ACERCA el mapa
          // hacia el punto (como el botón +) en vez de no hacer nada / confundir
          // con la lupa. Al llegar a la resolución seleccionable ya se selecciona.
          if (selectionZoomTooFar) {
            const c = info.coordinate as [number, number] | undefined;
            setViewState((v) =>
              clampViewState({
                ...v,
                longitude: c ? c[0] : v.longitude,
                latitude: c ? c[1] : v.latitude,
                zoom: v.zoom + 2,
              }),
            );
            return;
          }
          const cell = info.object as HexCell | undefined;
          if (!cell) return;
          toggleHex(cell.h);
        }}
      >
        <MapGL
          ref={mapRef}
          mapStyle={MAP_STYLE}
          canvasContextAttributes={{ preserveDrawingBuffer: true }}
          // Atribución sin el toggle "ⓘ" (que parecía botón muerto): texto fijo.
          attributionControl={{ compact: false }}
          onLoad={() => setMapReady(true)}
        />
      </DeckGL>
    </div>
  );
}
