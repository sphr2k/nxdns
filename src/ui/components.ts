// The package exports only the Tailwind source, not this finished stylesheet.
import "../../node_modules/basecoat-css/dist/basecoat.cdn.min.css";
import "./components.css";
import "basecoat-css/basecoat";
import "basecoat-css/chart";
import "basecoat-css/dropdown-menu";
import "basecoat-css/tabs";
import "basecoat-css/toast";
import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { isDarkImage } from "./icon-tone";

declare global {
  interface Window {
    basecoat: { chart(canvas: HTMLCanvasElement, options: object): void };
  }
}

Chart.register(CategoryScale, Filler, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip);

type Attributes = Record<string, string | ((event: any) => unknown) | undefined>;
type Child = string | Node;
type Text = Child | Child[];

export function el<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === "function") Object.assign(node, { [name]: value });
    else if (value !== undefined) node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

const ICONS = {
  close: "M18 6 6 18M6 6l12 12",
  more: "M12 5h.01M12 12h.01M12 19h.01",
};
function icon(name: keyof typeof ICONS) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const look = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "aria-hidden": "true",
  };
  for (const [key, value] of Object.entries(look)) svg.setAttribute(key, value);
  line.setAttribute("d", ICONS[name]);
  svg.append(line);
  return svg;
}

export const button = (label: string, onclick: () => unknown, variant = "outline") =>
  el("button", { type: "button", class: "btn", "data-variant": variant, "data-size": "sm", onclick }, label);

export const iconButton = (name: keyof typeof ICONS, label: string, attributes: Attributes) =>
  el(
    "button",
    {
      type: "button",
      class: "btn",
      "data-variant": "ghost",
      "data-size": "icon-sm",
      "aria-label": label,
      title: label,
      ...attributes,
    },
    icon(name),
  );

export const badge = (label: string, variant: string) => el("span", { class: "badge", "data-variant": variant }, label);

export interface ItemOptions {
  media?: Node;
  title: Text;
  text?: Text;
  details?: Text;
  aside?: [title: Text, text: Text];
  actions?: Node[];
  accent?: "primary" | "destructive";
  size?: "xs" | "sm";
}

/**
 * Basecoat's item. `accent` colors its edge, `aside` is a second text at the end: [title, text].
 * Every text is a string or a list of nodes.
 */
export function item({ media, title, text, details, aside, actions = [], accent, size = "sm" }: ItemOptions) {
  const list = (value: Text) => (Array.isArray(value) ? value : [value]);
  const section = (heading: Text, ...texts: (Text | undefined)[]) =>
    el("section", {}, el("h3", {}, ...list(heading)), ...texts.flatMap((t) => (t ? [el("p", {}, ...list(t))] : [])));
  return el(
    "li",
    { class: "item", "data-size": size, "data-variant": "outline", "data-accent": accent },
    ...(media ? [el("figure", {}, media)] : []),
    section(title, text, details),
    ...(aside ? [section(...aside)] : []),
    ...(actions.length ? [el("aside", {}, ...actions)] : []),
  );
}

/** Shows the items, or Basecoat's empty state. */
export const fill = (group: Element, items: Element[], empty = "") =>
  group.replaceChildren(
    ...(items.length ? items : [el("li", { class: "empty" }, el("header", {}, el("p", {}, empty)))]),
  );

/** Basecoat's dropdown menu behind a button with three dots. */
export const menu = (label: string, ...items: Node[]) =>
  el(
    "div",
    { class: "dropdown-menu" },
    iconButton("more", label, { "aria-haspopup": "menu", "aria-expanded": "false" }),
    el(
      "div",
      { "data-popover": "", "data-align": "end", "aria-hidden": "true" },
      el("div", { role: "menu" }, ...items),
    ),
  );
export const menuItem = (label: string, onclick: () => unknown) =>
  el("button", { type: "button", role: "menuitem", onclick }, label);

/** The icon of a site, or a gap of its size. */
export const favicon = (domain: string) =>
  el("img", {
    class: "favicon",
    alt: "",
    loading: "lazy",
    src: `/api/icon?domain=${domain}`,
    onload: ({ target }: { target: HTMLImageElement }) =>
      isDarkImage(target) && target.setAttribute("data-tone", "dark"),
    onerror: ({ target }: { target: HTMLImageElement }) => target.setAttribute("data-state", "missing"),
  });

/** Basecoat's chart with areas. `series`: key of the row → { label, color }, the front one last. */
export function areaChart(
  canvas: HTMLCanvasElement,
  data: Record<string, string | number>[],
  series: Record<string, { label: string; color: string }>,
) {
  const show = (index: number | null) => {
    const chart = Chart.getChart(canvas);
    if (!chart) return;
    const points = index === null ? [] : chart.data.datasets.map((_, datasetIndex) => ({ datasetIndex, index }));
    chart.setActiveElements(points);
    chart.tooltip?.setActiveElements(points, { x: 0, y: 0 });
    chart.update("none");
  };
  canvas.onblur = () => show(null);
  canvas.onkeydown = ({ key }) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[key];
    if (!step) return;
    const from = Chart.getChart(canvas)?.getActiveElements()[0]?.index ?? data.length - 1 - step;
    show(Math.min(data.length - 1, Math.max(0, from + step)));
  };

  const keys = Object.keys(series);
  window.basecoat.chart(canvas, {
    Chart,
    type: "line",
    data,
    legend: true,
    series: Object.fromEntries(
      keys.map((key, i) => [
        key,
        {
          ...series[key],
          surface: { from: 0.4, to: 0.05 },
          dataset: {
            fill: true,
            order: keys.length - i,
            borderWidth: 2,
            pointRadius: 0,
            cubicInterpolationMode: "monotone",
          },
        },
      ]),
    ),
    options: {
      locale: "en",
      animation: false,
      scales: { x: { ticks: { maxTicksLimit: 8, maxRotation: 0 } }, y: { beginAtZero: true } },
    },
  });
}
