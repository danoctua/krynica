import type { Metadata, Viewport } from "next";
import { Alegreya, IBM_Plex_Sans } from "next/font/google";
import localFont from "next/font/local";

import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE_URL } from "@/lib/site";
import { t } from "@/lib/strings";

import "./globals.css";
import { Providers } from "./providers";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  subsets: ["cyrillic", "latin"],
});

// Headwords only.
const alegreya = Alegreya({
  variable: "--font-alegreya",
  weight: ["400", "500"],
  subsets: ["cyrillic", "latin"],
});

const skaryna = localFont({
  src: "../../assets/fonts/SkarynaTitle.ttf",
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL || "http://localhost:3000"),
  title: { default: t.siteName, template: `%s · ${t.siteName}` },
  description: t.metaDescription,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f1e9" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1714" },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{var k=localStorage.getItem("krynica_theme");var s=k==="light"||k==="dark"?k:(window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");document.documentElement.dataset.scheme=s;}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="be"
      suppressHydrationWarning
      className={`${plex.variable} ${alegreya.variable} ${skaryna.variable} antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans">
        <Providers>
          <div className="mx-auto flex min-h-dvh w-full max-w-[1000px] flex-col px-4 md:px-5">
            <Header />
            <main className="flex flex-1 flex-col pb-10 md:pb-[72px]">{children}</main>
            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  );
}
