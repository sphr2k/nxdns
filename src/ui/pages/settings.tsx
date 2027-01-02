import { useMediaQuery } from "@astryxdesign/core/hooks";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { ServerStackIcon } from "@heroicons/react/24/outline";
import { Heading, Text } from "@astryxdesign/core/Text";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { useSuspenseQuery, useMutation } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Card } from "@astryxdesign/core/Card";
import { Selector } from "@astryxdesign/core/Selector";
import { DeviceSettings } from "./devices";
import { api, keepSettings } from "../api";
import type { Settings } from "../../contract";
const BLOCK_MODES: { value: Settings["blockMode"]; label: string }[] = [
  { value: "null-ip", label: "0.0.0.0 or ::" },
  { value: "nxdomain", label: "NXDOMAIN (not found)" },
];
const UPSTREAMS: { value: Settings["upstream"]; label: string }[] = [
  { value: "cloudflare", label: "Cloudflare" },
  { value: "google", label: "Google" },
  { value: "quad9", label: "Quad9" },
  { value: "adguard", label: "AdGuard (unfiltered)" },
];

export function SettingsPage() {
  const compact = useMediaQuery("(max-width: 480px)");
  const { data } = useSuspenseQuery(api.settings.get.queryOptions());
  const save = useMutation(api.settings.update.mutationOptions(keepSettings));
  return (
    <>
      <PageHeader title="Settings" />
      <section className="settings-section dns-resolution" aria-labelledby="resolution-title">
        <VStack gap={2}>
          <HStack align="center" gap={2}>
            <ServerStackIcon aria-hidden="true" width={22} className="settings-icon" />
            <Heading level={2} id="resolution-title">
              DNS resolution
            </Heading>
          </HStack>
          <Text as="div" color="secondary" role="status" aria-live="polite">
            {save.isPending
              ? "Saving…"
              : save.isError
                ? "Changes could not be saved. Try again."
                : save.isSuccess
                  ? "Saved for all devices."
                  : "Changes are saved automatically for all devices."}
          </Text>
        </VStack>
        <Card padding={5}>
          <FormLayout direction={compact ? "vertical" : "horizontal-labels"}>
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
          </FormLayout>
        </Card>
      </section>
      <DeviceSettings />
    </>
  );
}
