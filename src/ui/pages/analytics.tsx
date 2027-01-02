import { Collapsible } from "@astryxdesign/core/Collapsible";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Grid } from "@astryxdesign/core/Grid";
import { Text, Heading } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Chart, ChartAxis, ChartGrid, area, compactNumber, fullNumber } from "@astryxdesign/charts";
import "@astryxdesign/charts/charts.css";
import { Card } from "@astryxdesign/core/Card";
import { Selector } from "@astryxdesign/core/Selector";
import { Button } from "@astryxdesign/core/Button";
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
  const { data, refetch, isFetching } = useSuspenseQuery(
    api.history.summary.queryOptions({ input: { hours, device: device || undefined } }),
  );
  const names = useReasonNames();
  const points = toPoints(data.series, hours);
  const labelForPeriod = (period: unknown) => points[Number(period)]?.label;
  const total = data.series.reduce((s, x) => s + x.total, 0),
    blocked = data.series.reduce((s, x) => s + x.blocked, 0);
  return (
    <>
      <PageHeader
        title="Overview"
        actions={<Button variant="secondary" label="Refresh" isLoading={isFetching} onClick={() => void refetch()} />}
      />
      <HStack wrap="wrap" align="end" gap={3}>
        <Devices value={device} onChange={choose} />
        <Selector label="Last" options={periods} value={String(hours)} onChange={(h) => set(Number(h))} />
      </HStack>
      <Card padding={5}>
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
      <Grid columns={narrow ? 1 : 2} gap={5}>
        {(
          [
            ["Blocked domains", "blocked"],
            ["Resolved domains", "allowed"],
            ["Devices", "devices"],
            ["Reasons for blocking", "reasons"],
            ["Root domains", "roots"],
          ] as const
        ).map(([title, k]) => (
          <Card key={k} padding={5}>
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
      </Grid>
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
