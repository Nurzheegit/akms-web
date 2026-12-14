import { t } from "../i18n";
import { Link } from "react-router-dom";
import { Badge, Grid, Group, Paper, Progress, SimpleGrid, Table, Text } from "@mantine/core";
import { useApi, useLive } from "../hooks";
import type { Alert, Dashboard, Key, ModelInfo, Page } from "../types";
import { PageHeader, Risk, State, fmtTime, sentence } from "../components/ui";

function Stat({ label, value, note, color }: { label: string; value: number; note?: string; color?: string }) {
  return (
    <Paper>
      <Text size="xs" c="dimmed">{label}</Text>
      <Group gap={6} align="baseline"><Text fz={26} fw={600} className="num" c={color}>{value}</Text>{note && <Text size="sm" c="dimmed">{note}</Text>}</Group>
    </Paper>
  );
}

export default function Overview() {
  const dash = useApi<Dashboard>("/dashboard");
  const top = useApi<Page<Key>>("/keys?sort=risk&size=7");
  const alerts = useApi<Page<Alert>>("/alerts?size=7");
  const model = useApi<ModelInfo>("/model");
  useLive(() => { dash.reload(); top.reload(); alerts.reload(); });
  const d = dash.data;
  const max = Math.max(...(model.data?.importance.map((i) => i.value) ?? [1]));
  return (
    <>
      <PageHeader title={t("Overview")} note={t("Current state of the key fleet")} />
      <State loading={!d} error={dash.error}>
        {d && (
          <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
            <Stat label={t("Active keys")} value={d.active} note={t("of {{n}}", { n: d.keys })} />
            <Stat label={t("Above alert threshold")} value={d.high_risk} color={d.high_risk ? "red" : undefined} />
            <Stat label={t("Open alerts")} value={d.open_alerts} />
            <Stat label={t("Rotations")} value={d.rotations} />
          </SimpleGrid>
        )}
      </State>
      <Grid>
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Paper h="100%">
            <Text fw={600} size="sm" mb="xs">{t("Highest risk")}</Text>
            <State loading={!top.data} error={top.error}>
              <Table>
                <Table.Thead><Table.Tr><Table.Th>{t("Key")}</Table.Th><Table.Th>{t("Service")}</Table.Th><Table.Th ta="right">{t("Risk")}</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {top.data?.items.map((k) => (
                    <Table.Tr key={k.id}><Table.Td><Link className="plain" to={`/keys/${k.id}`}>{k.name}</Link></Table.Td><Table.Td>{sentence(k.service)}</Table.Td><Table.Td><Risk value={k.risk} /></Table.Td></Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </State>
          </Paper>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Paper h="100%">
            <Text fw={600} size="sm" mb="xs">{t("Recent alerts")}</Text>
            <State loading={!alerts.data} error={alerts.error} empty={alerts.data?.total === 0 && "No alerts. Open a key and simulate an attack."}>
              <Table>
                <Table.Tbody>
                  {alerts.data?.items.map((a) => (
                    <Table.Tr key={a.id}>
                      <Table.Td><Link className="plain" to={`/keys/${a.key_id}`}>{a.key_name}</Link><Text size="xs" c="dimmed">{fmtTime(a.created_at)}</Text></Table.Td>
                      <Table.Td ta="right"><Badge variant="light" radius="sm" color={a.action === "rotated" ? "red" : "yellow"}>{t(a.action)}</Badge></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </State>
          </Paper>
        </Grid.Col>
      </Grid>
      {model.data && (
        <Paper mt="md">
          <Text fw={600} size="sm">{t("Risk model")}</Text>
          <Text size="xs" c="dimmed" mb="sm">{t("{{algorithm}}, {{n}} behavioural features. Strongest signals (permutation importance):", { algorithm: model.data.algorithm, n: model.data.features })}</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            {model.data.importance.map((i) => (
              <Group key={i.feature} wrap="nowrap" gap="sm"><Text size="xs" w={140}>{sentence(i.feature)}</Text><Progress value={(i.value / max) * 100} style={{ flex: 1 }} size="sm" /></Group>
            ))}
          </SimpleGrid>
        </Paper>
      )}
    </>
  );
}
