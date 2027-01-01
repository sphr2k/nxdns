import { AlertDialog } from "@react-spectrum/s2/AlertDialog";
import { Badge } from "@react-spectrum/s2/Badge";
import { Button } from "@react-spectrum/s2/Button";
import { ButtonGroup } from "@react-spectrum/s2/ButtonGroup";
import { Dialog, DialogContainer, DialogTrigger } from "@react-spectrum/s2/Dialog";
import { Content, Heading, InlineAlert } from "@react-spectrum/s2/InlineAlert";
import { LinkButton } from "@react-spectrum/s2/LinkButton";
import { TextField } from "@react-spectrum/s2/TextField";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Device } from "../../contract";
import { api, useReasonNames } from "../api";
import { Block, LineForm, Page, Row, Rows } from "../components";

export function DevicesPage() {
  const { data: devices } = useSuspenseQuery(api.devices.all.queryOptions());
  const [shown, setShown] = useState<Device | null>(null);
  const add = useMutation(
    api.devices.add.mutationOptions({
      onSuccess: (device, _input, _result, { client }) => {
        setShown(device);
        return client.invalidateQueries({ queryKey: api.devices.all.queryKey() });
      },
    }),
  );
  return (
    <Page>
      <Connection />
      <Block text="Every device has an address of its own. Nobody else can use the resolver.">
        <LineForm
          fields={[{ name: "name", label: "Device name", placeholder: "iphone", maxLength: 32 }]}
          button="Add device"
          isPending={add.isPending}
          onSubmit={({ name = "" }, clear) => add.mutate({ name }, { onSuccess: clear })}
        />
        <Rows empty="No devices yet.">
          {devices.map((device) => (
            <Row
              key={device.name}
              title={device.name}
              actions={
                <>
                  <Button size="S" variant="secondary" onPress={() => setShown(device)}>
                    Set up
                  </Button>
                  <RemoveButton name={device.name} />
                </>
              }
            />
          ))}
        </Rows>
      </Block>
      <DomainTest />
      <DialogContainer onDismiss={() => setShown(null)}>{shown && <Setup device={shown} />}</DialogContainer>
    </Page>
  );
}

/** Name of the device whose address this browser uses for DNS. */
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

/** Checks again when somebody comes back to the page, as the profile can be there or gone by then. */
function Connection() {
  const { data, error } = useQuery({ queryKey: ["connection"], queryFn: findConnection });
  const [variant, title, text] = error
    ? (["neutral", "The connection could not be checked", error.message] as const)
    : data === undefined
      ? (["neutral", "Checking the connection…", "This takes a few seconds."] as const)
      : data
        ? (["positive", "This device is using nxdns", `It is connected as “${data}”.`] as const)
        : ([
            "negative",
            "This device is not using nxdns",
            "Install a profile, or turn off secure DNS in the browser if it uses a provider of its own.",
          ] as const);
  return (
    <InlineAlert variant={variant} styles={style({ width: "full", maxWidth: "none" })}>
      <Heading>{title}</Heading>
      <Content>{text}</Content>
    </InlineAlert>
  );
}

/** The address and the profile of a device. */
function Setup({ device: { name, key } }: { device: Device }) {
  const address = `${location.origin}/dns-query/${key}`;
  const profile = `/apple.mobileconfig?key=${key}`;
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    ToastQueue.positive("Copied", { timeout: 5000 });
  };
  return (
    <Dialog>
      {({ close }) => (
        <>
          <Heading slot="title">Set up {name}</Heading>
          <Content>
            <div className={style({ display: "flex", flexDirection: "column", gap: 16 })}>
              <span>This address is the key of the device. A new one works within a minute.</span>
              <div className={style({ display: "flex", alignItems: "end", gap: 8 })}>
                <TextField label="Address" value={address} isReadOnly styles={style({ flexGrow: 1 })} />
                <Button variant="secondary" onPress={() => copy(address)}>
                  Copy
                </Button>
              </div>
              <span>
                iPhone, iPad and Mac: open the profile on the device itself, then install it under Settings → General →
                VPN &amp; Device Management. Browsers and Windows 11: enter the address as a custom provider for DNS
                over HTTPS.
              </span>
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
            <Button variant="secondary" onPress={() => copy(location.origin + profile)}>
              Copy profile link
            </Button>
            <LinkButton variant="accent" href={profile}>
              Install profile
            </LinkButton>
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}

function RemoveButton({ name }: { name: string }) {
  const remove = useMutation(
    api.devices.remove.mutationOptions({
      onSuccess: (_data, _input, _result, { client }) =>
        client.invalidateQueries({ queryKey: api.devices.all.queryKey() }),
    }),
  );
  return (
    <DialogTrigger>
      <Button size="S" variant="secondary" aria-label={`Remove ${name}`} isPending={remove.isPending}>
        Remove
      </Button>
      <AlertDialog
        variant="destructive"
        title={`Remove ${name}?`}
        primaryActionLabel="Remove"
        cancelLabel="Cancel"
        onPrimaryAction={() => remove.mutate({ name })}
      >
        It then resolves no names until you remove its profile.
      </AlertDialog>
    </DialogTrigger>
  );
}

function DomainTest() {
  const test = useMutation(api.rules.test.mutationOptions());
  const names = useReasonNames();
  const verdict = test.data;
  return (
    <Block title="Test a domain" text="Shows what the lists say about a name.">
      <LineForm
        fields={[{ name: "domain", label: "Domain", placeholder: "stats.g.doubleclick.net" }]}
        button="Check"
        variant="secondary"
        isPending={test.isPending}
        onSubmit={({ domain = "" }) => test.mutate({ domain })}
      />
      <div role="status">
        {verdict && (
          <Rows empty="">
            {[
              <Row
                key={verdict.domain}
                title={verdict.domain}
                text={verdict.rule ? `${names(verdict.reasons)}, rule ${verdict.rule}` : "on no list"}
                accent={verdict.blocked ? "blocked" : undefined}
                actions={
                  <Badge variant={verdict.blocked ? "negative" : "positive"}>
                    {verdict.blocked ? "Blocked" : "Allowed"}
                  </Badge>
                }
              />,
            ]}
          </Rows>
        )}
      </div>
    </Block>
  );
}
