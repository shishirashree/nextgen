import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { SymbioGuide } from "@/components/symbio-guide";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SymbioMatch",
  description: "Find buyers and suppliers for industrial by-products in Mysuru and Bengaluru.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased`}>
        <AuthProvider>
          {children}
          <SymbioGuide />
        </AuthProvider>
      </body>
    </html>
  );
}
