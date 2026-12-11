import { NextRequest } from "next/server";
import { proxyBackend } from "@/lib/server-proxy";

export async function GET(request: NextRequest) {
  return proxyBackend(request, "/files", { authenticated: true });
}
