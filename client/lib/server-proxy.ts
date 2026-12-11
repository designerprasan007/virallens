import { NextRequest, NextResponse } from "next/server";

type ProxyOptions = {
  authenticated?: boolean;
  body?: ArrayBuffer;
  contentType?: string | null;
};

function backendError(payload: unknown) {
  if (!payload || typeof payload !== "object") return "The backend request failed.";
  if ("message" in payload) {
    if (typeof payload.message === "string") return payload.message;
    if (
      Array.isArray(payload.message) &&
      payload.message.every((item) => typeof item === "string")
    ) {
      return payload.message.join(" ");
    }
  }
  if ("error" in payload && typeof payload.error === "string") return payload.error;
  return "The backend request failed.";
}

function backendEndpoint(baseUrl: string, endpoint: string) {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(endpoint.replace(/^\/+/, ""), normalizedBase);
}

export async function proxyBackend(
  request: NextRequest,
  endpoint: string,
  options: ProxyOptions = {}
) {
  const baseUrl = process.env.BACKEND_API_URL;
  if (!baseUrl) {
    return NextResponse.json(
      { error: "The backend is not configured. Set BACKEND_API_URL and try again." },
      { status: 503 }
    );
  }

  const headers = new Headers();
  if (options.contentType) headers.set("content-type", options.contentType);
  if (options.authenticated) {
    const token = request.cookies.get("session_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }
    headers.set("authorization", `Bearer ${token}`);
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendEndpoint(baseUrl, endpoint), {
      method: request.method,
      headers,
      body: options.body
    });
  } catch {
    return NextResponse.json(
      { error: "Could not connect to the backend. Please try again." },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  const responseType = upstream.headers.get("content-type");
  if (!upstream.ok && responseType?.includes("application/json")) {
    const payload: unknown = await upstream.json();
    return NextResponse.json(
      { error: backendError(payload) },
      { status: upstream.status }
    );
  }
  if (responseType) responseHeaders.set("content-type", responseType);
  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders
  });
}

export async function proxyAuth(request: NextRequest, endpoint: string) {
  const baseUrl = process.env.BACKEND_API_URL;
  if (!baseUrl) {
    return NextResponse.json(
      { error: "The backend is not configured. Set BACKEND_API_URL and try again." },
      { status: 503 }
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendEndpoint(baseUrl, endpoint), {
      method: request.method,
      headers: { "content-type": "application/json" },
      body: await request.text()
    });
  } catch {
    return NextResponse.json(
      { error: "Could not connect to the backend. Please try again." },
      { status: 502 }
    );
  }

  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: { "content-type": contentType }
    });
  }

  const payload: unknown = await upstream.json();
  if (!upstream.ok) {
    return NextResponse.json(
      { error: backendError(payload) },
      { status: upstream.status }
    );
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json(payload, { status: upstream.status });
  }

  const result = { ...payload } as Record<string, unknown>;
  const token =
    typeof result.accessToken === "string"
      ? result.accessToken
      : typeof result.token === "string"
        ? result.token
        : undefined;
  delete result.accessToken;
  delete result.token;

  const response = NextResponse.json(result, { status: upstream.status });
  if (token) {
    response.cookies.set("session_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7
    });
  }
  return response;
}
