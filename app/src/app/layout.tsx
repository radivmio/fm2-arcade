import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import GlobalKeybinds from "@/components/GlobalKeybinds";
import TestModeBar from "@/components/TestModeBar";

export const metadata: Metadata = {
  title: "Probability Arcade",
  description:
    "Interactive math fair arcade system — player passes, probability booths, prize counter, and live telemetry.",
  keywords: ["arcade", "probability", "math", "education", "game"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#090a0d",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        {/* Google Fonts — PixelPulse Neon Arcade typography */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider>
          <GlobalKeybinds />
          {children}
          <TestModeBar />
        </AuthProvider>
      </body>
    </html>
  );
}
