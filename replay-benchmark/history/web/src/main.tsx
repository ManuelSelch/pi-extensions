import { createRoot } from "react-dom/client";
import { MantineProvider, createTheme } from "@mantine/core";
import { Dashboard } from "./Dashboard";
import "./theme.css";

const theme = createTheme({ primaryColor: "blue", primaryShade: 7, defaultRadius: "md",
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' });
createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="light"><Dashboard /></MantineProvider>,
);
