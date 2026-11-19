import { auth } from "@/auth";

/**
 * BFF de SUBIDA de ícono (imagen) de una variable. Reenvía el multipart tal cual
 * (con su boundary) en streaming, igual que metadata/upload. Solo admin.
 * → FastAPI POST /api/admin/catalog/variables/{id}/icon
 */
const BACKEND = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "";
const SECRET = process.env.INTERNAL_API_SECRET || "";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.sub) return Response.json({ error: "unauthenticated" }, { status: 401 });
  if (!session.roles?.includes("admin")) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (!BACKEND) return Response.json({ error: "backend_not_configured" }, { status: 503 });

  const { id } = await params;
  let backendRes: Response;
  try {
    backendRes = await fetch(
      `${BACKEND}/api/admin/catalog/variables/${encodeURIComponent(id)}/icon`,
      {
        method: "POST",
        headers: {
          "X-Internal-Secret": SECRET,
          "X-User-Sub": session.sub,
          "X-User-Roles": (session.roles ?? []).join(","),
          "Content-Type": req.headers.get("content-type") ?? "",
        },
        body: req.body,
        // @ts-expect-error 'duplex' no está en el tipo RequestInit del DOM.
        duplex: "half",
        cache: "no-store",
      },
    );
  } catch {
    return Response.json({ error: "backend_unreachable" }, { status: 502 });
  }

  const text = await backendRes.text();
  return new Response(text || null, {
    status: backendRes.status,
    headers: {
      "Content-Type": backendRes.headers.get("content-type") ?? "application/json",
    },
  });
}
