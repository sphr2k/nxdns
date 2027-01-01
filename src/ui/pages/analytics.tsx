import { Picker, PickerItem } from "@react-spectrum/s2/Picker";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useDeferredValue, useState } from "react";
import type { Summary } from "../../contract";
import { api, useReasonNames } from "../api";
import { AreaChart } from "../chart";
import { Bar, Block, DevicePicker, DomainName, Favicon, Page, Row, Rows } from "../components";
import { number } from "../format";

const PERIODS = [
  { id: 6, label: "Last 6 hours" },
  { id: 24, label: "Last 24 hours" },
  { id: 168, label: "Last 7 days" },
  { id: 720, label: "Last 30 days" },
  { id: 2160, label: "Last 3 months" },
];

export default function AnalyticsPage() {
  const [filter, setFilter] = useState({ hours: 24, device: "" });
  // The old numbers stay until the new ones are there.
  const loaded = useDeferredValue(filter);
  const { data } = useSuspenseQuery(
    api.history.summary.queryOptions({
      input: { hours: loaded.hours, device: loaded.device || undefined },
      // These queries are the expensive ones.
      staleTime: 60_000,
    }),
  );
  const names = useReasonNames();
  const sum = (key: "total" | "blocked") => data.series.reduce((total, row) => total + row[key], 0);
  const [total, blocked] = [sum("total"), sum("blocked")];

  return (
    <Page>
      <Bar>
        <DevicePicker value={filter.device} onChange={(device) => setFilter((others) => ({ ...others, device }))} />
        <Picker
          aria-label="Period"
          items={PERIODS}
          value={filter.hours}
          onChange={(hours) => setFilter((others) => ({ ...others, hours: Number(hours) }))}
        >
          {({ id, label }) => <PickerItem id={id}>{label}</PickerItem>}
        </Picker>
      </Bar>
      <div
        className={style({
          display: "flex",
          flexDirection: "column",
          gap: 40,
          opacity: { isStale: 0.6 },
        })({ isStale: filter !== loaded })}
      >
        <div className={style({ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 })}>
          <Stat value={number(total)} label="queries" />
          <Stat value={number(blocked)} label="blocked" isBlocked />
          <Stat value={`${(total ? (blocked / total) * 100 : 0).toFixed(1)}%`} label="of queries blocked" />
        </div>
        <Block title="Queries over time">
          <AreaChart
            label="Queries over time. Use the arrow keys to read values."
            points={toPoints(data.series, loaded.hours)}
          />
        </Block>
        <div
          className={style({
            display: "grid",
            gridTemplateColumns: { default: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" },
            columnGap: 24,
            rowGap: 40,
          })}
        >
          <TopList
            title="Resolved domains"
            text="Allowed, because no list contains them or the allowlist does."
            rows={data.allowed}
            media={(name) => <Favicon domain={name} />}
          />
          <TopList
            title="Blocked domains"
            text="Blocked by a blocklist or the denylist."
            rows={data.blocked}
            media={(name) => <Favicon domain={name} />}
            accent="blocked"
          />
          <TopList
            title="Reasons for blocking"
            text="The lists that blocked the most queries."
            rows={data.reasons}
            describe={(reason) => names([reason])}
          />
          <TopList title="Devices" text="Devices making the queries." rows={data.devices} />
          <TopList
            title="Root domains"
            text="All queries for a domain and its subdomains."
            rows={data.roots}
            media={(name) => <Favicon domain={name} />}
            describe={(name) => <DomainName domain={`*.${name}`} />}
          />
        </div>
      </div>
    </Page>
  );
}

const Stat = ({ value, label, isBlocked }: { value: string; label: string; isBlocked?: boolean }) => (
  <div>
    <div
      className={style({
        font: { default: "title-xl", md: "title-3xl" },
        color: { default: "neutral", isBlocked: "negative" },
        fontVariantNumeric: "tabular-nums",
      })({ isBlocked })}
    >
      {value}
    </div>
    <div className={style({ font: "body-sm" })}>{label}</div>
  </div>
);

interface TopListProps {
  title: string;
  text: string;
  rows: Summary["devices"];
  media?: (name: string) => ReactNode;
  describe?: (name: string) => ReactNode;
  accent?: "blocked";
}

const TopList = ({ title, text, rows, media, describe = (name) => name, accent }: TopListProps) => (
  <Block title={title} text={text}>
    <Rows empty="No data yet.">
      {rows.map(({ name, hits }) => (
        <Row
          key={name}
          media={media?.(name)}
          title={describe(name)}
          accent={accent}
          actions={<span className={style({ font: "body-sm" })}>{number(hits)}</span>}
        />
      ))}
    </Rows>
  </Block>
);

/** One point per hour, or per day for long periods, including the ones without queries. */
function toPoints(series: Summary["series"], hours: number) {
  const daily = hours > 48;
  const size = daily ? 24 : 1;
  const now = Math.floor(Date.now() / 3_600_000);
  const format = new Intl.DateTimeFormat("en", daily ? { day: "numeric", month: "short" } : { timeStyle: "short" });
  const points = Array.from({ length: hours / size }, (_, i) => ({
    label: format.format((now - (hours / size - 1 - i) * size) * 3_600_000),
    total: 0,
    blocked: 0,
  }));
  for (const row of series) {
    const point = points[points.length - 1 - Math.floor((now - row.hour) / size)];
    if (!point) continue;
    point.total += row.total;
    point.blocked += row.blocked;
  }
  return points;
}
