import { ActionButton } from "@react-spectrum/s2/ActionButton";
import { ActionMenu, MenuItem } from "@react-spectrum/s2/ActionMenu";
import { Button } from "@react-spectrum/s2/Button";
import { SearchField } from "@react-spectrum/s2/SearchField";
import { StatusLight } from "@react-spectrum/s2/StatusLight";
import { Switch } from "@react-spectrum/s2/Switch";
import { Cell, Column, Row as TableRow, TableBody, TableHeader, TableView } from "@react-spectrum/s2/TableView";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import Refresh from "@react-spectrum/s2/icons/Refresh";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { LogRow } from "../../contract";
import { Bar, Block, Row, Rows } from "../../../worker-kit/react";
import { api, keepSettings, useReasonNames } from "../api";
import { Decision, DevicePicker, DomainName, Favicon } from "../components";
import { ago, number } from "../format";
import { useMedia } from "../media";

/** What makes a row the same one after the next load. Its hits can grow. */
const keyOf = ({ at, device, domain, blocked, reasons }: LogRow) => [at, device, domain, blocked, reasons].join(" ");

export function LogsPage() {
  const [filter, setFilter] = useState({ search: "", blocked: false, device: "" });
  // The old rows stay until the new ones are there.
  const loaded = useDeferredValue(filter);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const names = useReasonNames();

  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, refetch, isRefetching } = useSuspenseInfiniteQuery(
    api.history.page.infiniteOptions({
      input: (offset: number) => ({ ...loaded, blocked: loaded.blocked || undefined, offset }),
      initialPageParam: 0,
      getNextPageParam: ({ next }) => next,
      // The first page follows the log. Whoever reads older queries, or uses a menu, keeps the rows where they are.
      refetchInterval: ({ state }) => state.data?.pages.length === 1 && !isMenuOpen && 5000,
      refetchOnWindowFocus: ({ state }) => state.data?.pages.length === 1,
    }),
  );
  const isFollowing = data.pages.length === 1;
  const isLive = isFollowing && !isMenuOpen;
  // New queries move the older ones, so a page can repeat rows of the one before.
  const rows = [...new Map(data.pages.flatMap((page) => page.rows).map((row) => [keyOf(row), row]))].map(
    ([id, row]) => ({ id, ...row }),
  );
  const isStale = filter !== loaded;
  const List = useMedia("(min-width: 1024px)") ? LogTable : LogRows;

  return (
    <Block>
      <Bar>
        <SearchField
          aria-label="Search domains"
          placeholder="Search domains"
          onSubmit={(search) => setFilter((others) => ({ ...others, search }))}
          onClear={() => setFilter((others) => ({ ...others, search: "" }))}
          styles={style({ flexGrow: 1, flexBasis: { default: "full", sm: 192 } })}
        />
        <DevicePicker value={filter.device} onChange={(device) => setFilter((others) => ({ ...others, device }))} />
        <Switch
          isSelected={filter.blocked}
          onChange={(blocked) => setFilter((others) => ({ ...others, blocked }))}
          styles={style({ flexGrow: { default: 1, sm: 0 } })}
        >
          Blocked only
        </Switch>
        <StatusLight variant={isLive ? "positive" : "neutral"}>{isLive ? "Live" : "Paused"}</StatusLight>
        <ActionButton isQuiet aria-label="Refresh" isPending={isRefetching && !isFollowing} onPress={() => refetch()}>
          <Refresh />
        </ActionButton>
      </Bar>
      <List rows={rows} names={names} isStale={isStale} onMenuChange={setMenuOpen} />
      {hasNextPage && (
        <Button
          variant="secondary"
          styles={style({ alignSelf: "center" })}
          isPending={isFetchingNextPage}
          onPress={() => fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </Block>
  );
}

interface ListProps {
  rows: (LogRow & { id: string })[];
  names: (reasons: string[]) => string;
  isStale: boolean;
  onMenuChange: (isOpen: boolean) => void;
}

const LogTable = ({ rows, names, isStale, onMenuChange }: ListProps) => (
  <TableView
    aria-label="Queries"
    isQuiet
    overflowMode="wrap"
    loadingState={isStale ? "filtering" : "idle"}
    styles={style({ width: "full" })}
  >
    <TableHeader>
      <Column isRowHeader>Domain</Column>
      <Column width={216}>Decision</Column>
      <Column width={112}>Device</Column>
      <Column width={152} align="end">
        Time
      </Column>
      <Column width={56} aria-label="Actions">
        {" "}
      </Column>
    </TableHeader>
    <TableBody items={rows} dependencies={[names]} renderEmptyState={() => "Nothing found."}>
      {(row) => (
        <TableRow>
          <Cell textValue={row.domain}>
            <div className={style({ display: "flex", alignItems: "center", gap: 8 })}>
              <Favicon domain={row.domain} />
              <span className={style({ minWidth: 0, fontWeight: "bold", overflowWrap: "anywhere" })}>
                <DomainName domain={row.domain} />
              </span>
            </div>
          </Cell>
          <Cell textValue={row.blocked ? "Blocked" : "Allowed"}>
            <Decision blocked={row.blocked} />
            <span className={style({ font: "ui-sm", color: "neutral-subdued" })}>{names(row.reasons)}</span>
          </Cell>
          <Cell>{row.device}</Cell>
          <Cell align="end" textValue={ago(row.at)}>
            <Time row={row} />
          </Cell>
          <Cell textValue="Actions">
            <RowMenu domain={row.domain} onOpenChange={onMenuChange} />
          </Cell>
        </TableRow>
      )}
    </TableBody>
  </TableView>
);

/** For small screens. */
const LogRows = ({ rows, names, isStale, onMenuChange }: ListProps) => (
  <Rows empty="Nothing found." isStale={isStale}>
    {rows.map((row) => (
      <Row
        key={row.id}
        media={<Favicon domain={row.domain} />}
        title={<DomainName domain={row.domain} />}
        text={
          <div className={style({ display: "flex", alignItems: "center", gap: 8 })}>
            <Decision blocked={row.blocked} />
            <span className={style({ flexGrow: 1 })}>{row.device}</span>
            <Time row={row} />
          </div>
        }
        details={names(row.reasons)}
        actions={<RowMenu domain={row.domain} onOpenChange={onMenuChange} />}
      />
    ))}
  </Rows>
);

const Time = ({ row: { at, hits } }: { row: LogRow }) => (
  <time title={new Date(at).toLocaleString()} className={style({ fontVariantNumeric: "tabular-nums" })}>
    {ago(at)}
    {hits > 1 && ` · ${number(hits)}×`}
  </time>
);

function RowMenu({ domain, onOpenChange }: { domain: string; onOpenChange: (isOpen: boolean) => void }) {
  const done = (list: string) => () => void ToastQueue.positive(`${domain} is on the ${list}`, { timeout: 5000 });
  const deny = useMutation(api.rules.deny.mutationOptions(keepSettings));
  const allow = useMutation(api.rules.allow.mutationOptions(keepSettings));
  return (
    <ActionMenu isQuiet size="S" aria-label={`Actions for ${domain}`} onOpenChange={onOpenChange}>
      <MenuItem onAction={() => deny.mutate({ domain }, { onSuccess: done("denylist") })}>Block</MenuItem>
      <MenuItem onAction={() => allow.mutate({ domain }, { onSuccess: done("allowlist") })}>Allow</MenuItem>
    </ActionMenu>
  );
}
