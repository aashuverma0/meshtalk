import { DurableObject } from "cloudflare:workers";
import { signRoomToken } from "./OmegleTokens";
import { OmegleRoom } from "./OmegleRoom";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  DOWNLOADS?: R2Bucket;
  MATCHMAKER?: DurableObjectNamespace<OmegleMatchmaker>;
  ROOM?: DurableObjectNamespace<OmegleRoom>;
  OMEGLE_MATCHMAKER: DurableObjectNamespace<OmegleMatchmaker>;
  OMEGLE_ROOM: DurableObjectNamespace<OmegleRoom>;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_KEY_API_TOKEN?: string;
  TURN_SECRET?: string;
}

export interface CoarseLocation {
  country: string;
  countryName: string;
  flag: string;
  region: string;
}

export interface OmegleLocation extends CoarseLocation {
  ip?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  postalCode?: string;
  isp?: string;
}

export interface SocketAttachment {
  clientId: string;
  sessionId: string;
  queueState: "idle" | "queued" | "matched" | "connected" | "disconnected";
  matchId: string | null;
  roomId: string | null;
  role: "initiator" | "responder" | null;
  polite: boolean;
  matchAck: boolean;
  matchAckDeadline: number;
  connectionGeneration: number;
  lastSeenAt: number;
  lastHeartbeat: number;
  queuedAt: number;
  interests: string[];
  language: string;
  countryPreference: string;
  mode: "video" | "audio" | "text";
  profile: {
    name: string;
    country: string;
    countryName: string;
    flag: string;
    region: string;
  };
}

function safeSend(ws: WebSocket, data: any): boolean {
  try {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(typeof data === "string" ? data : JSON.stringify(data));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return "🌐";
  const codePoints = countryCode
    .toUpperCase()
    .split("")
    .map((char) => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

const COUNTRY_NAMES: Record<string, string> = {
  IN: "India",
  US: "United States",
  GB: "United Kingdom",
  CA: "Canada",
  AU: "Australia",
  DE: "Germany",
  FR: "France",
  BR: "Brazil",
  JP: "Japan",
  KR: "South Korea",
  AE: "UAE",
  SG: "Singapore",
};

function getCountryName(code: string): string {
  return COUNTRY_NAMES[code.toUpperCase()] || code.toUpperCase();
}

/**
 * OmegleMatchmaker Durable Object
 * Powered by Cloudflare WebSocket Hibernation API.
 * Singleton instance bound to env.OMEGLE_MATCHMAKER.idFromName("global")
 */
export class OmegleMatchmaker extends DurableObject<Env> {
  private metricsQueueJoinFailures = 0;
  private metricsDoExceptions = 0;
  private metricsProtocolMismatches = 0;

  // Authoritative in-memory mappings
  private clientSockets = new Map<string, WebSocket>();
  private waitingQueue = new Map<string, {
    clientId: string;
    sessionId: string;
    mode: "video" | "audio" | "text";
    interests: string[];
    language: string;
    countryPreference: string;
    queuedAt: number;
  }>();
  private activeMatches = new Map<string, string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
    });
  }

  private async ensureAlarmScheduled() {
    try {
      const currentAlarm = await this.ctx.storage.getAlarm();
      if (!currentAlarm) {
        await this.ctx.storage.setAlarm(Date.now() + 5000);
      }
    } catch {}
  }

  private initSchema() {
    try {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS matches (
          match_id TEXT PRIMARY KEY,
          room_id TEXT,
          initiator_id TEXT NOT NULL,
          responder_id TEXT NOT NULL,
          status TEXT NOT NULL,
          initiator_ack INTEGER DEFAULT 0,
          responder_ack INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS blocks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          blocker_id TEXT NOT NULL,
          blocked_id TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reporter_id TEXT NOT NULL,
          reported_id TEXT NOT NULL,
          reason TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status)
      `);
      this.ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_blocks_pair ON blocks(blocker_id, blocked_id)
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS stats_counters (
          id TEXT PRIMARY KEY,
          val INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        INSERT OR IGNORE INTO stats_counters (id, val) VALUES ('total_visitors', 1)
      `);
      // Reset any previous simulated baseline to real count
      this.ctx.storage.sql.exec(`
        UPDATE stats_counters SET val = 1 WHERE id = 'total_visitors' AND val >= 48000
      `);
    } catch (err) {
      console.warn("[DO] initSchema warning:", err);
    }
  }

  getVisitorCount(): number {
    try {
      const rows = [...this.ctx.storage.sql.exec("SELECT val FROM stats_counters WHERE id = 'total_visitors'")];
      if (rows.length > 0 && typeof rows[0].val === "number") {
        return rows[0].val;
      }
    } catch {}
    return 1;
  }

  incrementVisitorCount(): number {
    try {
      const current = this.getVisitorCount();
      const updated = current + 1;
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO stats_counters (id, val) VALUES ('total_visitors', ?)", updated);
      return updated;
    } catch {
      return 1;
    }
  }

  getLiveCount(): number {
    const sockets = this.ctx.getWebSockets();
    const now = Date.now();
    let realConnected = 0;
    const seen = new Set<string>();

    for (const s of sockets) {
      try {
        const att = s.deserializeAttachment() as SocketAttachment;
        if (att && s.readyState === WebSocket.OPEN && now - att.lastHeartbeat <= 45000) {
          if (!seen.has(att.clientId)) {
            seen.add(att.clientId);
            realConnected++;
          }
        }
      } catch {}
    }

    return realConnected;
  }

  /**
   * Helper to resolve active WebSocket and attachment for a clientId
   */
  private getClientData(clientId: string): { ws: WebSocket; att: SocketAttachment } | null {
    let ws = this.clientSockets.get(clientId);
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      for (const s of this.ctx.getWebSockets()) {
        try {
          const att = s.deserializeAttachment() as SocketAttachment;
          if (att && att.clientId === clientId && s.readyState === WebSocket.OPEN) {
            this.clientSockets.set(clientId, s);
            ws = s;
            break;
          }
        } catch {}
      }
    }
    if (!ws || ws.readyState !== WebSocket.OPEN) return null;
    try {
      const att = ws.deserializeAttachment() as SocketAttachment;
      if (!att) return null;
      return { ws, att };
    } catch {
      return null;
    }
  }

  /**
   * Authoritative targeted sender: clientId -> WebSocket
   */
  sendToClient(clientId: string, message: any): boolean {
    const data = this.getClientData(clientId);
    if (data && data.ws.readyState === WebSocket.OPEN) {
      return safeSend(data.ws, message);
    }
    return false;
  }

  /**
   * Internal method to confirm match is active from Room DO
   */
  async confirmMatchActive(matchId: string) {
    const now = Date.now();
    try {
      this.ctx.storage.sql.exec("UPDATE matches SET status = 'active', updated_at = ? WHERE match_id = ?", now, matchId);
    } catch {}
    for (const s of this.ctx.getWebSockets()) {
      try {
        const att = s.deserializeAttachment() as SocketAttachment;
        if (att && att.matchId === matchId) {
          att.matchAck = true;
          s.serializeAttachment(att);
        }
      } catch {}
    }
  }

  /**
   * Handle WebSocket Upgrade Request
   */
  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/internal/match-active") {
        const matchId = url.searchParams.get("matchId");
        if (matchId) await this.confirmMatchActive(matchId);
        return new Response("OK", { status: 200 });
      }

      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server, ["global"]);

      const country = request.headers.get("cf-ipcountry") || "US";
      const region = request.headers.get("cf-region") || "";
      const flag = getFlagEmoji(country);

      // Assigned strictly once per matchmaking WebSocket connection
      const clientId = crypto.randomUUID();
      const sessionId = crypto.randomUUID();

      const initialAttachment: SocketAttachment = {
        clientId,
        sessionId,
        queueState: "idle",
        matchId: null,
        roomId: null,
        role: null,
        polite: false,
        matchAck: false,
        matchAckDeadline: 0,
        connectionGeneration: 1,
        lastSeenAt: Date.now(),
        lastHeartbeat: Date.now(),
        queuedAt: 0,
        interests: [],
        language: "any",
        countryPreference: "any",
        mode: "video",
        profile: {
          name: "Stranger",
          country,
          countryName: getCountryName(country),
          flag,
          region,
        },
      };

      server.serializeAttachment(initialAttachment);
      this.clientSockets.set(clientId, server);
      this.ensureAlarmScheduled().catch(() => {});

      // Send welcome payload with assigned identifiers strictly to caller
      this.sendToClient(clientId, {
        protocolVersion: 2,
        type: "welcome",
        clientId,
        sessionId,
        recipientClientId: clientId,
        recipientSessionId: sessionId,
        availablePartners: this.getWaitingCount(clientId),
        liveUsers: this.getLiveCount(),
        totalOnline: this.getLiveCount(),
      });

      this.broadcastWaitingStats();

      return new Response(null, { status: 101, webSocket: client });
    } catch (err: any) {
      const excName = err?.name || "Error";
      const excMsg = err?.message || String(err);
      console.error(
        `[Upgrade Failure] route=/api/omegle/ws deploymentId=production doClass=Matchmaker exceptionName=${excName} exceptionMessage="${excMsg}"`
      );
      this.metricsDoExceptions++;
      return new Response(
        JSON.stringify({ error: "DO_EXCEPTION", message: "Matchmaker internal error" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  /**
   * Cloudflare WebSocket Hibernation: webSocketMessage handler
   */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    let data: any;
    try {
      const text = typeof message === "string" ? message : new TextDecoder().decode(message);
      data = JSON.parse(text);
    } catch {
      return;
    }

    let att: SocketAttachment;
    try {
      att = ws.deserializeAttachment() as SocketAttachment;
      if (!att) return;
    } catch {
      return;
    }

    const now = Date.now();
    att.lastHeartbeat = now;
    this.clientSockets.set(att.clientId, ws);

    const msgType = data.type;

    switch (msgType) {
      case "join": {
        // 2. Remove any duplicate queue entry for that session
        this.waitingQueue.delete(att.sessionId);

        // 3. Reject join if client already has an active match
        if (this.activeMatches.has(att.clientId)) {
          this.sendToClient(att.clientId, {
            protocolVersion: 2,
            type: "error",
            recipientClientId: att.clientId,
            recipientSessionId: att.sessionId,
            message: "Client already in active match. Send 'next' or 'leave' first.",
          });
          return;
        }

        // Idempotent: Update profile and queue preferences
        if (data.name && typeof data.name === "string") {
          att.profile.name = data.name.trim().slice(0, 24) || "Stranger";
        }
        if (Array.isArray(data.interests)) {
          att.interests = data.interests.map((s: string) => String(s).trim().toLowerCase().slice(0, 30)).slice(0, 10);
        }
        if (data.language && typeof data.language === "string") {
          att.language = data.language.slice(0, 10);
        }
        if (data.countryPreference && typeof data.countryPreference === "string") {
          att.countryPreference = data.countryPreference.slice(0, 10);
        }
        if (data.mode === "text" || data.mode === "video" || data.mode === "audio") {
          att.mode = data.mode;
        }

        att.queueState = "queued";
        att.queuedAt = now;
        att.matchAck = false;
        ws.serializeAttachment(att);

        // Add to ordered waiting queue (Map keyed by sessionId)
        this.waitingQueue.set(att.sessionId, {
          clientId: att.clientId,
          sessionId: att.sessionId,
          mode: att.mode,
          interests: att.interests,
          language: att.language,
          countryPreference: att.countryPreference,
          queuedAt: now,
        });
        this.ensureAlarmScheduled().catch(() => {});

        // Immediate confirmation strictly to caller with recipient fields
        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "queue_joined",
          clientId: att.clientId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
          availablePartners: this.getWaitingCount(att.clientId),
        });

        // Drain waiting queue serially & atomically across all waiting sockets
        await this.drainQueue();
        this.broadcastWaitingStats();
        break;
      }

      case "match_ack":
      case "match-ack": {
        const ackMatchId = data.matchId;
        if (!att.matchId || att.matchId !== ackMatchId) {
          this.sendToClient(att.clientId, {
            protocolVersion: 2,
            type: "error",
            recipientClientId: att.clientId,
            recipientSessionId: att.sessionId,
            message: "Stale or mismatched matchId in match-ack",
          });
          return;
        }

        att.matchAck = true;
        att.lastSeenAt = now;
        ws.serializeAttachment(att);

        const isInit = att.role === "initiator";
        const ackCol = isInit ? "initiator_ack" : "responder_ack";

        try {
          this.ctx.storage.sql.exec(
            `UPDATE matches SET ${ackCol} = 1, updated_at = ? WHERE match_id = ?`,
            now,
            att.matchId
          );
        } catch (e) {
          console.warn("[match-ack] sql update warning:", e);
        }

        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "match_acknowledged",
          matchId: att.matchId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
        });

        // NOTE: Matchmaker delegates both_ready / begin-negotiation strictly to Room DO.
        // Matchmaker does NOT emit both_ready or begin-negotiation.
        break;
      }

      case "offer":
      case "answer":
      case "ice-candidate":
      case "ready":
      case "chat":
      case "typing": {
        const signalMatchId = data.matchId;
        if (!att.matchId || att.matchId !== signalMatchId) {
          this.sendToClient(att.clientId, {
            protocolVersion: 2,
            type: "error",
            recipientClientId: att.clientId,
            recipientSessionId: att.sessionId,
            message: "Stale signal rejected: matchId does not match current match",
            matchId: signalMatchId,
          });
          return;
        }

        const partner = this.findPartnerSocket(att.matchId, att.clientId);
        if (partner) {
          this.sendToClient(partner.attachment.clientId, {
            protocolVersion: 2,
            type: msgType,
            matchId: att.matchId,
            roomId: att.roomId,
            recipientClientId: partner.attachment.clientId,
            recipientSessionId: partner.attachment.sessionId,
            senderClientId: att.clientId,
            senderSessionId: att.sessionId,
            sequence: data.sequence || 0,
            payload: data.payload,
            from: att.clientId,
          });
        } else {
          this.sendToClient(att.clientId, {
            protocolVersion: 2,
            type: "partner-left",
            matchId: att.matchId,
            roomId: att.roomId,
            recipientClientId: att.clientId,
            recipientSessionId: att.sessionId,
            reason: "partner_disconnected",
          });
        }
        break;
      }

      case "next": {
        const currentMatchId = att.matchId;
        if (currentMatchId) {
          this.endMatch(currentMatchId, att.clientId, "next");
        }

        att.queueState = "queued";
        att.matchId = null;
        att.roomId = null;
        att.role = null;
        att.matchAck = false;
        att.queuedAt = now;
        ws.serializeAttachment(att);

        this.waitingQueue.delete(att.sessionId);
        this.waitingQueue.set(att.sessionId, {
          clientId: att.clientId,
          sessionId: att.sessionId,
          mode: att.mode,
          interests: att.interests,
          language: att.language,
          countryPreference: att.countryPreference,
          queuedAt: now,
        });

        // Return requeued acknowledgement to the Next user
        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "requeued",
          clientId: att.clientId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
          availablePartners: this.getWaitingCount(att.clientId),
        });

        await this.drainQueue();
        this.broadcastWaitingStats();
        break;
      }

      case "leave": {
        const currentMatchId = att.matchId;
        if (currentMatchId) {
          this.endMatch(currentMatchId, att.clientId, "leave");
        }

        this.waitingQueue.delete(att.sessionId);
        this.activeMatches.delete(att.clientId);

        att.queueState = "idle";
        att.matchId = null;
        att.roomId = null;
        att.role = null;
        att.matchAck = false;
        ws.serializeAttachment(att);

        this.broadcastWaitingStats();
        break;
      }

      case "report": {
        const reportedMatchId = data.matchId || att.matchId;
        const reason = String(data.reason || "unspecified").slice(0, 100);

        if (reportedMatchId) {
          const partner = this.findPartnerSocket(reportedMatchId, att.clientId);
          if (partner) {
            try {
              this.ctx.storage.sql.exec(
                "INSERT INTO reports (reporter_id, reported_id, reason, created_at) VALUES (?, ?, ?, ?)",
                att.clientId,
                partner.attachment.clientId,
                reason,
                now
              );
            } catch {}
          }
          this.endMatch(reportedMatchId, att.clientId, "reported");
        }

        att.queueState = "queued";
        att.matchId = null;
        att.roomId = null;
        att.role = null;
        att.matchAck = false;
        att.queuedAt = now;
        ws.serializeAttachment(att);

        this.waitingQueue.delete(att.sessionId);
        this.waitingQueue.set(att.sessionId, {
          clientId: att.clientId,
          sessionId: att.sessionId,
          mode: att.mode,
          interests: att.interests,
          language: att.language,
          countryPreference: att.countryPreference,
          queuedAt: now,
        });

        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "requeued",
          clientId: att.clientId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
          availablePartners: this.getWaitingCount(att.clientId),
        });

        await this.drainQueue();
        this.broadcastWaitingStats();
        break;
      }

      case "block": {
        const blockedMatchId = data.matchId || att.matchId;
        if (blockedMatchId) {
          const partner = this.findPartnerSocket(blockedMatchId, att.clientId);
          if (partner) {
            try {
              this.ctx.storage.sql.exec(
                "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)",
                att.clientId,
                partner.attachment.clientId,
                now
              );
            } catch {}
          }
          this.endMatch(blockedMatchId, att.clientId, "blocked");
        }

        att.queueState = "queued";
        att.matchId = null;
        att.roomId = null;
        att.role = null;
        att.matchAck = false;
        att.queuedAt = now;
        ws.serializeAttachment(att);

        this.waitingQueue.delete(att.sessionId);
        this.waitingQueue.set(att.sessionId, {
          clientId: att.clientId,
          sessionId: att.sessionId,
          mode: att.mode,
          interests: att.interests,
          language: att.language,
          countryPreference: att.countryPreference,
          queuedAt: now,
        });

        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "requeued",
          clientId: att.clientId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
          availablePartners: this.getWaitingCount(att.clientId),
        });

        await this.drainQueue();
        this.broadcastWaitingStats();
        break;
      }

      case "heartbeat": {
        att.lastHeartbeat = now;
        ws.serializeAttachment(att);
        this.sendToClient(att.clientId, {
          protocolVersion: 2,
          type: "heartbeat-ack",
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
          timestamp: now,
        });
        break;
      }
    }
  }

  /**
   * Cloudflare WebSocket Hibernation: webSocketClose handler
   */
  async webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean) {
    this.handleSocketTermination(ws);
  }

  /**
   * Cloudflare WebSocket Hibernation: webSocketError handler
   */
  async webSocketError(ws: WebSocket, _error: unknown) {
    this.handleSocketTermination(ws);
  }

  /**
   * Clean up terminated socket and inform partner
   */
  private handleSocketTermination(ws: WebSocket) {
    try {
      const att = ws.deserializeAttachment() as SocketAttachment;
      if (!att) return;

      this.clientSockets.delete(att.clientId);
      this.waitingQueue.delete(att.sessionId);
      this.activeMatches.delete(att.clientId);

      if (att.matchId) {
        this.endMatch(att.matchId, att.clientId, "disconnected");
      }
    } catch {}
    this.broadcastWaitingStats();
  }

  /**
   * End an active match and safely inform / requeue the surviving partner
   */
  private endMatch(matchId: string, leavingClientId: string, reason: string) {
    const now = Date.now();
    try {
      this.ctx.storage.sql.exec(
        "UPDATE matches SET status = 'ended', updated_at = ? WHERE match_id = ?",
        now,
        matchId
      );
    } catch {}

    this.activeMatches.delete(leavingClientId);

    const partner = this.findPartnerSocket(matchId, leavingClientId);
    if (partner) {
      this.activeMatches.delete(partner.attachment.clientId);

      this.sendToClient(partner.attachment.clientId, {
        protocolVersion: 2,
        type: "partner_left",
        matchId,
        roomId: partner.attachment.roomId,
        recipientClientId: partner.attachment.clientId,
        recipientSessionId: partner.attachment.sessionId,
        reason,
      });

      // Safely requeue partner without stopping their camera!
      partner.attachment.queueState = "queued";
      partner.attachment.matchId = null;
      partner.attachment.roomId = null;
      partner.attachment.role = null;
      partner.attachment.matchAck = false;
      partner.attachment.queuedAt = now;
      partner.socket.serializeAttachment(partner.attachment);

      this.waitingQueue.delete(partner.attachment.sessionId);
      this.waitingQueue.set(partner.attachment.sessionId, {
        clientId: partner.attachment.clientId,
        sessionId: partner.attachment.sessionId,
        mode: partner.attachment.mode,
        interests: partner.attachment.interests,
        language: partner.attachment.language,
        countryPreference: partner.attachment.countryPreference,
        queuedAt: now,
      });

      const available = this.getWaitingCount(partner.attachment.clientId);
      this.sendToClient(partner.attachment.clientId, {
        protocolVersion: 2,
        type: "requeued",
        clientId: partner.attachment.clientId,
        recipientClientId: partner.attachment.clientId,
        recipientSessionId: partner.attachment.sessionId,
        availablePartners: available,
      });

      // Automatically search for a new partner for the survivor
      this.drainQueue();
    }
  }

  /**
   * Core Serial & Atomic Multi-User Queue Draining Engine
   */
  private async drainQueue() {
    const now = Date.now();

    // Remove disconnected/stale candidates
    for (const [sessionId, entry] of this.waitingQueue.entries()) {
      const data = this.getClientData(entry.clientId);
      if (
        !data ||
        data.ws.readyState !== WebSocket.OPEN ||
        data.att.sessionId !== sessionId ||
        data.att.queueState !== "queued" ||
        now - data.att.lastHeartbeat > 45000
      ) {
        this.waitingQueue.delete(sessionId);
      }
    }

    while (this.waitingQueue.size >= 2) {
      const pair = this.findNextPair();
      if (!pair) break;

      // Atomically remove both clients from queue
      this.waitingQueue.delete(pair.peer1.att.sessionId);
      this.waitingQueue.delete(pair.peer2.att.sessionId);

      await this.executeMatch(pair.peer1, pair.peer2);
    }

    this.broadcastWaitingStats();
  }

  private isBlocked(clientA: string, clientB: string): boolean {
    try {
      const blockedRows = this.ctx.storage.sql.exec<{ count: number }>(
        "SELECT COUNT(*) as count FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)",
        clientA,
        clientB,
        clientB,
        clientA
      ).toArray();
      return blockedRows.length > 0 && blockedRows[0].count > 0;
    } catch {
      return false;
    }
  }

  /**
   * Find next compatible pair of waiting clients
   * 5. Try interest match for maximum 3 seconds
   * 6. Fall back to oldest compatible global user
   * 7. Never pair socket with itself
   */
  private findNextPair(): {
    peer1: { ws: WebSocket; att: SocketAttachment };
    peer2: { ws: WebSocket; att: SocketAttachment };
  } | null {
    const now = Date.now();
    if (this.waitingQueue.size < 2) return null;

    const entries = Array.from(this.waitingQueue.values());

    for (let i = 0; i < entries.length; i++) {
      const p1 = this.getClientData(entries[i].clientId);
      if (!p1 || p1.att.sessionId !== entries[i].sessionId || p1.att.queueState !== "queued") continue;

      const p1WaitDuration = now - p1.att.queuedAt;
      const tryInterests = p1WaitDuration <= 3000 && p1.att.interests.length > 0;

      // 5. Try interest match for maximum 3 seconds
      if (tryInterests) {
        for (let j = 0; j < entries.length; j++) {
          if (i === j) continue;
          const p2 = this.getClientData(entries[j].clientId);
          if (!p2 || p2.att.sessionId !== entries[j].sessionId || p2.att.queueState !== "queued") continue;

          // 7. Never pair a socket with itself
          if (p1.att.clientId === p2.att.clientId) continue;
          if (p1.att.sessionId === p2.att.sessionId) continue;
          if (this.isBlocked(p1.att.clientId, p2.att.clientId)) continue;

          const hasCommon = p1.att.interests.some((tag) => p2.att.interests.includes(tag));
          if (hasCommon) {
            return { peer1: p1, peer2: p2 };
          }
        }
      }

      // 6. If wait > 3s or user has no interests, fall back to oldest compatible global user
      if (p1WaitDuration > 3000 || p1.att.interests.length === 0) {
        for (let j = 0; j < entries.length; j++) {
          if (i === j) continue;
          const p2 = this.getClientData(entries[j].clientId);
          if (!p2 || p2.att.sessionId !== entries[j].sessionId || p2.att.queueState !== "queued") continue;

          // 7. Never pair a socket with itself
          if (p1.att.clientId === p2.att.clientId) continue;
          if (p1.att.sessionId === p2.att.sessionId) continue;
          if (this.isBlocked(p1.att.clientId, p2.att.clientId)) continue;

          // If p2 is still in 3s interest window and has interests, don't fall back to non-matching partner
          const p2WaitDuration = now - p2.att.queuedAt;
          if (p2WaitDuration <= 3000 && p2.att.interests.length > 0) {
            continue;
          }

          return { peer1: p1, peer2: p2 };
        }
      }
    }

    return null;
  }

  /**
   * Execute atomic match between two peers
   * 9. Mark both as matched before sending any message
   * 10. Create one matchId and one private Room Durable Object
   * 11. Send matched strictly to those exact two sockets
   */
  private async executeMatch(
    p1: { ws: WebSocket; att: SocketAttachment },
    p2: { ws: WebSocket; att: SocketAttachment }
  ) {
    const now = Date.now();
    const matchId = crypto.randomUUID();
    const roomId = `room_${matchId}`;
    const ackDeadline = now + 16000;

    // 9. Mark both as matched before sending any message
    this.activeMatches.set(p1.att.clientId, matchId);
    this.activeMatches.set(p2.att.clientId, matchId);

    // Initiator = p1 (impolite peer)
    p1.att.queueState = "matched";
    p1.att.matchId = matchId;
    p1.att.roomId = roomId;
    p1.att.role = "initiator";
    p1.att.polite = false;
    p1.att.matchAck = false;
    p1.att.matchAckDeadline = ackDeadline;
    p1.ws.serializeAttachment(p1.att);

    // Responder = p2 (polite peer)
    p2.att.queueState = "matched";
    p2.att.matchId = matchId;
    p2.att.roomId = roomId;
    p2.att.role = "responder";
    p2.att.polite = true;
    p2.att.matchAck = false;
    p2.att.matchAckDeadline = ackDeadline;
    p2.ws.serializeAttachment(p2.att);

    // 10. Persist atomic match in SQLite
    try {
      this.ctx.storage.sql.exec(
        `INSERT INTO matches (match_id, room_id, initiator_id, responder_id, status, initiator_ack, responder_ack, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending_ack', 0, 0, ?, ?)`,
        matchId,
        roomId,
        p1.att.clientId,
        p2.att.clientId,
        now,
        now
      );
    } catch (dbErr) {
      console.warn("[executeMatch] DB insert warning:", dbErr);
    }

    // Generate signed tokens bound to (clientId, sessionId, matchId, roomId, role, exp)
    const token1 = await signRoomToken({
      clientId: p1.att.clientId,
      sessionId: p1.att.sessionId,
      matchId,
      roomId,
      role: "initiator",
      exp: now + 120000,
    });

    const token2 = await signRoomToken({
      clientId: p2.att.clientId,
      sessionId: p2.att.sessionId,
      matchId,
      roomId,
      role: "responder",
      exp: now + 120000,
    });

    console.log(
      `[MATCH CREATED] Client A: ${p1.att.clientId} (${p1.att.profile.name}) + Client B: ${p2.att.clientId} (${p2.att.profile.name}) -> matchId=${matchId} roomId=${roomId}`
    );

    // 11. Emit matched event strictly to those two clients with recipient fields
    this.clientSockets.set(p1.att.clientId, p1.ws);
    this.clientSockets.set(p2.att.clientId, p2.ws);

    const sent1 = safeSend(p1.ws, {
      protocolVersion: 2,
      type: "matched",
      recipientClientId: p1.att.clientId,
      recipientSessionId: p1.att.sessionId,
      matchId,
      roomId,
      role: "initiator",
      roomToken: token1,
      partner: {
        name: p2.att.profile.name,
        country: p2.att.profile.country,
        countryName: p2.att.profile.countryName,
        region: p2.att.profile.region,
        flag: p2.att.profile.flag,
        interests: p2.att.interests,
        mode: p2.att.mode || "video",
      },
    });
    if (!sent1) {
      this.sendToClient(p1.att.clientId, {
        protocolVersion: 2,
        type: "matched",
        recipientClientId: p1.att.clientId,
        recipientSessionId: p1.att.sessionId,
        matchId,
        roomId,
        role: "initiator",
        roomToken: token1,
        partner: {
          name: p2.att.profile.name,
          country: p2.att.profile.country,
          countryName: p2.att.profile.countryName,
          region: p2.att.profile.region,
          flag: p2.att.profile.flag,
          interests: p2.att.interests,
          mode: p2.att.mode || "video",
        },
      });
    }

    const sent2 = safeSend(p2.ws, {
      protocolVersion: 2,
      type: "matched",
      recipientClientId: p2.att.clientId,
      recipientSessionId: p2.att.sessionId,
      matchId,
      roomId,
      role: "responder",
      roomToken: token2,
      partner: {
        name: p1.att.profile.name,
        country: p1.att.profile.country,
        countryName: p1.att.profile.countryName,
        region: p1.att.profile.region,
        flag: p1.att.profile.flag,
        interests: p1.att.interests,
        mode: p1.att.mode || "video",
      },
    });
    if (!sent2) {
      this.sendToClient(p2.att.clientId, {
        protocolVersion: 2,
        type: "matched",
        recipientClientId: p2.att.clientId,
        recipientSessionId: p2.att.sessionId,
        matchId,
        roomId,
        role: "responder",
        roomToken: token2,
        partner: {
          name: p1.att.profile.name,
          country: p1.att.profile.country,
          countryName: p1.att.profile.countryName,
          region: p1.att.profile.region,
          flag: p1.att.profile.flag,
          interests: p1.att.interests,
          mode: p1.att.mode || "video",
        },
      });
    }
  }

  private findPartnerSocket(matchId: string, myClientId: string): { socket: WebSocket; attachment: SocketAttachment } | null {
    const sockets = this.ctx.getWebSockets();
    for (const socket of sockets) {
      try {
        const att = socket.deserializeAttachment() as SocketAttachment;
        if (att && att.matchId === matchId && att.clientId !== myClientId && socket.readyState === WebSocket.OPEN) {
          return { socket, attachment: att };
        }
      } catch {}
    }
    return null;
  }

  /**
   * Count active waiting WebSockets (strictly excluding specified client, matched users, duplicates)
   */
  private getWaitingCount(excludeClientId?: string): number {
    const now = Date.now();
    let count = 0;
    const seenSessions = new Set<string>();

    for (const [sessionId, entry] of this.waitingQueue.entries()) {
      if (entry.clientId === excludeClientId || seenSessions.has(sessionId)) continue;
      const data = this.getClientData(entry.clientId);
      if (data && data.ws.readyState === WebSocket.OPEN && data.att.sessionId === sessionId && data.att.queueState === "queued" && now - data.att.lastHeartbeat <= 45000) {
        seenSessions.add(sessionId);
        count++;
      }
    }
    return count;
  }

  /**
   * Broadcast real live users and waiting partners count to all active sockets
   */
  private broadcastWaitingStats() {
    const liveUsers = this.getLiveCount();
    const totalWaiting = this.waitingQueue.size;
    const sockets = this.ctx.getWebSockets();

    for (const ws of sockets) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          const att = ws.deserializeAttachment() as SocketAttachment;
          const isWaiting = att && this.waitingQueue.has(att.sessionId);
          const available = Math.max(0, totalWaiting - (isWaiting ? 1 : 0));
          safeSend(ws, {
            protocolVersion: 2,
            type: "stats",
            liveUsers,
            totalOnline: liveUsers,
            availablePartners: available,
            waitingQueueLength: totalWaiting,
            recipientClientId: att?.clientId,
            recipientSessionId: att?.sessionId,
          });
        }
      } catch {}
    }
  }

  /**
   * Background Alarm
   */
  async alarm() {
    const now = Date.now();
    const sockets = this.ctx.getWebSockets();

    // If no sockets connected and waiting queue empty, do NOT reschedule alarm (prevents runaway quota usage)
    if (sockets.length === 0 && this.waitingQueue.size === 0) {
      return;
    }

    for (const socket of sockets) {
      try {
        const att = socket.deserializeAttachment() as SocketAttachment;
        if (!att) continue;

        // 1. Expire sockets without heartbeat for > 45 seconds
        if (now - att.lastHeartbeat > 45000) {
          this.waitingQueue.delete(att.sessionId);
          this.activeMatches.delete(att.clientId);
          socket.close(1000, "Heartbeat expired");
          continue;
        }

        // 2. Enforce 10-second match acknowledgement deadline
        if (att.queueState === "matched" && att.matchId && !att.matchAck) {
          if (att.matchAckDeadline && now > att.matchAckDeadline) {
            const matchId = att.matchId;
            const partner = this.findPartnerSocket(matchId, att.clientId);

            try {
              this.ctx.storage.sql.exec(
                "UPDATE matches SET status = 'cancelled', updated_at = ? WHERE match_id = ?",
                now,
                matchId
              );
            } catch {}

            this.activeMatches.delete(att.clientId);

            att.queueState = "idle";
            att.matchId = null;
            att.role = null;
            att.roomId = null;
            att.matchAck = false;
            socket.serializeAttachment(att);
            this.sendToClient(att.clientId, {
              protocolVersion: 2,
              type: "match_timeout",
              recipientClientId: att.clientId,
              recipientSessionId: att.sessionId,
              message: "Match acknowledgement timed out",
            });
            this.sendToClient(att.clientId, {
              protocolVersion: 2,
              type: "error",
              recipientClientId: att.clientId,
              recipientSessionId: att.sessionId,
              message: "Match acknowledgement timed out",
            });

            // Surviving client is safely requeued WITHOUT stopping camera!
            if (partner) {
              this.activeMatches.delete(partner.attachment.clientId);
              partner.attachment.queueState = "queued";
              partner.attachment.matchId = null;
              partner.attachment.role = null;
              partner.attachment.roomId = null;
              partner.attachment.matchAck = false;
              partner.attachment.queuedAt = now;
              partner.socket.serializeAttachment(partner.attachment);

              this.waitingQueue.delete(partner.attachment.sessionId);
              this.waitingQueue.set(partner.attachment.sessionId, {
                clientId: partner.attachment.clientId,
                sessionId: partner.attachment.sessionId,
                mode: partner.attachment.mode,
                interests: partner.attachment.interests,
                language: partner.attachment.language,
                countryPreference: partner.attachment.countryPreference,
                queuedAt: now,
              });

              const available = this.getWaitingCount(partner.attachment.clientId);
              this.sendToClient(partner.attachment.clientId, {
                protocolVersion: 2,
                type: "requeued",
                clientId: partner.attachment.clientId,
                recipientClientId: partner.attachment.clientId,
                recipientSessionId: partner.attachment.sessionId,
                availablePartners: available,
              });
            }
          }
        }
      } catch {}
    }

    // Try draining queue (covers fallback for 3s interest matches)
    await this.drainQueue();

    // Cleanup old matches (> 1 hr)
    try {
      this.ctx.storage.sql.exec("DELETE FROM matches WHERE (? - created_at) > 3600000", now);
    } catch {}

    // Reschedule next alarm in 5s only if there are active sockets or queued users
    if (this.ctx.getWebSockets().length > 0 || this.waitingQueue.size > 0) {
      await this.ctx.storage.setAlarm(now + 5000);
    }
  }

  /**
   * Block stranger and persist in Durable Object SQLite
   */
  async handleBlock(data: { clientId: string; blockedId: string }) {
    if (data.clientId && data.blockedId) {
      try {
        this.ctx.storage.sql.exec(
          "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)",
          data.clientId,
          data.blockedId,
          Date.now()
        );
      } catch (err) {
        console.warn("[DO] handleBlock insert error:", err);
      }
    }
    return { success: true };
  }

  /**
   * Report stranger, persist report & block them in SQLite
   */
  async handleReport(data: { clientId: string; reportedId: string; reason?: string }) {
    if (data.clientId && data.reportedId) {
      const now = Date.now();
      try {
        this.ctx.storage.sql.exec(
          "INSERT INTO reports (reporter_id, reported_id, reason, created_at) VALUES (?, ?, ?, ?)",
          data.clientId,
          data.reportedId,
          data.reason || "unspecified",
          now
        );
        this.ctx.storage.sql.exec(
          "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)",
          data.clientId,
          data.reportedId,
          now
        );
      } catch (err) {
        console.warn("[DO] handleReport insert error:", err);
      }
    }
    return { success: true };
  }

  /**
   * Diagnostic stats endpoint (supports filtering out querying client)
   */
  async handleStats(data?: { clientId?: string }) {
    const sockets = this.ctx.getWebSockets();
    let queued = 0;
    let matched = 0;
    let total = 0;
    const now = Date.now();
    const selfClientId = data?.clientId;
    const seen = new Set<string>();

    for (const s of sockets) {
      try {
        const att = s.deserializeAttachment() as SocketAttachment;
        if (att && s.readyState === WebSocket.OPEN && now - att.lastHeartbeat <= 45000) {
          if (!seen.has(att.clientId)) {
            seen.add(att.clientId);
            total++;
            if (selfClientId && att.clientId === selfClientId) continue;
            if (att.queueState === "queued") queued++;
            if (att.queueState === "matched") matched++;
          }
        }
      } catch {}
    }

    const liveUsers = this.getLiveCount();
    const totalVisitors = this.getVisitorCount();

    return {
      liveUsers,
      totalOnline: liveUsers,
      availablePartners: queued,
      connectedSockets: total,
      waitingQueueLength: queued,
      activeMatches: Math.floor(matched / 2),
      totalVisitors,
      timestamp: now,
    };
  }

  /**
   * Increment and/or retrieve cumulative visitor counter
   */
  async handleVisitor(data?: { inc?: boolean }) {
    let totalVisitors = this.getVisitorCount();
    if (data?.inc) {
      totalVisitors = this.incrementVisitorCount();
    }
    const liveUsers = this.getLiveCount();
    return {
      totalVisitors,
      liveUsers,
      timestamp: Date.now(),
    };
  }

  /**
   * Diagnostic inspection and optional state reset
   */
  async handleDebug(data?: { reset?: boolean }) {
    if (data?.reset) {
      try {
        this.ctx.storage.sql.exec("DELETE FROM matches");
        this.ctx.storage.sql.exec("DELETE FROM blocks");
        this.ctx.storage.sql.exec("DELETE FROM reports");
      } catch (err) {
        console.warn("[DO] handleDebug reset error:", err);
      }
    }

    const sockets = this.ctx.getWebSockets();
    const activeSockets = sockets
      .map((s) => {
        try {
          return s.deserializeAttachment() as SocketAttachment;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    let matches: any[] = [];
    try {
      matches = this.ctx.storage.sql.exec("SELECT * FROM matches ORDER BY created_at DESC LIMIT 50").toArray();
    } catch {}

    return {
      socketCount: sockets.length,
      activeSockets,
      matches,
      timestamp: Date.now(),
    };
  }

  // Backward compatibility handlers for rolling deployment
  async handleStart(_data: any) {
    return {
      clientId: crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      status: "queued",
      message: "Please upgrade to WebSocket transport at /api/omegle/socket",
      protocolVersion: 2,
    };
  }

  async handleEvents(_data: any) {
    return {
      status: "upgrade_required",
      error: "CLIENT_UPGRADE_REQUIRED",
      minimumProtocolVersion: 2,
      reloadAllowed: true,
      events: [],
    };
  }

  async handleSignal(_data: any) {
    return { success: true };
  }

  async handleDisconnect(_data: any) {
    return { success: true };
  }

  /**
   * Return aggregated matchmaking metrics
   */
  async handleMetrics() {
    const sockets = this.ctx.getWebSockets();
    let queued = 0;
    let matched = 0;
    let idle = 0;
    const now = Date.now();
    const seen = new Set<string>();

    for (const s of sockets) {
      try {
        const att = s.deserializeAttachment() as SocketAttachment;
        if (att && s.readyState === WebSocket.OPEN && now - att.lastHeartbeat <= 45000) {
          if (!seen.has(att.clientId)) {
            seen.add(att.clientId);
            if (att.queueState === "queued") queued++;
            else if (att.queueState === "matched") matched++;
            else idle++;
          }
        }
      } catch {}
    }

    return {
      activeSockets: seen.size,
      activeQueued: queued,
      activeMatched: Math.floor(matched / 2),
      activeIdle: idle,
      queueJoinFailures: this.metricsQueueJoinFailures,
      doExceptions: this.metricsDoExceptions,
      protocolMismatches: this.metricsProtocolMismatches,
      timestamp: now,
    };
  }
}

export class Matchmaker extends OmegleMatchmaker {}

