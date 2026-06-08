import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stablecoin Inter-Issuer Ops Panel',
  description:
    'Panel operativo para observar pagos ISO 20022 y liquidación cross-currency mediante path explícito sobre XRPL DEX'
};

export default function RootLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}