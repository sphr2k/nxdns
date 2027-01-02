import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Fragment, useState, type ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Selector } from "@astryxdesign/core/Selector";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Button } from "@astryxdesign/core/Button";
import { api } from "./api";
import { rootDomain } from "../root-domain";
import { isDarkImage } from "./icon-tone";
export function Domain({ name }: { name: string }) {
  return (
    <HStack align="start" gap={2} className="host">
      <img
        alt=""
        width="18"
        height="18"
        loading="lazy"
        src={"/api/icon?domain=" + encodeURIComponent(rootDomain(name))}
        onLoad={(e) => {
          if (isDarkImage(e.currentTarget)) e.currentTarget.style.background = "white";
        }}
        onError={(e) => {
          e.currentTarget.hidden = true;
        }}
      />
      <span>
        {name.split(".").map((part, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <>
                .<wbr />
              </>
            )}
            {part}
          </Fragment>
        ))}
      </span>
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
