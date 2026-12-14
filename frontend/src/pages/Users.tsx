import { t } from "../i18n";
import { useState, type FormEvent } from "react";
import { Alert, Button, Grid, Paper, PasswordInput, Select, Stack, Table, Text, TextInput } from "@mantine/core";
import { api } from "../api";
import { useApi, useAuth } from "../hooks";
import type { Role, User } from "../types";
import { PageHeader, State, StatusBadge, sentence } from "../components/ui";

const roles = () => (["admin", "security_officer", "operator", "auditor"] as Role[]).map((r) => ({ value: r, label: sentence(r) }));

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
      <PageHeader title={t("Users")} note={t("Accounts and roles")} />
      {error && <Alert color="red" mb="sm" p="xs">{error}</Alert>}
      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Paper>
            <State loading={!users.data} error={users.error}>
              <Table>
                <Table.Thead><Table.Tr><Table.Th>{t("Username")}</Table.Th><Table.Th>{t("Role")}</Table.Th><Table.Th>{t("Status")}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {users.data?.map((u) => (
                    <Table.Tr key={u.id}>
                      <Table.Td>{u.username}</Table.Td>
                      <Table.Td><Select size="xs" data={roles()} value={u.role} allowDeselect={false} disabled={u.id === me.id} onChange={(v) => v && update(u.id, { role: v })} aria-label={t("Role of {{name}}", { name: u.username })} /></Table.Td>
                      <Table.Td><StatusBadge status={u.active ? "active" : "disabled"} /></Table.Td>
                      <Table.Td ta="right">{u.id !== me.id && <Button size="compact-xs" variant="default" onClick={() => update(u.id, { active: !u.active })}>{t(u.active ? "Disable" : "Enable")}</Button>}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </State>
          </Paper>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper>
            <Text fw={600} size="sm" mb="xs">{t("Add a user")}</Text>
            <form onSubmit={create}>
              <Stack gap="xs">
                <TextInput label={t("Username")} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} minLength={3} required />
                <PasswordInput label={t("Password")} description={t("At least 10 characters")} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={10} required autoComplete="new-password" />
                <Select label={t("Role")} data={roles()} value={form.role} allowDeselect={false} onChange={(v) => v && setForm({ ...form, role: v as Role })} />
                <Button type="submit">{t("Create user")}</Button>
              </Stack>
            </form>
          </Paper>
        </Grid.Col>
      </Grid>
    </>
  );
}
