import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Activity, Bell, FileClock, KeyRound, LogOut, SlidersHorizontal, Users as UsersIcon } from "lucide-react";
import { api } from "./api";
import { AuthContext, LiveContext, useAuth, useEventStream, useLive, type LiveEvent } from "./hooks";
import type { Me } from "./types";
import { human } from "./components/ui";
import Login from "./pages/Login";

const Overview = lazy(() => import("./pages/Overview"));
const Keys = lazy(() => import("./pages/Keys"));
const KeyPage = lazy(() => import("./pages/KeyPage"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Audit = lazy(() => import("./pages/Audit"));
const PolicyPage = lazy(() => import("./pages/PolicyPage"));
const Users = lazy(() => import("./pages/Users"));

const NAV = [
  { to: "/", label: "Overview", icon: Activity, need: "keys:read" },
  { to: "/keys", label: "Keys", icon: KeyRound, need: "keys:read" },
  { to: "/alerts", label: "Alerts", icon: Bell, need: "keys:read" },
  { to: "/audit", label: "Audit log", icon: FileClock, need: "audit:read" },
  { to: "/policy", label: "Rotation policy", icon: SlidersHorizontal, need: "keys:read" },
  { to: "/users", label: "Users", icon: UsersIcon, need: "users:manage" },
];

function Toasts() {
  const [toasts, setToasts] = useState<(LiveEvent & { id: number })[]>([]);
  useLive((e) => {
    if (e.type !== "alert") return;
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { ...e, id }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  });
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <NavLink key={t.id} to={`/keys/${t.key_id}`} className="toast">
          <strong>{t.action === "rotated" ? "Key rotated automatically" : "Suspicious activity"}</strong>
          <span>{t.key} · risk {Math.round((t.risk ?? 0) * 100)}%</span>
        </NavLink>
      ))}
    </div>
  );
}

function Shell() {
  const { me, logout } = useAuth();
  const live = useEventStream();
  return (
    <LiveContext.Provider value={live}>
      <div className="shell">
        <aside>
          <div className="brand"><KeyRound size={20} /> AKMS</div>
          <nav>
            {NAV.filter((n) => me.permissions.includes(n.need)).map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === "/"}><Icon size={17} />{label}</NavLink>
            ))}
          </nav>
          <div className="who">
            <span className={`live ${live.connected ? "on" : ""}`}>{live.connected ? "Live" : "Reconnecting"}</span>
            <b>{me.username}</b>
            <small>{human(me.role)}</small>
            <button className="ghost" onClick={logout}><LogOut size={15} />Sign out</button>
          </div>
        </aside>
        <main>
          <Suspense fallback={<p className="state">Loading…</p>}>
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
        </main>
        <Toasts />
      </div>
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
  if (me === undefined) return <p className="state">Loading…</p>;
  if (!me) return <Login onSuccess={load} />;
  return (
    <AuthContext.Provider value={{ me, logout: () => void api("/auth/logout", "POST").then(() => setMe(null)) }}>
      <Shell />
    </AuthContext.Provider>
  );
}
