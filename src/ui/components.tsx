import { Button } from "@react-spectrum/s2/Button";
import { ButtonGroup } from "@react-spectrum/s2/ButtonGroup";
import { Content, Dialog, Heading } from "@react-spectrum/s2/Dialog";
import { Form } from "@react-spectrum/s2/Form";
import { Picker, PickerItem } from "@react-spectrum/s2/Picker";
import { StatusLight } from "@react-spectrum/s2/StatusLight";
import { TextField } from "@react-spectrum/s2/TextField";
import { lightDark, style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { rootDomain } from "../root-domain";
import { api } from "./api";
import { isDarkImage } from "./icon-tone";

interface DomainFormProps {
  button: string;
  placeholder: string;
  isPending: boolean;
  /** `clear` empties the field, for after a success. */
  onSubmit(domain: string, clear: () => void): void;
  variant?: "accent" | "secondary";
}

/** A domain and a button in one line. What is wrong with a value is up to the Worker. */
export function DomainForm({ button, placeholder, isPending, onSubmit, variant = "accent" }: DomainFormProps) {
  const [domain, setDomain] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isPending) onSubmit(domain, () => setDomain(""));
  };
  return (
    <form onSubmit={submit} autoCapitalize="none" className={style({ display: "flex", alignItems: "start", gap: 8 })}>
      <TextField
        aria-label="Domain"
        placeholder={placeholder}
        value={domain}
        onChange={setDomain}
        isRequired
        autoComplete="off"
        styles={style({ flexGrow: 1 })}
      />
      <Button type="submit" variant={variant} isPending={isPending}>
        {button}
      </Button>
    </form>
  );
}

interface FormDialogProps {
  title: string;
  fields: {
    name: string;
    label: string;
    description?: string;
    placeholder?: string;
    type?: "text" | "url";
    maxLength?: number;
  }[];
  isPending: boolean;
  onSubmit(values: Record<string, string>): void;
}

/** Asks for what a new entry needs. Whoever shows the dialog closes it after a success. */
export function FormDialog({ title, fields, isPending, onSubmit }: FormDialogProps) {
  const id = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isPending) onSubmit(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
  };
  return (
    <Dialog size="S">
      {({ close }) => (
        <>
          <Heading slot="title">{title}</Heading>
          <Content>
            <Form id={id} onSubmit={submit} autoCapitalize="none">
              {fields.map((field, i) => (
                <TextField key={field.name} {...field} isRequired autoComplete="off" autoFocus={i === 0} />
              ))}
            </Form>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Cancel
            </Button>
            <Button type="submit" form={id} variant="accent" isPending={isPending}>
              Add
            </Button>
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}

/** The decision on a domain, in words. */
export const Decision = ({ blocked }: { blocked: boolean }) => (
  <StatusLight size="S" variant={blocked ? "negative" : "neutral"}>
    {blocked ? "Blocked" : "Allowed"}
  </StatusLight>
);

/** Shares the line with others on a phone. */
export const filterPicker = style({
  flexGrow: { default: 1, sm: 0 },
  flexBasis: { default: 128, sm: 176 },
  minWidth: 0,
});

/** Empty for all devices. */
export function DevicePicker({ value, onChange }: { value: string; onChange: (device: string) => void }) {
  const { data = [] } = useQuery(api.devices.all.queryOptions());
  const items = [{ id: "", label: "All devices" }, ...data.map(({ name }) => ({ id: name, label: name }))];
  return (
    <Picker
      aria-label="Device"
      items={items}
      value={value}
      styles={filterPicker}
      onChange={(key) => onChange(String(key ?? ""))}
    >
      {({ id, label }) => <PickerItem id={id}>{label}</PickerItem>}
    </Picker>
  );
}

/** The registrable part of a domain stands out, as the rest is often random. */
export function DomainName({ domain }: { domain: string }) {
  const root = rootDomain(domain);
  return (
    <>
      <span className={style({ color: "neutral-subdued", fontWeight: "normal" })}>{domain.slice(0, -root.length)}</span>
      {root}
    </>
  );
}

/** The icon of a site, or a gap of its size. On a dark page, a dark icon gets a light tile. */
export function Favicon({ domain }: { domain: string }) {
  const [state, setState] = useState<"dark" | "missing">();
  return (
    <span
      className={style({
        flexShrink: 0,
        boxSizing: "border-box",
        size: 24,
        padding: 4,
        borderRadius: "default",
        visibility: { state: { missing: "hidden" } },
        backgroundColor: { state: { dark: lightDark("transparent", "gray-900") } },
      })({ state })}
    >
      <img
        alt=""
        loading="lazy"
        src={`/api/icon?domain=${rootDomain(domain)}`}
        className={style({ display: "block", size: "full", objectFit: "contain" })}
        onLoad={({ currentTarget }) => isDarkImage(currentTarget) && setState("dark")}
        onError={() => setState("missing")}
      />
    </span>
  );
}
