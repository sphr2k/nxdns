import { Heading, Text } from "@astryxdesign/core/Text";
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
export function DomainsPage() {
  const [domain, set] = useState("");
  const names = useReasonNames();
  const { data } = useSuspenseQuery(api.settings.get.queryOptions());
  const allow = useMutation(api.rules.allow.mutationOptions(keepSettings));
  const deny = useMutation(api.rules.deny.mutationOptions(keepSettings));
  const remove = useMutation(api.rules.remove.mutationOptions(keepSettings));
  const test = useMutation(api.rules.test.mutationOptions());
  const result = test.data;
  return (
    <>
      <PageHeader title="Rules" />
      <Card padding={5}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (domain.trim() && !test.isPending) test.mutate({ domain: domain.trim() });
          }}
        >
          <HStack wrap="wrap" align="end" gap={3}>
            <div className="grow">
              <TextInput
                width="100%"
                label="Domain"
                isDisabled={allow.isPending || deny.isPending}
                value={domain}
                onChange={(v) => {
                  set(v);
                  test.reset();
                }}
                placeholder="example.org"
              />
            </div>
            <HStack gap={2}>
              <Button
                type="submit"
                variant="primary"
                label="Check"
                isDisabled={!domain.trim()}
                isLoading={test.isPending}
              />
              {[
                { label: "Allow", action: allow },
                { label: "Block", action: deny },
              ].map(({ label, action }) => (
                <Button
                  key={label}
                  type="button"
                  label={label}
                  variant="secondary"
                  isDisabled={!domain.trim() || allow.isPending || deny.isPending}
                  isLoading={action.isPending}
                  onClick={() =>
                    action.mutate(
                      { domain: domain.trim() },
                      {
                        onSuccess: () => {
                          set("");
                          test.reset();
                        },
                      },
                    )
                  }
                />
              ))}
            </HStack>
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
      {(["allow", "deny"] as const).map((kind) => {
        const entries = data[kind];
        return (
          <Card key={kind} padding={5}>
            <Heading level={2}>{kind === "allow" ? "Allowed domains" : "Blocked domains"}</Heading>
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
        );
      })}
    </>
  );
}
