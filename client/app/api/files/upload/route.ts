import { NextRequest } from "next/server";
import { proxyBackend } from "@/lib/server-proxy";

export async function POST(request: NextRequest) {
  return proxyBackend(request, "/files/upload", {
    authenticated: true,
    body: await request.arrayBuffer(),
    contentType: request.headers.get("content-type")
  });
}
