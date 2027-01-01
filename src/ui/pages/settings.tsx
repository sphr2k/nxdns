import { Picker, PickerItem } from "@react-spectrum/s2/Picker";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import type { Settings } from "../../contract";
import { api, keepSettings } from "../api";

const BLOCK_MODES: { id: Settings["blockMode"]; label: string }[] = [
  { id: "null-ip", label: "Address 0.0.0.0 or ::" },
  { id: "nxdomain", label: "Domain does not exist (NXDOMAIN)" },
];
const UPSTREAMS: { id: Settings["upstream"]; label: string }[] = [
  { id: "cloudflare", label: "Cloudflare" },
  { id: "google", label: "Google" },
  { id: "quad9", label: "Quad9" },
  { id: "adguard", label: "AdGuard, without its filter" },
];

export function SettingsPage() {
  const { data: settings } = useSuspenseQuery(api.settings.get.queryOptions());
  const update = useMutation(api.settings.update.mutationOptions(keepSettings));
  const save = (change: Partial<Settings>) =>
    update.mutate(change, { onSuccess: () => void ToastQueue.positive("Saved", { timeout: 5000 }) });
  const field = style({ width: "full", maxWidth: 384 });
  return (
    <div className={style({ display: "flex", flexDirection: "column", gap: 24 })}>
      <Picker
        label="Answer for a blocked domain"
        items={BLOCK_MODES}
        value={settings.blockMode}
        isDisabled={update.isPending}
        onChange={(key) => save({ blockMode: key as Settings["blockMode"] })}
        styles={field}
      >
        {({ id, label }) => <PickerItem id={id}>{label}</PickerItem>}
      </Picker>
      <Picker
        label="Resolver for everything else"
        items={UPSTREAMS}
        value={settings.upstream}
        isDisabled={update.isPending}
        onChange={(key) => save({ upstream: key as Settings["upstream"] })}
        styles={field}
      >
        {({ id, label }) => <PickerItem id={id}>{label}</PickerItem>}
      </Picker>
    </div>
  );
}
