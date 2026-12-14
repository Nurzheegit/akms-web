import { t, locale, setLang, lang, type Lang } from "../i18n";
import type { ReactNode } from "react";
import { Alert, Badge, Center, Group, Loader, Pagination, Progress, SegmentedControl, Text, Title } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";

export const fmtTime = (s: string) => new Date(s.endsWith("Z") || s.includes("+") ? s : `${s}Z`).toLocaleString(locale(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const human = (s: string) => s.replaceAll("_", " ");
export const sentence = (s: string) => t(human(s).replace(/^./, (c) => c.toUpperCase()));
export const riskColor = (risk: number) => (risk >= 0.35 ? "red" : risk >= 0.1 ? "yellow" : "teal");
export const CRITICALITY = ["", "Standard", "Important", "Critical"];

export function Risk({ value }: { value: number }) {
  return (
    <Group gap={8} wrap="nowrap" justify="flex-end" title={t("Model risk {{v}}", { v: value.toFixed(3) })}>
      <Progress value={Math.max(2, value * 100)} color={riskColor(value)} w={72} size="sm" />
      <Text size="sm" className="num" w={38} ta="right">{Math.round(value * 100)}%</Text>
    </Group>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const color = status === "active" ? "teal" : status === "open" ? "orange" : status === "revoked" ? "red" : "gray";
  return <Badge variant="dot" color={color} radius="sm" tt="none" fw={500}>{sentence(status)}</Badge>;
}

export function PageHeader({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" mb="md">
      <div>
        <Title order={2} fz={22}>{title}</Title>
        {note && <Text size="sm" c="dimmed">{note}</Text>}
      </div>
      <Group gap="xs">{children}</Group>
    </Group>
  );
}

export function State({ loading, error, empty, children }: { loading?: boolean; error?: string; empty?: string | false; children: ReactNode }) {
  if (error) return <Alert color="red" icon={<IconAlertCircle size={18} />}>{error}</Alert>;
  if (loading) return <Center py="xl"><Loader size="sm" /></Center>;
  if (empty) return <Text c="dimmed" size="sm" py="md" ta="center">{empty}</Text>;
  return <>{children}</>;
}

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  return (
    <Group justify="space-between" mt="sm">
      <Text size="xs" c="dimmed">{t("{{n}} total", { n: total })}</Text>
      <Pagination size="sm" value={page} total={Math.max(1, Math.ceil(total / size))} onChange={onPage} />
    </Group>
  );
}

export function LanguageSwitch() {
  return <SegmentedControl size="xs" value={lang()} onChange={(v) => setLang(v as Lang)} data={[{ value: "ru", label: "RU" }, { value: "en", label: "EN" }]} aria-label="Language" />;
}
