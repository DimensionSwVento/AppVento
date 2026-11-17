import { redirect } from "next/navigation";
import { auth } from "@/auth";
import IngestJobBar from "../Components/Admin/IngestJobBar";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  if (!session) redirect("/");
  if (!session.roles?.includes("admin")) redirect("/not-authorized");
  return (
    <>
      {/* Barra global "actualización de datos en curso" visible en TODO el admin. */}
      <IngestJobBar />
      {children}
    </>
  );
}
