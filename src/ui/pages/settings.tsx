import { Heading } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { useSuspenseQuery, useMutation } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Card } from "@astryxdesign/core/Card";
import { Selector } from "@astryxdesign/core/Selector";
import { api, keepSettings } from "../api";
import type { Settings } from "../../contract";
const BLOCK_MODES: { value: Settings["blockMode"]; label: string }[] = [
  { value: "null-ip", label: "Address 0.0.0.0 or ::" },
  { value: "nxdomain", label: "Domain does not exist (NXDOMAIN)" },
];
const UPSTREAMS: { value: Settings["upstream"]; label: string }[] = [
  { value: "cloudflare", label: "Cloudflare" },
  { value: "google", label: "Google" },
  { value: "quad9", label: "Quad9" },
  { value: "adguard", label: "AdGuard, without its filter" },
];

export function SettingsPage() {
  const { data } = useSuspenseQuery(api.settings.get.queryOptions());
  const save = useMutation(api.settings.update.mutationOptions(keepSettings));
  return (
    <>
      <PageHeader title="Settings" />
      <Card padding={5}>
        <VStack gap={5}>
          <Heading level={2}>DNS resolution</Heading>
          <Selector
            label="Upstream resolver"
            options={UPSTREAMS}
            value={data.upstream}
            isDisabled={save.isPending}
            onChange={(v) => save.mutate({ upstream: v as Settings["upstream"] })}
          />
          <Selector
            label="Response for blocked domains"
            options={BLOCK_MODES}
            value={data.blockMode}
            isDisabled={save.isPending}
            onChange={(v) => save.mutate({ blockMode: v as Settings["blockMode"] })}
          />
          <span role="status" aria-live="polite">
            {save.isPending
              ? "Saving…"
              : save.isError
                ? "Changes could not be saved. Try again."
                : save.isSuccess
                  ? "Saved for all devices."
                  : "Changes are saved automatically for all devices."}
          </span>
        </VStack>
      </Card>
    </>
  );
}
