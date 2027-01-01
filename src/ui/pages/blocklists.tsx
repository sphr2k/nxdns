import { Button } from "@react-spectrum/s2/Button";
import { Dialog, DialogTrigger } from "@react-spectrum/s2/Dialog";
import { Content, Heading } from "@react-spectrum/s2/InlineAlert";
import { Link } from "@react-spectrum/s2/Link";
import { SearchField } from "@react-spectrum/s2/SearchField";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { List } from "../../contract";
import { api, keepLists } from "../api";
import { Block, LineForm, Page, Row, Rows } from "../components";
import { ago, number } from "../format";

const isNative = ({ id }: List) => id.startsWith("native-");

function useLists() {
  const { data: lists } = useSuspenseQuery(api.lists.all.queryOptions());
  const { data: settings } = useSuspenseQuery(api.settings.get.queryOptions());
  return { lists, isEnabled: ({ id, own }: List) => own || settings.lists.includes(id) };
}

export function BlocklistsPage() {
  const { lists, isEnabled } = useLists();
  const catalog = lists.filter((list) => !list.own && isEnabled(list));
  const rows = (shown: List[]) => shown.map((list) => <ListRow key={list.id} list={list} isEnabled />);
  return (
    <Page>
      <Block title="Ads and trackers" text="Lists update automatically every day." action={<RefreshButton />}>
        <Rows empty="No lists yet.">{rows(catalog.filter((list) => !isNative(list)))}</Rows>
        <ListPicker button="Add a blocklist" filter={(list) => !isNative(list)} />
      </Block>
      <Block
        title="Your own lists"
        text="Any list on the web with one domain per line, in the hosts or adblock format too."
      >
        <OwnListForm />
        <Rows empty="No lists yet.">{rows(lists.filter(({ own }) => own))}</Rows>
      </Block>
      <Block
        title="Native tracking"
        text="Blocks what the makers of devices collect at the level of the operating system."
      >
        <Rows empty="No lists yet.">{rows(catalog.filter(isNative))}</Rows>
        <ListPicker button="Add native tracking" filter={isNative} />
      </Block>
    </Page>
  );
}

/** One list with what is known about it. */
function ListRow({ list, isEnabled }: { list: List; isEnabled: boolean }) {
  const { id, own, name, description, website, meta } = list;
  const operation = own ? api.lists.remove : isEnabled ? api.lists.disable : api.lists.enable;
  const change = useMutation(operation.mutationOptions(keepLists));
  const label = isEnabled ? "Remove" : "Add";
  return (
    <Row
      title={name}
      text={description}
      details={
        <>
          <Link href={website} target="_blank" rel="noreferrer" variant="secondary">
            {website.slice("https://".length)}
          </Link>
          {" • "}
          {meta ? `${number(meta.count)} entries • Updated ${ago(Date.parse(meta.updatedAt))}` : "Not downloaded yet"}
        </>
      }
      accent={isEnabled ? "active" : undefined}
      actions={
        <Button
          size="S"
          variant={isEnabled ? "secondary" : "accent"}
          aria-label={`${label} ${name}`}
          isPending={change.isPending}
          onPress={() => change.mutate({ id })}
        >
          {label}
        </Button>
      }
    />
  );
}

/** The part of the catalog that `filter` lets through, in a dialog. */
function ListPicker({ button, filter }: { button: string; filter: (list: List) => boolean }) {
  const { lists, isEnabled } = useLists();
  const [search, setSearch] = useState("");
  const shown = lists.filter(
    (list) =>
      !list.own &&
      filter(list) &&
      `${list.name} ${list.description}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <DialogTrigger onOpenChange={() => setSearch("")}>
      <Button variant="secondary" styles={style({ alignSelf: "start" })}>
        {button}
      </Button>
      <Dialog size="L" isDismissible>
        <Heading slot="title">{button}</Heading>
        <Content>
          <div className={style({ display: "flex", flexDirection: "column", gap: 16 })}>
            <SearchField
              aria-label="Search lists"
              placeholder="Search lists"
              value={search}
              onChange={setSearch}
              styles={style({ width: "full" })}
            />
            <Rows empty="Nothing found.">
              {shown.map((list) => (
                <ListRow key={list.id} list={list} isEnabled={isEnabled(list)} />
              ))}
            </Rows>
          </div>
        </Content>
      </Dialog>
    </DialogTrigger>
  );
}

function OwnListForm() {
  const add = useMutation(api.lists.add.mutationOptions(keepLists));
  return (
    <LineForm
      fields={[
        { name: "name", label: "Name", placeholder: "Name", maxLength: 64 },
        { name: "address", label: "Address of the list", placeholder: "https://example.com/list.txt", type: "url" },
      ]}
      button="Add list"
      isPending={add.isPending}
      onSubmit={({ name = "", address = "" }, clear) => add.mutate({ name, address }, { onSuccess: clear })}
    />
  );
}

function RefreshButton() {
  const refresh = useMutation(
    api.lists.refresh.mutationOptions({
      onSuccess: ({ updated, unchanged, failed }, _input, _result, { client }) => {
        for (const { id, error } of failed) ToastQueue.negative(`${id} is not updated: ${error}`);
        if (!failed.length) {
          ToastQueue.positive(`${updated.length} lists changed, ${unchanged.length} did not`, { timeout: 5000 });
        }
        return client.invalidateQueries({ queryKey: api.lists.all.queryKey() });
      },
    }),
  );
  return (
    <Button size="S" variant="secondary" isPending={refresh.isPending} onPress={() => refresh.mutate(undefined)}>
      Update now
    </Button>
  );
}
