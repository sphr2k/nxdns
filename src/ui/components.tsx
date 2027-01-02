import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { GlobeAltIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Selector } from "@astryxdesign/core/Selector";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Button } from "@astryxdesign/core/Button";
import { api } from "./api";
import { rootDomain } from "../root-domain";
import { isDarkImage } from "./icon-tone";
function SiteIcon({ domain }: { domain: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className="site-icon" aria-hidden="true">
      {!loaded && <GlobeAltIcon width={18} />}
      <img
        alt=""
        width="18"
        height="18"
        loading="lazy"
        style={{ visibility: loaded ? "visible" : "hidden" }}
        src={"/api/icon?domain=" + encodeURIComponent(domain)}
        onLoad={(e) => {
          if (isDarkImage(e.currentTarget)) e.currentTarget.style.background = "white";
          setLoaded(true);
        }}
      />
    </span>
  );
}

export function Domain({ name, children }: { name: string; children?: ReactNode }) {
  const root = rootDomain(name);
  const prefix = name.slice(0, -root.length);
  return (
    <HStack align="start" gap={2} className="host">
      <SiteIcon key={root} domain={root} />
      <VStack gap={1}>
        <span className="host-name">
          {prefix.match(/[^.]*\./g)?.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
          <span>{root}</span>
        </span>
        {children}
      </VStack>
    </HStack>
  );
}
export function Devices({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const { data } = useSuspenseQuery(api.devices.all.queryOptions());
  return (
    <Selector
      label="Device"
      value={value || "*"}
      onChange={(s) => onChange(s === "*" ? "" : s)}
      options={[{ label: "All devices", value: "*" }, ...data.map((d) => ({ value: d.name, label: d.name }))]}
    />
  );
}
export function Confirm({ title, children, run }: { title: string; children: ReactNode; run: () => void }) {
  const [open, set] = useState(false);
  return (
    <>
      <Button label="Remove" variant="ghost" onClick={() => set(true)} />
      <Dialog padding={5} width={440} isOpen={open} onOpenChange={set}>
        <DialogHeader title={title} onOpenChange={set} />
        <VStack gap={5}>
          {children}
          <HStack wrap="wrap" align="end" gap={3}>
            <Button variant="secondary" label="Cancel" onClick={() => set(false)} />
            <Button
              variant="destructive"
              label="Remove"
              onClick={() => {
                set(false);
                run();
              }}
            />
          </HStack>
        </VStack>
      </Dialog>
    </>
  );
}

export function LastUpdate({
  query,
  live = true,
}: {
  query: { dataUpdatedAt: number; isRefetchError: boolean; isPaused: boolean };
  live?: boolean;
}) {
  const active = live && !query.isPaused;
  const label = query.isRefetchError ? "Refresh failed" : active ? "Live" : "Paused";
  return (
    <HStack align="center" gap={2}>
      <StatusDot variant={query.isRefetchError ? "error" : active ? "success" : "neutral"} label={label} />
      <Text size="sm" color="secondary">
        <time title={label + " · Last successful update"} dateTime={new Date(query.dataUpdatedAt).toISOString()}>
          {new Date(query.dataUpdatedAt).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </time>
      </Text>
    </HStack>
  );
}
