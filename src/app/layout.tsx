import type { Metadata, Viewport } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aether AI — Intelligent Conversational Workspace",
  description:
    "Futuristic multi-model AI assistant with persistent conversations, streaming reasoning, document intelligence, and voice interaction.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const FOUC_THEME_SCRIPT = `
(function() {
  try {
    var stored = localStorage.getItem("color-scheme");
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta && (stored === "light" || stored === "dark")) {
      meta.setAttribute("content", stored);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: FOUC_THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
