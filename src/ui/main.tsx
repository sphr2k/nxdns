import Cancel from "@react-spectrum/s2/icons/Cancel";
import ChartTrend from "@react-spectrum/s2/icons/ChartTrend";
import CheckmarkCircle from "@react-spectrum/s2/icons/CheckmarkCircle";
import DeviceAll from "@react-spectrum/s2/icons/DeviceAll";
import ListBulleted from "@react-spectrum/s2/icons/ListBulleted";
import Filters from "@react-spectrum/s2/icons/Filters";
import { lazy } from "react";
import { startApp } from "../../app-kit/react";
import { access } from "./access";
import { BlocklistsPage } from "./pages/blocklists";
import { DevicesPage } from "./pages/devices";
import { AllowlistPage, DenylistPage } from "./pages/domains";
import { LogsPage } from "./pages/logs";
import { SettingsPage } from "./pages/settings";

startApp({
  name: "nxdns",
  sections: [
    { path: "/devices", label: "Devices", icon: DeviceAll, page: DevicesPage },
    { path: "/blocklists", label: "Blocklists", icon: Filters, page: BlocklistsPage },
    { path: "/denylist", label: "Denylist", icon: Cancel, page: DenylistPage },
    { path: "/allowlist", label: "Allowlist", icon: CheckmarkCircle, page: AllowlistPage },
    {
      path: "/analytics",
      label: "Analytics",
      icon: ChartTrend,
      page: lazy(() => import("./pages/analytics")),
      isWide: true,
    },
    { path: "/logs", label: "Logs", icon: ListBulleted, page: LogsPage, isWide: true },
  ],
  settings: SettingsPage,
  signIn: access(),
});
