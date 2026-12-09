"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GUIDES, type GuideId } from "./videoManualData";
import { ANALISTA_DOC_GUIDES, ANALISTA_FAQ } from "./manualDocData";
import { useIsAdmin } from "../../Utils/useIsAdmin";

const BLUE = "#7fa8c9"; // azul pálido de títulos
const BLUE_SOFT = "#eaf2f9"; // fondo del punto activo

/** Vistas del modal: los videos de GUIDES más el manual del analista en documento. */
type View = GuideId | "analista-doc";

const fmt = (s: number) =>
    `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

const norm = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Último índice cuyo tiempo <= t (-1 si ninguno). Los tiempos van ordenados. */
function activeIndex(times: number[], t: number): number {
    let lo = 0,
        hi = times.length - 1,
        r = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= t) {
            r = mid;
            lo = mid + 1;
        } else hi = mid - 1;
    }
    return r;
}

export default function VideoManualModal({
    analistaSrc,
    adminSrc,
    onClose,
}: {
    analistaSrc: string;
    adminSrc: string;
    onClose: () => void;
}) {
    const [view, setView] = useState<View | null>(null);
    const [startAt, setStartAt] = useState(0);
    const guide = view && view !== "analista-doc" ? view : null;
    const isAdmin = useIsAdmin();

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    if (typeof document === "undefined") return null;

    const analistaOptions: { id: View; title: string; desc: string }[] = [
        { id: "analista", title: "Analista · video", desc: "Selección del área, dimensiones, mapa e informe." },
        { id: "analista-doc", title: "Analista · documento", desc: "Guías paso a paso y preguntas frecuentes." },
    ];
    const options: { id: View; title: string; desc: string }[] = isAdmin
        ? [
              { id: "admin", title: "Administración · video", desc: "Usuarios, variables, calibración, metadatos y masters." },
              ...analistaOptions,
          ]
        : analistaOptions;

    const open = (id: View, at = 0) => {
        setStartAt(at);
        setView(id);
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ backgroundColor: "rgba(30,45,60,0.45)", backdropFilter: "blur(6px)" }}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label="Video manual"
                className="relative flex max-h-[94vh]  max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
                    <div className="flex items-center gap-3">
                        {view && (
                            <button
                                type="button"
                                onClick={() => setView(null)}
                                className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-50"
                            >
                                ← Volver
                            </button>
                        )}
                        <h3 className="text-base font-bold" style={{ color: BLUE }}>
                            Manual de uso
                            {guide ? ` · ${GUIDES[guide].title}` : view === "analista-doc" ? " · Analista · documento" : ""}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar"
                        className="text-gray-400 hover:text-gray-600"
                    >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </header>

                {!view ? (
                    <div className="grid w-[25rem] gap-4 p-6 ">
                        {options.map((o) => (
                            <button
                                key={o.id}
                                type="button"
                                onClick={() => open(o.id)}
                                className="rounded-xl border border-gray-200 p-6 text-left transition-colors hover:bg-[#eaf2f9]"
                            >
                                <p className="text-lg font-bold" style={{ color: BLUE }}>
                                    {o.title}
                                </p>
                                <p className="mt-1 text-sm text-gray-600">{o.desc}</p>
                            </button>
                        ))}
                    </div>
                ) : view === "analista-doc" ? (
                    <DocIndex onVideo={(at) => open("analista", at)} />
                ) : (
                    <GuidePlayer
                        key={`${view}-${startAt}`}
                        id={view}
                        src={view === "admin" ? adminSrc : analistaSrc}
                        startAt={startAt}
                    />
                )}
            </div>
        </div>,
        document.body,
    );
}

function GuidePlayer({ id, src, startAt = 0 }: { id: GuideId; src: string; startAt?: number }) {
    const { cues, points } = GUIDES[id];
    const videoRef = useRef<HTMLVideoElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const [time, setTime] = useState(0);
    const [showCaptions, setShowCaptions] = useState(true);
    const [query, setQuery] = useState("");

    const cueTimes = useMemo(() => cues.map((c) => c[0]), [cues]);
    const pointTimes = useMemo(() => points.map((p) => p[0]), [points]);
    const cueIdx = activeIndex(cueTimes, time);
    const pointIdx = activeIndex(pointTimes, time);
    const caption = cueIdx >= 0 ? cues[cueIdx][1] : "";

    const q = norm(query.trim());
    const visible = points
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => !q || norm(p[1]).includes(q));

    // Mantiene el punto activo centrado en la lista (solo dentro de la lista).
    useEffect(() => {
        if (q) return;
        const list = listRef.current;
        const el = list?.querySelector<HTMLElement>(`[data-idx="${pointIdx}"]`);
        if (!list || !el) return;
        list.scrollTo({
            top: el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2,
            behavior: "smooth",
        });
    }, [pointIdx, q]);

    const seek = (t: number) => {
        const v = videoRef.current;
        if (!v) return;
        v.currentTime = t;
        void v.play();
    };

    return (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-[1fr_320px] md:overflow-hidden">
            {/* Izquierda: video + subtítulos */}
            <div className="flex min-w-0 flex-col gap-3">
                <video
                    ref={videoRef}
                    src={src}
                    controls
                    onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                        if (startAt > 0) e.currentTarget.currentTime = startAt;
                    }}
                    className="aspect-video w-full h-[23rem] rounded-lg bg-black"
                />
                <div className="flex items-start gap-2">
                    <button
                        type="button"
                        onClick={() => setShowCaptions((s) => !s)}
                        aria-pressed={showCaptions}
                        className="shrink-0 mb-[0.3rem] rounded-full border border-[#165170ff]  px-3 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-50"
                    >
                        Subtítulos {showCaptions ? "on" : "off"}
                    </button>

                    <p
                        className="min-h-[4.5rem] border-[#165170ff] font-semibold border-[0.2rem] flex-1 rounded-lg px-3 py-2 text-sm leading-snug text-[#165170ff]"
                        style={{ backgroundColor: BLUE_SOFT }}
                        aria-live="off"
                    >
                        {showCaptions ? caption : ""}
                    </p>
                </div>
            </div>

            {/* Derecha: índice clickeable */}
            <aside className="flex min-h-0 flex-col md:max-h-[calc(94vh-7rem)]">
                <h4 className="mb-2 text-sm font-bold" style={{ color: BLUE }}>
                    Índice
                </h4>
                <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar un punto"
                    aria-label="Buscar en el índice"
                    className="mb-2 w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:border-[#7fa8c9]"
                />
                <ul ref={listRef} className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-1">
                    {visible.map(({ p, i }) => {
                        const active = i === pointIdx;
                        return (
                            <li key={i} data-idx={i}>
                                <button
                                    type="button"
                                    onClick={() => seek(p[0])}
                                    aria-current={active ? "true" : undefined}
                                    className={`flex w-full items-baseline justify-between gap-2 rounded-md px-3 py-1.5 text-left text-[13px] transition-colors ${active ? "font-semibold" : "text-gray-700 hover:bg-gray-50"
                                        }`}
                                    style={active ? { backgroundColor: BLUE_SOFT, color: BLUE } : undefined}
                                >
                                    <span>{p[1]}</span>
                                    <span className="shrink-0 tabular-nums text-[11px] text-gray-400">{fmt(p[0])}</span>
                                </button>
                            </li>
                        );
                    })}
                    {visible.length === 0 && (
                        <li className="px-3 py-2 text-sm text-gray-400">Sin resultados.</li>
                    )}
                </ul>
            </aside>
        </div>
    );
}

/** Índice del manual del analista en documento: guías de Scribe + preguntas frecuentes. */
function DocIndex({ onVideo }: { onVideo: (at: number) => void }) {
    return (
        <div className="grid min-h-0 w-[min(56rem,92vw)] flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-[1fr_300px]">
            <section>
                <h4 className="mb-1 text-sm font-bold" style={{ color: BLUE }}>
                    Guías paso a paso
                </h4>
                <p className="mb-3 text-xs text-gray-500">Cada guía se abre en una pestaña nueva, con capturas de cada paso.</p>
                <ol className="flex flex-col gap-2">
                    {ANALISTA_DOC_GUIDES.map((g, i) => (
                        <li key={g.title} className="flex items-start gap-3 rounded-xl border border-gray-200 p-3">
                            <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                                style={{ backgroundColor: BLUE_SOFT, color: BLUE }}
                            >
                                {i + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                                {g.url ? (
                                    <a
                                        href={g.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-sm font-semibold text-[#165170ff] hover:underline"
                                    >
                                        {g.title} ↗
                                    </a>
                                ) : (
                                    <p className="text-sm font-semibold text-gray-700">
                                        {g.title}{" "}
                                        <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">
                                            Próximamente
                                        </span>
                                    </p>
                                )}
                                <p className="mt-0.5 text-xs text-gray-500">{g.desc}</p>
                            </div>
                            {g.videoAt !== undefined && (
                                <button
                                    type="button"
                                    onClick={() => onVideo(g.videoAt!)}
                                    className="shrink-0 rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-50"
                                    title="Ver esta parte en el video"
                                >
                                    ▶ {fmt(g.videoAt)}
                                </button>
                            )}
                        </li>
                    ))}
                </ol>
            </section>

            <aside className="min-h-0 md:max-h-[calc(94vh-7rem)] md:overflow-y-auto">
                <h4 className="mb-3 text-sm font-bold" style={{ color: BLUE }}>
                    Preguntas frecuentes
                </h4>
                <div className="flex flex-col gap-1">
                    {ANALISTA_FAQ.map((f) => (
                        <details key={f.q} className="group rounded-md px-3 py-2 open:bg-[#eaf2f9]">
                            <summary className="cursor-pointer text-[13px] font-semibold text-gray-700 group-open:text-[#165170ff]">
                                {f.q}
                            </summary>
                            <p className="mt-1 text-[13px] leading-snug text-gray-600">{f.a}</p>
                        </details>
                    ))}
                </div>
            </aside>
        </div>
    );
}
