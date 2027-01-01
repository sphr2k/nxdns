import { Button } from "@react-spectrum/s2/Button";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { api, keepSettings } from "../api";
import { Block, LineForm, Page, Row, Rows } from "../components";

const LISTS = {
  deny: { text: "Always blocked, including every subdomain.", button: "Block", placeholder: "ads.example.com" },
  allow: {
    text: "Never blocked, including every subdomain, even if a blocklist contains it.",
    button: "Allow",
    placeholder: "example.com",
  },
};

function DomainsPage({ kind }: { kind: "allow" | "deny" }) {
  const { text, button, placeholder } = LISTS[kind];
  const { data: settings } = useSuspenseQuery(api.settings.get.queryOptions());
  const add = useMutation(api.rules[kind].mutationOptions(keepSettings));
  return (
    <Page>
      <Block text={text}>
        <LineForm
          fields={[{ name: "domain", label: "Domain", placeholder }]}
          button={button}
          isPending={add.isPending}
          onSubmit={({ domain = "" }, clear) => add.mutate({ domain }, { onSuccess: clear })}
        />
        <Rows empty="No domains yet.">
          {settings[kind].map((domain) => (
            <Row key={domain} title={domain} actions={<RemoveButton domain={domain} />} />
          ))}
        </Rows>
      </Block>
    </Page>
  );
}

function RemoveButton({ domain }: { domain: string }) {
  const remove = useMutation(api.rules.remove.mutationOptions(keepSettings));
  return (
    <Button
      size="S"
      variant="secondary"
      aria-label={`Remove ${domain}`}
      isPending={remove.isPending}
      onPress={() => remove.mutate({ domain })}
    >
      Remove
    </Button>
  );
}

export const DenylistPage = () => <DomainsPage kind="deny" />;
export const AllowlistPage = () => <DomainsPage kind="allow" />;
