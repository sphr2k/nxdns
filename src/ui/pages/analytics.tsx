import { Collapsible } from "@astryxdesign/core/Collapsible";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Grid } from "@astryxdesign/core/Grid";
import { Text, Heading } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Link } from "@tanstack/react-router";
import { Button } from "@astryxdesign/core/Button";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Chart, ChartAxis, ChartGrid, area, compactNumber, fullNumber } from "@astryxdesign/charts";
import "@astryxdesign/charts/charts.css";
import { Card } from "@astryxdesign/core/Card";
import { Selector } from "@astryxdesign/core/Selector";

import { PageHeader } from "@sphr2k/app-kit/react";

import { Devices, Domain } from "../components";
import { api, useReasonNames } from "../api";
import { number } from "../format";
import type { Summary } from "../../contract";
const series = [
  area("total", { label: "All queries", curve: "monotone", stroke: true, opacity: 0.14, formatValue: fullNumber() }),
  area("blocked", { label: "Blocked", curve: "monotone", stroke: true, opacity: 0.14, formatValue: fullNumber() }),
];
const periods = [6, 24, 168, 720, 2160].map((h, i) => ({
  value: String(h),
  label: ["6 hours", "24 hours", "7 days", "30 days", "90 days"][i],
}));
export default function Analytics() {
  const narrow = useMediaQuery("(max-width: 700px)");
  const [hours, set] = useState(24),
    [device, choose] = useState("");
  const query = useSuspenseQuery(
    api.history.summary.queryOptions({
      refetchInterval: 60_000,
      staleTime: 90_000,
      input: { hours, device: device || undefined },
    }),
  );
  const { data } = query;
  const freshness = chartStatus(query);
  const names = useReasonNames();
  const points = toPoints(data.series, hours);
  const labelForPeriod = (period: unknown) => points[Number(period)]?.label;
  const total = data.series.reduce((s, x) => s + x.total, 0),
    blocked = data.series.reduce((s, x) => s + x.blocked, 0);
  return (
    <>
      <PageHeader title="Overview" actions={<ConnectionStatus />} />
      <HStack wrap="wrap" align="end" gap={3}>
        <Devices value={device} onChange={choose} />
        <Selector label="Last" options={periods} value={String(hours)} onChange={(h) => set(Number(h))} />
      </HStack>
      <Card padding={5}>
        <div className="chart-summary">
          <Grid columns={3} gap={2} className="metrics">
            {[
              ["Queries", number(total)],
              ["Blocked", number(blocked)],
              ["Block rate", total ? ((100 * blocked) / total).toFixed(1) + "%" : "—"],
            ].map(([label, v]) => (
              <VStack key={label} gap={1}>
                <Text as="div" display="block" color="secondary">
                  {label}
                </Text>
                <strong>{v}</strong>
              </VStack>
            ))}
          </Grid>
          <span className="chart-freshness" role="status">
            <StatusDot aria-hidden="true" label={freshness.label} variant={freshness.variant} />
            {freshness.label}
          </span>
        </div>
        <div className="graph">
          <Chart
            data={points}
            xKey="period"
            formatXValue={labelForPeriod}
            series={series}
            height={narrow ? 210 : 260}
            yDomain={[0, Math.max(5, ...points.map((point) => point.total))]}
            grid={<ChartGrid vertical={false} />}
            axes={
              <>
                <ChartAxis position="left" formatTick={compactNumber} />
                <ChartAxis position="bottom" showTicks maxTicks={narrow ? 4 : 8} formatTick={labelForPeriod} />
              </>
            }
            legend
            tooltip
          />
        </div>
        <Collapsible defaultIsOpen={false} trigger="Query counts by period">
          {points.map((p, i) => (
            <HStack wrap="wrap" align="center" justify="between" gap={3} className="line" key={i}>
              {p.label}
              <span>
                {number(p.total)} queries · {number(p.blocked)} blocked
              </span>
            </HStack>
          ))}
        </Collapsible>
      </Card>
      <div className="rankings">
        {(
          [
            ["Blocked domains", "blocked"],
            ["Resolved domains", "allowed"],
            ["Root domains", "roots"],
            ["Devices", "devices"],
            ["Reasons for blocking", "reasons"],
          ] as const
        ).map(([title, k]) => (
          <Card key={k} padding={5} className="ranking">
            <Heading level={2}>{title}</Heading>
            {!data[k].length && (
              <Text as="div" display="block" color="secondary">
                No queries in this period.
              </Text>
            )}
            {data[k].map(({ name, hits }) => (
              <div className="rank" key={name}>
                <HStack align="start" justify="between" gap={3} className="line">
                  {k === "reasons" || k === "devices" ? (
                    <span>{k === "reasons" ? names([name]) : name}</span>
                  ) : (
                    <Domain name={name} />
                  )}
                  <b>{number(hits)}</b>
                </HStack>
                <i style={{ width: (100 * hits) / Math.max(1, ...data[k].map((r) => r.hits)) + "%" }} />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </>
  );
}
function toPoints(series: Summary["series"], hours: number) {
  const daily = hours > 48;
  const size = daily ? 24 : 1;
  const now = Math.floor(Date.now() / 3_600_000);
  const format = new Intl.DateTimeFormat(
    "en",
    daily ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  );
  const points = Array.from({ length: hours / size }, (_, i) => ({
    period: String(i),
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

function chartStatus(query: { isRefetchError: boolean; isPaused: boolean; isFetching: boolean; isStale: boolean }) {
  if (query.isPaused) return { variant: "warning", label: "Paused" } as const;
  if (query.isFetching) return { variant: "neutral", label: "Updating…" } as const;
  if (query.isRefetchError) return { variant: "error", label: "Refresh failed" } as const;
  if (query.isStale) return { variant: "warning", label: "Out of date" } as const;
  return { variant: "success", label: "Up to date" } as const;
}

function ConnectionStatus() {
  const probe = useQuery({ queryKey: ["connection"], queryFn: findConnection, retry: false, refetchOnMount: "always" });
  const checking = probe.isFetching || probe.isPending;
  const status = probe.isPaused
    ? "warning"
    : checking
      ? "neutral"
      : probe.isError
        ? "warning"
        : probe.data
          ? "success"
          : "error";
  const message = {
    neutral: "Checking DNS…",
    warning: probe.isPaused ? "Check paused" : "Check failed",
    success: "Using nxdns",
    error: "nxdns not detected",
  }[status];
  return (
    <div className="connection-check">
      <span
        role="status"
        className="connection-info"
        title={status === "success" ? "This browser is using nxdns · " + probe.data : undefined}
      >
        <StatusDot variant={status} label={message} aria-hidden="true" />
        {status === "error" ? (
          <Link to="/settings" title="Check your device profile in Settings">
            {message}
          </Link>
        ) : (
          message
        )}
        {status === "success" && <span className="connection-profile">· {probe.data}</span>}
      </span>
      <Button
        isIconOnly
        icon={<ArrowPathIcon width={16} aria-hidden="true" />}
        label="Check again"
        tooltip="Check this browser’s DNS again"
        size="sm"
        variant="ghost"
        isDisabled={checking && !probe.isPaused}
        onClick={() => void probe.refetch()}
      />
    </div>
  );
}

async function findConnection(): Promise<string | null> {
  // KV can take a moment, so a miss gets a second try with a new name.
  for (let attempt = 0; attempt < 2; attempt++) {
    const id = crypto.randomUUID();
    // The name does not exist. Only the lookup matters.
    await fetch(`https://${id}.nxdns.test/`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
    const { device } = await api.devices.probe.call({ id });
    if (device) return device;
  }
  return null;
}
