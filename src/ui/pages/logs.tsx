import { ActionButton } from "@react-spectrum/s2/ActionButton";
import { ActionMenu, MenuItem } from "@react-spectrum/s2/ActionMenu";
import { Button } from "@react-spectrum/s2/Button";
import { SearchField } from "@react-spectrum/s2/SearchField";
import { StatusLight } from "@react-spectrum/s2/StatusLight";
import { Switch } from "@react-spectrum/s2/Switch";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import Refresh from "@react-spectrum/s2/icons/Refresh";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { LogRow } from "../../contract";
import { api, keepSettings, useReasonNames } from "../api";
import { Bar, Block, DevicePicker, DomainName, Favicon, Page, Row, Rows } from "../components";
import { ago, number } from "../format";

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
  const isLive = data.pages.length === 1;
  // New queries move the older ones, so a page can repeat rows of the one before.
  const rows = new Map(data.pages.flatMap((page) => page.rows).map((row) => [keyOf(row), row]));

  return (
    <Page>
      <Block>
        <Bar>
          <SearchField
            aria-label="Search domains"
            placeholder="Search domains"
            onSubmit={(search) => setFilter((others) => ({ ...others, search }))}
            onClear={() => setFilter((others) => ({ ...others, search: "" }))}
            styles={style({ flexGrow: 1, flexBasis: 192 })}
          />
          <DevicePicker value={filter.device} onChange={(device) => setFilter((others) => ({ ...others, device }))} />
        </Bar>
        <Bar>
          <Switch
            isSelected={filter.blocked}
            onChange={(blocked) => setFilter((others) => ({ ...others, blocked }))}
            styles={style({ flexGrow: 1 })}
          >
            Blocked queries only
          </Switch>
          <StatusLight variant={isLive ? "positive" : "neutral"}>{isLive ? "Live" : "Paused"}</StatusLight>
          <ActionButton isQuiet aria-label="Refresh" isPending={isRefetching && !isLive} onPress={() => refetch()}>
            <Refresh />
          </ActionButton>
        </Bar>
        <Rows empty="Nothing found." isStale={filter !== loaded}>
          {[...rows].map(([key, row]) => (
            <Row
              key={key}
              media={<Favicon domain={row.domain} />}
              title={<DomainName domain={row.domain} />}
              text={names(row.reasons)}
              aside={{
                title: row.device,
                text: (
                  <time title={new Date(row.at).toLocaleString()}>
                    {ago(row.at)}
                    {row.hits > 1 && ` · ${number(row.hits)}×`}
                  </time>
                ),
              }}
              actions={<RowMenu domain={row.domain} onOpenChange={setMenuOpen} />}
              accent={row.blocked ? "blocked" : undefined}
            />
          ))}
        </Rows>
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
    </Page>
  );
}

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
