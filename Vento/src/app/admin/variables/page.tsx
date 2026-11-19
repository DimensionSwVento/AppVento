"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import SideBar from "../../Components/layout/SideBar";
import AdminNav from "../../Components/Admin/AdminNav";
import { useToast } from "../../Components/ui/Toast";
import {
  createInformativa,
  fetchVariables,
  fetchMasterCodes,
  updateDataset,
  updateVariable,
  deleteVariable,
  uploadVariableIcon,
  type AdminVariable,
  type VariableTipo,
} from "../../Utils/admin/catalogApi";
import ConfirmDialog from "../../Components/ui/ConfirmDialog";
import { DIMENSIONS, iconForVariable, type MapKind } from "../../Utils/variables/variablesCatalog";
import {
  IconByKey,
  MAP_ICON_CHOICES,
  randomMapIconKey,
} from "../../Utils/variables/variableIcons";
import { colorHexForVariable } from "../../Utils/variables/dimensionColors";

export default function AdminVariablesPage() {
  const toast = useToast();
  const [tab, setTab] = useState<VariableTipo>("modelo");
  const [vars, setVars] = useState<AdminVariable[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminVariable | null>(null);
  const [editing, setEditing] = useState<AdminVariable | null>(null);
  const [datasetFor, setDatasetFor] = useState<AdminVariable | null>(null);
  const [creating, setCreating] = useState(false);
  // Códigos reales de la máster (hexagon.variables) para el combobox de vinculación.
  const [masterCodes, setMasterCodes] = useState<string[]>([]);

  useEffect(() => {
    // fetch async → setState en callback (no síncrono en el effect).
    fetchMasterCodes().then(setMasterCodes).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchVariables(tab);
      setVars(list);
      setSelected((s) => (s && list.find((v) => v.id === s.id)) || null);
    } catch {
      toast.error("No se pudieron cargar las variables");
    } finally {
      setLoading(false);
    }
  }, [tab, toast]);

  useEffect(() => {
    // Carga inicial / al cambiar de pestaña: fetch al montar (uso legítimo de effect).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const patch = async (id: string, p: Partial<AdminVariable>, msg: string) => {
    try {
      await updateVariable(id, p);
      toast.success(msg);
      await load();
    } catch {
      toast.error("No se pudo actualizar");
    }
  };

  // F-02: nombres DUPLICADOS (misma etiqueta en varias variables/dimensiones).
  // `dupLabels` = etiquetas normalizadas que aparecen ≥2 veces en la pestaña actual.
  const normLabel = (s: string) => s.trim().toLowerCase();
  const dupLabels = (() => {
    const count = new Map<string, number>();
    for (const v of vars) count.set(normLabel(v.label), (count.get(normLabel(v.label)) ?? 0) + 1);
    return new Set([...count.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  })();
  const dupCount = [...dupLabels].length;

  // Borrado con confirmación (modal Vento). Solo informativas; el backend rechaza
  // las del modelo (409).
  const [deleting, setDeleting] = useState<AdminVariable | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const confirmDelete = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await deleteVariable(deleting.id);
      toast.success(`Variable "${deleting.label}" eliminada`);
      setDeleting(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <main className="flex h-screen w-full">
      <SideBar>
        <div className="flex h-full w-full flex-col" />
      </SideBar>
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-6xl px-8 py-10">
          <h1 className="text-2xl font-semibold text-gray-800">Administración</h1>
          <AdminNav />

          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">
                Variables y datasets
              </h2>
              <p className="text-sm text-gray-500">
                Administra las variables del modelo (no deshabilitables) y las
                informativas.
              </p>
            </div>
            {tab === "informativa" && (
              <button
                onClick={() => setCreating(true)}
                className="rounded-full px-5 py-2.5 text-sm font-medium text-white"
                style={{ backgroundColor: "#165170" }}
              >
                Nueva variable informativa
              </button>
            )}
          </div>

          {/* Tabs modelo / informativa */}
          <div className="mb-4 inline-flex rounded-lg border border-gray-200 p-0.5">
            {(["modelo", "informativa"] as VariableTipo[]).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  setSelected(null);
                }}
                className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                  tab === t ? "bg-[#165170ff] text-white" : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                {t === "modelo" ? "Variables del modelo" : "Variables informativas"}
              </button>
            ))}
          </div>

          {/* F-02: mini-alerta de nombres duplicados (misma etiqueta, distinta
              dimensión/master_id). La dimensión va junto al nombre para distinguirlas. */}
          {dupCount > 0 && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border-l-4 border-[#165170] bg-[#cce1ee]/40 px-3 py-2 text-[12px] leading-snug text-[#165170]">
              <span aria-hidden="true">ℹ️</span>
              <span>
                Hay <b>{dupCount}</b> nombre(s) de variable repetido(s) en esta vista (misma
                etiqueta en distinta dimensión o <code>master_id</code>). Revisa la{" "}
                <b>dimensión</b> y el <b>Máster</b> de cada una para distinguirlas (van marcadas
                con <span className="rounded bg-[#cce1ee] px-1 text-[#165170]">duplicado</span>).
              </span>
            </div>
          )}

          {/* P-01: las variables del modelo salen de la máster ingerida; sin datos
              quedan "sin título". Explica qué hacer para completarlas. */}
          {tab === "modelo" && vars.some((v) => !v.label?.trim()) && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border-l-4 border-[#165170] bg-[#cce1ee]/40 px-3 py-2 text-[12px] leading-snug text-[#165170]">
              <span aria-hidden="true">ℹ️</span>
              <span>
                Algunas variables del modelo aparecen <b>sin título</b>: todavía no tienen
                datos/metadatos cargados. Las variables del modelo se completan al{" "}
                <b>ingerir la máster</b> (Admin → Subir máster). Hasta entonces no se pueden
                editar del todo. Vincula su <code>master_id</code> o ingiere los datos para
                completarlas.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
            {/* Tabla */}
            <div className="overflow-hidden rounded-2xl border border-gray-100 shadow-sm">
              {loading ? (
                <div className="flex justify-center p-12">
                  <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1B4F6A] border-t-transparent" />
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-gray-500">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Variable</th>
                      <th className="px-3 py-2.5 font-semibold">Máster</th>
                      <th className="px-3 py-2.5 font-semibold">Dimensión</th>
                      <th className="px-3 py-2.5 font-semibold">Mapa</th>
                      {tab === "informativa" && (
                        <th className="px-3 py-2.5 font-semibold">Estado</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {[...vars]
                      .sort(
                        (a, b) =>
                          a.dimensionLabel.localeCompare(b.dimensionLabel) ||
                          a.label.localeCompare(b.label),
                      )
                      .map((v, i, arr) => (
                        <Fragment key={v.id}>
                          {(i === 0 ||
                            arr[i - 1].dimensionLabel !== v.dimensionLabel) && (
                            <tr className="bg-gray-50/70">
                              <td
                                colSpan={5}
                                className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500"
                              >
                                {v.dimensionLabel}
                              </td>
                            </tr>
                          )}
                          <tr
                            onClick={() => setSelected(v)}
                            className={`cursor-pointer border-t border-gray-100 hover:bg-gray-50 ${
                              selected?.id === v.id ? "bg-[#cce1eeff]/30" : ""
                            }`}
                          >
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {/* Chip icono + color ASIGNADOS a la variable (los mismos
                                del mapa/modal) → señala que se editan aquí. */}
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 bg-white"
                              style={{
                                borderColor: colorHexForVariable(v.id),
                                color: colorHexForVariable(v.id),
                              }}
                              title={`Icono y color de mapa (editables aquí): ${v.iconKey}`}
                            >
                              <IconByKey iconKey={v.iconKey || iconForVariable(v.id)} className="h-4 w-4" strokeWidth={2.2} />
                            </span>
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-1.5 font-medium text-gray-800">
                                {/* P-01: una variable del modelo sin datos/metadatos queda sin label. */}
                                {v.label?.trim() || (
                                  <span className="italic text-gray-400">Sin título (sin datos)</span>
                                )}
                                {/* F-02: marca de nombre duplicado + su dimensión para distinguir. */}
                                {dupLabels.has(normLabel(v.label)) && (
                                  <span
                                    className="rounded bg-[#cce1ee] px-1.5 py-0.5 text-[10px] font-semibold text-[#165170]"
                                    title="Hay otra variable con el mismo nombre en otra dimensión"
                                  >
                                    duplicado · {v.dimensionLabel}
                                  </span>
                                )}
                              </p>
                              {v.excluyente && (
                                <span className="text-[10px] font-semibold text-red-600">
                                  Excluyente
                                </span>
                              )}
                            </div>
                            {/* Eliminar: solo informativas (el modelo no se borra). */}
                            {v.tipo === "informativa" && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleting(v);
                                }}
                                title="Eliminar variable"
                                aria-label={`Eliminar ${v.label}`}
                                className="ml-auto shrink-0 rounded-md p-1 text-gray-300 hover:bg-red-50 hover:text-red-600"
                              >
                                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                                  <path
                                    fillRule="evenodd"
                                    d="M8.75 1.5a1 1 0 00-.95.68L7.5 3H4a1 1 0 000 2h.3l.84 10.1A2 2 0 007.13 17h5.74a2 2 0 001.99-1.9L15.7 5H16a1 1 0 100-2h-3.5l-.3-.82a1 1 0 00-.95-.68h-2.5zM9 7a1 1 0 112 0v6a1 1 0 11-2 0V7z"
                                    clipRule="evenodd"
                                  />
                                </svg>
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-mono text-[11px] ${
                              !v.masterId || v.masterId === "NA" || v.masterId.includes("-")
                                ? "rounded bg-amber-100 px-1.5 py-0.5 text-amber-700"
                                : "text-gray-600"
                            }`}
                            title="Debe coincidir con la columna del parquet (hexagon.variables)"
                          >
                            {v.masterId || "—"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-gray-600">{v.dimensionLabel}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <Toggle
                              checked={v.enMapa}
                              onChange={(e) => {
                                e.stopPropagation();
                                const turningOn = !v.enMapa;
                                // F-03: avisar si se activa en el mapa sin datos (capa vacía).
                                if (turningOn && masterCodes.length > 0 && !varHasMapData(v, masterCodes)) {
                                  toast.error(
                                    `"${v.label}" no está vinculada a datos de la máster: la capa saldrá vacía. Vincula su master_id en "Editar detalle".`,
                                  );
                                }
                                patch(v.id, { enMapa: !v.enMapa }, "Visualización en mapa actualizada");
                              }}
                            />
                            {/* F-03: marca "sin datos" cuando está en mapa pero no casa con la máster. */}
                            {v.enMapa && masterCodes.length > 0 && !varHasMapData(v, masterCodes) && (
                              <span
                                className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                                title="El master_id no casa con ninguna columna de la máster → la capa sale vacía"
                              >
                                ⚠ sin datos
                              </span>
                            )}
                            {/* Desplegable de MÉTODO de mapa, al lado del switch.
                                Deshabilitado si "en mapa" está apagado. */}
                            <select
                              value={v.mapKind ?? "area"}
                              disabled={!v.enMapa}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                patch(
                                  v.id,
                                  { mapKind: e.target.value as MapKind },
                                  "Método de mapa actualizado",
                                );
                              }}
                              title="Cómo se muestra en el mapa"
                              className="rounded border border-gray-200 bg-white px-1.5 py-1 text-[11px] text-gray-700 disabled:opacity-40"
                            >
                              <option value="area">Área</option>
                              <option value="escala">Escala de color</option>
                              <option value="interconectado">Conexión</option>
                              <option value="calor">Calor</option>
                            </select>
                          </div>
                        </td>
                        {tab === "informativa" && (
                          <td className="px-3 py-2.5">
                            <Toggle
                              checked={v.enabled}
                              onChange={(e) => {
                                e.stopPropagation();
                                patch(
                                  v.id,
                                  { enabled: !v.enabled },
                                  v.enabled ? "Variable deshabilitada" : "Variable habilitada",
                                );
                              }}
                            />
                          </td>
                        )}
                          </tr>
                        </Fragment>
                      ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Detalle de la variable */}
            <div className="rounded-2xl border border-gray-100 p-5 shadow-sm">
              {selected ? (
                <DetailPanel
                  v={selected}
                  onEdit={() => setEditing(selected)}
                  onDataset={() => setDatasetFor(selected)}
                  onToggleEnabled={
                    selected.tipo === "informativa"
                      ? () =>
                          patch(
                            selected.id,
                            { enabled: !selected.enabled },
                            selected.enabled ? "Variable deshabilitada" : "Variable habilitada",
                          )
                      : undefined
                  }
                />
              ) : (
                <p className="py-12 text-center text-sm text-gray-400">
                  Selecciona una variable para ver su detalle.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <EditVarModal
          v={editing}
          codes={masterCodes}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
      {datasetFor && (
        <DatasetModal
          v={datasetFor}
          onClose={() => setDatasetFor(null)}
          onSaved={async () => {
            setDatasetFor(null);
            await load();
          }}
        />
      )}
      {creating && (
        <CreateInformativaModal
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await load();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Eliminar variable"
          message={
            <>
              ¿Eliminar la variable <b>{deleting.label}</b> ({deleting.dimensionLabel})? Esta
              acción no se puede deshacer. Solo se eliminan variables informativas; las del
              modelo no se pueden borrar.
            </>
          }
          confirmLabel="Eliminar"
          cancelLabel="Cancelar"
          variant="danger"
          loading={deletingBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </main>
  );
}

// F-03: ¿la variable está vinculada a DATOS reales de la máster? (su master_id casa
// con alguna columna de hexagon.variables). Si no, al activarla "en el mapa" la capa
// sale vacía → se avisa. Normaliza dots/dashes a underscore para comparar.
const _normCode = (s: string) => s.toLowerCase().replace(/[.\-]/g, "_");
function varHasMapData(v: AdminVariable, codes: string[]): boolean {
  if (!v.masterId || v.masterId.toUpperCase() === "NA") return false;
  const m = _normCode(v.masterId);
  return codes.some((c) => {
    const cc = _normCode(c);
    return cc === m || cc.startsWith(m + "_") || m.startsWith(cc + "_");
  });
}

function Toggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      aria-pressed={checked}
      className={`relative h-5 w-10 rounded-full transition-colors ${
        checked ? "bg-[#1B4F6A]" : "bg-gray-200"
      }`}
    >
      <span
        className={`absolute top-[2px] h-4 w-4 rounded-full bg-white transition-all ${
          checked ? "left-[22px]" : "left-[2px]"
        }`}
      />
    </button>
  );
}

// Fila clave/valor del detalle (a nivel módulo: regla react-hooks/static-components).
function Row({ k, val }: { k: string; val: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-gray-100 py-1.5 text-xs">
      <span className="text-gray-500">{k}</span>
      <span className="text-right font-medium text-gray-800">{val}</span>
    </div>
  );
}

function DetailPanel({
  v,
  onEdit,
  onDataset,
  onToggleEnabled,
}: {
  v: AdminVariable;
  onEdit: () => void;
  onDataset: () => void;
  onToggleEnabled?: () => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-base font-semibold text-gray-800">{v.label}</h3>
        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-500">
          {v.tipo === "modelo" ? "Modelo" : "Informativa"}
        </span>
      </div>
      <p className="mb-3 text-xs text-gray-500">{v.descripcion}</p>
      <Row k="Dimensión" val={v.dimensionLabel} />
      {/* Muestra el peso si la variable PUNTÚA (modelo, o informativa que puntúa). */}
      {(v.tipo === "modelo" || !v.noCalculo) && (
        <Row
          k="Peso en el índice"
          val={`${(v.peso ?? 0).toString()} · ${
            (v.polaridad ?? 1) > 0 ? "suma" : (v.polaridad ?? 1) < 0 ? "resta" : "no aporta"
          }`}
        />
      )}
      <Row k="Fuente" val={v.fuente} />
      <Row k="Unidad" val={v.unidad} />
      <Row k="Rango" val={v.rango} />
      <Row k="En mapa" val={v.enMapa ? "Sí" : "No"} />
      <Row k="En menú" val={v.enMenu ? "Sí" : "No"} />
      <Row k="Excluyente" val={v.excluyente ? "Sí" : "No"} />
      <Row k="Dataset" val={`${v.datasetVersion} · ${v.datasetUpdatedAt}`} />

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={onEdit}
          className="rounded-md border border-[#165170ff] px-3 py-1.5 text-xs font-semibold text-[#165170ff] hover:bg-[#cce1eeff]/40"
        >
          Editar detalle
        </button>
        <button
          onClick={onDataset}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
        >
          Actualizar dataset
        </button>
        {onToggleEnabled ? (
          <button
            onClick={onToggleEnabled}
            className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            {v.enabled ? "Deshabilitar" : "Habilitar"}
          </button>
        ) : (
          <span className="self-center text-[10px] italic text-gray-400">
            Las del modelo no se deshabilitan
          </span>
        )}
      </div>
    </div>
  );
}

function EditVarModal({
  v,
  codes,
  onClose,
  onSaved,
}: {
  v: AdminVariable;
  codes: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [masterId, setMasterId] = useState(v.masterId ?? "");
  const [descripcion, setDescripcion] = useState(v.descripcion);
  const [fuente, setFuente] = useState(v.fuente);
  const [unidad, setUnidad] = useState(v.unidad);
  const [rango, setRango] = useState(v.rango);
  const [enMapa, setEnMapa] = useState(v.enMapa);
  const [enMenu, setEnMenu] = useState(v.enMenu);
  const [excluyente, setExcluyente] = useState(v.excluyente);
  // Pesos del modelo (solo variables de MODELO): magnitud + polaridad (signo).
  // El peso signado = peso × polaridad (lo aplica el WLC vía applyDbWeights).
  const [peso, setPeso] = useState(v.peso ?? 0);
  const [polaridad, setPolaridad] = useState(v.polaridad ?? 1);
  // "Cómo se calcula" (método/fórmula) por variable — editable e ingestable.
  const [metodoCalculo, setMetodoCalculo] = useState(v.metodoCalculo ?? "");
  // Ícono de la capa de mapa (asignable; botón "aleatorio").
  const [iconKey, setIconKey] = useState(v.iconKey || "lucide:MapPin");
  // Método de visualización en el mapa (solo aplica si "En mapa").
  const [mapKind, setMapKind] = useState<MapKind>(v.mapKind ?? "area");
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const esModelo = v.tipo === "modelo";

  // Subir una IMAGEN como ícono (opción B): se guarda en el backend y el iconKey
  // apunta a ella (img:/api/catalog/icons/{id}). Se refleja al instante en el preview.
  const onPickIconImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite re-subir el mismo archivo
    if (!file) return;
    setUploadingIcon(true);
    try {
      const { iconKey: newKey } = await uploadVariableIcon(v.id, file);
      // cache-bust para que el <img> recargue la imagen nueva en la misma URL
      setIconKey(`${newKey}?t=${Date.now()}`);
      toast.success("Imagen de ícono subida");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo subir la imagen");
    } finally {
      setUploadingIcon(false);
    }
  };
  // ¿PUNTÚA en el índice? Es INDEPENDIENTE del tipo: una informativa también puede
  // puntuar (aporta al índice). `noCalculo` = NO puntúa. Las del modelo siempre puntúan.
  const [puntua, setPuntua] = useState(esModelo || !v.noCalculo);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateVariable(v.id, {
        masterId: masterId.trim() || "NA",
        descripcion, fuente, unidad, rango, enMapa, enMenu, excluyente,
        metodoCalculo, iconKey, mapKind,
        // El modelo siempre puntúa (no se puede apagar); informativas opt-in.
        noCalculo: esModelo ? false : !puntua,
        ...(puntua ? { peso, polaridad } : {}),
      });
      toast.success("Detalle actualizado");
      onSaved();
    } catch {
      toast.error("No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell onClose={onClose} title={`Editar detalle — ${v.label}`}>
      <form onSubmit={submit}>
        {/* M-06 (reconciliado): informativa = querés info de ella. Puntuar es
            INDEPENDIENTE: muchas no puntúan, pero algunas sí → el peso es opcional,
            se habilita con el switch "¿Puntúa en el índice?". */}
        {!esModelo && (
          <p className="mb-3 rounded-md bg-[#cce1ee]/40 px-3 py-2 text-[11px] leading-snug text-[#165170]">
            ℹ️ <b>Variable informativa</b>: aporta contexto. Si además <b>puntúa</b> en el
            índice de idoneidad, prende <b>«¿Puntúa en el índice?»</b> y define su peso y
            polaridad (abajo). Si no, déjala solo informativa.
          </p>
        )}
        <Field label="Código de la máster (master_id)">
          <input
            value={masterId}
            onChange={(e) => setMasterId(e.target.value)}
            placeholder="ej. AMB_005, TEC_004_sv003, SOC_007_s"
            list="master-codes-dl"
            className={`${inputCls} font-mono`}
          />
          {/* Al hacer click/escribir despliega los códigos REALES de la máster
              (claves de hexagon.variables) → elegir en vez de adivinar. */}
          <datalist id="master-codes-dl">
            {codes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="mt-1 text-[11px] leading-snug text-gray-500">
            Debe coincidir EXACTO con la columna del parquet (la clave de{" "}
            <code>hexagon.variables</code>). Si no casa, la tabla del informe y la
            descarga de crudos de esta variable salen vacías. Ej.: si en el catálogo
            quedó <code>AMB-005-A</code> pero la máster trae <code>AMB_005</code>,
            corrígelo aquí y la tabla ya la encuentra.
          </p>
        </Field>
        <Field label="Descripción">
          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            rows={2}
            className={inputCls}
          />
        </Field>
        <Field label="Fuente">
          <input value={fuente} onChange={(e) => setFuente(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Cómo se calcula (método/fórmula)">
          <textarea
            value={metodoCalculo}
            onChange={(e) => setMetodoCalculo(e.target.value)}
            rows={3}
            placeholder="Texto libre: cómo se obtiene el valor de esta variable."
            className={inputCls}
          />
        </Field>
        <Field label="Ícono de la capa de mapa">
          <div className="mt-1 flex items-center gap-2">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#165170ff] text-white"
              title={iconKey}
            >
              <IconByKey iconKey={iconKey} className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <select
              value={MAP_ICON_CHOICES.includes(iconKey) ? iconKey : ""}
              onChange={(e) => setIconKey(e.target.value)}
              className={inputCls}
            >
              {!MAP_ICON_CHOICES.includes(iconKey) && (
                <option value="">
                  {iconKey.startsWith("img:") ? "Imagen subida (actual)" : `${iconKey} (actual)`}
                </option>
              )}
              {MAP_ICON_CHOICES.map((k) => (
                <option key={k} value={k}>
                  {k.replace("lucide:", "")}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIconKey(randomMapIconKey())}
              title="Asignar un ícono aleatorio"
              className="shrink-0 rounded-md border border-[#165170ff] px-3 py-2 text-sm font-semibold text-[#165170ff] hover:bg-[#cce1eeff]/40"
            >
              🎲
            </button>
            {/* Opción B: subir una IMAGEN como ícono (se guarda en el backend). */}
            <label className="shrink-0 cursor-pointer rounded-md border border-[#165170ff] px-3 py-2 text-sm font-semibold text-[#165170ff] hover:bg-[#cce1eeff]/40">
              {uploadingIcon ? "Subiendo…" : "🖼 Subir imagen"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
                className="hidden"
                disabled={uploadingIcon}
                onChange={onPickIconImage}
              />
            </label>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-gray-500">
            Elige un ícono de la lista, o <b>sube una imagen</b> (PNG/JPG/SVG/WEBP, máx. 200 KB).
            La imagen se guarda en el servidor y se usa como ícono de la variable.
          </p>
        </Field>
        <Field label="Método en el mapa (aplica si «En mapa»)">
          <select
            value={mapKind}
            onChange={(e) => setMapKind(e.target.value as MapKind)}
            className={inputCls}
          >
            <option value="area">Normal por área — icono + hexágonos del color (presencia)</option>
            <option value="escala">Escala de color — choropleth por cuantiles (informativas)</option>
            <option value="interconectado">Interconectado — nodos al más cercano</option>
            <option value="calor">Mapa de calor — viridis (viento/WPD)</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unidad">
            <input value={unidad} onChange={(e) => setUnidad(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Rango">
            <input value={rango} onChange={(e) => setRango(e.target.value)} className={inputCls} />
          </Field>
        </div>
        {/* ¿PUNTÚA en el índice? Independiente del tipo: una informativa también puede
            puntuar. El modelo siempre puntúa (switch bloqueado on). */}
        <div className="mb-2 pt-1">
          <Check
            label="¿Puntúa en el índice de idoneidad?"
            checked={puntua}
            onChange={() => !esModelo && setPuntua((b) => !b)}
          />
          {esModelo && (
            <span className="ml-6 text-[10px] text-gray-400">
              Las del modelo siempre puntúan.
            </span>
          )}
        </div>
        {/* Peso + polaridad: solo si PUNTÚA (modelo o informativa que puntúa). El peso
            lo define el admin (no la máster); el WLC usa peso×polaridad. */}
        {puntua && (
          <div className="mb-1 grid grid-cols-2 gap-3">
            <Field label="Peso (magnitud ≥ 0)">
              <input
                type="number"
                step="0.1"
                min="0"
                value={peso}
                onChange={(e) => setPeso(parseFloat(e.target.value) || 0)}
                className={inputCls}
              />
            </Field>
            <Field label="Polaridad (signo)">
              <select
                value={polaridad}
                onChange={(e) => setPolaridad(Number(e.target.value))}
                className={inputCls}
              >
                <option value={1}>+1 · Suma idoneidad</option>
                <option value={-1}>−1 · Resta idoneidad</option>
                <option value={0}>0 · No aporta</option>
              </select>
            </Field>
          </div>
        )}
        <div className="mb-4 flex flex-wrap gap-4 pt-1">
          <Check label="En mapa" checked={enMapa} onChange={() => setEnMapa((b) => !b)} />
          <Check label="En menú" checked={enMenu} onChange={() => setEnMenu((b) => !b)} />
          <Check label="Excluyente" checked={excluyente} onChange={() => setExcluyente((b) => !b)} />
        </div>
        <Actions onClose={onClose} saving={saving} />
      </form>
    </ModalShell>
  );
}

function DatasetModal({
  v,
  onClose,
  onSaved,
}: {
  v: AdminVariable;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [version, setVersion] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDataset(v.id, version || "nueva versión");
      toast.success("Dataset actualizado");
      onSaved();
    } catch {
      toast.error("No se pudo actualizar el dataset");
    } finally {
      setSaving(false);
    }
  };
  return (
    <ModalShell onClose={onClose} title={`Actualizar dataset — ${v.label}`}>
      <form onSubmit={submit}>
        <p className="mb-3 text-xs text-gray-500">
          Dataset actual: <b>{v.datasetVersion}</b> ({v.datasetUpdatedAt}). Indica
          la nueva versión/carga de datos.
        </p>
        <Field label="Nueva versión">
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="ej. v2.0 / 2025-Q1"
            className={inputCls}
          />
        </Field>
        <Actions onClose={onClose} saving={saving} />
      </form>
    </ModalShell>
  );
}

function CreateInformativaModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [label, setLabel] = useState("");
  const [dimension, setDimension] = useState(DIMENSIONS[0].id);
  const [descripcion, setDescripcion] = useState("");
  const [fuente, setFuente] = useState("");
  const [enMapa, setEnMapa] = useState(false);
  const [enMenu, setEnMenu] = useState(true);
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createInformativa({ label, dimension, descripcion, fuente, enMapa, enMenu });
      toast.success("Variable informativa creada");
      onSaved();
    } catch {
      toast.error("No se pudo crear la variable");
    } finally {
      setSaving(false);
    }
  };
  return (
    <ModalShell onClose={onClose} title="Nueva variable informativa">
      <form onSubmit={submit}>
        <Field label="Nombre">
          <input value={label} onChange={(e) => setLabel(e.target.value)} required className={inputCls} />
        </Field>
        <Field label="Dimensión">
          <select value={dimension} onChange={(e) => setDimension(e.target.value as typeof dimension)} className={inputCls}>
            {DIMENSIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Descripción">
          <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} className={inputCls} />
        </Field>
        <Field label="Fuente">
          <input value={fuente} onChange={(e) => setFuente(e.target.value)} className={inputCls} />
        </Field>
        <div className="mb-4 flex gap-4 pt-1">
          <Check label="En mapa" checked={enMapa} onChange={() => setEnMapa((b) => !b)} />
          <Check label="En menú" checked={enMenu} onChange={() => setEnMenu((b) => !b)} />
        </div>
        <Actions onClose={onClose} saving={saving} />
      </form>
    </ModalShell>
  );
}

// ── UI helpers ───────────────────────────────────────────────────────────────
const inputCls =
  "w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#1B4F6A]";

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(180,195,210,0.45)", backdropFilter: "blur(2px)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        /* Tamaño FIJO (~50vh, cuadrado con max-w-md) para que el modal no crezca
           fuera de pantalla con muchos campos. Header fijo + cuerpo con scroll;
           así siempre se alcanza el botón "Guardar". min/max defienden pantallas
           muy bajas o muy altas. */
        className="flex h-[50vh] min-h-[400px] max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <h3 className="shrink-0 border-b border-gray-100 px-6 py-4 text-base font-semibold text-gray-800">
          {title}
        </h3>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <label className="mb-1 block text-xs font-medium text-gray-600">{label}</label>
      {children}
    </div>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700">
      <input type="checkbox" checked={checked} onChange={onChange} className="h-3.5 w-3.5 accent-[#165170]" />
      {label}
    </label>
  );
}

function Actions({ onClose, saving }: { onClose: () => void; saving: boolean }) {
  return (
    <div className="flex justify-end gap-3 pt-1">
      <button
        type="button"
        onClick={onClose}
        className="rounded-md border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
      >
        Cancelar
      </button>
      <button
        type="submit"
        disabled={saving}
        className="rounded-md px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
        style={{ backgroundColor: "#165170" }}
      >
        {saving ? "Guardando…" : "Guardar"}
      </button>
    </div>
  );
}
