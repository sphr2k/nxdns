import { ActionMenu, MenuItem } from "@react-spectrum/s2/ActionMenu";
import { AlertDialog } from "@react-spectrum/s2/AlertDialog";
import { Button } from "@react-spectrum/s2/Button";
import { ButtonGroup } from "@react-spectrum/s2/ButtonGroup";
import { Dialog, DialogContainer } from "@react-spectrum/s2/Dialog";
import { Content, Heading, InlineAlert } from "@react-spectrum/s2/InlineAlert";
import { LinkButton } from "@react-spectrum/s2/LinkButton";
import { StatusLight } from "@react-spectrum/s2/StatusLight";
import { TextField } from "@react-spectrum/s2/TextField";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Device } from "../../contract";
import { Block, Page, PageAction, Row, Rows } from "../../../worker-kit/react";
import { api, useReasonNames } from "../api";
import { Decision, DomainForm, FormDialog } from "../components";

export function DevicesPage() {
  const { data: devices } = useSuspenseQuery(api.devices.all.queryOptions());
  // Checks again when somebody comes back to the page, as the profile can be there or gone by then.
  const connection = useQuery({ queryKey: ["connection"], queryFn: findConnection });
  const [shown, setShown] = useState<Device | "new" | null>(null);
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
      <PageAction>
        <Button variant="accent" onPress={() => setShown("new")}>
          Add device
        </Button>
      </PageAction>
      {(connection.error || connection.data === null) && <NotConnected error={connection.error} />}
      <Rows empty="No devices yet.">
        {devices.map((device) => (
          <Row
            key={device.name}
            title={device.name}
            status={
              device.name === connection.data && (
                <StatusLight size="S" variant="positive">
                  Using nxdns here
                </StatusLight>
              )
            }
            actions={
              <>
                <Button
                  size="S"
                  variant="secondary"
                  aria-label={`Set up ${device.name}`}
                  onPress={() => setShown(device)}
                >
                  Set up
                </Button>
                <DeviceMenu name={device.name} />
              </>
            }
          />
        ))}
      </Rows>
      <DomainTest />
      <DialogContainer onDismiss={() => setShown(null)}>
        {shown === "new" ? (
          <FormDialog
            title="Add a device"
            fields={[{ name: "name", label: "Device name", placeholder: "iphone", maxLength: 32 }]}
            isPending={add.isPending}
            onSubmit={({ name = "" }) => add.mutate({ name })}
          />
        ) : (
          shown && <Setup device={shown} />
        )}
      </DialogContainer>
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

const NotConnected = ({ error }: { error: Error | null }) => (
  <InlineAlert variant={error ? "neutral" : "notice"} styles={style({ width: "full", maxWidth: "none" })}>
    <Heading>{error ? "The connection could not be checked" : "This device is not using nxdns"}</Heading>
    <Content>
      {error?.message ?? "Install a profile, or turn off secure DNS in the browser if it uses a provider of its own."}
    </Content>
  </InlineAlert>
);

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
              <span>
                On an iPhone, iPad or Mac, install the profile on the device itself. Then confirm it under Settings →
                General → VPN &amp; Device Management.
              </span>
              <span>In a browser or Windows 11, enter the address as a custom provider for DNS over HTTPS.</span>
              <div className={style({ display: "flex", alignItems: "end", gap: 8 })}>
                <TextField label="Address" value={address} isReadOnly styles={style({ flexGrow: 1 })} />
                <Button variant="secondary" onPress={() => copy(address)}>
                  Copy
                </Button>
              </div>
              <span>The address is the key of the device. A new one works within a minute.</span>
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

function DeviceMenu({ name }: { name: string }) {
  const [isAsking, setAsking] = useState(false);
  const remove = useMutation(
    api.devices.remove.mutationOptions({
      onSuccess: (_data, _input, _result, { client }) =>
        client.invalidateQueries({ queryKey: api.devices.all.queryKey() }),
    }),
  );
  return (
    <>
      <ActionMenu isQuiet aria-label={`Actions for ${name}`} isDisabled={remove.isPending}>
        <MenuItem onAction={() => setAsking(true)}>Remove</MenuItem>
      </ActionMenu>
      <DialogContainer onDismiss={() => setAsking(false)}>
        {isAsking && (
          <AlertDialog
            variant="destructive"
            title={`Remove ${name}?`}
            primaryActionLabel="Remove"
            cancelLabel="Cancel"
            onPrimaryAction={() => remove.mutate({ name })}
          >
            It then resolves no names until you remove its profile.
          </AlertDialog>
        )}
      </DialogContainer>
    </>
  );
}

function DomainTest() {
  const test = useMutation(api.rules.test.mutationOptions());
  const names = useReasonNames();
  const verdict = test.data;
  return (
    <Block title="Test a domain">
      <DomainForm
        placeholder="stats.g.doubleclick.net"
        button="Check"
        variant="secondary"
        isPending={test.isPending}
        onSubmit={(domain) => test.mutate({ domain })}
      />
      <div role="status">
        {verdict && (
          <Rows empty="">
            {[
              <Row
                key={verdict.domain}
                title={verdict.domain}
                details={verdict.rule ? `${names(verdict.reasons)} · Rule ${verdict.rule}` : "On no list"}
                actions={<Decision blocked={verdict.blocked} />}
              />,
            ]}
          </Rows>
        )}
      </div>
    </Block>
  );
}
