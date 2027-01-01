import { ActionButton } from "@react-spectrum/s2/ActionButton";
import { AlertDialog } from "@react-spectrum/s2/AlertDialog";
import { DialogContainer } from "@react-spectrum/s2/Dialog";
import { Header, Heading, Menu, MenuItem, MenuSection, MenuTrigger, Text } from "@react-spectrum/s2/Menu";
import { Provider } from "@react-spectrum/s2/Provider";
import {
  SideNav,
  SideNavItem,
  SideNavItemContent,
  SideNavItemLink,
  SideNavPanel,
} from "@react-spectrum/s2/SideNavPanel";
import { ToastContainer } from "@react-spectrum/s2/Toast";
import MenuHamburger from "@react-spectrum/s2/icons/MenuHamburger";
import UserAvatar from "@react-spectrum/s2/icons/UserAvatar";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useQuery } from "@tanstack/react-query";
import { Outlet, useRouter, useRouterState } from "@tanstack/react-router";
import { createContext, type CSSProperties, type ReactNode, useContext, useEffect, useState } from "react";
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
            gap: 8,
            paddingX: { default: 12, md: 20 },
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
          <Sidebar sections={sections} path={path} />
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

function Sidebar({ sections, path }: { sections: App["sections"]; path: string }) {
  const [isCollapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === "yes");
  const change = (collapsed: boolean) => {
    setCollapsed(collapsed);
    localStorage.setItem(COLLAPSED, collapsed ? "yes" : "no");
  };
  return (
    <SideNavPanel
      isCollapsed={isCollapsed}
      onCollapsedChange={change}
      styles={style({ width: "fit", marginX: 8 })}
      // Entries have no size of their own. This makes them as large as body text, with their icons.
      UNSAFE_style={{ "--s2-font-size-base": 16 } as CSSProperties}
    >
      <SideNav aria-label="Sections" selectedRoute={path} styles={style({ width: "full" })}>
        {sections.map(({ path, label, icon: Icon }) => (
          <SideNavItem key={path} id={path} href={path} textValue={label}>
            <SideNavItemContent>
              <SideNavItemLink>
                <Icon />
                <Text>
                  <span className={style({ display: "grid" })}>
                    <span className={style({ gridColumnStart: 1, gridRowStart: 1 })}>{label}</span>
                    {/* The selected entry is bold. This keeps its room, so that the sidebar has one width on every page. */}
                    <span
                      aria-hidden
                      className={style({
                        gridColumnStart: 1,
                        gridRowStart: 1,
                        fontWeight: "bold",
                        visibility: "hidden",
                      })}
                    >
                      {label}
                    </span>
                  </span>
                </Text>
              </SideNavItemLink>
            </SideNavItemContent>
          </SideNavItem>
        ))}
      </SideNav>
    </SideNavPanel>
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
