import type { Metadata } from 'next';
import './globals.css';
import { AntdThemeProvider } from '../components/providers/AntdThemeProvider';

export const metadata: Metadata = {
  title: 'Counter365 — Admin Console',
  description: 'Production Admin Console for Counter365 Billing & Retail System',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Google+Sans:ital,opsz,wght@0,17..18,400..700;1,17..18,400..700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F1F5F9] text-[#0F172A] font-sans antialiased selection:bg-[#FFEDD5] selection:text-[#C2410C]">
        <AntdThemeProvider>{children}</AntdThemeProvider>
      </body>
    </html>
  );
}
