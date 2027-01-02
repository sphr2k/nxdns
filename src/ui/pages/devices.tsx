import { Text, Heading } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";

import { TextInput } from "@astryxdesign/core/TextInput";
import { PageHeader } from "@sphr2k/app-kit/react";
import type { Device } from "../../contract";
import { api } from "../api";
import { Confirm } from "../components";
export function DevicesPage() {
  const devices = useSuspenseQuery(api.devices.all.queryOptions());
  const probe = useQuery({ queryKey: ["connection"], queryFn: findConnection, retry: false });
  const [name, set] = useState(""),
    [selected, show] = useState("");
  const refresh = async () => {
    await Promise.all([devices.refetch(), probe.refetch()]);
  };
  const { data } = devices;
  const add = useMutation(
    api.devices.add.mutationOptions({
      onSuccess: async (d) => {
        set("");
        show(d.name);
        await refresh();
      },
    }),
  );
  const remove = useMutation(api.devices.remove.mutationOptions({ onSuccess: refresh }));
  return (
    <>
      <PageHeader title="Devices" meta={data.length} />
      <Card padding={5}>
        <HStack wrap="wrap" align="center" justify="between" gap={3}>
          <div>
            <Text as="div" display="block" color="secondary">
              This browser
            </Text>
            <Heading level={2}>
              {probe.isFetching
                ? "Checking connection…"
                : probe.error
                  ? "Connection check failed"
                  : probe.data || "No nxdns connection detected"}
            </Heading>
          </div>
          <Button
            label="Check again"
            variant="secondary"
            isDisabled={probe.isFetching}
            onClick={() => void probe.refetch()}
          />
        </HStack>
      </Card>
      <Card padding={5}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !add.isPending) add.mutate({ name: name.trim() });
          }}
        >
          <HStack wrap="wrap" align="end" gap={3}>
            <div className="grow">
              <TextInput
                width="100%"
                isDisabled={add.isPending}
                label="Device name"
                value={name}
                onChange={set}
                placeholder="e.g. home-router"
              />
            </div>
            <Button
              variant="primary"
              label="Add device"
              type="submit"
              isLoading={add.isPending}
              isDisabled={!name.trim()}
            />
          </HStack>
        </form>
      </Card>
      <Card padding={5}>
        {!data.length && (
          <Text as="div" display="block" color="secondary">
            No devices yet.
          </Text>
        )}
        <CollapsibleGroup
          type="single"
          hasDividers
          density="spacious"
          value={selected}
          onChange={(open) => show(String(open))}
        >
          {data.map((d) => (
            <Collapsible
              key={d.name}
              value={d.name}
              trigger={
                <Text display="block" className="device-name">
                  {d.name}
                </Text>
              }
            >
              <Setup device={d}>
                <Confirm title={"Remove " + d.name + "?"} run={() => remove.mutate({ name: d.name })}>
                  Remove the profile from this device first. Its DNS address will stop working.
                </Confirm>
              </Setup>
            </Collapsible>
          ))}
        </CollapsibleGroup>
      </Card>
    </>
  );
}
/** The address and the profile of a device. */
function Setup({ device, children }: { device: Device; children: ReactNode }) {
  const profile = "/apple.mobileconfig?key=" + encodeURIComponent(device.key);
  const [label, set] = useState("Copy profile link");
  const copy = () =>
    navigator.clipboard.writeText(location.origin + profile).then(
      () => set("Copied"),
      () => set("Clipboard unavailable"),
    );
  return (
    <VStack gap={5}>
      <Text as="div" display="block" color="secondary">
        Keep this address private. New devices may take a minute to connect.
      </Text>
      <CodeBlock title="DNS over HTTPS" code={location.origin + "/dns-query/" + device.key} width="100%" isWrapped />
      <HStack gap={2} wrap="wrap">
        <Button as="a" variant="primary" label="Install Apple profile" href={profile} />
        <Button variant="secondary" label={label} onClick={() => void copy()} />
        {children}
      </HStack>
    </VStack>
  );
}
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
