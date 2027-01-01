import { ActionButton } from "@react-spectrum/s2/ActionButton";
import Delete from "@react-spectrum/s2/icons/Delete";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Block, Row, Rows } from "../../../worker-kit/react";
import { api, keepSettings } from "../api";
import { DomainForm, DomainName } from "../components";

const LISTS = {
  deny: { text: "Always blocked, with all subdomains.", button: "Block", placeholder: "ads.example.com" },
  allow: {
    text: "Never blocked, with all subdomains, even if a blocklist contains them.",
    button: "Allow",
    placeholder: "example.com",
  },
};

function DomainsPage({ kind }: { kind: "allow" | "deny" }) {
  const { text, button, placeholder } = LISTS[kind];
  const { data: settings } = useSuspenseQuery(api.settings.get.queryOptions());
  const add = useMutation(api.rules[kind].mutationOptions(keepSettings));
  return (
    <Block text={text}>
      <DomainForm
        placeholder={placeholder}
        button={button}
        isPending={add.isPending}
        onSubmit={(domain, clear) => add.mutate({ domain }, { onSuccess: clear })}
      />
      <Rows empty="No domains yet.">
        {settings[kind].map((domain) => (
          <Row key={domain} title={<DomainName domain={domain} />} actions={<RemoveButton domain={domain} />} />
        ))}
      </Rows>
    </Block>
  );
}

function RemoveButton({ domain }: { domain: string }) {
  const remove = useMutation(api.rules.remove.mutationOptions(keepSettings));
  return (
    <ActionButton
      isQuiet
      aria-label={`Remove ${domain}`}
      isPending={remove.isPending}
      onPress={() => remove.mutate({ domain })}
    >
      <Delete />
    </ActionButton>
  );
}

export const DenylistPage = () => <DomainsPage kind="deny" />;
export const AllowlistPage = () => <DomainsPage kind="allow" />;
