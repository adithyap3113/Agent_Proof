import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "../components/shell/app-shell";
import { ThemeProvider } from "../components/shell/theme-provider";
import { ToastProvider, TooltipProvider } from "../components/ui";
import { isDemoMode } from "../lib/api";
import "./style.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "optional",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "optional",
});

export const dynamic = "force-dynamic";
export const metadata = {
  title: "AgentProof · Evaluation workspace",
  description: "Evaluate HTTP agents, inspect traces, and enforce regression gates.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("agentproof-theme");var c=(t==="light"||t==="dark")?t:"dark";var r=document.documentElement;r.classList.remove("dark","light");r.classList.add(c);}catch(e){document.documentElement.classList.add("dark");}})();`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip navigation
        </a>
        <ThemeProvider>
          <TooltipProvider>
            <ToastProvider>
              <AppShell demoMode={isDemoMode()}>{children}</AppShell>
            </ToastProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
