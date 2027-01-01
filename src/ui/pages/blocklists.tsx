import { ActionButton } from "@react-spectrum/s2/ActionButton";
import { Button } from "@react-spectrum/s2/Button";
import { Content, Dialog, DialogContainer, DialogTrigger, Heading } from "@react-spectrum/s2/Dialog";
import { Link } from "@react-spectrum/s2/Link";
import { SearchField } from "@react-spectrum/s2/SearchField";
import { StatusLight } from "@react-spectrum/s2/StatusLight";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import Delete from "@react-spectrum/s2/icons/Delete";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { List } from "../../contract";
import { Block, Page, PageAction, Row, Rows } from "../../../worker-kit/react";
import { api, keepLists } from "../api";
import { FormDialog } from "../components";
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
      <PageAction>
        <RefreshButton />
      </PageAction>
      <Block
        title="Ads and trackers"
        action={<ListPicker title="Ads and trackers" filter={(list) => !isNative(list)} />}
      >
        <Rows empty="No lists yet.">{rows(catalog.filter((list) => !isNative(list)))}</Rows>
      </Block>
      <Block
        title="Native tracking"
        text="What the makers of devices collect in the operating system."
        action={<ListPicker title="Native tracking" filter={isNative} />}
      >
        <Rows empty="No lists yet.">{rows(catalog.filter(isNative))}</Rows>
      </Block>
      <Block title="Your own lists" action={<OwnListButton />}>
        <Rows empty="No lists yet.">{rows(lists.filter(({ own }) => own))}</Rows>
      </Block>
    </Page>
  );
}

/** One list with what is known about it. An offer also says whether it is already in use. */
function ListRow({ list, isEnabled, isOffer }: { list: List; isEnabled: boolean; isOffer?: boolean }) {
  const { id, own, name, description, website, meta } = list;
  const operation = own ? api.lists.remove : isEnabled ? api.lists.disable : api.lists.enable;
  const change = useMutation(operation.mutationOptions(keepLists));
  const press = { isPending: change.isPending, onPress: () => change.mutate({ id }) };
  return (
    <Row
      title={name}
      status={
        isOffer &&
        isEnabled && (
          <StatusLight size="S" variant="positive">
            Added
          </StatusLight>
        )
      }
      text={description}
      details={
        <>
          <Link href={website} target="_blank" rel="noreferrer" variant="secondary">
            {website.slice("https://".length)}
          </Link>
          {" · "}
          {meta ? `${number(meta.count)} entries · Updated ${ago(Date.parse(meta.updatedAt))}` : "Not downloaded yet"}
        </>
      }
      actions={
        isEnabled ? (
          <ActionButton isQuiet aria-label={`Remove ${name}`} {...press}>
            <Delete />
          </ActionButton>
        ) : (
          <Button size="S" variant="secondary" aria-label={`Add ${name}`} {...press}>
            Add
          </Button>
        )
      }
    />
  );
}

/** The part of the catalog that `filter` lets through, in a dialog. */
function ListPicker({ title, filter }: { title: string; filter: (list: List) => boolean }) {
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
      <Button size="S" variant="secondary" aria-label={`Browse ${title}`}>
        Browse
      </Button>
      <Dialog size="L" isDismissible>
        <Heading slot="title">{title}</Heading>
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
                <ListRow key={list.id} list={list} isEnabled={isEnabled(list)} isOffer />
              ))}
            </Rows>
          </div>
        </Content>
      </Dialog>
    </DialogTrigger>
  );
}

function OwnListButton() {
  const [isOpen, setOpen] = useState(false);
  const add = useMutation(api.lists.add.mutationOptions(keepLists));
  return (
    <>
      <Button size="S" variant="secondary" onPress={() => setOpen(true)}>
        Add list
      </Button>
      <DialogContainer onDismiss={() => setOpen(false)}>
        {isOpen && (
          <FormDialog
            title="Add your own list"
            fields={[
              { name: "name", label: "Name", maxLength: 64 },
              {
                name: "address",
                label: "Address",
                type: "url",
                placeholder: "https://example.com/list.txt",
                description: "One domain per line, or the hosts or adblock format.",
              },
            ]}
            isPending={add.isPending}
            onSubmit={({ name = "", address = "" }) =>
              add.mutate({ name, address }, { onSuccess: () => setOpen(false) })
            }
          />
        )}
      </DialogContainer>
    </>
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
    <Button variant="secondary" isPending={refresh.isPending} onPress={() => refresh.mutate(undefined)}>
      Update now
    </Button>
  );
}
