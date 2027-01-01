import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import {
  CategoryScale,
  Chart,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { Block } from "../../worker-kit/react";
import { useMedia } from "./media";

Chart.register(CategoryScale, Filler, LinearScale, LineController, LineElement, PointElement, Tooltip);

type Point = { label: string; total: number; blocked: number };
/** The front one first. */
const SERIES = [
  { key: "blocked", label: "Blocked", color: style({ backgroundColor: "negative" }) },
  { key: "total", label: "All", color: style({ backgroundColor: "informative" }) },
] as const;

/** All and blocked queries as areas. Canvas knows no tokens, so the colors come from the legend. */
export function AreaChart({ title, points }: { title: string; points: Point[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  const chart = useRef<Chart<"line", number[], string>>(null);
  const isDark = useMedia("(prefers-color-scheme: dark)");

  useEffect(() => {
    const dots = [...legend.current!.querySelectorAll("[data-color]")];
    const { color, borderColor, fontFamily } = getComputedStyle(legend.current!);
    const ticks = { color, font: { family: fontFamily } };
    const drawn = new Chart(canvas.current!, {
      type: "line",
      data: {
        labels: points.map((point) => point.label),
        datasets: SERIES.map(({ key, label }, i) => {
          const line = getComputedStyle(dots[i]!).backgroundColor;
          return {
            label,
            data: points.map((point) => point[key]),
            borderColor: line,
            backgroundColor: `color-mix(in srgb, ${line} 20%, transparent)`,
            pointBackgroundColor: line,
            fill: true,
            borderWidth: 2,
            pointRadius: 0,
            cubicInterpolationMode: "monotone",
          };
        }),
      },
      options: {
        locale: "en",
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { grid: { display: false }, ticks: { ...ticks, maxTicksLimit: 8, maxRotation: 0 } },
          y: { beginAtZero: true, border: { display: false }, grid: { color: borderColor }, ticks },
        },
      },
    });
    chart.current = drawn;
    return () => drawn.destroy();
  }, [points, isDark]);

  const show = (index: number | null) => {
    const active = index === null ? [] : SERIES.map((_, datasetIndex) => ({ datasetIndex, index }));
    chart.current?.setActiveElements(active);
    chart.current?.tooltip?.setActiveElements(active, { x: 0, y: 0 });
    chart.current?.update("none");
  };
  const onKeyDown = ({ key }: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
    if (!step) return;
    const from = chart.current?.getActiveElements()[0]?.index ?? points.length - 1 - step;
    show(Math.min(points.length - 1, Math.max(0, from + step)));
  };

  const colors = (
    <ul
      ref={legend}
      className={style({
        font: "ui-sm",
        color: "neutral-subdued",
        // The color of the grid. There is no border here.
        borderColor: "gray-200",
        display: "flex",
        gap: 16,
        margin: 0,
        padding: 0,
        listStyleType: "none",
      })}
    >
      {SERIES.map(({ key, label, color }) => (
        <li key={key} className={style({ display: "flex", alignItems: "center", gap: 8 })}>
          <span data-color className={`${color} ${style({ size: 8, borderRadius: "full" })}`} />
          {label}
        </li>
      ))}
    </ul>
  );

  return (
    <Block title={title} action={colors}>
      <div className={style({ position: "relative", height: 224 })}>
        <canvas
          ref={canvas}
          role="img"
          tabIndex={0}
          aria-label={`${title}. Use the arrow keys to read values.`}
          onKeyDown={onKeyDown}
          onBlur={() => show(null)}
        />
      </div>
    </Block>
  );
}
