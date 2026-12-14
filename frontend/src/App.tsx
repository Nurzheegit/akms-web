import { LanguageSwitch } from "./components/ui";
import { t } from "./i18n";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell, Badge, Burger, Button, Center, Group, Indicator, Loader, NavLink, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconAdjustments, IconBell, IconHistory, IconKey, IconLayoutDashboard, IconLogout, IconShieldLock, IconUsers } from "@tabler/icons-react";
import { api } from "./api";
import { AuthContext, LiveContext, useAuth, useEventStream, useLive } from "./hooks";
import type { Me } from "./types";
import { sentence } from "./components/ui";
import Login from "./pages/Login";

const Overview = lazy(() => import("./pages/Overview"));
const Keys = lazy(() => import("./pages/Keys"));
const KeyPage = lazy(() => import("./pages/KeyPage"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Audit = lazy(() => import("./pages/Audit"));
const PolicyPage = lazy(() => import("./pages/PolicyPage"));
const Users = lazy(() => import("./pages/Users"));

const NAV = [
  { to: "/", label: "Overview", icon: IconLayoutDashboard, need: "keys:read" },
  { to: "/keys", label: "Keys", icon: IconKey, need: "keys:read" },
  { to: "/alerts", label: "Alerts", icon: IconBell, need: "keys:read" },
  { to: "/audit", label: "Audit log", icon: IconHistory, need: "audit:read" },
  { to: "/policy", label: "Rotation policy", icon: IconAdjustments, need: "keys:read" },
  { to: "/users", label: "Users", icon: IconUsers, need: "users:manage" },
];

function Toasts() {
  useLive((e) => {
    if (e.type !== "alert") return;
    notifications.show({
      color: e.action === "rotated" ? "red" : "yellow",
      title: t(e.action === "rotated" ? "Key rotated automatically" : "Suspicious activity"),
      message: <Link className="plain" to={`/keys/${e.key_id}`}>{e.key} · {t("risk")} {Math.round((e.risk ?? 0) * 100)}%</Link>,
    });
  });
  return null;
}

function Shell() {
  const { me, logout } = useAuth();
  const live = useEventStream();
  const [opened, { toggle, close }] = useDisclosure();
  const { pathname } = useLocation();
  return (
    <LiveContext.Provider value={live}>
      <AppShell header={{ height: 52 }} navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: !opened } }} padding="lg">
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap">
              <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label={t("Menu")} />
              <IconShieldLock size={20} />
              <Text fw={600}>AKMS</Text>
              <Text c="dimmed" size="sm" visibleFrom="md">{t("Adaptive key management")}</Text>
            </Group>
            <Group gap="md" wrap="nowrap">
              <LanguageSwitch />
              <Indicator color={live.connected ? "teal" : "gray"} size={8} position="middle-start" processing={false}>
                <Text size="xs" c="dimmed" pl={12}>{t(live.connected ? "Live" : "Reconnecting")}</Text>
              </Indicator>
              <Text size="sm" visibleFrom="xs">{me.username}</Text>
              <Badge variant="default" tt="none" fw={500} visibleFrom="sm">{sentence(me.role)}</Badge>
              <Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconLogout size={15} />} onClick={logout}>{t("Sign out")}</Button>
            </Group>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar p="xs">
          {NAV.filter((n) => me.permissions.includes(n.need)).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} component={Link} to={to} label={t(label)} leftSection={<Icon size={17} stroke={1.6} />}
              active={to === "/" ? pathname === "/" : pathname.startsWith(to)} onClick={close} />
          ))}
        </AppShell.Navbar>
        <AppShell.Main>
          <Suspense fallback={<Center py="xl"><Loader size="sm" /></Center>}>
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/keys" element={<Keys />} />
              <Route path="/keys/:id" element={<KeyPage />} />
              <Route path="/alerts" element={<Alerts />} />
              {me.permissions.includes("audit:read") && <Route path="/audit" element={<Audit />} />}
              <Route path="/policy" element={<PolicyPage />} />
              {me.permissions.includes("users:manage") && <Route path="/users" element={<Users />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppShell.Main>
        <Toasts />
      </AppShell>
    </LiveContext.Provider>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const load = useCallback(() => api<Me>("/auth/me").then(setMe).catch(() => setMe(null)), []);
  useEffect(() => {
    void load();
    const out = () => setMe(null);
    window.addEventListener("akms:signed-out", out);
    return () => window.removeEventListener("akms:signed-out", out);
  }, [load]);
  if (me === undefined) return <Center py="xl"><Loader size="sm" /></Center>;
  if (!me) return <Login onSuccess={load} />;
  return (
    <AuthContext.Provider value={{ me, logout: () => void api("/auth/logout", "POST").then(() => setMe(null)) }}>
      <Shell />
    </AuthContext.Provider>
  );
}
