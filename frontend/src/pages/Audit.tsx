import { t, tServer } from "../i18n";
import { useState } from "react";
import { Alert, Button, Paper, Select, Table } from "@mantine/core";
import { IconShieldCheck } from "@tabler/icons-react";
import { api } from "../api";
import { useApi } from "../hooks";
import type { AuditEvent, Page } from "../types";
import { PageHeader, Pager, State, fmtTime } from "../components/ui";

export default function Audit() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [check, setCheck] = useState<{ ok: boolean; text: string }>();
  const log = useApi<Page<AuditEvent>>(`/audit?size=15&page=${page}${action && `&action=${action}`}`);
  const verify = () => api<{ valid: boolean; checked: number; broken_at: number | null }>("/audit/verify")
    .then((r) => setCheck({ ok: r.valid, text: r.valid ? t("Chain intact: {{n}} records verified.", { n: r.checked }) : t("Tampering detected at record {{n}}.", { n: r.broken_at }) }));
  return (
    <>
      <PageHeader title={t("Audit log")} note={t("Every action, chained by SHA-256 hashes")}>
        <Select size="xs" w={150} aria-label={t("Action")} allowDeselect={false} value={action} onChange={(v) => { setAction(v ?? ""); setPage(1); }}
          data={[{ value: "", label: t("All actions") }, { value: "auth.", label: t("Sign-in") }, { value: "key.", label: t("Keys") }, { value: "alert.", label: t("Alerts") }, { value: "policy.", label: t("Policy") }, { value: "user.", label: t("Users") }]} />
        <Button size="xs" leftSection={<IconShieldCheck size={15} />} onClick={verify}>{t("Verify integrity")}</Button>
      </PageHeader>
      {check && <Alert color={check.ok ? "teal" : "red"} mb="sm" p="xs" className="notice">{check.text}</Alert>}
      <Paper>
        <State loading={!log.data} error={log.error} empty={log.data?.total === 0 && "No records."}>
          <Table.ScrollContainer minWidth={760}>
            <Table>
              <Table.Thead><Table.Tr><Table.Th>{t("Time")}</Table.Th><Table.Th>{t("Actor")}</Table.Th><Table.Th>{t("Action")}</Table.Th><Table.Th>{t("Target")}</Table.Th><Table.Th>{t("Detail")}</Table.Th><Table.Th>{t("Hash")}</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {log.data?.items.map((e) => (
                  <Table.Tr key={e.id}><Table.Td className="num">{fmtTime(e.ts)}</Table.Td><Table.Td>{e.actor}</Table.Td><Table.Td>{t(e.action)}</Table.Td><Table.Td>{e.target}</Table.Td><Table.Td>{tServer(e.detail)}</Table.Td><Table.Td className="mono">{e.hash.slice(0, 10)}</Table.Td></Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {log.data && <Pager page={page} size={15} total={log.data.total} onPage={setPage} />}
        </State>
      </Paper>
    </>
  );
}
