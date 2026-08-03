import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";
import { LanguageProvider } from "@/context/LanguageContext";

export const metadata: Metadata = {
  title: "AI ROS | Intelligent Restaurant Operating System",
  description: "AI-powered Restaurant Operating System for Reservations, Seating Optimization, Waitlists, and Automated Operations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <LanguageProvider>
          <Navbar />
          <main style={{ marginTop: '80px', minHeight: 'calc(100vh - 80px)' }}>
            {children}
          </main>
        </LanguageProvider>
      </body>
    </html>
  );
}
