import { Picker, PickerItem } from "@react-spectrum/s2/Picker";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useDeferredValue, useState } from "react";
import type { Summary } from "../../contract";
import { Bar, Block, Page, Row, Rows } from "../../../worker-kit/react";
import { api, useReasonNames } from "../api";
import { AreaChart } from "../chart";
import { DevicePicker, DomainName, Favicon, filterPicker } from "../components";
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
          styles={filterPicker}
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
        <dl
          className={style({
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 16,
            margin: 0,
            paddingY: 16,
            borderWidth: 0,
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderStyle: "solid",
            borderColor: "gray-200",
          })}
        >
          <Stat label="Queries" value={number(total)} />
          <Stat label="Blocked" value={number(blocked)} />
          <Stat label="Block rate" value={`${(total ? (blocked / total) * 100 : 0).toFixed(1)}%`} />
        </dl>
        <AreaChart title="Queries over time" points={toPoints(data.series, loaded.hours)} />
        <div
          className={style({
            display: "grid",
            gridTemplateColumns: { default: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" },
            columnGap: 32,
            rowGap: 40,
          })}
        >
          <TopList
            title="Resolved domains"
            rows={data.allowed}
            media={(name) => <Favicon domain={name} />}
            describe={(name) => <DomainName domain={name} />}
          />
          <TopList
            title="Blocked domains"
            rows={data.blocked}
            media={(name) => <Favicon domain={name} />}
            describe={(name) => <DomainName domain={name} />}
          />
          <TopList title="Reasons for blocking" rows={data.reasons} describe={(reason) => names([reason])} />
          <TopList title="Devices" rows={data.devices} />
          <TopList
            title="Root domains"
            rows={data.roots}
            media={(name) => <Favicon domain={name} />}
            describe={(name) => <DomainName domain={`*.${name}`} />}
          />
        </div>
      </div>
    </Page>
  );
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className={style({ font: "ui-sm", color: "neutral-subdued" })}>{label}</dt>
    <dd
      className={style({
        font: { default: "title-xl", md: "title-2xl" },
        margin: 0,
        fontVariantNumeric: "tabular-nums",
      })}
    >
      {value}
    </dd>
  </div>
);

interface TopListProps {
  title: string;
  rows: Summary["devices"];
  media?: (name: string) => ReactNode;
  describe?: (name: string) => ReactNode;
}

const TopList = ({ title, rows, media, describe = (name) => name }: TopListProps) => (
  <Block title={title}>
    <Rows empty="No data yet.">
      {rows.map(({ name, hits }) => (
        <Row
          key={name}
          media={media?.(name)}
          title={describe(name)}
          actions={<span className={style({ font: "ui", fontVariantNumeric: "tabular-nums" })}>{number(hits)}</span>}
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
