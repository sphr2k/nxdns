import { Banner } from "@astryxdesign/core/Banner";
import { Text, Heading } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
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
          <HStack wrap="wrap" align="end" gap={3}>
            <Button
              variant="secondary"
              label="Update lists"
              isLoading={refresh.isPending}
              isDisabled={busy}
              onClick={() => refresh.mutate(undefined)}
            />
            <Button variant="primary" label="Add list" onClick={() => show(true)} />
          </HStack>
        }
      />
      {refresh.data && (
        <Text as="div" display="block" color="secondary" role="status">
          {refresh.data.updated.length} updated · {refresh.data.unchanged.length} unchanged{" "}
          {refresh.data.failed.map((f) => (
            <span key={f.id}>
              {f.id} failed — {f.error}
            </span>
          ))}
        </Text>
      )}
      <HStack wrap="wrap" align="end" gap={3}>
        <TextInput label="Search lists" value={search} onChange={filter} />
        <Switch label="Active only" value={active} onChange={only} />
      </HStack>
      {!shown.length && (
        <Text as="div" display="block" color="secondary">
          No matching lists.
        </Text>
      )}
      {["Custom", "Built-in", "Community"].map((group) => {
        const rows = shown.filter(
          (l) => (l.own ? "Custom" : l.id.startsWith("native-") ? "Built-in" : "Community") === group,
        );
        return (
          rows.length > 0 && (
            <Card padding={5} key={group}>
              <Heading level={2}>{group}</Heading>
              {rows.map((l) => {
                const checked = enabled.includes(l.id);
                return (
                  <HStack align="center" justify="between" gap={3} className="line" key={l.id}>
                    <div className="list-copy">
                      <strong>
                        {l.website.startsWith("https://") ? (
                          <a href={l.website} target="_blank" rel="noreferrer">
                            {l.name}
                          </a>
                        ) : (
                          l.name
                        )}
                      </strong>
                      <Text as="div" display="block" color="secondary">
                        {l.description}
                      </Text>
                      {l.meta && (
                        <Text as="div" display="block" color="secondary">
                          {number(l.meta.count)} entries · {ago(Date.parse(l.meta.updatedAt))}
                        </Text>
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
                  </HStack>
                );
              })}
            </Card>
          )
        );
      })}
      <Dialog isOpen={open} onOpenChange={show} padding={5} width={480}>
        <DialogHeader title="Add a custom list" onOpenChange={show} />
        <form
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
          <VStack gap={5}>
            <TextInput label="Name" value={name} onChange={set} />
            <TextInput label="HTTPS address" value={address} onChange={url} />
            {add.error && <Banner role="alert" status="error" title={add.error.message} />}
            <Button type="submit" label="Add and enable" isLoading={add.isPending} isDisabled={!name || !address} />
          </VStack>
        </form>
      </Dialog>
    </>
  );
}
