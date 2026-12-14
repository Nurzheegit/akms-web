import { t, tServer } from "../i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert as Notice, Button, Group, Paper, SegmentedControl, Table, Text } from "@mantine/core";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { Alert, Page } from "../types";
import { PageHeader, Pager, Risk, State, StatusBadge, fmtTime } from "../components/ui";

export default function Alerts() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const alerts = useApi<Page<Alert>>(`/alerts?size=10&page=${page}${status && `&status=${status}`}`);
  useLive((e) => e.type === "alert" && alerts.reload());
  const can = useCan();
  const set = (id: number, next: string) => api(`/alerts/${id}`, "PATCH", { status: next }).then(alerts.reload).catch((e: Error) => setError(e.message));
  return (
    <>
      <PageHeader title={t("Alerts")} note={t("Anomalies found by the risk model")}>
        <SegmentedControl size="xs" value={status} onChange={(v) => { setStatus(v); setPage(1); }} data={[{ value: "", label: t("All") }, { value: "open", label: t("Open") }, { value: "acknowledged", label: t("Acknowledged") }, { value: "resolved", label: t("Resolved") }]} />
      </PageHeader>
      {error && <Notice color="red" mb="sm" p="xs">{error}</Notice>}
      <Paper>
        <State loading={!alerts.data} error={alerts.error} empty={alerts.data?.total === 0 && "No alerts in this view."}>
          <Table.ScrollContainer minWidth={720}>
            <Table>
              <Table.Thead><Table.Tr><Table.Th>{t("Key")}</Table.Th><Table.Th>{t("Event")}</Table.Th><Table.Th>{t("Time")}</Table.Th><Table.Th ta="right">{t("Risk")}</Table.Th><Table.Th>{t("Status")}</Table.Th><Table.Th /></Table.Tr></Table.Thead>
              <Table.Tbody>
                {alerts.data?.items.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td><Link className="plain" to={`/keys/${a.key_id}`}>{a.key_name}</Link></Table.Td>
                    <Table.Td><Text size="sm">{t(a.action === "rotated" ? "Rotated automatically" : "Suspicious activity")}</Text><Text size="xs" c="dimmed">{tServer(a.reason)}</Text></Table.Td>
                    <Table.Td className="num">{fmtTime(a.created_at)}</Table.Td>
                    <Table.Td><Risk value={a.risk} /></Table.Td>
                    <Table.Td><StatusBadge status={a.status} /></Table.Td>
                    <Table.Td>
                      <Group gap={6} justify="flex-end" wrap="nowrap">
                        {can("alerts:handle") && a.status === "open" && <Button size="compact-xs" variant="default" onClick={() => set(a.id, "acknowledged")}>{t("Acknowledge")}</Button>}
                        {can("alerts:handle") && a.status !== "resolved" && <Button size="compact-xs" onClick={() => set(a.id, "resolved")}>{t("Resolve")}</Button>}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {alerts.data && <Pager page={page} size={10} total={alerts.data.total} onPage={setPage} />}
        </State>
      </Paper>
    </>
  );
}
