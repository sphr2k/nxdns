import { ActionButton } from "@react-spectrum/s2/ActionButton";
import { AlertDialog } from "@react-spectrum/s2/AlertDialog";
import { DialogContainer } from "@react-spectrum/s2/Dialog";
import { Header, Heading, Menu, MenuItem, MenuSection, MenuTrigger, Text } from "@react-spectrum/s2/Menu";
import { Provider } from "@react-spectrum/s2/Provider";
import { ToastContainer } from "@react-spectrum/s2/Toast";
import ChevronDoubleLeft from "@react-spectrum/s2/icons/ChevronDoubleLeft";
import ChevronDoubleRight from "@react-spectrum/s2/icons/ChevronDoubleRight";
import MenuHamburger from "@react-spectrum/s2/icons/MenuHamburger";
import UserAvatar from "@react-spectrum/s2/icons/UserAvatar";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { App } from "./app";
import { SIGNED_OUT } from "./queries";

const SETTINGS = "/settings";

/** The place next to the page title. */
const ActionSlot = createContext<HTMLElement | null>(null);

/** What a page offers as a whole, such as adding an entry. Shows next to the page title. */
export function PageAction({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot);
  return slot && createPortal(children, slot);
}

/** The frame around every page. On a phone, a menu takes the place of the sidebar. */
export function Shell({ app }: { app: App }) {
  const { name, icon, sections, settings, signIn } = app;
  const router = useRouter();
  const path = useRouterState({ select: ({ location }) => location.pathname });
  const section = sections.find((section) => section.path === path);
  const title = path === SETTINGS ? "Settings" : section?.label;
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    document.title = title ? `${title} · ${name}` : name;
  }, [title, name]);

  /** Links that are no page of the application, such as a download or the logout, belong to the browser. */
  const navigate = (to: string) => {
    const isPage = to === SETTINGS || sections.some((section) => section.path === to);
    if (isPage) void router.navigate({ to });
    else location.assign(to);
  };

  return (
    <Provider locale="en-US" router={{ navigate }}>
      <div
        className={style({
          display: "grid",
          gridTemplateAreas: { default: ["header", "main"], md: ["header header", "sidebar main"] },
          gridTemplateColumns: { default: ["minmax(0, 1fr)"], md: ["auto", "minmax(0, 1fr)"] },
          gridTemplateRows: ["auto", "minmax(0, 1fr)"],
          minHeight: "[100dvh]",
          height: { md: "[100dvh]" },
          backgroundColor: "layer-1",
        })}
      >
        <header
          className={style({
            gridArea: "header",
            position: "sticky",
            top: 0,
            zIndex: 1,
            display: "flex",
            alignItems: "center",
            gap: { default: 8, md: 12 },
            paddingX: { default: 12, md: 16 },
            paddingY: 12,
            backgroundColor: "layer-1",
          })}
        >
          <div className={style({ display: { default: "contents", md: "none" } })}>
            <MenuTrigger>
              <ActionButton isQuiet aria-label="Sections">
                <MenuHamburger />
              </ActionButton>
              <Menu selectionMode="single" selectedKeys={[path]} aria-label="Sections">
                {sections.map(({ path, label, icon: Icon }) => (
                  <MenuItem key={path} id={path} href={path} textValue={label}>
                    <Icon />
                    <Text slot="label">{label}</Text>
                  </MenuItem>
                ))}
              </Menu>
            </MenuTrigger>
          </div>
          <img src={icon} alt="" className={style({ size: 24 })} />
          <strong className={style({ font: "heading-sm", flexGrow: 1 })}>{name}</strong>
          <UserMenu signIn={signIn} hasSettings={Boolean(settings)} />
        </header>

        <div className={style({ gridArea: "sidebar", display: { default: "none", md: "block" }, minHeight: 0 })}>
          <Sidebar sections={sections} />
        </div>

        <main
          className={style({
            gridArea: "main",
            minWidth: 0,
            overflow: { md: "auto" },
            paddingX: { default: 16, md: 20 },
            paddingTop: 20,
            paddingBottom: 64,
            backgroundColor: "base",
            borderTopStartRadius: "xl",
            borderTopEndRadius: { default: "xl", md: "none" },
          })}
        >
          <div
            className={style({ maxWidth: { default: 640, isWide: 896 }, marginX: "auto" })({
              isWide: section?.isWide,
            })}
          >
            <div className={style({ display: "flex", alignItems: "center", gap: 16, minHeight: 40, marginBottom: 24 })}>
              <h1 className={style({ font: "heading-lg", margin: 0, flexGrow: 1 })}>{title}</h1>
              <div ref={setActionSlot} className={style({ flexShrink: 0 })} />
            </div>
            <ActionSlot value={actionSlot}>
              <Outlet />
            </ActionSlot>
          </div>
        </main>
      </div>
      <SignedOut />
      <ToastContainer placement="bottom" />
    </Provider>
  );
}

const COLLAPSED = "sidebar-collapsed";

/** As wide as its longest entry, or only as its icons. */
function Sidebar({ sections }: { sections: App["sections"] }) {
  const [isCollapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === "yes");
  const toggle = () => {
    setCollapsed(!isCollapsed);
    localStorage.setItem(COLLAPSED, isCollapsed ? "no" : "yes");
  };
  return (
    <div
      className={style({
        display: "flex",
        flexDirection: "column",
        alignItems: "start",
        boxSizing: "border-box",
        height: "full",
        overflowY: "auto",
        paddingX: 12,
        paddingY: 8,
      })}
    >
      <nav
        aria-label="Sections"
        className={style({ display: "flex", flexDirection: "column", gap: 8, flexGrow: 1, width: "full" })}
      >
        {sections.map(({ path, label, icon: Icon }) => (
          <Link
            key={path}
            to={path}
            title={isCollapsed ? label : undefined}
            className={style({
              display: "flex",
              alignItems: "center",
              font: "ui-lg",
              textDecoration: "none",
              borderRadius: "default",
              outlineColor: "focus-ring",
              outlineWidth: 2,
              outlineOffset: 2,
              outlineStyle: { default: "none", ":focus-visible": "solid" },
            })}
          >
            {({ isActive }) => (
              <>
                <span
                  className={style({
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    size: 32,
                    borderRadius: "default",
                    backgroundColor: { default: "transparent", ":is(a:hover *)": "gray-200", isActive: "neutral" },
                    "--iconPrimary": { type: "fill", value: { default: "gray-800", isActive: "gray-25" } },
                  })({ isActive })}
                >
                  <Icon />
                </span>
                <span
                  className={style({
                    color: { default: "neutral-subdued", ":is(a:hover *)": "neutral", isActive: "neutral" },
                    paddingStart: { default: 8, isCollapsed: 0 },
                    paddingEnd: { default: 8, isCollapsed: 0 },
                    width: { default: "fit", isCollapsed: 0 },
                    overflow: "clip",
                    whiteSpace: "nowrap",
                    transition: { default: "[width, padding]", "@media (prefers-reduced-motion: reduce)": "none" },
                  })({ isActive, isCollapsed })}
                >
                  {label}
                </span>
              </>
            )}
          </Link>
        ))}
      </nav>
      <ActionButton isQuiet aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"} onPress={toggle}>
        {isCollapsed ? <ChevronDoubleRight /> : <ChevronDoubleLeft />}
      </ActionButton>
    </div>
  );
}

function UserMenu({ signIn, hasSettings }: { signIn: App["signIn"]; hasSettings: boolean }) {
  const { data: user } = useQuery({ queryKey: ["user"], queryFn: signIn.user, staleTime: Infinity });
  return (
    <MenuTrigger align="end">
      <ActionButton isQuiet aria-label="Account">
        <UserAvatar />
      </ActionButton>
      <Menu aria-label="Account">
        <MenuSection>
          {user && (
            <Header>
              <Heading>{user}</Heading>
            </Header>
          )}
          {hasSettings && (
            <MenuItem id="settings" href={SETTINGS}>
              Settings
            </MenuItem>
          )}
          <MenuItem id="sign-out" href={signIn.signOutUrl}>
            Sign out
          </MenuItem>
        </MenuSection>
      </Menu>
    </MenuTrigger>
  );
}

function SignedOut() {
  const { data: show } = useQuery({
    queryKey: SIGNED_OUT,
    queryFn: () => false,
    initialData: false,
    staleTime: Infinity,
  });
  return (
    <DialogContainer onDismiss={() => {}}>
      {show && (
        <AlertDialog
          variant="warning"
          title="You are signed out"
          primaryActionLabel="Sign in"
          onPrimaryAction={() => location.reload()}
        >
          The login has run out. Signing in loads the page again.
        </AlertDialog>
      )}
    </DialogContainer>
  );
}
