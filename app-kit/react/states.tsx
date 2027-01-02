import { Button } from "@react-spectrum/s2/Button";
import { Content, Heading, InlineAlert } from "@react-spectrum/s2/InlineAlert";
import { ProgressCircle } from "@react-spectrum/s2/ProgressCircle";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { messageOf } from "./queries";

export const Loading = () => (
  <div className={style({ display: "flex", justifyContent: "center", paddingY: 64 })}>
    <ProgressCircle aria-label="Loading" isIndeterminate />
  </div>
);

export function Failure({ error, reset }: ErrorComponentProps) {
  const queries = useQueryErrorResetBoundary();
  const retry = () => {
    queries.reset();
    reset();
  };
  return (
    <div className={style({ display: "flex", flexDirection: "column", alignItems: "start", gap: 16 })}>
      <InlineAlert variant="negative">
        <Heading>This page could not be loaded</Heading>
        <Content>{messageOf(error)}</Content>
      </InlineAlert>
      <Button variant="secondary" onPress={retry}>
        Try again
      </Button>
    </div>
  );
}
