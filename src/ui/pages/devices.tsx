import { Text, Heading } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { ChevronRightIcon, DevicePhoneMobileIcon } from "@heroicons/react/24/outline";

import { TextInput } from "@astryxdesign/core/TextInput";
import type { Device } from "../../contract";
import { api } from "../api";
import { number } from "../format";
import { Confirm } from "../components";
export function DeviceSettings() {
  const devices = useSuspenseQuery(api.devices.all.queryOptions());
  const activity = useQuery(
    api.history.deviceActivity.queryOptions({
      enabled: devices.data.length > 0,
      refetchInterval: 60_000,
      retry: false,
    }),
  );
  const counts = new Map(activity.data?.map((row) => [row.name, row]));
  const probe = useQuery({ queryKey: ["connection"], queryFn: findConnection, retry: false });
  const [open, setOpen] = useState(false);
  const [name, set] = useState(""),
    [selected, show] = useState("");
  const refresh = async () => {
    await Promise.all([devices.refetch(), probe.refetch()]);
  };
  const { data } = devices;
  const add = useMutation(
    api.devices.add.mutationOptions({
      onSuccess: async (d) => {
        setOpen(false);
        set("");
        show(d.name);
        await refresh();
      },
    }),
  );
  const remove = useMutation(api.devices.remove.mutationOptions({ onSuccess: refresh }));
  return (
    <>
      <section className="settings-section device-settings" aria-labelledby="devices-title">
        <VStack gap={3}>
          <HStack align="center" gap={2}>
            <DevicePhoneMobileIcon aria-hidden="true" width={22} className="settings-icon" />
            <Heading level={2} id="devices-title">
              Devices
            </Heading>
          </HStack>
          <Text as="div" color="secondary">
            Install an Apple profile or expand a device to copy its DNS over HTTPS address.
          </Text>
          <div>
            <Button
              variant="primary"
              label="Add device"
              isDisabled={add.isPending}
              onClick={() => {
                add.reset();
                setOpen(true);
              }}
            />
          </div>
        </VStack>
        <Card padding={5}>
          <div className="device-list">
            <HStack wrap="wrap" align="center" justify="between" gap={2} className="browser-check">
              <span role="status">
                <Text color="secondary">This browser</Text>{" "}
                <strong>
                  {probe.isFetching
                    ? "Checking…"
                    : probe.error
                      ? "Check failed"
                      : probe.data || "Not connected to nxdns"}
                </strong>
              </span>
              <Button
                label="Check again"
                size="sm"
                variant="secondary"
                isDisabled={probe.isFetching}
                onClick={() => void probe.refetch()}
              />
            </HStack>
            {data.length ? (
              <div className="device-row device-columns" aria-hidden="true">
                <span className="device-grid">
                  <span>Last 24 hours</span>
                  <span>Queries</span>
                  <span>Blocked</span>
                </span>
              </div>
            ) : (
              <Text as="div" color="secondary">
                No devices yet.
              </Text>
            )}
            {data.map((d) => {
              const expanded = selected === d.name;
              const metric = (key: "total" | "blocked") =>
                activity.data ? number(counts.get(d.name)?.[key] ?? 0) : "—";
              const total = metric("total");
              const blocked = metric("blocked");
              return (
                <div key={d.name} className="device-entry">
                  <div className="device-row">
                    <button
                      type="button"
                      className="device-grid device-toggle"
                      aria-label={`${d.name}, ${total} queries, ${blocked} blocked in the last 24 hours`}
                      aria-expanded={expanded}
                      aria-controls={"setup-" + d.name}
                      onClick={() => show(expanded ? "" : d.name)}
                    >
                      <strong>
                        <ChevronRightIcon width={16} aria-hidden="true" />
                        {d.name}
                      </strong>
                      <span>
                        {total}
                        <span className="metric-label"> queries</span>
                      </span>
                      <span>
                        {blocked}
                        <span className="metric-label"> blocked</span>
                      </span>
                    </button>
                    <Button
                      as="a"
                      label="Install"
                      aria-label={"Install Apple profile for " + d.name}
                      size="sm"
                      variant="secondary"
                      href={profileUrl(d)}
                    />
                  </div>
                  <div hidden={!expanded} id={"setup-" + d.name}>
                    {expanded && (
                      <Setup device={d}>
                        <Confirm title={"Remove " + d.name + "?"} run={() => remove.mutate({ name: d.name })}>
                          Remove the profile from this device first. Its DNS address will stop working.
                        </Confirm>
                      </Setup>
                    )}
                  </div>
                </div>
              );
            })}
            {activity.isError && (
              <Text as="div" color="secondary" role="status">
                {activity.data ? "Activity could not be refreshed." : "Activity unavailable."}
              </Text>
            )}
          </div>
        </Card>
      </section>
      <Dialog isOpen={open} onOpenChange={setOpen} width={420} padding={5}>
        <DialogHeader title="Add device" onOpenChange={setOpen} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !add.isPending) add.mutate({ name: name.trim() });
          }}
        >
          <VStack gap={5}>
            <TextInput
              width="100%"
              isDisabled={add.isPending}
              label="Device name"
              value={name}
              onChange={set}
              placeholder="e.g. home-router"
            />
            {add.error && <Banner role="alert" status="error" title={add.error.message} />}
            <Button
              variant="primary"
              label="Create device"
              type="submit"
              isLoading={add.isPending}
              isDisabled={!name.trim()}
            />
          </VStack>
        </form>
      </Dialog>
    </>
  );
}
const profileUrl = (device: Device) => "/apple.mobileconfig?key=" + encodeURIComponent(device.key);

function Setup({ device, children }: { device: Device; children: ReactNode }) {
  const [label, set] = useState("Copy profile link");
  const copy = () =>
    navigator.clipboard.writeText(location.origin + profileUrl(device)).then(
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
