import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useApi, useAuth } from "../hooks";
import type { Role, User } from "../types";
import { Badge, State, human } from "../components/ui";

const ROLES: Role[] = ["admin", "security_officer", "operator", "auditor"];

export default function Users() {
  const users = useApi<User[]>("/users");
  const { me } = useAuth();
  const [form, setForm] = useState({ username: "", password: "", role: "operator" as Role });
  const [error, setError] = useState("");
  const done = () => { setError(""); users.reload(); };
  const fail = (e: Error) => setError(e.message);
  const create = (e: FormEvent) => { e.preventDefault(); api("/users", "POST", form).then(() => { setForm({ ...form, username: "", password: "" }); done(); }).catch(fail); };
  const update = (id: number, body: object) => api(`/users/${id}`, "PATCH", body).then(done).catch(fail);
  return (
    <>
      <h1>Users</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <State loading={!users.data} error={users.error}>
        <div className="scroll">
          <table>
            <thead><tr><th>Username</th><th>Role</th><th>Status</th><th /></tr></thead>
            <tbody>
              {users.data?.map((u) => (
                <tr key={u.id}>
                  <td>{u.username}</td>
                  <td><select value={u.role} disabled={u.id === me.id} onChange={(e) => update(u.id, { role: e.target.value })} aria-label={`Role of ${u.username}`}>{ROLES.map((r) => <option key={r} value={r}>{human(r)}</option>)}</select></td>
                  <td><Badge tone={u.active ? "low" : "off"}>{u.active ? "active" : "disabled"}</Badge></td>
                  <td className="right">{u.id !== me.id && <button className="ghost small" onClick={() => update(u.id, { active: !u.active })}>{u.active ? "Disable" : "Enable"}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </State>
      <section className="narrow">
        <h2>Add a user</h2>
        <form onSubmit={create}>
          <label>Username<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} minLength={3} required /></label>
          <label>Password<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={10} required autoComplete="new-password" /><small>At least 10 characters</small></label>
          <label>Role<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{human(r)}</option>)}</select></label>
          <button>Create user</button>
        </form>
      </section>
    </>
  );
}
