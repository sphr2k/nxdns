import { useState, useDeferredValue } from "react";
import { useSuspenseInfiniteQuery, useMutation } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api, keepSettings, useReasonNames } from "../api";
import { Domain, Devices } from "../components";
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
  return (
    <>
      <PageHeader
        title="Query log"
        actions={
          <Button
            variant="secondary"
            label="Refresh"
            isLoading={query.isRefetching}
            onClick={() => void query.refetch()}
          />
        }
      />
      <div className="tools">
        <TextInput label="Search domains" value={text} onChange={set} />
        <Devices value={device} onChange={pick} />
        <Switch label="Blocked only" value={blocked} onChange={filter} />
        <Switch
          label="Live"
          value={follow && query.data.pages.length === 1}
          isDisabled={query.data.pages.length > 1}
          onChange={live}
        />
      </div>
      {notice && <p role="status">{notice}</p>}
      <Card padding={4}>
        {!rows.size && <p>No matching queries.</p>}
        {Array.from(rows, ([key, r]) => (
          <div key={key} className="line">
            <div className="grow">
              <Domain name={r.domain} />
              <small title={new Date(r.at).toLocaleString()}>
                {r.device} · {ago(r.at)} · {number(r.hits)}× {names(r.reasons)}
              </small>
            </div>
            <Badge label={r.blocked ? "Blocked" : "Allowed"} variant={r.blocked ? "error" : "success"} />
            <div className="tools">
              {(
                [
                  ["Allow", allow],
                  ["Block", deny],
                ] as const
              ).map(([label, m]) => (
                <Button
                  key={label}
                  label={label}
                  variant="ghost"
                  isDisabled={allow.isPending || deny.isPending}
                  onClick={() =>
                    m.mutate(
                      { domain: r.domain },
                      { onSuccess: () => notify(r.domain + " added to " + label.toLowerCase() + "list") },
                    )
                  }
                />
              ))}
            </div>
          </div>
        ))}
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
