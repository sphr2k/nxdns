import { Button } from "@react-spectrum/s2/Button";
import { Picker, PickerItem } from "@react-spectrum/s2/Picker";
import { TextField } from "@react-spectrum/s2/TextField";
import { lightDark, style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { rootDomain } from "../root-domain";
import { api } from "./api";
import { isDarkImage } from "./icon-tone";

/** The sections of a page, one below the other. */
export const Page = ({ children }: { children: ReactNode }) => (
  <div className={style({ display: "flex", flexDirection: "column", gap: 40 })}>{children}</div>
);

interface BlockProps {
  title?: string;
  text?: string;
  /** Next to the title. */
  action?: ReactNode;
  children: ReactNode;
}

/** A part of a page with what belongs together. */
export const Block = ({ title, text, action, children }: BlockProps) => (
  <section className={style({ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 })}>
    {(title || text) && (
      <div className={style({ display: "flex", alignItems: "start", gap: 16 })}>
        <div className={style({ flexGrow: 1 })}>
          {title && <h2 className={style({ font: "title-lg", margin: 0, marginBottom: 4 })}>{title}</h2>}
          {text && <p className={style({ font: "body-sm", color: "neutral-subdued", margin: 0 })}>{text}</p>}
        </div>
        <div className={style({ flexShrink: 0 })}>{action}</div>
      </div>
    )}
    {children}
  </section>
);

/** Rows, or a text if there are none. */
export const Rows = ({ empty, isStale, children }: { empty: string; isStale?: boolean; children: ReactNode[] }) =>
  children.length ? (
    <ol
      className={style({
        display: "flex",
        flexDirection: "column",
        gap: 8,
        margin: 0,
        padding: 0,
        listStyleType: "none",
        opacity: { isStale: 0.6 },
      })({ isStale })}
    >
      {children}
    </ol>
  ) : (
    <p className={style({ font: "body-sm", margin: 0, paddingY: 16, textAlign: "center" })}>{empty}</p>
  );

interface RowProps {
  media?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  details?: ReactNode;
  /** A second title and text at the end. */
  aside?: { title: ReactNode; text: ReactNode };
  actions?: ReactNode;
  /** Color of the bar at the start. */
  accent?: "active" | "blocked";
}

const rowTitle = style({ font: "ui", fontWeight: "medium", overflowWrap: "anywhere" });
const rowText = style({ font: "body-xs", color: "neutral-subdued", overflowWrap: "anywhere" });

export const Row = ({ media, title, text, details, aside, actions, accent }: RowProps) => (
  <li
    className={style({
      position: "relative",
      display: "flex",
      alignItems: "center",
      gap: 12,
      paddingX: 16,
      paddingY: 8,
      minHeight: 32,
      borderWidth: 1,
      borderStyle: "solid",
      borderColor: "gray-200",
      borderRadius: "lg",
    })}
  >
    {accent && (
      <span
        className={style({
          position: "absolute",
          insetStart: 4,
          insetY: 8,
          width: 4,
          borderRadius: "full",
          backgroundColor: { accent: { active: "informative", blocked: "negative" } },
        })({ accent })}
      />
    )}
    {media}
    <div
      className={style({
        flexGrow: 1,
        minWidth: 0,
        display: "flex",
        flexDirection: { default: "column", sm: "row" },
        alignItems: { sm: "center" },
        columnGap: 12,
      })}
    >
      <div className={style({ flexGrow: 1, minWidth: 0 })}>
        <div className={rowTitle}>{title}</div>
        {text && <div className={rowText}>{text}</div>}
        {details && <div className={rowText}>{details}</div>}
      </div>
      {aside && (
        // On a phone, one more line below the texts.
        <div
          className={style({
            display: { default: "flex", sm: "block" },
            columnGap: 8,
            flexShrink: 0,
            textAlign: { sm: "end" },
          })}
        >
          <div className={style({ font: { default: "body-xs", sm: "ui" } })}>{aside.title}</div>
          <div className={rowText}>{aside.text}</div>
        </div>
      )}
    </div>
    {actions && <div className={style({ display: "flex", gap: 8, flexShrink: 0 })}>{actions}</div>}
  </li>
);

/** Controls in one line. */
export const Bar = ({ children }: { children: ReactNode }) => (
  <div className={style({ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 })}>{children}</div>
);

export interface FieldProps {
  name: string;
  label: string;
  placeholder: string;
  type?: "text" | "url";
  maxLength?: number;
}

interface LineFormProps {
  fields: FieldProps[];
  button: string;
  isPending: boolean;
  /** `clear` empties the fields, for after a success. */
  onSubmit(values: Record<string, string>, clear: () => void): void;
  variant?: "accent" | "secondary";
}

/** Fields and a button in one line. What is wrong with a value is up to the Worker. */
export function LineForm({ fields, button, isPending, onSubmit, variant = "accent" }: LineFormProps) {
  const empty = Object.fromEntries(fields.map(({ name }) => [name, ""]));
  const [values, setValues] = useState(empty);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isPending) onSubmit(values, () => setValues(empty));
  };
  return (
    <form
      onSubmit={submit}
      autoCapitalize="none"
      className={style({ display: "flex", flexWrap: "wrap", alignItems: "start", gap: 8 })}
    >
      {fields.map(({ name, label, ...field }) => (
        <TextField
          key={name}
          aria-label={label}
          value={values[name] ?? ""}
          onChange={(value) => setValues((others) => ({ ...others, [name]: value }))}
          isRequired
          autoComplete="off"
          styles={style({ flexGrow: 1, flexBasis: 160 })}
          {...field}
        />
      ))}
      <Button type="submit" variant={variant} isPending={isPending}>
        {button}
      </Button>
    </form>
  );
}

/** Empty for all devices. */
export function DevicePicker({ value, onChange }: { value: string; onChange: (device: string) => void }) {
  const { data = [] } = useQuery(api.devices.all.queryOptions());
  const items = [{ id: "", label: "All devices" }, ...data.map(({ name }) => ({ id: name, label: name }))];
  return (
    <Picker aria-label="Device" items={items} value={value} onChange={(key) => onChange(String(key ?? ""))}>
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
