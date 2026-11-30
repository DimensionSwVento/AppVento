"use client";

import { useCallback, useEffect, useState } from "react";
import SideBar from "../../Components/layout/SideBar";
import AdminNav from "../../Components/Admin/AdminNav";
import ConfirmDialog from "../../Components/ui/ConfirmDialog";
import { useToast } from "../../Components/ui/Toast";
import {
  createTurbine,
  deleteTurbine,
  fetchTurbines,
  updateTurbine,
  type AdminTurbine,
} from "../../Utils/admin/catalogApi";

/** Rango de capacidad de PROYECTO elegible (max 0 = sin tope superior). */
function elegibRange(t: AdminTurbine): string {
  if (!t.elegibMaxMw || t.elegibMaxMw <= 0) return `≥ ${t.elegibMinMw} MW`;
  return `${t.elegibMinMw} – ${t.elegibMaxMw} MW`;
}

export default function AdminTurbinasPage() {
  const toast = useToast();
  const [items, setItems] = useState<AdminTurbine[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AdminTurbine | null>(null);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<AdminTurbine | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchTurbines());
    } catch {
      toast.error("No se pudieron cargar los aerogeneradores");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const handleSave = async (t: AdminTurbine, isNew: boolean) => {
    if (isNew) {
      await createTurbine(t);
      toast.success("Aerogenerador creado");
    } else {
      await updateTurbine(t.id, {
        label: t.label,
        detail: t.detail,
        potenciaKw: t.potenciaKw,
        rotorDm: t.rotorDm,
        hubHm: t.hubHm,
        elegibMinMw: t.elegibMinMw,
        elegibMaxMw: t.elegibMaxMw,
        turbinasPorHex: t.turbinasPorHex,
        maxTurbinasProyecto: t.maxTurbinasProyecto,
      });
      toast.success("Aerogenerador actualizado");
    }
    setEditing(null);
    setCreating(false);
    await load();
  };

  const handleDelete = async (id: string) => {
    await deleteTurbine(id);
    toast.success("Aerogenerador eliminado");
    setToDelete(null);
    await load();
  };

  return (
    <main className="flex h-screen w-full">
      <SideBar>
        <div className="flex h-full w-full flex-col" />
      </SideBar>
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto w-full max-w-5xl px-8 py-10">
          <h1 className="text-2xl font-semibold text-gray-800">Administración</h1>
          <AdminNav />

          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Aerogeneradores</h2>
              <p className="text-sm text-gray-500">
                Categorías de turbina (S/M/L) con los parámetros de D. Técnica: potencia,
                rotor, buje, capacidad de proyecto elegible y turbinas por hexágono H3 res8.
                Alimentan el nº de turbinas, la elegibilidad por capacidad y el área.
              </p>
            </div>
            <button
              onClick={() => setCreating(true)}
              className="rounded-full px-5 py-2.5 text-sm font-medium text-white"
              style={{ backgroundColor: "#165170" }}
            >
              Crear aerogenerador
            </button>
          </div>

          {loading ? (
            <div className="flex justify-center p-12">
              <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1B4F6A] border-t-transparent" />
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-gray-100 shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Aerogenerador</th>
                    <th className="px-4 py-2.5 font-semibold">Potencia · rotor · buje</th>
                    <th className="px-4 py-2.5 font-semibold">Elegibilidad · turbinas/hex</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((t) => (
                    <tr key={t.id} className="border-t border-gray-100 align-top">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-gray-800">
                          {t.label}{" "}
                          <span className="text-xs font-normal text-gray-400">({t.id})</span>
                        </p>
                        <p className="text-xs text-gray-500">{t.detail}</p>
                      </td>
                      <td className="px-4 py-2.5 text-gray-600">
                        {t.potenciaKw} kW · Ø{t.rotorDm} m · buje {t.hubHm} m
                      </td>
                      <td className="px-4 py-2.5 text-gray-600">
                        {elegibRange(t)} · {t.turbinasPorHex}/hex
                        {t.maxTurbinasProyecto > 0 ? ` · máx ${t.maxTurbinasProyecto}/proy.` : ""}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => setEditing(t)}
                          className="mr-3 text-xs font-semibold text-[#165170ff] hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => setToDelete(t)}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500">
                        No hay aerogeneradores. Crea el primero.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {(creating || editing) && (
        <TurbineModal
          turbine={editing}
          existingIds={items.map((t) => t.id)}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          variant="danger"
          title="Eliminar aerogenerador"
          message={
            <>
              ¿Eliminar <b>{toDelete.label}</b>? No se podrá deshacer.
            </>
          }
          confirmLabel="Eliminar"
          onConfirm={() => handleDelete(toDelete.id)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </main>
  );
}

function NumField({
  label,
  value,
  onChange,
  step = "any",
  min = 0,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: string;
  min?: number;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-gray-600">{label}</label>
      <input
        type="number"
        step={step}
        min={min}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#1B4F6A]"
      />
    </div>
  );
}

function TurbineModal({
  turbine,
  existingIds,
  onClose,
  onSave,
}: {
  turbine: AdminTurbine | null;
  existingIds: string[];
  onClose: () => void;
  onSave: (t: AdminTurbine, isNew: boolean) => Promise<void>;
}) {
  const isNew = turbine === null;
  const [id, setId] = useState(turbine?.id ?? "");
  const [label, setLabel] = useState(turbine?.label ?? "");
  const [detail, setDetail] = useState(turbine?.detail ?? "");
  const [potenciaKw, setPot] = useState<number>(turbine?.potenciaKw ?? 0);
  const [rotorDm, setRotor] = useState<number>(turbine?.rotorDm ?? 0);
  const [hubHm, setHub] = useState<number>(turbine?.hubHm ?? 0);
  const [elegibMinMw, setElegMin] = useState<number>(turbine?.elegibMinMw ?? 0);
  const [elegibMaxMw, setElegMax] = useState<number>(turbine?.elegibMaxMw ?? 0);
  const [turbinasPorHex, setPorHex] = useState<number>(turbine?.turbinasPorHex ?? 0);
  const [maxTurbinasProyecto, setMaxProy] = useState<number>(turbine?.maxTurbinasProyecto ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tid = id.trim();
    if (isNew && existingIds.includes(tid)) {
      setError(`Ya existe un aerogenerador con id "${tid}".`);
      return;
    }
    if (elegibMaxMw > 0 && elegibMaxMw < elegibMinMw) {
      setError("La capacidad máxima elegible no puede ser menor que la mínima.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(
        {
          id: tid || label.trim(),
          label,
          detail,
          potenciaKw,
          rotorDm,
          hubHm,
          elegibMinMw,
          elegibMaxMw,
          turbinasPorHex,
          maxTurbinasProyecto,
        },
        isNew,
      );
    } catch {
      setError("No se pudo guardar. Revisa el id (no debe estar repetido).");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(180,195,210,0.45)", backdropFilter: "blur(2px)" }}
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <h3 className="mb-4 text-base font-semibold text-gray-800">
          {isNew ? "Crear aerogenerador" : "Editar aerogenerador"}
        </h3>

        <div className="mb-3 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              ID (S / M / L)
            </label>
            <input
              value={id}
              onChange={(e) => setId(e.target.value)}
              required
              disabled={!isNew}
              placeholder="S"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#1B4F6A] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Nombre</label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#1B4F6A]"
            />
          </div>
        </div>

        <label className="mb-1 block text-xs font-medium text-gray-600">Detalle</label>
        <input
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          className="mb-4 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-[#1B4F6A]"
        />

        {/* Specs físicas */}
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
          Especificaciones de la turbina
        </p>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <NumField label="Potencia (kW)" value={potenciaKw} onChange={setPot} />
          <NumField label="Rotor Ø (m)" value={rotorDm} onChange={setRotor} />
          <NumField label="Buje H (m)" value={hubHm} onChange={setHub} />
        </div>

        {/* Elegibilidad por capacidad de proyecto */}
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
          Elegibilidad por capacidad del proyecto (MW)
        </p>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <NumField label="Capacidad mín. (MW)" value={elegibMinMw} onChange={setElegMin} />
          <NumField
            label="Capacidad máx. (MW · 0 = sin tope)"
            value={elegibMaxMw}
            onChange={setElegMax}
          />
        </div>

        {/* Distribución / área */}
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
          Distribución (grid sobre hex H3 res8)
        </p>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <NumField
            label="Turbinas por hex (res8)"
            value={turbinasPorHex}
            onChange={setPorHex}
            step="1"
          />
          <NumField
            label="Máx. por proyecto (0 = sin tope)"
            value={maxTurbinasProyecto}
            onChange={setMaxProy}
            step="1"
          />
        </div>

        {error && <p className="mb-3 text-xs font-medium text-red-600">{error}</p>}

        <div className="flex justify-end gap-3">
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
      </form>
    </div>
  );
}
