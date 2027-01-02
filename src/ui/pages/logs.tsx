import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/Stack";
import { useState, useDeferredValue } from "react";
import { useSuspenseInfiniteQuery, useMutation } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Switch } from "@astryxdesign/core/Switch";
import { Table, pixel, type TableColumn } from "@astryxdesign/core/Table";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import type { LogRow } from "../../contract";
import { api, keepSettings, useReasonNames } from "../api";
import { Domain, Devices, LastUpdate } from "../components";
import { number, ago } from "../format";
export function LogsPage() {
  const [device, pick] = useState(""),
    [text, set] = useState(""),
    [blocked, filter] = useState(false),
    [follow, live] = useState(true);
  const search = useDeferredValue(text);
  const names = useReasonNames();
  const query = useSuspenseInfiniteQuery(
    api.history.page.infiniteOptions({
      input: (offset: number) => ({
        device: device || undefined,
        search: search || undefined,
        blocked: blocked || undefined,
        offset,
      }),
      initialPageParam: 0,
      getNextPageParam: ({ next }) => next,
      refetchInterval: ({ state }) => (follow && state.data?.pages.length === 1 ? 5000 : false),
      refetchOnWindowFocus: ({ state }) => follow && state.data?.pages.length === 1,
    }),
  );
  const rows = new Map(
    query.data.pages
      .flatMap((p) => p.rows)
      .map((r) => [JSON.stringify([r.at, r.device, r.domain, r.blocked, r.reasons]), r]),
  );
  const allow = useMutation(api.rules.allow.mutationOptions(keepSettings)),
    deny = useMutation(api.rules.deny.mutationOptions(keepSettings));
  const [notice, notify] = useState("");
  const isPhone = useMediaQuery("(max-width: 700px)");
  const columns: TableColumn<LogRow & { id: string }>[] = [
    {
      key: "domain",
      header: "Domain",
      renderCell: (r) => (
        <Domain name={r.domain}>
          <div title={new Date(r.at).toLocaleString()}>
            <Text color="secondary">
              {r.device} · {ago(r.at)} · {number(r.hits)}×
            </Text>
          </div>
          {isPhone && <Reasons row={r} names={names} />}
        </Domain>
      ),
    },
    ...(isPhone
      ? []
      : [
          {
            key: "reasons",
            header: "Blocked by",
            width: pixel(260),
            renderCell: (r: LogRow) => <Reasons row={r} names={names} />,
          },
        ]),
    {
      key: "actions",
      header: <VisuallyHidden>Actions</VisuallyHidden>,
      width: pixel(isPhone ? 64 : 160),
      align: "end",
      renderCell: (r) => {
        const actions = (
          [
            ["Allow", allow],
            ["Block", deny],
          ] as const
        ).map(([label, m]) => ({
          label,
          isDisabled: allow.isPending || deny.isPending,
          onClick: () =>
            m.mutate(
              { domain: r.domain },
              { onSuccess: () => notify(r.domain + " added to " + label.toLowerCase() + "list") },
            ),
        }));
        return isPhone ? (
          <DropdownMenu
            button={{
              label: "Actions for " + r.domain,
              variant: "ghost",
              isIconOnly: true,
              icon: <EllipsisHorizontalIcon width={20} />,
            }}
            items={actions}
          />
        ) : (
          actions.map((action) => <Button key={action.label} {...action} size="sm" variant="ghost" />)
        );
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Query log"
        actions={<LastUpdate query={query} live={follow && query.data.pages.length === 1} />}
      />
      <HStack wrap="wrap" align="end" gap={3}>
        <TextInput label="Search domains" value={text} onChange={set} />
        <Devices value={device} onChange={pick} />
        <Switch label="Blocked only" value={blocked} onChange={filter} />
        <Switch
          label="Live"
          value={follow && query.data.pages.length === 1}
          isDisabled={query.data.pages.length > 1}
          onChange={live}
        />
      </HStack>
      {notice && (
        <Text as="div" display="block" color="secondary" role="status">
          {notice}
        </Text>
      )}
      <Card padding={isPhone ? 3 : 5}>
        <Table
          density="spacious"
          data={Array.from(rows, ([id, row]) => ({ id, ...row }))}
          columns={columns}
          idKey="id"
          emptyState="No matching queries."
        />
      </Card>
      {query.hasNextPage && (
        <Button
          label="Load older queries"
          isLoading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        />
      )}
    </>
  );
}
/** What has blocked a query. Most are allowed and say nothing, unless the allowlist is the reason. */
const Reasons = ({ row, names }: { row: LogRow; names: (reasons: string[]) => string }) =>
  row.reasons.length > 0 && (
    <HStack align="center" gap={2}>
      <StatusDot variant={row.blocked ? "error" : "success"} label={row.blocked ? "Blocked by" : "Allowed by"} />
      {names(row.reasons)}
    </HStack>
  );
