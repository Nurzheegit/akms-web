export type Role = "admin" | "security_officer" | "operator" | "auditor";
export interface Me { id: number; username: string; role: Role; permissions: string[] }
export interface Key { id: number; name: string; service: string; criticality: number; status: "active" | "revoked" | "destroyed"; risk: number; created_at: string; rotated_at: string }
export interface KeyDetail extends Key { versions: { version: number; state: string; created_at: string }[] }
export interface Page<T> { items: T[]; total: number; page: number; size: number }
export interface RiskPoint { window_idx: number; ts: string; ops: number; failed_ratio: number; unique_ips: number; risk: number; attack: boolean }
export interface Alert { id: number; key_id: number; key_name: string; risk: number; action: "alert" | "rotated"; reason: string; status: "open" | "acknowledged" | "resolved"; created_at: string }
export interface AuditEvent { id: number; ts: string; actor: string; action: string; target: string; detail: string; hash: string }
export interface Policy { alert_threshold: number; rotate_threshold: number; auto_rotate: boolean; cooldown_windows: number; max_age_days: number }
export interface Dashboard { keys: number; active: number; revoked: number; high_risk: number; open_alerts: number; rotations: number; services: { service: string; keys: number; max_risk: number }[] }
export interface ModelInfo { algorithm: string; features: number; importance: { feature: string; value: number }[] }
export interface User { id: number; username: string; role: Role; active: boolean }
