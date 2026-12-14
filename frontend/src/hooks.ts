import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Me } from "./types";

export const AuthContext = createContext<{ me: Me; logout: () => void } | null>(null);
export const useAuth = () => useContext(AuthContext)!;
export const useCan = () => {
  const { me } = useAuth();
  return (permission: string) => me.permissions.includes(permission);
};

/** Loads a GET resource; reload() refetches without flashing the loading state. */
export function useApi<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const latest = useRef(path);
  const reload = useCallback(() => {
    latest.current = path;
    api<T>(path)
      .then((d) => { if (latest.current === path) { setData(d); setError(""); } })
      .catch((e: Error) => { if (latest.current === path) setError(e.message); });
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

export interface LiveEvent { type: "tick" | "alert" | "key"; key?: string; key_id?: number; risk?: number; action?: string }

export const LiveContext = createContext<{ connected: boolean; subscribe: (f: (e: LiveEvent) => void) => () => void }>({
  connected: false,
  subscribe: () => () => {},
});

/** One Server-Sent Events connection for the whole app; EventSource reconnects by itself. */
export function useEventStream() {
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<(e: LiveEvent) => void>());
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (m) => listeners.current.forEach((f) => f(JSON.parse(m.data) as LiveEvent));
    return () => source.close();
  }, []);
  const subscribe = useCallback((f: (e: LiveEvent) => void) => {
    listeners.current.add(f);
    return () => void listeners.current.delete(f);
  }, []);
  return { connected, subscribe };
}

export function useLive(handler: (e: LiveEvent) => void) {
  const { subscribe } = useContext(LiveContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}
