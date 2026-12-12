import type { Metadata } from "next";
import { Manrope, Unbounded } from "next/font/google";

import AuthProvider from "@/app/providers/AuthProvider";
import BurgerMenu from "@/app/ui/BurgerMenu/BurgerMenu";

import "./globals.css";

// Шрифты загружаются через next/font и раздаются с того же домена, что и приложение.
const display = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: ["600", "800"],
  variable: "--font-display",
});

const body = Manrope({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "600", "800"],
  variable: "--font-body",
});

// Общие метаданные применяются ко всем маршрутам приложения.
export const metadata: Metadata = {
  title: "QuestCity",
  description: "Агрегатор городских квестов",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Атрибут сообщает Next.js, что плавная прокрутка задана намеренно.
    <html
      lang="ru"
      data-scroll-behavior="smooth"
      className={`${display.variable} ${body.variable}`}
    >
      <body>
        {/* Провайдер синхронизирует интерфейс с серверной cookie-сессией. */}
        <AuthProvider>
          <BurgerMenu />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
