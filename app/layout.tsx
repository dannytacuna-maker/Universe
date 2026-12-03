import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GeistMono } from "geist/font/mono";
import { Plus_Jakarta_Sans } from "next/font/google";

import { ApplicationShell } from "@/components/ui/application-shell";
import { appMetadata } from "@/lib/app-metadata";

import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: appMetadata.name,
    template: `%s | ${appMetadata.name}`,
  },
  description: appMetadata.description,
  icons: {
    apple: [
      {
        url: "/apple-touch-icon.png?v=20261117",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    icon: [
      { url: "/favicon-32.png?v=20261117", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16.png?v=20261117", type: "image/png", sizes: "16x16" },
      { url: "/favicon-48.png?v=20261117", type: "image/png", sizes: "48x48" },
      {
        url: "/brand/nimbus/character/kit-icon/nimbus-favicon-icon.png?v=20261117",
        type: "image/png",
      },
      { url: "/favicon.ico?v=20261117", sizes: "any" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
};

type RootLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      className={`${plusJakarta.variable} ${GeistMono.variable}`}
      data-theme="dark"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var raw=localStorage.getItem("mission-control.settings.v1");if(!raw)return;var parsed=JSON.parse(raw);if(parsed&& (parsed.theme==="light"||parsed.theme==="dark")){document.documentElement.dataset.theme=parsed.theme;document.documentElement.style.colorScheme=parsed.theme;}}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${plusJakarta.className} antialiased`}>
        <ApplicationShell>{children}</ApplicationShell>
      </body>
    </html>
  );
}
