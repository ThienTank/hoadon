import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Invoice HITL",
  description: "Trợ lý xử lý hóa đơn có human-in-the-loop",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
