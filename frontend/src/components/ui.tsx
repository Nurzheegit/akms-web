import { useEffect, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export const fmtTime = (s: string) => new Date(s.endsWith("Z") || s.includes("+") ? s : `${s}Z`).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const human = (s: string) => s.replaceAll("_", " ");
export const level = (risk: number) => (risk >= 0.35 ? "high" : risk >= 0.1 ? "medium" : "low");

export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Risk({ value }: { value: number }) {
  return (
    <span className="risk" title={`Model risk ${value.toFixed(3)}`}>
      <span className="bar"><span className={level(value)} style={{ width: `${Math.max(3, value * 100)}%` }} /></span>
      <span className="num">{Math.round(value * 100)}%</span>
    </span>
  );
}

export function State({ loading, error, empty, children }: { loading?: boolean; error?: string; empty?: string | false; children: ReactNode }) {
  if (error) return <p className="state error" role="alert">{error}</p>;
  if (loading) return <p className="state" aria-busy="true">Loading…</p>;
  if (empty) return <p className="state">{empty}</p>;
  return <>{children}</>;
}

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <nav className="pager" aria-label="Pagination">
      <span>{total} total</span>
      <button className="ghost icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <span>{page} / {pages}</span>
      <button className="ghost icon" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
    </nav>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="ghost icon" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        {children}
      </div>
    </div>
  );
}
