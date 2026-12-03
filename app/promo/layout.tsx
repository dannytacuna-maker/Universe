import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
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

type PromoLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function PromoLayout({ children }: PromoLayoutProps) {
  return children;
}
