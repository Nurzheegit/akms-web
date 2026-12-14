import { t } from "../i18n";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, NumberInput, Paper, Slider, Stack, Switch, Text } from "@mantine/core";
import { api } from "../api";
import { useApi, useCan } from "../hooks";
import type { Policy } from "../types";
import { PageHeader, State } from "../components/ui";

export default function PolicyPage() {
  const policy = useApi<Policy>("/policy");
  const [form, setForm] = useState<Policy>();
  const [message, setMessage] = useState("");
  const editable = useCan()("policy:write");
  useEffect(() => setForm(policy.data), [policy.data]);
  const save = (e: FormEvent) => {
    e.preventDefault();
    api<Policy>("/policy", "PUT", form).then(() => setMessage(t("Policy saved."))).catch((err: Error) => setMessage(err.message));
  };
  const threshold = (field: "alert_threshold" | "rotate_threshold", label: string, hint: string) => form && (
    <div>
      <Text size="sm" fw={500}>{label}: {Math.round(form[field] * 100)}%</Text>
      <Text size="xs" c="dimmed" mb={6}>{hint}</Text>
      <Slider min={2} max={95} disabled={!editable} value={Math.round(form[field] * 100)} label={(v) => `${v}%`} onChange={(v) => setForm({ ...form, [field]: v / 100 })} />
    </div>
  );
  return (
    <>
      <PageHeader title={t("Rotation policy")} note={t(editable ? "How the system reacts to the model's risk score" : "Only a security officer can change it")} />
      <State loading={!form} error={policy.error}>
        {form && (
          <Paper maw={520}>
            <form onSubmit={save}>
              <Stack>
                {threshold("alert_threshold", t("Raise an alert from"), t("Lower catches more attacks and raises more false alarms."))}
                {threshold("rotate_threshold", t("Rotate automatically from"), t("Must not be below the alert threshold."))}
                <Switch label={t("Rotate automatically")} checked={form.auto_rotate} disabled={!editable} onChange={(e) => setForm({ ...form, auto_rotate: e.target.checked })} />
                <NumberInput label={t("Cooldown, telemetry windows")} description={t("Prevents repeated rotation during one incident")} min={1} max={100} disabled={!editable} value={form.cooldown_windows} onChange={(v) => setForm({ ...form, cooldown_windows: Number(v) })} />
                <NumberInput label={t("Maximum key age, days")} description={t("Hard cryptoperiod limit (NIST SP 800-57)")} min={1} max={730} disabled={!editable} value={form.max_age_days} onChange={(v) => setForm({ ...form, max_age_days: Number(v) })} />
                {editable && <Button type="submit">{t("Save policy")}</Button>}
                {message && <Alert p="xs" role="status">{message}</Alert>}
              </Stack>
            </form>
          </Paper>
        )}
      </State>
    </>
  );
}
