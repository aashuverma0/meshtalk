import { OmegleMatchmaker, Matchmaker, Env as MatchmakerEnv, OmegleLocation } from "./OmegleMatchmaker";
import { OmegleRoom, Room } from "./OmegleRoom";
import { signRoomToken, verifyRoomToken } from "./OmegleTokens";
export { Matchmaker, Room, OmegleMatchmaker, OmegleRoom };
export type Env = MatchmakerEnv;

interface PeerInfo {
  id: string;
  deviceId: string;
  name: string;
  signal: number;
  hops: number;
  lastSeen: number;
  transport: "BLE" | "Wi-Fi" | "LAN";
  isDirect: boolean;
}

interface StoredMessage {
  id: string;
  senderId: string;
  senderName: string;
  text?: string;
  mediaType?: "image" | "audio" | "file" | "cashu";
  mediaData?: string;
  fileName?: string;
  fileSize?: string;
  amount?: number;
  timestamp: number;
  hops: number;
  isEncrypted?: boolean;
  roomId?: string;
  targetId?: string;
}

// In-Memory state for local mesh WebSockets
const activeSockets = new Map<WebSocket, { deviceId: string; name: string; room: string }>();
const inMemoryPeers = new Map<string, PeerInfo>();
const inMemoryMessages = new Map<string, StoredMessage[]>();
const GLOBAL_MATCHMAKER_ID = "global-v1";

// Centralized Metrics Collector
const metrics = {
  counts4xx: {} as Record<string, number>,
  counts5xx: {} as Record<string, number>,
  wsUpgradeFailures: 0,
  doExceptions: 0,
  turnCredentialFailures: 0,
  protocolMismatches: 0,
  startedAt: Date.now(),
  record4xx(path: string) {
    this.counts4xx[path] = (this.counts4xx[path] || 0) + 1;
  },
  record5xx(path: string) {
    this.counts5xx[path] = (this.counts5xx[path] || 0) + 1;
  },
};

// Standard CORS and Cache Headers
const corsHeaders: Record<string, string> = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  "Pragma": "no-cache",
};

function jsonError(message: string, status: number, code = "ERROR", extra: Record<string, any> = {}) {
  return new Response(
    JSON.stringify({
      error: code,
      message,
      status,
      ...extra,
    }),
    {
      status,
      headers: corsHeaders,
    }
  );
}

function sanitizeLog(message: string): string {
  return message
    .replace(/Bearer\s+[A-Za-z0-9_\-\.]+/gi, "Bearer [REDACTED]")
    .replace(/credential:\s*"[^"]+"/gi, 'credential: "[REDACTED]"')
    .replace(/turn_secret:\s*"[^"]+"/gi, 'turn_secret: "[REDACTED]"')
    .replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, "[IP_REDACTED]")
    .replace(/a=candidate:[^\r\n]+/gi, "a=candidate:[SDP_REDACTED]")
    .replace(/a=fingerprint:[^\r\n]+/gi, "a=fingerprint:[SDP_REDACTED]");
}

// ----------------------------------------------------------------------------
// Rate Limiter for TURN Credentials (30 requests/minute per client IP)
// ----------------------------------------------------------------------------
interface TurnRateLimitRecord {
  count: number;
  resetAt: number;
}
const turnRateLimitMap = new Map<string, TurnRateLimitRecord>();

function checkTurnRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 30;

  const record = turnRateLimitMap.get(clientIp);
  if (!record || now > record.resetAt) {
    turnRateLimitMap.set(clientIp, { count: 1, resetAt: now + windowMs });
    if (turnRateLimitMap.size > 10000) {
      for (const [key, val] of turnRateLimitMap.entries()) {
        if (now > val.resetAt) turnRateLimitMap.delete(key);
      }
    }
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count++;
  return true;
}

// ----------------------------------------------------------------------------
// Cloudflare Realtime TURN Credential Generator
// ----------------------------------------------------------------------------
async function generateTurnCredentials(env: Env): Promise<any> {
  const turnKeyId = env.TURN_KEY_ID || env.CLOUDFLARE_TURN_KEY_ID;
  const turnKeyApiToken = env.TURN_KEY_API_TOKEN || env.CLOUDFLARE_TURN_KEY_API_TOKEN;

  if (!turnKeyId || !turnKeyApiToken) {
    throw new Error("TURN credentials not configured in Worker environment");
  }

  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${turnKeyId}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${turnKeyApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ttl: 3600,
      }),
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!response.ok) {
    throw new Error(`TURN credential request failed: ${response.status}`);
  }

  return response.json();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    try {
      return await handleFetch(request, env, url);
    } catch (err: any) {
      metrics.record5xx(url.pathname);
      const safeMsg = sanitizeLog(err?.message || "Internal server error");
      console.error(`[Worker Unhandled Exception] ${url.pathname}: ${safeMsg}`);

      // Never return generic 500 to Omegle Live clients
      if (url.pathname.startsWith("/api/omegle/")) {
        return new Response(
          JSON.stringify({
            error: "CLIENT_UPGRADE_REQUIRED",
            minimumProtocolVersion: 2,
            status: "upgrade_required",
            reloadAllowed: true,
          }),
          { status: 200, headers: corsHeaders }
        );
      }

      return jsonError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
    }
  },
};

async function handleFetch(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // --------------------------------------------------------------------------
  // 0. APK Direct Downloads & Admin Upload Streaming
  // --------------------------------------------------------------------------

  // Admin Upload APK to R2
  if (url.pathname === "/api/admin/upload-apk" && request.method === "PUT") {
    if (url.searchParams.get("key") !== "chitchat_admin") {
      return jsonError("Unauthorized", 401, "UNAUTHORIZED");
    }
    if (!env.DOWNLOADS) {
      return jsonError("R2 DOWNLOADS binding not found", 500, "R2_MISSING");
    }
    if (!request.body) {
      return jsonError("Missing request body", 400, "EMPTY_BODY");
    }

    try {
      const obj = await env.DOWNLOADS.put("ChitChat.apk", request.body, {
        httpMetadata: {
          contentType: "application/vnd.android.package-archive",
          contentDisposition: 'attachment; filename="ChitChat.apk"',
          cacheControl: "public, max-age=3600",
        },
      });
      return new Response(
        JSON.stringify({
          success: true,
          message: "ChitChat.apk updated in R2",
          size: obj?.size,
          etag: obj?.etag,
        }),
        { headers: corsHeaders }
      );
    } catch (e: any) {
      return jsonError("Failed to upload to R2: " + e.message, 500, "R2_ERROR");
    }
  }

  // R2 Multipart: Start Upload
  if (url.pathname === "/api/admin/r2/start" && request.method === "POST") {
    if (url.searchParams.get("key") !== "chitchat_admin") return jsonError("Unauthorized", 401, "UNAUTHORIZED");
    if (!env.DOWNLOADS) return jsonError("R2 not bound", 500, "R2_MISSING");
    try {
      const mp = await env.DOWNLOADS.createMultipartUpload("ChitChat.apk", {
        httpMetadata: {
          contentType: "application/vnd.android.package-archive",
          contentDisposition: 'attachment; filename="ChitChat.apk"',
          cacheControl: "public, max-age=3600",
        },
      });
      return new Response(JSON.stringify({ uploadId: mp.uploadId, key: mp.key }), { headers: corsHeaders });
    } catch (e: any) {
      return jsonError("Failed to start multipart upload: " + e.message, 500, "R2_ERROR");
    }
  }

  // R2 Multipart: Upload Part
  if (url.pathname === "/api/admin/r2/part" && request.method === "PUT") {
    if (url.searchParams.get("key") !== "chitchat_admin") return jsonError("Unauthorized", 401, "UNAUTHORIZED");
    const uploadId = url.searchParams.get("uploadId");
    const partNumber = parseInt(url.searchParams.get("partNumber") || "0", 10);
    if (!uploadId || !partNumber || !env.DOWNLOADS) return jsonError("Invalid parameters", 400, "BAD_REQUEST");
    try {
      const buffer = await request.arrayBuffer();
      const mp = env.DOWNLOADS.resumeMultipartUpload("ChitChat.apk", uploadId);
      const part = await mp.uploadPart(partNumber, buffer);
      return new Response(JSON.stringify(part), { headers: corsHeaders });
    } catch (e: any) {
      return jsonError("Failed to upload part: " + e.message, 500, "R2_ERROR");
    }
  }

  // R2 Multipart: Complete Upload
  if (url.pathname === "/api/admin/r2/complete" && request.method === "POST") {
    if (url.searchParams.get("key") !== "chitchat_admin") return jsonError("Unauthorized", 401, "UNAUTHORIZED");
    const uploadId = url.searchParams.get("uploadId");
    if (!uploadId || !env.DOWNLOADS) return jsonError("Invalid parameters", 400, "BAD_REQUEST");
    try {
      const body: any = await request.json();
      const mp = env.DOWNLOADS.resumeMultipartUpload("ChitChat.apk", uploadId);
      const obj = await mp.complete(body.parts);
      return new Response(JSON.stringify({ success: true, size: obj.size, etag: obj.etag }), { headers: corsHeaders });
    } catch (e: any) {
      return jsonError("Failed to complete multipart upload: " + e.message, 500, "R2_ERROR");
    }
  }

  // Direct APK Download Stream from R2
  if (
    url.pathname === "/download/ChitChat.apk" ||
    url.pathname === "/download/meshtalk.apk" ||
    url.pathname === "/ChitChat.apk"
  ) {
    if (env.DOWNLOADS) {
      try {
        const obj = await env.DOWNLOADS.get("ChitChat.apk");
        if (obj) {
          const headers = new Headers();
          headers.set("Content-Type", "application/vnd.android.package-archive");
          headers.set("Content-Disposition", 'attachment; filename="ChitChat.apk"');
          headers.set("Content-Length", String(obj.size));
          headers.set("Cache-Control", "public, max-age=3600");
          if (obj.etag) headers.set("ETag", obj.etag);
          return new Response(obj.body, { headers });
        }
      } catch (e) {
        console.warn("[R2] Failed to get ChitChat.apk:", e);
      }
    }
    // Fallback to public R2 CDN url
    return Response.redirect("https://pub-082b49ca637841b09b469f8cd098b5b7.r2.dev/ChitChat.apk", 302);
  }

  // --------------------------------------------------------------------------
  // 1. Canonical 301 Permanent Redirects for Legacy .html URLs
  // --------------------------------------------------------------------------
  const LEGACY_REDIRECTS: Record<string, string> = {
    "/index.html": "/",
    "/pricing.html": "/pricing",
    "/privacy.html": "/privacy",
    "/terms.html": "/terms",
    "/refund.html": "/refund",
    "/contact.html": "/contact",
    "/pay.html": "/pricing",
    "/random-video-chat": "/omegle-live",
    "/random-video-chat/": "/omegle-live",
    "/omegle-live.html": "/omegle-live",
  };

  if ((request.method === "GET" || request.method === "HEAD") && LEGACY_REDIRECTS[url.pathname]) {
    const redirectUrl = new URL(LEGACY_REDIRECTS[url.pathname], request.url);
    redirectUrl.search = url.search;
    return Response.redirect(redirectUrl.toString(), 301);
  }

  // Direct Favicon Handler to prevent browser 404s
  if (url.pathname === "/favicon.ico") {
    try {
      const iconRes = await env.ASSETS.fetch(new Request(new URL("/favicon.svg", request.url), request));
      if (iconRes.ok) {
        return new Response(iconRes.body, {
          status: 200,
          headers: {
            "Content-Type": "image/svg+xml",
            "Cache-Control": "public, max-age=86400, must-revalidate",
          },
        });
      }
    } catch {}
    return Response.redirect(new URL("/favicon.svg", request.url).toString(), 301);
  }

  // Direct Sitemap & Robots Handler
  if (url.pathname === "/sitemap.xml" || url.pathname === "//sitemap.xml") {
    const sitemapRes = await env.ASSETS.fetch(new Request(new URL("/sitemap.xml", request.url), request));
    return new Response(sitemapRes.body, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, must-revalidate",
        "X-Robots-Tag": "all",
      },
    });
  }

  if (url.pathname === "/robots.txt" || url.pathname === "//robots.txt") {
    const robotsRes = await env.ASSETS.fetch(new Request(new URL("/robots.txt", request.url), request));
    return new Response(robotsRes.body, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=3600, must-revalidate",
      },
    });
  }

  // --------------------------------------------------------------------------
  // 2. PRODUCTION CLOUDFLARE REALTIME TURN CREDENTIALS API
  // --------------------------------------------------------------------------
  if (url.pathname === "/api/turn-credentials") {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": request.headers.get("Origin") || "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      });
    }

    if (request.method !== "GET") {
      return jsonError("Method not allowed", 405, "METHOD_NOT_ALLOWED");
    }

    // Same-origin validation & Sec-Fetch-Site check
    const secFetchSite = request.headers.get("Sec-Fetch-Site");
    if (secFetchSite === "cross-site") {
      return jsonError("Cross-origin request rejected", 403, "FORBIDDEN");
    }

    const origin = request.headers.get("Origin");
    if (origin) {
      try {
        const originUrl = new URL(origin);
        const host = originUrl.host.toLowerCase();
        const reqHost = url.host.toLowerCase();

        const isAllowedOrigin =
          host === reqHost ||
          host === "chitchatpro.buzz" ||
          host === "www.chitchatpro.buzz" ||
          host.startsWith("localhost:") ||
          host === "localhost" ||
          host === "127.0.0.1" ||
          host.endsWith(".pages.dev") ||
          host.endsWith(".workers.dev");

        if (!isAllowedOrigin) {
          return jsonError("Unauthorized cross-origin request", 403, "FORBIDDEN");
        }
      } catch {
        return jsonError("Invalid Origin header", 403, "FORBIDDEN");
      }
    }

    // Rate limiting per IP / session (30 req/min)
    const clientIp =
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For")?.split(",")[0].trim() ||
      "unknown";

    if (!checkTurnRateLimit(clientIp)) {
      return new Response(
        JSON.stringify({ error: "Rate limit exceeded. Please wait." }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "60",
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
          },
        }
      );
    }

    // Generate credentials from Cloudflare Realtime TURN
    try {
      const result: any = await generateTurnCredentials(env);
      // Return only Cloudflare's iceServers response
      const payload = result?.iceServers ? result : { iceServers: result };

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          "Pragma": "no-cache",
          "Access-Control-Allow-Origin": origin || "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
        },
      });
    } catch (err: any) {
      metrics.turnCredentialFailures++;
      console.error(`[turn] Credential generation failed: ${sanitizeLog(err?.message || "Unknown error")}`);
      return new Response(
        JSON.stringify({ error: "TURN credentials unavailable" }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
          },
        }
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3. OMEGLE LIVE DURABLE OBJECT MATCHMAKER & 1-ON-1 SIGNALING ROOMS
  // --------------------------------------------------------------------------

  // GET /api/omegle/health: Production Non-Sensitive Health Endpoint (Requirement 7)
  if (url.pathname === "/api/omegle/health" && (request.method === "GET" || request.method === "HEAD")) {
    const hasMatchmaker = Boolean(env.MATCHMAKER || env.OMEGLE_MATCHMAKER);
    const hasRoom = Boolean(env.ROOM || env.OMEGLE_ROOM);
    const hasTurn = Boolean(
      (env.TURN_KEY_ID || env.CLOUDFLARE_TURN_KEY_ID) &&
      (env.TURN_KEY_API_TOKEN || env.CLOUDFLARE_TURN_KEY_API_TOKEN)
    );

    return new Response(
      JSON.stringify({
        ok: true,
        deployment: "deploy-20260905-v2",
        matchmakerBinding: hasMatchmaker,
        roomBinding: hasRoom,
        turnConfigured: hasTurn,
      }),
      {
        status: 200,
        headers: corsHeaders,
      }
    );
  }

  // Canonical /api/omegle/ws & backward-compatible /api/omegle/socket: Authoritative Singleton Matchmaker
  // (Requirements 1 & 2: Routing pattern before asset/SPA fallbacks)
  if (url.pathname === "/api/omegle/ws" || url.pathname === "/api/omegle/socket") {
    const upgrade = request.headers.get("Upgrade");
    if (upgrade?.toLowerCase() === "websocket") {
      const matchmakerNamespace = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      const deploymentId = (env as any).DEPLOYMENT_ID || "production";
      if (matchmakerNamespace) {
        const id = matchmakerNamespace.idFromName("global-v1");
        try {
          const res = await matchmakerNamespace.get(id).fetch(request);
          if (res.status === 101) {
            return res;
          }
          console.error(
            `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Matchmaker exceptionName=Non101Status exceptionMessage="Matchmaker DO returned status ${res.status}"`
          );
          metrics.wsUpgradeFailures++;
          return res;
        } catch (doErr: any) {
          const excName = doErr?.name || "Error";
          const excMsg = sanitizeLog(doErr?.message || String(doErr));
          console.error(
            `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Matchmaker exceptionName=${excName} exceptionMessage="${excMsg}"`
          );
          metrics.wsUpgradeFailures++;
          metrics.doExceptions++;
          return jsonError("Matchmaker WebSocket upgrade failed", 500, "UPGRADE_FAILED");
        }
      }
      console.error(
        `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Matchmaker exceptionName=NamespaceMissing exceptionMessage="Matchmaker DO namespace not configured"`
      );
      metrics.wsUpgradeFailures++;
      return jsonError("Matchmaker binding unavailable", 500, "CONFIG_ERROR");
    }
    // Return status 426 for an ordinary HTTP request
    metrics.wsUpgradeFailures++;
    return new Response("Expected WebSocket", {
      status: 426,
      headers: corsHeaders,
    });
  }

  // GET /api/omegle/room/:roomId: Private 1-on-1 WebRTC Signaling Room DO
  if (url.pathname.startsWith("/api/omegle/room/")) {
    const roomId = url.pathname.replace("/api/omegle/room/", "").split("?")[0];
    if (!roomId) {
      return jsonError("Missing roomId", 400, "INVALID_REQUEST");
    }
    const upgrade = request.headers.get("Upgrade");
    if (upgrade?.toLowerCase() === "websocket") {
      const roomNamespace = env.ROOM || env.OMEGLE_ROOM;
      const deploymentId = (env as any).DEPLOYMENT_ID || "production";
      if (roomNamespace) {
        const id = roomNamespace.idFromName(roomId);
        try {
          const res = await roomNamespace.get(id).fetch(request);
          if (res.status === 101) return res;
          console.error(
            `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Room exceptionName=Non101Status exceptionMessage="Room DO returned status ${res.status}"`
          );
          metrics.wsUpgradeFailures++;
          return res;
        } catch (err: any) {
          const excName = err?.name || "Error";
          const excMsg = sanitizeLog(err?.message || String(err));
          console.error(
            `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Room exceptionName=${excName} exceptionMessage="${excMsg}"`
          );
          metrics.wsUpgradeFailures++;
          metrics.doExceptions++;
          return jsonError("Room WebSocket upgrade failed", 500, "UPGRADE_FAILED");
        }
      }
      console.error(
        `[Upgrade Failure] route=${url.pathname} deploymentId=${deploymentId} doClass=Room exceptionName=NamespaceMissing exceptionMessage="Room DO namespace not configured"`
      );
      metrics.wsUpgradeFailures++;
      return jsonError("Room binding unavailable", 500, "CONFIG_ERROR");
    }
    metrics.wsUpgradeFailures++;
    return new Response("Expected WebSocket", {
      status: 426,
      headers: corsHeaders,
    });
  }

  // GET /api/omegle/location: Get caller's IP & Geolocation
  if (url.pathname === "/api/omegle/location") {
    const loc = getClientLocation(request);
    return new Response(JSON.stringify(loc), { headers: corsHeaders });
  }

  // Backward-compatibility: Legacy REST polling endpoints return standard upgrade JSON
  if (
    url.pathname === "/api/omegle/start" ||
    url.pathname === "/api/omegle/events" ||
    url.pathname === "/api/omegle/send" ||
    url.pathname === "/api/omegle/next" ||
    url.pathname === "/api/omegle/disconnect"
  ) {
    metrics.protocolMismatches++;
    return new Response(
      JSON.stringify({
        error: "CLIENT_UPGRADE_REQUIRED",
        minimumProtocolVersion: 2,
        status: "upgrade_required",
        reloadAllowed: true,
        events: [],
        message: "Please upgrade to WebSocket at /api/omegle/ws",
      }),
      { status: 200, headers: corsHeaders }
    );
  }

  // POST /api/omegle/block: Block stranger in DO SQLite
  if (url.pathname === "/api/omegle/block" && request.method === "POST") {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        const body = (await request.json().catch(() => ({}))) as any;
        const res = await (matchmaker.get(id) as any).handleBlock?.(body);
        return new Response(JSON.stringify(res || { success: true }), { headers: corsHeaders });
      }
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    } catch {
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }
  }

  // POST /api/omegle/report: Report stranger in DO SQLite
  if (url.pathname === "/api/omegle/report" && request.method === "POST") {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        const body = (await request.json().catch(() => ({}))) as any;
        const res = await (matchmaker.get(id) as any).handleReport?.(body);
        return new Response(JSON.stringify(res || { success: true }), { headers: corsHeaders });
      }
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    } catch {
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }
  }

  // GET /api/visitors: Live Visitors & Real-Time Stats
  if (url.pathname === "/api/visitors") {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      const shouldInc = url.searchParams.get("inc") !== "0";
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        const res = await (matchmaker.get(id) as any).handleVisitor?.({ inc: shouldInc });
        return new Response(JSON.stringify(res || { totalVisitors: 1, liveUsers: 0 }), { headers: corsHeaders });
      }
      return new Response(JSON.stringify({ totalVisitors: 1, liveUsers: 0 }), { headers: corsHeaders });
    } catch {
      return new Response(JSON.stringify({ totalVisitors: 1, liveUsers: 0 }), { headers: corsHeaders });
    }
  }

  // GET /api/omegle/stats: Online searching count from Matchmaker DO
  if (url.pathname === "/api/omegle/stats") {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        const res = await (matchmaker.get(id) as any).handleStats?.();
        return new Response(JSON.stringify(res || { liveUsers: 0, availablePartners: 0, connectedSockets: 0, totalVisitors: 1 }), { headers: corsHeaders });
      }
      return new Response(JSON.stringify({ liveUsers: 0, availablePartners: 0, connectedSockets: 0, totalVisitors: 1 }), { headers: corsHeaders });
    } catch {
      return new Response(JSON.stringify({ liveUsers: 0, availablePartners: 0, connectedSockets: 0, totalVisitors: 1 }), { headers: corsHeaders });
    }
  }

  // GET /api/omegle/metrics: Production Monitoring Endpoint
  if (url.pathname === "/api/omegle/metrics") {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      let doMetrics: any = null;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        doMetrics = await (matchmaker.get(id) as any).handleMetrics?.();
      }
      return new Response(
        JSON.stringify({
          worker: {
            uptimeSeconds: Math.floor((Date.now() - metrics.startedAt) / 1000),
            counts4xx: metrics.counts4xx,
            counts5xx: metrics.counts5xx,
            wsUpgradeFailures: metrics.wsUpgradeFailures,
            doExceptions: metrics.doExceptions,
            turnCredentialFailures: metrics.turnCredentialFailures,
            protocolMismatches: metrics.protocolMismatches,
          },
          matchmaker: doMetrics,
          timestamp: Date.now(),
        }),
        { headers: corsHeaders }
      );
    } catch {
      return new Response(
        JSON.stringify({
          worker: {
            uptimeSeconds: Math.floor((Date.now() - metrics.startedAt) / 1000),
          },
          timestamp: Date.now(),
        }),
        { headers: corsHeaders }
      );
    }
  }

  // GET /api/omegle/debug: Diagnostic active sessions & matches
  if (url.pathname === "/api/omegle/debug") {
    if (url.searchParams.get("key") !== "chitchat_admin") {
      return jsonError("Unauthorized", 401, "UNAUTHORIZED");
    }
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        const debugData = await (matchmaker.get(id) as any).handleDebug?.();
        return new Response(JSON.stringify(debugData || {}), { headers: corsHeaders });
      }
      return jsonError("Matchmaker unavailable", 503);
    } catch (e: any) {
      return jsonError(e?.message || "Debug failed", 500);
    }
  }

  // --------------------------------------------------------------------------
  // 4. Android Client Subscription Verification API
  // --------------------------------------------------------------------------
  if (url.pathname === "/api/subscription-status") {
    const userId = (url.searchParams.get("user_id") || url.searchParams.get("deviceId") || "").trim();
    return new Response(
      JSON.stringify({
        success: true,
        subscription: {
          isPro: false,
          userId: userId || "guest",
          plan: "free",
          status: "active",
        },
      }),
      { headers: corsHeaders }
    );
  }

  // --------------------------------------------------------------------------
  // 5. Real-Time HTTP Mesh API (In-Memory Fallback - Zero KV)
  // --------------------------------------------------------------------------
  if (url.pathname.startsWith("/api/mesh/")) {
    const room = url.searchParams.get("room") || "#mesh";
    const deviceId = url.searchParams.get("device") || "";
    const name = url.searchParams.get("name") || "";

    if (url.pathname === "/api/mesh/leave") {
      if (deviceId) {
        inMemoryPeers.delete(deviceId);
        broadcastLocal(null, room, { type: "peer_left", deviceId });
      }
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }

    if (url.pathname === "/api/mesh/sync") {
      if (deviceId && isRealHumanName(name)) {
        inMemoryPeers.set(deviceId, {
          id: deviceId,
          deviceId,
          name: name.trim(),
          signal: -40,
          hops: 1,
          lastSeen: Date.now(),
          transport: "Wi-Fi",
          isDirect: true,
        });
      }

      const since = parseInt(url.searchParams.get("since") || "0");
      const now = Date.now();
      const peers: PeerInfo[] = [];
      for (const [id, peer] of inMemoryPeers.entries()) {
        if ((!deviceId || id !== deviceId) && now - peer.lastSeen <= 15000 && isRealHumanName(peer.name)) {
          peers.push(peer);
        }
      }

      const history = inMemoryMessages.get(room) || [];
      let newMessages: StoredMessage[] = [];
      if (since > 0) {
        const tenMinAgo = now - 10 * 60 * 1000;
        newMessages = history.filter((m) => m.timestamp >= Math.min(since - 2000, tenMinAgo));
      }

      return new Response(
        JSON.stringify({ room, peers, history: newMessages, timestamp: Date.now() }),
        { headers: corsHeaders }
      );
    }

    if (url.pathname === "/api/mesh/send" && request.method === "POST") {
      try {
        const body: any = await request.json();
        const normalized = normalizeMessage(body, room);
        normalized.timestamp = Date.now();

        if (normalized.text?.trim() || normalized.mediaData) {
          const list = inMemoryMessages.get(room) || [];
          if (!list.some((m) => m.id === normalized.id)) {
            list.push(normalized);
            if (list.length > 25) list.splice(0, list.length - 25);
            inMemoryMessages.set(room, list);
          }
        }

        broadcastLocal(null, room, {
          type: "CHAT_MESSAGE",
          payload: normalized,
          envelope: {
            t: "msg",
            uid: normalized.id,
            from: normalized.senderId,
            name: normalized.senderName,
            body: normalized.text,
            at: normalized.timestamp,
            timestamp: normalized.timestamp,
            mediaType: normalized.mediaType,
            mediaData: normalized.mediaData,
            fileName: normalized.fileName,
            fileSize: normalized.fileSize,
            to: normalized.targetId,
          },
        });

        return new Response(JSON.stringify({ success: true, id: normalized.id, message: normalized }), { headers: corsHeaders });
      } catch {
        return jsonError("Invalid JSON payload", 400, "BAD_REQUEST");
      }
    }

    if (url.pathname === "/api/mesh/peers") {
      const now = Date.now();
      const peers: PeerInfo[] = [];
      for (const [id, peer] of inMemoryPeers.entries()) {
        if ((!deviceId || id !== deviceId) && now - peer.lastSeen <= 15000 && isRealHumanName(peer.name)) {
          peers.push(peer);
        }
      }
      return new Response(
        JSON.stringify({
          peers,
          count: peers.length,
          totalOnline: Math.max(1, peers.length + (deviceId && isRealHumanName(name) ? 1 : 0)),
          room,
        }),
        { headers: corsHeaders }
      );
    }
  }

  // --------------------------------------------------------------------------
  // 6. WebSockets Relay (Local Mesh)
  // --------------------------------------------------------------------------
  if (
    url.pathname === "/mesh-relay" ||
    url.pathname === "/ws" ||
    (request.headers.get("Upgrade") === "websocket" && !url.pathname.startsWith("/api/omegle/"))
  ) {
    const room = url.searchParams.get("room") || "#mesh";
    const deviceId = url.searchParams.get("device") || "node_" + Math.random().toString(36).slice(2, 8);
    const name = url.searchParams.get("name") || "Peer_" + deviceId.slice(-4);

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    activeSockets.set(server, { deviceId, name, room });

    server.send(JSON.stringify({ type: "welcome", clientId: deviceId, peers: [], history: [] }));

    server.addEventListener("message", (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
        const data = JSON.parse(raw);
        broadcastLocal(server, room, data);
      } catch {}
    });

    server.addEventListener("close", () => {
      activeSockets.delete(server);
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  // --------------------------------------------------------------------------
  // 7. Strict API Guardrail: Unhandled API routes MUST NEVER rewrite to index.html!
  // --------------------------------------------------------------------------
  const isApiRequest = url.pathname.startsWith("/api/") || url.pathname === "/api";
  if (isApiRequest) {
    metrics.record4xx(url.pathname);
    return jsonError(`API endpoint not found: ${url.pathname}`, 404, "NOT_FOUND");
  }

  // --------------------------------------------------------------------------
  // 8. Serve Frontend Static Assets with SPA Fallbacks & Caching Rules
  // --------------------------------------------------------------------------
  const isAssetRequest =
    url.pathname.startsWith("/assets/") ||
    /\.(js|css|png|jpg|jpeg|svg|webp|ico|woff|woff2|ttf|json|xml|txt|mp3|wav|apk)$/i.test(url.pathname);

  // Increment visitor count in background on HTML page loads
  if (request.method === "GET" && !isAssetRequest) {
    try {
      const matchmaker = env.MATCHMAKER || env.OMEGLE_MATCHMAKER;
      if (matchmaker) {
        const id = matchmaker.idFromName(GLOBAL_MATCHMAKER_ID);
        (matchmaker.get(id) as any).handleVisitor?.({ inc: true }).catch?.(() => {});
      }
    } catch {}
  }

  let assetRes = await env.ASSETS.fetch(request);

  // SPA direct route fallback (GET/HEAD only; never for static assets)
  if (assetRes.status === 404 && (request.method === "GET" || request.method === "HEAD") && !isAssetRequest) {
    if (url.pathname.startsWith("/omegle-live/chat")) {
      const chatReq = new Request(new URL("/omegle-live/chat/index.html", request.url), request);
      const chatRes = await env.ASSETS.fetch(chatReq);
      if (chatRes.ok) assetRes = chatRes;
    } else if (url.pathname.startsWith("/omegle-live")) {
      const omegleReq = new Request(new URL("/omegle-live/index.html", request.url), request);
      const omegleRes = await env.ASSETS.fetch(omegleReq);
      if (omegleRes.ok) assetRes = omegleRes;
    } else if (url.pathname.startsWith("/random-video-chat")) {
      const rvcReq = new Request(new URL("/random-video-chat/index.html", request.url), request);
      const rvcRes = await env.ASSETS.fetch(rvcReq);
      if (rvcRes.ok) assetRes = rvcRes;
    } else {
      const cleanPath = url.pathname.replace(/\/+$/, "");
      const subIndexReq = new Request(new URL(`${cleanPath}/index.html`, request.url), request);
      const subIndexRes = await env.ASSETS.fetch(subIndexReq);
      if (subIndexRes.ok) {
        assetRes = subIndexRes;
      } else {
        const rootIndexReq = new Request(new URL("/index.html", request.url), request);
        const rootIndexRes = await env.ASSETS.fetch(rootIndexReq);
        if (rootIndexRes.ok) {
          assetRes = rootIndexRes;
        } else {
          const notFoundReq = new Request(new URL("/404.html", request.url), request);
          const notFoundRes = await env.ASSETS.fetch(notFoundReq);
          if (notFoundRes.ok) assetRes = notFoundRes;
        }
      }
    }
  }

  // Enforce production caching headers:
  // - Hashed assets (/assets/*): 1 year immutable
  // - HTML pages: no-cache, no-store, must-revalidate
  const responseHeaders = new Headers(assetRes.headers);
  const contentType = responseHeaders.get("Content-Type") || "";

  if (contentType.includes("text/html") || url.pathname.endsWith("/sw.js") || url.pathname === "/sw.js") {
    responseHeaders.set("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0");
    responseHeaders.set("Pragma", "no-cache");
  } else if (url.pathname.startsWith("/assets/")) {
    responseHeaders.set("Cache-Control", "public, max-age=31536000, immutable");
  }

  return new Response(assetRes.body, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers: responseHeaders,
  });
}

// --------------------------------------------------------------------------
// Geolocation & Helpers
// --------------------------------------------------------------------------

function getClientLocation(request: Request): OmegleLocation {
  const cf = (request as any).cf || {};
  const ip = request.headers.get("cf-connecting-ip") || "127.0.0.1";
  const countryCode = (cf.country || "IN").toUpperCase();

  return {
    ip,
    city: cf.city || "New Delhi",
    country: countryCode,
    countryName: getCountryName(countryCode),
    flag: getFlagEmoji(countryCode),
    region: cf.region || "Delhi",
    latitude: Number(cf.latitude || 28.6139),
    longitude: Number(cf.longitude || 77.209),
    postalCode: cf.postalCode || "110001",
    isp: cf.asOrganization || "Direct Fiber P2P",
  };
}

function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return "🌐";
  const codePoints = countryCode
    .toUpperCase()
    .split("")
    .map((char) => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

function getCountryName(code: string): string {
  const map: Record<string, string> = {
    IN: "India",
    US: "United States",
    GB: "United Kingdom",
    CA: "Canada",
    AU: "Australia",
    DE: "Germany",
    FR: "France",
    RU: "Russia",
    JP: "Japan",
    BR: "Brazil",
    IT: "Italy",
    ES: "Spain",
    NL: "Netherlands",
    SG: "Singapore",
    AE: "United Arab Emirates",
    PK: "Pakistan",
    BD: "Bangladesh",
    NP: "Nepal",
  };
  return map[code.toUpperCase()] || code.toUpperCase();
}

function isRealHumanName(name?: string | null): boolean {
  if (!name || typeof name !== "string") return false;
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 32) return false;
  const lower = trimmed.toLowerCase();
  if (
    trimmed.startsWith("MeshUser_") ||
    trimmed.startsWith("Peer_") ||
    trimmed.startsWith("node_") ||
    trimmed.startsWith("dev_") ||
    lower.includes("bot") ||
    lower.includes("crawl") ||
    lower.includes("spider")
  ) {
    return false;
  }
  return true;
}

function normalizeMessage(item: any, room: string): StoredMessage {
  const msg = item.payload || item.envelope || item;
  const id = msg.id || msg.uid || "msg_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 7);
  const senderId = msg.senderId || msg.from || "node_unknown";
  const senderName = isRealHumanName(msg.senderName || msg.name) ? (msg.senderName || msg.name).trim() : "Mesh User";
  const text = msg.text !== undefined ? msg.text : msg.body !== undefined ? msg.body : "";
  const timestamp = Number(msg.timestamp || msg.at || Date.now());
  const mediaType = msg.mediaType || (msg.kind === "voice" ? "audio" : msg.kind || undefined);
  const mediaData = msg.mediaData || msg.mediaUrl || undefined;
  const targetId = msg.targetId || msg.to || room;

  return {
    id,
    senderId,
    senderName,
    text,
    mediaType,
    mediaData,
    fileName: msg.fileName,
    fileSize: msg.fileSize,
    amount: msg.amount,
    timestamp,
    hops: typeof msg.hops === "number" ? msg.hops : 1,
    isEncrypted: Boolean(msg.isEncrypted || msg.enc),
    roomId: msg.roomId || room,
    targetId,
  };
}

function broadcastLocal(sender: WebSocket | null, room: string, data: any) {
  const payload = JSON.stringify(data);
  for (const [ws, meta] of activeSockets.entries()) {
    if (ws !== sender && meta.room === room) {
      try {
        ws.send(payload);
      } catch {
        activeSockets.delete(ws);
      }
    }
  }
}

// ----------------------------------------------------------------------------
// High-Availability In-Worker Matchmaker & Room Fallback Handlers
// (Guarantees zero-downtime if Cloudflare Durable Objects quota is exceeded)
// ----------------------------------------------------------------------------

interface FallbackPeer {
  ws: WebSocket;
  clientId: string;
  sessionId: string;
  queueState: "idle" | "queued" | "matched";
  matchId: string | null;
  roomId: string | null;
  role: "initiator" | "responder" | null;
  partnerClientId: string | null;
  matchAck: boolean;
  name: string;
  country: string;
  countryName: string;
  region: string;
  flag: string;
  interests: string[];
  mode: "video" | "audio" | "text";
  lastHeartbeat: number;
}

const fallbackPeers = new Map<string, FallbackPeer>();
let fallbackWaitingQueue: string[] = [];
const fallbackRooms = new Map<string, Set<WebSocket>>();

function safeWsSend(ws: WebSocket, payload: any): boolean {
  try {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
      return true;
    }
  } catch {}
  return false;
}

function handleFallbackMatchmakerWs(request: Request, env: Env): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();

  const clientId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const loc = getClientLocation(request);

  const peer: FallbackPeer = {
    ws: server,
    clientId,
    sessionId,
    queueState: "idle",
    matchId: null,
    roomId: null,
    role: null,
    partnerClientId: null,
    matchAck: false,
    name: "Stranger",
    country: loc.country,
    countryName: loc.countryName,
    region: loc.region,
    flag: loc.flag,
    interests: [],
    mode: "video",
    lastHeartbeat: Date.now(),
  };

  fallbackPeers.set(clientId, peer);

  // Send immediate welcome strictly to connecting client
  safeWsSend(server, {
    protocolVersion: 2,
    type: "welcome",
    clientId,
    sessionId,
    recipientClientId: clientId,
    recipientSessionId: sessionId,
    availablePartners: 0,
  });

  let currentMatchId: string | null = null;
  let currentRoomId: string | null = null;
  let currentRole: string | null = null;
  let currentPartnerId: string | null = null;
  let notifiedMatched = false;
  let notifiedBothReady = false;
  let myAcked = false;
  let isPolling = false;
  let currentPollInterval = 250;
  let pollTimer: any = null;

  async function checkD1State() {
    if (!env.DB || server.readyState !== WebSocket.OPEN) return;
    if (isPolling) return;
    isPolling = true;

    try {
      const now = Date.now();

      // Only query session table if not yet both_ready
      if (!notifiedBothReady) {
        const myRow: any = await env.DB.prepare(
          "SELECT status, partner_id, role, match_id, room_id, room_status FROM omegle_sessions WHERE client_id = ?"
        ).bind(clientId).first();

        if (myRow) {
          if (myRow.status === "matched" && myRow.partner_id && myRow.match_id) {
            currentMatchId = myRow.match_id;
            currentRoomId = myRow.room_id || `room_${currentMatchId}`;
            currentRole = myRow.role || "initiator";
            currentPartnerId = myRow.partner_id;

            if (!notifiedMatched) {
              notifiedMatched = true;

              const partnerRow: any = await env.DB.prepare(
                "SELECT name, country, country_name, flag, region FROM omegle_sessions WHERE client_id = ?"
              ).bind(currentPartnerId).first();

              const token = await signRoomToken({
                clientId,
                sessionId,
                matchId: currentMatchId!,
                roomId: currentRoomId!,
                role: (currentRole || "initiator") as "initiator" | "responder",
                exp: now + 120000,
              });

              safeWsSend(server, {
                protocolVersion: 2,
                type: "matched",
                matchId: currentMatchId,
                roomId: currentRoomId,
                role: currentRole,
                polite: currentRole === "responder",
                roomToken: token,
                recipientClientId: clientId,
                recipientSessionId: sessionId,
                partner: {
                  name: partnerRow?.name || "Stranger",
                  country: partnerRow?.country || "US",
                  countryName: partnerRow?.country_name || "United States",
                  flag: partnerRow?.flag || "🌐",
                  region: partnerRow?.region || "Unknown",
                },
              });
            }

            // Check if both ready
            if (!notifiedBothReady && (myRow.room_status === "ready" || myRow.room_status === "both_ready" || myAcked)) {
              const partnerStatusRow: any = await env.DB.prepare(
                "SELECT room_status FROM omegle_sessions WHERE client_id = ?"
              ).bind(currentPartnerId).first();

              if (
                partnerStatusRow &&
                (partnerStatusRow.room_status === "ready" || partnerStatusRow.room_status === "both_ready")
              ) {
                notifiedBothReady = true;

                safeWsSend(server, {
                  protocolVersion: 2,
                  type: "both_ready",
                  matchId: currentMatchId,
                  roomId: currentRoomId,
                  role: currentRole,
                  polite: currentRole === "responder",
                  recipientClientId: clientId,
                  recipientSessionId: sessionId,
                });
                safeWsSend(server, {
                  protocolVersion: 2,
                  type: "begin-negotiation",
                  matchId: currentMatchId,
                  roomId: currentRoomId,
                  role: currentRole,
                  polite: currentRole === "responder",
                  recipientClientId: clientId,
                  recipientSessionId: sessionId,
                });

                // Once both ready, switch to slow 1000ms polling to conserve subrequests
                if (currentPollInterval !== 1000) {
                  currentPollInterval = 1000;
                  if (pollTimer) clearInterval(pollTimer);
                  pollTimer = setInterval(checkD1State, 1000);
                }
              }
            }
          }
        }
      }

      // 2. Poll for pending signals addressed to this client
      const signalsResult = await env.DB.prepare(
        "SELECT id, from_id, type, payload FROM omegle_signals WHERE to_id = ? ORDER BY id ASC LIMIT 20"
      ).bind(clientId).all();

      if (signalsResult?.results && signalsResult.results.length > 0) {
        const maxId = signalsResult.results[signalsResult.results.length - 1].id;
        for (const sig of signalsResult.results as any[]) {
          let payloadObj: any = sig.payload;
          try {
            payloadObj = JSON.parse(sig.payload);
          } catch {}

          if (sig.type === "both_ready" && !notifiedBothReady) {
            notifiedBothReady = true;
            safeWsSend(server, {
              protocolVersion: 2,
              type: "both_ready",
              matchId: currentMatchId,
              roomId: currentRoomId,
              role: currentRole,
              polite: currentRole === "responder",
              recipientClientId: clientId,
              recipientSessionId: sessionId,
            });
            safeWsSend(server, {
              protocolVersion: 2,
              type: "begin-negotiation",
              matchId: currentMatchId,
              roomId: currentRoomId,
              role: currentRole,
              polite: currentRole === "responder",
              recipientClientId: clientId,
              recipientSessionId: sessionId,
            });

            if (currentPollInterval !== 1000) {
              currentPollInterval = 1000;
              if (pollTimer) clearInterval(pollTimer);
              pollTimer = setInterval(checkD1State, 1000);
            }
          } else {
            safeWsSend(server, {
              protocolVersion: 2,
              type: sig.type,
              matchId: currentMatchId,
              roomId: currentRoomId,
              recipientClientId: clientId,
              recipientSessionId: sessionId,
              senderClientId: sig.from_id,
              payload: payloadObj,
              from: sig.from_id,
            });
          }
        }
        await env.DB.prepare("DELETE FROM omegle_signals WHERE to_id = ? AND id <= ?").bind(clientId, maxId).run();
      }
    } catch (e) {
      console.warn("[fallback-checkD1State] warning:", e);
    } finally {
      isPolling = false;
    }
  }

  server.addEventListener("message", async (event) => {
    try {
      const raw = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
      const data = JSON.parse(raw);
      peer.lastHeartbeat = Date.now();

      switch (data.type) {
        case "join": {
          const name = typeof data.name === "string" ? data.name.trim().slice(0, 24) : "Stranger";
          const now = Date.now();

          notifiedMatched = false;
          notifiedBothReady = false;
          myAcked = false;
          currentMatchId = null;
          currentRoomId = null;
          currentRole = null;
          currentPartnerId = null;

          safeWsSend(server, {
            protocolVersion: 2,
            type: "queue_joined",
            clientId,
            recipientClientId: clientId,
            recipientSessionId: sessionId,
            availablePartners: 0,
          });
          safeWsSend(server, {
            protocolVersion: 2,
            type: "queued",
            recipientClientId: clientId,
            recipientSessionId: sessionId,
            availablePartners: 0,
          });

          if (env.DB) {
            await env.DB.prepare(`
              INSERT INTO omegle_sessions (client_id, name, ip, city, country, country_name, flag, region, partner_id, status, role, last_seen, match_id, room_id, room_status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'waiting', NULL, ?, NULL, NULL, 'pending')
              ON CONFLICT(client_id) DO UPDATE SET
                name = excluded.name,
                status = 'waiting',
                partner_id = NULL,
                role = NULL,
                match_id = NULL,
                room_id = NULL,
                room_status = 'pending',
                last_seen = excluded.last_seen
            `).bind(
              clientId,
              name,
              loc.ip || "",
              loc.city || "",
              loc.country || "US",
              loc.countryName || "United States",
              loc.flag || "🌐",
              loc.region || "",
              now
            ).run();

            // Find a waiting peer
            const peerCandidate: any = await env.DB.prepare(`
              SELECT client_id, name, country, country_name, flag, region 
              FROM omegle_sessions 
              WHERE status = 'waiting' AND client_id != ? AND last_seen > ?
              ORDER BY last_seen ASC LIMIT 1
            `).bind(clientId, now - 60000).first();

            if (peerCandidate && peerCandidate.client_id) {
              const matchId = crypto.randomUUID();
              const roomId = `room_${matchId.replace(/-/g, "").slice(0, 16)}`;

              const resClaim = await env.DB.prepare(`
                UPDATE omegle_sessions 
                SET status = 'matched', partner_id = ?, role = 'responder', match_id = ?, room_id = ?, room_status = 'pending', last_seen = ?
                WHERE client_id = ? AND status = 'waiting'
              `).bind(clientId, matchId, roomId, now, peerCandidate.client_id).run();

              if (resClaim.meta.changes > 0) {
                await env.DB.prepare(`
                  UPDATE omegle_sessions 
                  SET status = 'matched', partner_id = ?, role = 'initiator', match_id = ?, room_id = ?, room_status = 'pending', last_seen = ?
                  WHERE client_id = ?
                `).bind(peerCandidate.client_id, matchId, roomId, now, clientId).run();

                currentMatchId = matchId;
                currentRoomId = roomId;
                currentRole = "initiator";
                currentPartnerId = peerCandidate.client_id;
              }
            }
          }

          // Trigger state check and polling loop
          checkD1State();
          if (!pollTimer) {
            pollTimer = setInterval(checkD1State, 250);
          }
          break;
        }

        case "match_ack":
        case "match-ack": {
          myAcked = true;
          safeWsSend(server, {
            protocolVersion: 2,
            type: "match_acknowledged",
            matchId: currentMatchId || data.matchId,
            recipientClientId: clientId,
            recipientSessionId: sessionId,
          });

          if (env.DB && currentMatchId && currentPartnerId) {
            const now = Date.now();
            await env.DB.prepare(`
              UPDATE omegle_sessions SET room_status = 'ready', last_seen = ? WHERE client_id = ?
            `).bind(now, clientId).run();

            const partnerRow: any = await env.DB.prepare(
              "SELECT room_status FROM omegle_sessions WHERE client_id = ?"
            ).bind(currentPartnerId).first();

            if (partnerRow && (partnerRow.room_status === "ready" || partnerRow.room_status === "both_ready")) {
              await env.DB.prepare(`
                UPDATE omegle_sessions SET room_status = 'both_ready' WHERE client_id IN (?, ?)
              `).bind(clientId, currentPartnerId).run();

              await env.DB.prepare(`
                INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at)
                VALUES (?, ?, 'both_ready', '{}', ?)
              `).bind(clientId, currentPartnerId, now).run();

              if (!notifiedBothReady) {
                notifiedBothReady = true;
                safeWsSend(server, {
                  protocolVersion: 2,
                  type: "both_ready",
                  matchId: currentMatchId,
                  roomId: currentRoomId,
                  role: currentRole,
                  polite: currentRole === "responder",
                  recipientClientId: clientId,
                  recipientSessionId: sessionId,
                });
                safeWsSend(server, {
                  protocolVersion: 2,
                  type: "begin-negotiation",
                  matchId: currentMatchId,
                  roomId: currentRoomId,
                  role: currentRole,
                  polite: currentRole === "responder",
                  recipientClientId: clientId,
                  recipientSessionId: sessionId,
                });
              }
            }
          }
          break;
        }

        case "offer":
        case "answer":
        case "ice-candidate":
        case "ready":
        case "chat":
        case "typing": {
          const targetId = currentPartnerId || data.targetId;
          if (!targetId) break;

          const localPartner = fallbackPeers.get(targetId);
          if (localPartner && localPartner.ws.readyState === WebSocket.OPEN) {
            safeWsSend(localPartner.ws, {
              protocolVersion: 2,
              type: data.type,
              matchId: currentMatchId,
              roomId: currentRoomId,
              recipientClientId: targetId,
              senderClientId: clientId,
              senderSessionId: sessionId,
              sequence: data.sequence || 0,
              payload: data.payload,
              from: clientId,
            });
          } else if (env.DB) {
            await env.DB.prepare(`
              INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at)
              VALUES (?, ?, ?, ?, ?)
            `).bind(
              clientId,
              targetId,
              data.type,
              typeof data.payload === "string" ? data.payload : JSON.stringify(data.payload || {}),
              Date.now()
            ).run();
          }
          break;
        }

        case "heartbeat": {
          safeWsSend(server, {
            protocolVersion: 2,
            type: "heartbeat-ack",
            recipientClientId: clientId,
            recipientSessionId: sessionId,
            timestamp: Date.now(),
          });
          if (env.DB) {
            await env.DB.prepare("UPDATE omegle_sessions SET last_seen = ? WHERE client_id = ?").bind(Date.now(), clientId).run();
          }
          break;
        }

        case "next": {
          if (env.DB) {
            await env.DB.prepare("UPDATE omegle_sessions SET status = 'idle', partner_id = NULL WHERE client_id = ?").bind(clientId).run();
            if (currentPartnerId) {
              await env.DB.prepare("INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at) VALUES (?, ?, 'partner_left', '{}', ?)").bind(clientId, currentPartnerId, Date.now()).run();
            }
          }
          currentMatchId = null;
          currentRoomId = null;
          currentRole = null;
          currentPartnerId = null;
          notifiedMatched = false;
          notifiedBothReady = false;
          myAcked = false;
          break;
        }

        case "leave": {
          if (env.DB) {
            await env.DB.prepare("UPDATE omegle_sessions SET status = 'idle', partner_id = NULL WHERE client_id = ?").bind(clientId).run();
            if (currentPartnerId) {
              await env.DB.prepare("INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at) VALUES (?, ?, 'partner_left', '{}', ?)").bind(clientId, currentPartnerId, Date.now()).run();
            }
          }
          break;
        }
      }
    } catch {}
  });

  const cleanup = async () => {
    if (pollTimer) clearInterval(pollTimer);
    fallbackPeers.delete(clientId);
    if (env.DB) {
      try {
        await env.DB.prepare("UPDATE omegle_sessions SET status = 'idle', partner_id = NULL WHERE client_id = ?").bind(clientId).run();
        if (currentPartnerId) {
          await env.DB.prepare("INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at) VALUES (?, ?, 'partner_left', '{}', ?)").bind(clientId, currentPartnerId, Date.now()).run();
        }
        await env.DB.prepare("DELETE FROM omegle_signals WHERE to_id = ? OR from_id = ?").bind(clientId, clientId).run();
      } catch {}
    }
  };

  server.addEventListener("close", cleanup);
  server.addEventListener("error", cleanup);

  return new Response(null, { status: 101, webSocket: client });
}

function handleFallbackRoomWs(request: Request, env: Env, roomId: string): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();

  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";

  if (!fallbackRooms.has(roomId)) {
    fallbackRooms.set(roomId, new Set());
  }
  const roomSockets = fallbackRooms.get(roomId)!;
  roomSockets.add(server);

  server.send(
    JSON.stringify({
      protocolVersion: 2,
      type: "room-ready",
      roomId,
    })
  );

  let tokenClientId: string | null = url.searchParams.get("clientId") || url.searchParams.get("from") || null;
  if (!tokenClientId && token) {
    try {
      const [b64] = token.split(".");
      if (b64) {
        const decoded = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
        const parsed = JSON.parse(decoded);
        if (parsed?.clientId) {
          tokenClientId = parsed.clientId;
        }
      }
    } catch {}
  }

  let roomPollTimer: any = null;

  if (env.DB) {
    roomPollTimer = setInterval(async () => {
      if (server.readyState !== WebSocket.OPEN) {
        clearInterval(roomPollTimer);
        return;
      }
      if (!tokenClientId) return;

      try {
        const res = await env.DB.prepare(
          "SELECT id, from_id, type, payload FROM omegle_signals WHERE to_id = ? AND type = 'datachannel-message' ORDER BY id ASC LIMIT 10"
        ).bind(tokenClientId).all();

        if (res?.results && res.results.length > 0) {
          const maxId = res.results[res.results.length - 1].id;
          for (const sig of res.results as any[]) {
            let p = sig.payload;
            try { p = JSON.parse(sig.payload); } catch {}
            safeWsSend(server, {
              type: "datachannel-message",
              payload: p,
              from: sig.from_id,
            });
          }
          await env.DB.prepare("DELETE FROM omegle_signals WHERE to_id = ? AND id <= ?").bind(tokenClientId, maxId).run();
        }
      } catch {}
    }, 800);
  }

  server.addEventListener("message", async (event) => {
    const raw = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
    
    // Broadcast directly to any other socket in the room on the same isolate
    for (const ws of roomSockets) {
      if (ws !== server && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(raw);
        } catch {}
      }
    }

    // Also relay across isolates via D1 if datachannel-message
    try {
      const data = JSON.parse(raw);
      if (data.from && !tokenClientId) {
        tokenClientId = data.from;
      }
      if (data.type === "datachannel-message" && env.DB) {
        const sender = tokenClientId || data.from;
        if (sender) {
          const partnerRow: any = await env.DB.prepare(
            "SELECT partner_id FROM omegle_sessions WHERE client_id = ?"
          ).bind(sender).first();
          if (partnerRow?.partner_id) {
            await env.DB.prepare(
              "INSERT INTO omegle_signals (from_id, to_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)"
            ).bind(sender, partnerRow.partner_id, "datachannel-message", JSON.stringify(data.payload || ""), Date.now()).run();
          }
        }
      }
    } catch {}
  });

  const cleanupRoom = () => {
    if (roomPollTimer) clearInterval(roomPollTimer);
    roomSockets.delete(server);
    if (roomSockets.size === 0) {
      fallbackRooms.delete(roomId);
    } else {
      for (const ws of roomSockets) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ protocolVersion: 2, type: "partner_left", roomId }));
          } catch {}
        }
      }
    }
  };

  server.addEventListener("close", cleanupRoom);
  server.addEventListener("error", cleanupRoom);

  return new Response(null, { status: 101, webSocket: client });
}

