import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MantineProvider, createTheme } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@fontsource-variable/inter";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./styles.css";
import App from "./App";

const theme = createTheme({
  fontFamily: "'Inter Variable', system-ui, sans-serif",
  headings: { fontFamily: "'Inter Variable', system-ui, sans-serif", fontWeight: "600" },
  primaryColor: "blue",
  defaultRadius: "sm",
  components: { Table: { defaultProps: { verticalSpacing: "xs", highlightOnHover: true } }, Paper: { defaultProps: { withBorder: true, p: "md" } } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider theme={theme}>
      <BrowserRouter>
        <Notifications position="bottom-right" />
        <App />
      </BrowserRouter>
    </MantineProvider>
  </StrictMode>,
);
