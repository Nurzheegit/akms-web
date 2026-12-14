import { t } from "../i18n";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Group, Modal, Paper, Select, Stack, Table, TextInput } from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import { IconPlus, IconSearch } from "@tabler/icons-react";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { Key, Page } from "../types";
import { CRITICALITY, PageHeader, Pager, Risk, State, StatusBadge, fmtTime, sentence } from "../components/ui";

const services = () => ["web_app", "batch_etl", "ci_signing", "db_tde", "human_admin", "legacy_rare"].map((s) => ({ value: s, label: sentence(s) }));
const levels = () => [1, 2, 3].map((n) => ({ value: String(n), label: t(CRITICALITY[n]) }));

export default function Keys() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("search") ?? "");
  const [creating, setCreating] = useState(false);
  const page = Number(params.get("page") ?? 1);
  const set = (name: string, value: string) =>
    setParams((p) => { if (value) p.set(name, value); else p.delete(name); if (name !== "page") p.delete("page"); return p; }, { replace: true });
  const search = useDebouncedCallback((v: string) => set("search", v), 250);
  const query = new URLSearchParams(params);
  query.set("size", "12");
  const keys = useApi<Page<Key>>(`/keys?${query}`);
  useLive(() => keys.reload());
  const can = useCan();
  return (
    <>
      <PageHeader title={t("Keys")} note={t("AES-256 keys and their current risk")}>
        {can("keys:create") && <Button size="sm" leftSection={<IconPlus size={15} />} onClick={() => setCreating(true)}>{t("New key")}</Button>}
      </PageHeader>
      <Paper>
        <Group mb="sm" gap="xs">
          <TextInput size="xs" w={220} leftSection={<IconSearch size={14} />} placeholder={t("Search by name")} aria-label={t("Search by name")} value={text} onChange={(e) => { setText(e.target.value); search(e.target.value); }} />
          <Select size="xs" w={140} placeholder={t("Any status")} aria-label={t("Status")} clearable data={["active", "revoked", "destroyed"].map((v) => ({ value: v, label: sentence(v) }))} value={params.get("status")} onChange={(v) => set("status", v ?? "")} />
          <Select size="xs" w={150} placeholder={t("Any criticality")} aria-label={t("Criticality")} clearable data={levels()} value={params.get("criticality")} onChange={(v) => set("criticality", v ?? "")} />
          <Select size="xs" w={170} aria-label={t("Sort")} allowDeselect={false} data={[{ value: "risk", label: t("Sort by risk") }, { value: "name", label: t("Sort by name") }, { value: "rotated_at", label: t("Recently rotated") }]} value={params.get("sort") ?? "risk"} onChange={(v) => set("sort", v ?? "")} />
        </Group>
        <State loading={!keys.data} error={keys.error} empty={keys.data?.total === 0 && "No keys match these filters."}>
          <Table.ScrollContainer minWidth={620}>
            <Table>
              <Table.Thead><Table.Tr><Table.Th>{t("Name")}</Table.Th><Table.Th>{t("Service")}</Table.Th><Table.Th>{t("Criticality")}</Table.Th><Table.Th>{t("Status")}</Table.Th><Table.Th>{t("Last rotated")}</Table.Th><Table.Th ta="right">{t("Risk")}</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {keys.data?.items.map((k) => (
                  <Table.Tr key={k.id}>
                    <Table.Td><Link className="plain" to={`/keys/${k.id}`}>{k.name}</Link></Table.Td>
                    <Table.Td>{sentence(k.service)}</Table.Td>
                    <Table.Td>{t(CRITICALITY[k.criticality])}</Table.Td>
                    <Table.Td><StatusBadge status={k.status} /></Table.Td>
                    <Table.Td className="num">{fmtTime(k.rotated_at)}</Table.Td>
                    <Table.Td><Risk value={k.risk} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {keys.data && <Pager page={page} size={12} total={keys.data.total} onPage={(p) => set("page", String(p))} />}
        </State>
      </Paper>
      <Modal opened={creating} onClose={() => setCreating(false)} title={t("New AES-256 key")}><NewKey /></Modal>
    </>
  );
}

function NewKey() {
  const [name, setName] = useState("");
  const [service, setService] = useState("web_app");
  const [criticality, setCriticality] = useState("2");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const key = await api<Key>("/keys", "POST", { name, service, criticality: Number(criticality) });
      navigate(`/keys/${key.id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <TextInput label={t("Name")} description={t("Lowercase letters, digits and hyphens")} placeholder="billing-db-tde" value={name} onChange={(e) => setName(e.target.value)} required data-autofocus />
        <Select label={t("Service type")} data={services()} value={service} onChange={(v) => v && setService(v)} allowDeselect={false} />
        <Select label={t("Criticality")} data={levels()} value={criticality} onChange={(v) => v && setCriticality(v)} allowDeselect={false} />
        {error && <Alert color="red" p="xs">{error}</Alert>}
        <Button type="submit">{t("Create key")}</Button>
      </Stack>
    </form>
  );
}
