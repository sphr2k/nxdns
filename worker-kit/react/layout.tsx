import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ReactNode } from "react";

/** The parts of a page, one below the other. */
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
  <section className={style({ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 })}>
    {(title || text || action) && (
      <div className={style({ display: "flex", alignItems: "center", gap: 16 })}>
        <div className={style({ flexGrow: 1 })}>
          {title && <h2 className={style({ font: "title-lg", margin: 0 })}>{title}</h2>}
          {text && <p className={style({ font: "body-sm", color: "neutral-subdued", margin: 0 })}>{text}</p>}
        </div>
        <div className={style({ flexShrink: 0 })}>{action}</div>
      </div>
    )}
    {children}
  </section>
);

/** Rows with a line between them, or a text if there are none. */
export const Rows = ({ empty, isStale, children }: { empty: string; isStale?: boolean; children: ReactNode[] }) =>
  children.length ? (
    <ol
      className={style({
        margin: 0,
        padding: 0,
        listStyleType: "none",
        borderWidth: 0,
        borderTopWidth: 1,
        borderStyle: "solid",
        borderColor: "gray-200",
        opacity: { isStale: 0.6 },
      })({ isStale })}
    >
      {children}
    </ol>
  ) : (
    <p className={style({ font: "body-sm", color: "neutral-subdued", margin: 0 })}>{empty}</p>
  );

interface RowProps {
  media?: ReactNode;
  title: ReactNode;
  /** In words, next to the title or below it. */
  status?: ReactNode;
  text?: ReactNode;
  details?: ReactNode;
  /** At the end, such as a number or buttons. */
  actions?: ReactNode;
}

const rowText = style({ font: "ui-sm", color: "neutral-subdued", overflowWrap: "anywhere" });

export const Row = ({ media, title, status, text, details, actions }: RowProps) => (
  <li
    className={style({
      display: "flex",
      alignItems: "center",
      gap: 12,
      paddingY: 8,
      minHeight: 32,
      borderWidth: 0,
      borderBottomWidth: 1,
      borderStyle: "solid",
      borderColor: "gray-200",
    })}
  >
    {media}
    <div className={style({ flexGrow: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 })}>
      <div className={style({ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 16 })}>
        <span className={style({ font: "ui", fontWeight: "bold", minWidth: 0, overflowWrap: "anywhere" })}>
          {title}
        </span>
        {status}
      </div>
      {text && <div className={style({ font: "ui-sm", overflowWrap: "anywhere" })}>{text}</div>}
      {details && <div className={rowText}>{details}</div>}
    </div>
    {actions && (
      <div className={style({ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 })}>{actions}</div>
    )}
  </li>
);

/** Controls in one line. */
export const Bar = ({ children }: { children: ReactNode }) => (
  <div className={style({ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 })}>{children}</div>
);
