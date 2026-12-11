import { NextRequest } from "next/server";
import { proxyAuth } from "@/lib/server-proxy";

export async function POST(request: NextRequest) {
  return proxyAuth(request, "/auth/signup");
}
