import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { SymbioGuide } from "@/components/symbio-guide";
import { ToastProvider } from "@/components/toast";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "SymbioMatch",
  description: "Find buyers and suppliers for industrial by-products in Mysuru and Bengaluru.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased">
        <AuthProvider>
          <ToastProvider>
            {children}
            <SymbioGuide />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
