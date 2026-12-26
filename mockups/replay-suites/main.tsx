import { createRoot } from "react-dom/client";
import { createTheme, MantineProvider } from "@mantine/core";
import { Agentation } from "agentation";
import { seedAgentationSettings } from "../dev-toolbar/agentation-settings";
import { Dashboard } from "./Dashboard";
import "@mantine/core/styles.css";
import "../replay-dashboard/styles.css";
import "../replay-comparison/styles.css";
import "./styles.css";
import "../dev-toolbar/embed.css";

const params = new URLSearchParams(location.search);
document.body.toggleAttribute("data-dev-preview", params.get("embed") === "1");
if (import.meta.env.DEV) seedAgentationSettings();
const theme = createTheme({
  primaryColor: "blue", primaryShade: 7, defaultRadius: "md",
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
});
const state = params.get("state");

createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="light">
    <Dashboard state={state === "results" || state === "complete" || state === "incomplete" || state === "empty" || state === "unavailable" ? state : "setup"} />
    {import.meta.env.DEV && <Agentation className="mockup-annotation-toolbar" />}
  </MantineProvider>,
);
