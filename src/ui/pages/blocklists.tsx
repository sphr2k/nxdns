import { useState } from "react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Card } from "@astryxdesign/core/Card";
import { Switch } from "@astryxdesign/core/Switch";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { api, keepLists } from "../api";
import { Confirm } from "../components";
import { number, ago } from "../format";
export function BlocklistsPage() {
  const [open, show] = useState(false),
    [name, set] = useState(""),
    [address, url] = useState(""),
    [search, filter] = useState(""),
    [active, only] = useState(false);
  const lists = useSuspenseQuery(api.lists.all.queryOptions());
  const enabled = useSuspenseQuery(api.settings.get.queryOptions()).data.lists;
  const enable = useMutation(api.lists.enable.mutationOptions(keepLists)),
    disable = useMutation(api.lists.disable.mutationOptions(keepLists)),
    remove = useMutation(api.lists.remove.mutationOptions(keepLists)),
    add = useMutation(api.lists.add.mutationOptions(keepLists));
  const refresh = useMutation(
    api.lists.refresh.mutationOptions({
      onSuccess: async () => {
        await lists.refetch();
      },
    }),
  );
  const busy = enable.isPending || disable.isPending || refresh.isPending || remove.isPending || add.isPending;
  const shown = lists.data.filter(
    (l) =>
      (!active || l.own || enabled.includes(l.id)) &&
      (l.name + " " + l.description).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        title="Blocklists"
        actions={
          <div className="tools">
            <Button
              variant="secondary"
              label="Update lists"
              isLoading={refresh.isPending}
              isDisabled={busy}
              onClick={() => refresh.mutate(undefined)}
            />
            <Button label="Add list" onClick={() => show(true)} />
          </div>
        }
      />
      {refresh.data && (
        <p role="status">
          {refresh.data.updated.length} updated · {refresh.data.unchanged.length} unchanged{" "}
          {refresh.data.failed.map((f) => (
            <span key={f.id}>
              {f.id} failed — {f.error}
            </span>
          ))}
        </p>
      )}
      <div className="tools">
        <TextInput label="Search lists" value={search} onChange={filter} />
        <Switch label="Active only" value={active} onChange={only} />
      </div>
      {!shown.length && <p>No matching lists.</p>}
      {["Custom", "Built-in", "Community"].map((group) => {
        const rows = shown.filter(
          (l) => (l.own ? "Custom" : l.id.startsWith("native-") ? "Built-in" : "Community") === group,
        );
        return (
          rows.length > 0 && (
            <Card padding={5} key={group}>
              <h2>{group}</h2>
              {rows.map((l) => {
                const checked = enabled.includes(l.id);
                return (
                  <div key={l.id} className="line">
                    <div className="grow">
                      <strong>
                        {l.website.startsWith("https://") ? (
                          <a href={l.website} target="_blank" rel="noreferrer">
                            {l.name}
                          </a>
                        ) : (
                          l.name
                        )}
                      </strong>
                      <p>{l.description}</p>
                      {l.meta && (
                        <small>
                          {number(l.meta.count)} entries · {ago(Date.parse(l.meta.updatedAt))}
                        </small>
                      )}
                    </div>
                    {l.own ? (
                      <Confirm title={"Remove " + l.name + "?"} run={() => remove.mutate({ id: l.id })}>
                        This list will stop filtering all devices.
                      </Confirm>
                    ) : (
                      <Switch
                        label={l.name}
                        isLabelHidden
                        value={checked}
                        isDisabled={busy}
                        onChange={(v) => (v ? enable : disable).mutate({ id: l.id })}
                      />
                    )}
                  </div>
                );
              })}
            </Card>
          )
        );
      })}
      <Dialog isOpen={open} onOpenChange={show} padding={5} width={480}>
        <DialogHeader title="Add a custom list" onOpenChange={show} />
        <form
          className="flow"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(
              { name, address },
              {
                onSuccess: () => {
                  show(false);
                  set("");
                  url("");
                },
              },
            );
          }}
        >
          <TextInput label="Name" value={name} onChange={set} />
          <TextInput label="HTTPS address" value={address} onChange={url} />
          {add.error && <p role="alert">{add.error.message}</p>}
          <Button type="submit" label="Add and enable" isLoading={add.isPending} isDisabled={!name || !address} />
        </form>
      </Dialog>
    </>
  );
}
