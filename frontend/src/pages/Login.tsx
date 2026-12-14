import { LanguageSwitch } from "../components/ui";
import { t } from "../i18n";
import { useState, type FormEvent } from "react";
import { Alert, Button, Center, Group, Paper, PasswordInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { IconShieldLock } from "@tabler/icons-react";
import { api } from "../api";

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/login", "POST", { username, password });
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Center mih="100vh" p="md">
      <Stack w={360} gap="md">
        <Group justify="flex-end"><LanguageSwitch /></Group>
        <Group gap="xs" justify="center"><IconShieldLock size={24} /><Title order={1} fz={20}>AKMS</Title></Group>
        <Paper p="xl" shadow="xs">
          <form onSubmit={submit}>
            <Stack gap="sm">
              <Title order={2} fz={16}>{t("Sign in to the key console")}</Title>
              <TextInput label={t("Username")} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
              <PasswordInput label={t("Password")} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              {error && <Alert color="red" p="xs">{error}</Alert>}
              <Button type="submit" loading={busy} fullWidth>{t("Sign in")}</Button>
            </Stack>
          </form>
        </Paper>
        <Text size="xs" c="dimmed" ta="center">{t("Demo accounts: officer, operator, auditor, admin")}</Text>
      </Stack>
    </Center>
  );
}
