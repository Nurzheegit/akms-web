import { t } from "../i18n";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Anchor, Breadcrumbs, Button, Code, Grid, Group, Modal, Paper, PasswordInput, Stack, Table, Text, TextInput, Textarea } from "@mantine/core";
import { IconBan, IconBolt, IconRefresh, IconTrash } from "@tabler/icons-react";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { KeyDetail, Policy, RiskPoint } from "../types";
import RiskChart from "../components/RiskChart";
import { CRITICALITY, PageHeader, Risk, State, StatusBadge, fmtTime, sentence } from "../components/ui";

export default function KeyPage() {
  const { id } = useParams();
  const key = useApi<KeyDetail>(`/keys/${id}`);
  const points = useApi<RiskPoint[]>(`/keys/${id}/risk?limit=60`);
  const policy = useApi<Policy>("/policy");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revoking, setRevoking] = useState(false);
  const can = useCan();
  const reload = () => { key.reload(); points.reload(); };
  useLive(reload);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(done);
      reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const k = key.data;
  return (
    <State loading={!k} error={key.error}>
      {k && (
        <>
          <Breadcrumbs mb="xs"><Anchor component={Link} to="/keys" size="sm">{t("Keys")}</Anchor><Text size="sm">{k.name}</Text></Breadcrumbs>
          <PageHeader title={k.name} note={`${sentence(k.service)} · ${t(CRITICALITY[k.criticality])} · ${t("rotated {{time}}", { time: fmtTime(k.rotated_at) })}`}>
            <StatusBadge status={k.status} />
            <Risk value={k.risk} />
          </PageHeader>
          <Group gap="xs" mb="md">
            {k.status === "active" && can("keys:rotate") && <Button size="sm" leftSection={<IconRefresh size={15} />} loading={busy} onClick={() => run(() => api(`/keys/${id}/rotate`, "POST"), t("Rotated. Old versions stay available for decryption."))}>{t("Rotate now")}</Button>}
            {k.status === "active" && can("demo:attack") && <Button size="sm" variant="default" leftSection={<IconBolt size={15} />} disabled={busy} onClick={() => run(() => api(`/keys/${id}/simulate-attack`, "POST"), t("Synthetic attack injected. Watch the risk score."))}>{t("Simulate attack")}</Button>}
            {k.status === "active" && can("keys:revoke") && <Button size="sm" variant="light" color="red" leftSection={<IconBan size={15} />} onClick={() => setRevoking(true)}>{t("Revoke")}</Button>}
            {k.status === "revoked" && can("keys:destroy") && <Button size="sm" color="red" leftSection={<IconTrash size={15} />} disabled={busy} onClick={() => window.confirm(t("Erase the key material? Data encrypted with this key can never be read again.")) && run(() => api(`/keys/${id}`, "DELETE"), t("Key material destroyed."))}>{t("Destroy")}</Button>}
          </Group>
          {message && <Alert mb="md" p="xs" role="status">{message}</Alert>}
          <Paper mb="md">
            <Text fw={600} size="sm">{t("Risk over the last 15 days")}</Text>
            <Text size="xs" c="dimmed" mb="sm">{t("Line: model risk. Bars: operations per 6-hour window. Red area: simulated attack (ground truth). Dashed: alert and rotation thresholds.")}</Text>
            <State loading={!points.data || !policy.data} error={points.error} empty={points.data?.length === 0 && "No telemetry for this key yet."}>
              {points.data && policy.data && <RiskChart points={points.data} alert={policy.data.alert_threshold} rotate={policy.data.rotate_threshold} />}
            </State>
          </Paper>
          <Grid>
            <Grid.Col span={{ base: 12, md: 5 }}>
              <Paper h="100%">
                <Text fw={600} size="sm" mb="xs">{t("Versions")}</Text>
                <Table>
                  <Table.Thead><Table.Tr><Table.Th>{t("Version")}</Table.Th><Table.Th>{t("Created")}</Table.Th><Table.Th>{t("State")}</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {[...k.versions].reverse().map((v) => (
                      <Table.Tr key={v.version}><Table.Td className="num">v{v.version}</Table.Td><Table.Td className="num">{fmtTime(v.created_at)}</Table.Td><Table.Td><StatusBadge status={v.state} /></Table.Td></Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Paper>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}>
              <Paper h="100%">
                <Text fw={600} size="sm" mb="xs">{t("Encrypt and decrypt")}</Text>
                {can("keys:use") && k.status === "active" ? <Sandbox id={k.id} /> : <Text size="sm" c="dimmed">{t("Only an operator can use an active key (separation of duties).")}</Text>}
              </Paper>
            </Grid.Col>
          </Grid>
          <Modal opened={revoking} onClose={() => setRevoking(false)} title={t("Revoke key")}>
            <Revoke onSubmit={(password, reason) => api(`/keys/${id}/revoke`, "POST", { password, reason }).then(() => { setRevoking(false); reload(); })} />
          </Modal>
        </>
      )}
    </State>
  );
}

function Sandbox({ id }: { id: number }) {
  const [text, setText] = useState("Salary report Q4");
  const [cipher, setCipher] = useState("");
  const [result, setResult] = useState("");
  const fail = (e: Error) => setResult(e.message);
  return (
    <Stack gap="sm">
      <form onSubmit={(e) => { e.preventDefault(); api<{ ciphertext: string }>(`/keys/${id}/encrypt`, "POST", { plaintext: text }).then((r) => { setCipher(r.ciphertext); setResult(""); }).catch(fail); }}>
        <Group align="flex-end" gap="xs"><TextInput style={{ flex: 1 }} label={t("Plaintext")} value={text} onChange={(e) => setText(e.target.value)} required maxLength={4000} /><Button type="submit">{t("Encrypt")}</Button></Group>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); api<{ plaintext: string; version: number; version_state: string }>(`/keys/${id}/decrypt`, "POST", { ciphertext: cipher }).then((r) => setResult(t("“{{text}}” — version {{version}} ({{state}})", { text: r.plaintext, version: r.version, state: t(r.version_state.replaceAll("_", " ")) }))).catch(fail); }}>
        <Textarea label={t("Ciphertext")} value={cipher} onChange={(e) => setCipher(e.target.value)} rows={3} placeholder={t("Encrypt something, rotate the key, then decrypt it")} required styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)", fontSize: 12 } }} />
        <Button type="submit" variant="default" mt="xs">{t("Decrypt")}</Button>
      </form>
      {result && <Code block role="status" className="notice">{result}</Code>}
    </Stack>
  );
}

function Revoke({ onSubmit }: { onSubmit: (password: string, reason: string) => Promise<unknown> }) {
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(password, reason).catch((err: Error) => setError(err.message)); };
  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">{t("A revoked key can no longer encrypt or decrypt. Confirm your identity to continue.")}</Text>
        <TextInput label={t("Reason")} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={200} required data-autofocus />
        <PasswordInput label={t("Your password")} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        {error && <Alert color="red" p="xs">{error}</Alert>}
        <Button type="submit" color="red">{t("Revoke key")}</Button>
      </Stack>
    </form>
  );
}
