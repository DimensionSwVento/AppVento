import { auth } from "@/auth";

/**
 * BFF que SIRVE el ícono (imagen) de una variable. Lo cargan `<img>` y la IconLayer
 * de deck.gl (mismo origen → sin CORS). Exige sesión (no rol admin): el ícono se ve
 * en mapa/menú para todos los usuarios. → FastAPI GET /api/catalog/icons/{id}
 */
const BACKEND = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "";
const SECRET = process.env.INTERNAL_API_SECRET || "";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.sub) return Response.json({ error: "unauthenticated" }, { status: 401 });
  if (!BACKEND) return Response.json({ error: "backend_not_configured" }, { status: 503 });

  const { id } = await params;
  let backendRes: Response;
  try {
    backendRes = await fetch(
      `${BACKEND}/api/catalog/icons/${encodeURIComponent(id)}`,
      {
        headers: {
          "X-Internal-Secret": SECRET,
          "X-User-Sub": session.sub,
          "X-User-Roles": (session.roles ?? []).join(","),
        },
        cache: "no-store",
      },
    );
  } catch {
    return Response.json({ error: "backend_unreachable" }, { status: 502 });
  }

  if (!backendRes.ok) {
    return new Response(null, { status: backendRes.status });
  }
  const body = await backendRes.arrayBuffer();
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": backendRes.headers.get("content-type") ?? "image/png",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
