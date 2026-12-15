/**
 * Gráfico de barras horizontales en SVG puro (US06-03). Alternativa al radar
 * para los puntajes por dimensión (y fallback cuando hay <3 dimensiones, que
 * el radar no puede dibujar). Colores hex inline para capturarse limpio en el
 * PDF (html2canvas-pro), igual que RadarChart/PieChart.
 *
 * B8: lectura PORCENTUAL (0–100 %) con color por dimensión y un eje explícito
 * de referencia. Se reserva más ancho para las etiquetas largas del criterio;
 * a cambio, las barras quedan más compactas y no se recortan los nombres.
 */
type Bar = { label: string; value: number; color?: string }; // value en escala 0–100; color por dimensión

const TICKS = [0, 25, 50, 75, 100]; // referencias del eje (en %)

export default function BarChart({
  data,
  width = 340,
  className = "",
}: {
  data: Bar[];
  width?: number;
  className?: string;
}) {
  if (data.length === 0) return null;

  const rowH = 22;
  const gap = 10;
  // Más espacio a la izquierda para criterios/subcriterios largos (p. ej.
  // "Falta de gobernanza..."); la lista de origen conserva el nombre completo.
  const padL = 156;
  const padR = 40;
  const padY = 8;
  const axisH = 22;
  const barW = Math.max(48, width - padL - padR);
  const barsBottom = padY + data.length * rowH + (data.length - 1) * gap;
  const height = barsBottom + axisH;
  const xFor = (pct: number) => padL + (pct / 100) * barW;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={`Idoneidad por dimensión (porcentaje): ${data
        .map((a) => `${a.label} ${Math.round(a.value)} %`)
        .join(", ")}`}
    >
      {/* Rejilla de referencia: líneas verticales en 0·25·50·75·100 % detrás de
          las barras, para leer cada barra sobre la escala. */}
      {TICKS.map((t) => (
        <line
          key={`grid-${t}`}
          x1={xFor(t)}
          y1={padY}
          x2={xFor(t)}
          y2={barsBottom}
          stroke="#e5e7eb"
          strokeWidth={1}
        />
      ))}

      {data.map((d, i) => {
        const y = padY + i * (rowH + gap);
        const mid = y + rowH / 2;
        const v = Math.max(0, Math.min(100, d.value));
        const w = (v / 100) * barW;
        const color = d.color ?? "#165170";
        return (
          <g key={i}>
            <text
              x={padL - 6}
              y={mid}
              fontSize={11}
              fill="#4b5563"
              fontWeight={600}
              textAnchor="end"
              dominantBaseline="middle"
            >
              <title>{d.label}</title>
              {d.label}
            </text>
            <rect x={padL} y={mid - 5} width={barW} height={10} rx={5} fill="#e5e7eb" />
            <rect x={padL} y={mid - 5} width={w} height={10} rx={5} fill={color}>
              <title>{`${d.label}: ${d.value.toFixed(1)} % de idoneidad`}</title>
            </rect>
            <text
              x={padL + barW + 4}
              y={mid}
              fontSize={12}
              fill={color}
              fontWeight={700}
              dominantBaseline="middle"
            >
              {`${Math.round(v)} %`}
            </text>
          </g>
        );
      })}

      {/* Etiquetas del eje de referencia (0–100 %) bajo las barras. */}
      {TICKS.map((t) => (
        <text
          key={`lbl-${t}`}
          x={xFor(t)}
          y={barsBottom + 13}
          fontSize={10}
          fill="#9ca3af"
          fontWeight={600}
          textAnchor={t === 0 ? "start" : t === 100 ? "end" : "middle"}
          dominantBaseline="middle"
        >
          {`${t} %`}
        </text>
      ))}
    </svg>
  );
}
