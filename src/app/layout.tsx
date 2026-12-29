import type { Metadata } from "next";
import { Geist, Geist_Mono, Bricolage_Grotesque } from "next/font/google";
import localFont from "next/font/local";
import RoleGate from "@/components/RoleGate";
import RoleSwitchOverlay from "@/components/RoleSwitchOverlay";
import SupportChat from "@/components/SupportChat";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
});

const bubbleboy = localFont({
  src: "../assets/fonts/Bubbleboy-Regular.ttf",
  variable: "--font-logo",
});

export const metadata: Metadata = {
  title: "HomeDot — Design, build & maintain your dream home",
  description: "Find verified properties and trusted home professionals across Kerala.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${bricolageGrotesque.variable} ${bubbleboy.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <RoleGate />
        {children}
        <SupportChat />
        <RoleSwitchOverlay />
      </body>
    </html>
  );
}
