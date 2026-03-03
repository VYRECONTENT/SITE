import { redirect } from "next/navigation";

// A gestão de saldo foi consolidada no Dashboard.
// Mantemos esta rota apenas para compatibilidade com links antigos.
export default function BalancePage() {
  redirect("/dashboard");
}
