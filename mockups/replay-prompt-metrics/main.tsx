import { createRoot } from "react-dom/client";
import { MantineProvider, createTheme } from "@mantine/core";
import { Agentation } from "agentation";
import { Dashboard } from "./Dashboard";
import { seedAgentationSettings } from "../dev-toolbar/agentation-settings";
import "@mantine/core/styles.css";
import "../replay-dashboard/styles.css";
import "../dev-toolbar/embed.css";

const params = new URLSearchParams(location.search);
document.body.toggleAttribute("data-dev-preview", params.get("embed") === "1");
if (import.meta.env.DEV) seedAgentationSettings();
const theme = createTheme({
  primaryColor: "blue",
  primaryShade: 7,
  defaultRadius: "md",
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
});
createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="light">
    <Dashboard state={params.get("state") ?? "ready"} />
    {import.meta.env.DEV && <Agentation className="mockup-annotation-toolbar" />}
  </MantineProvider>
);
