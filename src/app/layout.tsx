import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { PROMISE, SITE_URL } from "@/site";
import { SpeedMetrics } from "@/analytics/SpeedMetrics";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["500", "700", "800"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "MastiPop: kids' parties, planned for you",
  description: `Tell Mia about the party. She builds one package from vetted local vendors in the South Bay. ${PROMISE}`,
  openGraph: {
    title: "MastiPop: tell Mia about the party. She plans the rest.",
    description: `Kids' birthdays and baby showers in the South Bay. ${PROMISE}`,
    url: "/",
    siteName: "MastiPop",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${bricolage.variable} ${figtree.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans text-[16px] leading-[1.4]">
        {children}
        <SpeedMetrics />
      </body>
    </html>
  );
}
