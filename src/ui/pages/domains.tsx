import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { useSuspenseQuery, useMutation } from "@tanstack/react-query";
import { PageHeader } from "@sphr2k/app-kit/react";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { api, keepSettings, useReasonNames } from "../api";
import { Domain } from "../components";
export function DomainsPage({ kind }: { kind: "allow" | "deny" }) {
  const [domain, set] = useState("");
  const names = useReasonNames();
  const entries = useSuspenseQuery(api.settings.get.queryOptions()).data[kind];
  const add = useMutation(api.rules[kind].mutationOptions(keepSettings));
  const remove = useMutation(api.rules.remove.mutationOptions(keepSettings));
  const test = useMutation(api.rules.test.mutationOptions());
  const result = test.data;
  return (
    <>
      <PageHeader title={kind === "allow" ? "Allowlist" : "Denylist"} meta={entries.length} />
      <Card padding={5}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            test.mutate({ domain });
          }}
        >
          <HStack wrap="wrap" align="end" gap={3}>
            <TextInput
              label="Domain"
              value={domain}
              onChange={(v) => {
                set(v);
                test.reset();
              }}
              placeholder="example.org"
            />
            <Button type="submit" variant="secondary" label="Check" isDisabled={!domain} isLoading={test.isPending} />
            <Button
              label={kind === "allow" ? "Allow domain" : "Block domain"}
              isDisabled={!domain}
              isLoading={add.isPending}
              onClick={() =>
                add.mutate(
                  { domain },
                  {
                    onSuccess: () => {
                      set("");
                      test.reset();
                    },
                  },
                )
              }
            />
          </HStack>
        </form>
        {result && (
          <HStack wrap="wrap" align="center" justify="between" gap={3} className="line" role="status">
            <Domain name={result.domain} />
            <Badge label={result.blocked ? "Blocked" : "Allowed"} variant={result.blocked ? "error" : "success"} />
            {result.rule} {names(result.reasons)}
          </HStack>
        )}
      </Card>
      <Card padding={5}>
        {entries.length === 0 && (
          <Text as="div" display="block" color="secondary">
            No custom rules yet.
          </Text>
        )}
        {entries.map((d) => (
          <HStack wrap="wrap" align="center" justify="between" gap={3} className="line" key={d}>
            <Domain name={d} />
            <Button
              label="Remove"
              variant="ghost"
              isDisabled={remove.isPending}
              onClick={() => remove.mutate({ domain: d }, { onSuccess: () => test.reset() })}
            />
          </HStack>
        ))}
      </Card>
    </>
  );
}
