import { useState } from "react";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { TextInput } from "@astryxdesign/core/TextInput";
import { PageHeader } from "@sphr2k/app-kit/react";
import { api } from "../api";
import { Confirm } from "../components";
export function DevicesPage() {
  const devices = useSuspenseQuery(api.devices.all.queryOptions());
  const probe = useQuery({ queryKey: ["connection"], queryFn: findConnection, retry: false });
  const [name, set] = useState(""),
    [selected, show] = useState(""),
    [notice, notify] = useState("");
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
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Copied");
    } catch {
      notify("Clipboard unavailable. Select the address to copy it.");
    }
  }
  return (
    <>
      <PageHeader title="Devices" meta={data.length} />
      <Card padding={5}>
        <div className="line">
          <div>
            <small>This browser</small>
            <h2>
              {probe.isFetching
                ? "Checking connection…"
                : probe.error
                  ? "Connection check failed"
                  : probe.data || "No nxdns connection detected"}
            </h2>
          </div>
          <Button
            label="Check again"
            variant="secondary"
            isDisabled={probe.isFetching}
            onClick={() => void probe.refetch()}
          />
        </div>
      </Card>
      <form
        className="tools"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ name });
        }}
      >
        <TextInput label="New device" value={name} onChange={set} placeholder="e.g. home-router" />
        <Button label="Add device" type="submit" isLoading={add.isPending} isDisabled={!name.trim()} />
      </form>
      {data.map((d) => {
        const url = location.origin + "/dns-query/" + d.key,
          profile = "/apple.mobileconfig?key=" + encodeURIComponent(d.key);
        return (
          <Card key={d.name} padding={4}>
            <div className="line">
              <strong>{d.name}</strong>
              {probe.data === d.name && <Badge label="Connected" variant="success" />}
              <div className="tools">
                <Button
                  variant="secondary"
                  label={selected === d.name ? "Close" : "Set up"}
                  onClick={() => {
                    notify("");
                    show(selected === d.name ? "" : d.name);
                  }}
                />
                <Confirm title={"Remove " + d.name + "?"} run={() => remove.mutate({ name: d.name })}>
                  Remove the profile from this device first. Its DNS address will stop working.
                </Confirm>
              </div>
            </div>
            {selected === d.name && (
              <div className="flow">
                <p>Keep this address private. New devices may take a minute to connect.</p>
                <TextInput label="DNS over HTTPS" value={url} isReadOnly />
                <div className="tools">
                  <Button label="Copy address" onClick={() => void copy(url)} />
                  <Button
                    label="Copy profile link"
                    variant="secondary"
                    onClick={() => void copy(location.origin + profile)}
                  />
                  <a href={profile}>Install Apple profile</a>
                </div>
                <span role="status">{notice}</span>
              </div>
            )}
          </Card>
        );
      })}
    </>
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
