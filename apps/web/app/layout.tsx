import "./globals.css";

export const metadata = {
  title: "BET OPERATION MANAGER",
  description: "Painel operacional financeiro (V2)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
