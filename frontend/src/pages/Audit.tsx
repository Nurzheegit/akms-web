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
    .then((r) => setCheck({ ok: r.valid, text: r.valid ? `Chain intact: ${r.checked} records verified.` : `Tampering detected at record ${r.broken_at}.` }));
  return (
    <>
      <PageHeader title="Audit log" note="Every action, chained by SHA-256 hashes">
        <Select size="xs" w={150} aria-label="Action" allowDeselect={false} value={action} onChange={(v) => { setAction(v ?? ""); setPage(1); }}
          data={[{ value: "", label: "All actions" }, { value: "auth.", label: "Sign-in" }, { value: "key.", label: "Keys" }, { value: "alert.", label: "Alerts" }, { value: "policy.", label: "Policy" }, { value: "user.", label: "Users" }]} />
        <Button size="xs" leftSection={<IconShieldCheck size={15} />} onClick={verify}>Verify integrity</Button>
      </PageHeader>
      {check && <Alert color={check.ok ? "teal" : "red"} mb="sm" p="xs" className="notice">{check.text}</Alert>}
      <Paper>
        <State loading={!log.data} error={log.error} empty={log.data?.total === 0 && "No records."}>
          <Table.ScrollContainer minWidth={760}>
            <Table>
              <Table.Thead><Table.Tr><Table.Th>Time</Table.Th><Table.Th>Actor</Table.Th><Table.Th>Action</Table.Th><Table.Th>Target</Table.Th><Table.Th>Detail</Table.Th><Table.Th>Hash</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {log.data?.items.map((e) => (
                  <Table.Tr key={e.id}><Table.Td className="num">{fmtTime(e.ts)}</Table.Td><Table.Td>{e.actor}</Table.Td><Table.Td className="mono">{e.action}</Table.Td><Table.Td>{e.target}</Table.Td><Table.Td>{e.detail}</Table.Td><Table.Td className="mono">{e.hash.slice(0, 10)}</Table.Td></Table.Tr>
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
