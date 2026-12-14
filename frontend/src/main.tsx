import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MantineProvider, createTheme } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@fontsource-variable/inter";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./styles.css";
import App from "./App";
import { lang } from "./i18n";

const theme = createTheme({
  fontFamily: "'Inter Variable', system-ui, sans-serif",
  headings: { fontFamily: "'Inter Variable', system-ui, sans-serif", fontWeight: "600" },
  primaryColor: "blue",
  defaultRadius: "sm",
  components: { Table: { defaultProps: { verticalSpacing: "xs", highlightOnHover: true } }, Paper: { defaultProps: { withBorder: true, p: "md" } } },
});

/** Re-mounts the pages when the language changes, so every label is rendered again. */
function Localised() {
  const [current, setCurrent] = useState(lang);
  useEffect(() => {
    const update = () => setCurrent(lang());
    window.addEventListener("akms:lang", update);
    return () => window.removeEventListener("akms:lang", update);
  }, []);
  return <App key={current} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider theme={theme}>
      <BrowserRouter>
        <Notifications position="bottom-right" />
        <Localised />
      </BrowserRouter>
    </MantineProvider>
  </StrictMode>,
);
