import { redirect } from "next/navigation";
import { auth } from "@/auth";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  if (!session) redirect("/");
  if (!session.roles?.includes("admin")) redirect("/not-authorized");
  // La barra global de ingesta se monta en el layout RAÍZ (visible para admins en
  // toda la app, no solo aquí).
  return <>{children}</>;
}
