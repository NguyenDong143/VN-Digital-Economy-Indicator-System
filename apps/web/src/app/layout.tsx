import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/hooks/useAuth";
import { PeriodProvider } from "@/hooks/usePeriod";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VN-KTS | PTIT - Khoa Tài chính Kế toán | Sản lượng Kinh tế số Việt Nam",
  description: "Hệ thống Đo lường Sản lượng Kinh tế số Quốc gia theo Phương pháp Gross Output",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="min-h-screen bg-[#F6F8FB] text-[#0F172A] text-[14px] leading-relaxed font-sans antialiased selection:bg-[#D93848]/20">
        <AuthProvider>
          <PeriodProvider>{children}</PeriodProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
