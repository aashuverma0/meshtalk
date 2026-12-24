import { DurableObject } from "cloudflare:workers";
import { verifyRoomToken, RoomTokenPayload } from "./OmegleTokens";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  MATCHMAKER?: DurableObjectNamespace<any>;
  ROOM?: DurableObjectNamespace<OmegleRoom>;
  OMEGLE_MATCHMAKER: DurableObjectNamespace<any>;
  OMEGLE_ROOM: DurableObjectNamespace<OmegleRoom>;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_KEY_API_TOKEN?: string;
  TURN_SECRET?: string;
}

export interface RoomSocketAttachment {
  clientId: string;
  sessionId: string;
  matchId: string;
  roomId: string;
  role: "initiator" | "responder";
  matchAck: boolean;
  matchAckDeadline: number;
  lastHeartbeat: number;
  joinedAt: number;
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

/**
 * OmegleRoom Durable Object
 * Manages one private 1-on-1 WebRTC signaling room between exactly two matched peers.
 * Uses Cloudflare WebSocket Hibernation API for zero idle costs.
 */
export class OmegleRoom extends DurableObject<Env> {
  // Authoritative in-memory mapping: clientId -> exact WebSocket connection
  private clientSockets = new Map<string, WebSocket>();
  private acks = new Set<string>();
  private negotiationStarted = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
    });
  }

  private initSchema() {
    try {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          room_id TEXT PRIMARY KEY,
          match_id TEXT NOT NULL,
          initiator_id TEXT,
          responder_id TEXT,
          initiator_session_id TEXT,
          responder_session_id TEXT,
          status TEXT NOT NULL,
          initiator_ack INTEGER DEFAULT 0,
          responder_ack INTEGER DEFAULT 0,
          negotiation_started INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      try {
        this.ctx.storage.sql.exec("ALTER TABLE room_meta ADD COLUMN negotiation_started INTEGER DEFAULT 0");
      } catch {}
      try {
        this.ctx.storage.sql.exec("ALTER TABLE room_meta ADD COLUMN initiator_session_id TEXT");
      } catch {}
      try {
        this.ctx.storage.sql.exec("ALTER TABLE room_meta ADD COLUMN responder_session_id TEXT");
      } catch {}
    } catch (e) {
      console.warn("[OmegleRoom] initSchema warning:", e);
    }
  }

  /**
   * Authoritative targeted sender: clientId -> WebSocket
   */
  sendToClient(clientId: string, message: any): boolean {
    let ws = this.clientSockets.get(clientId);
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      for (const s of this.ctx.getWebSockets()) {
        try {
          const att = s.deserializeAttachment() as RoomSocketAttachment;
          if (att && att.clientId === clientId && s.readyState === WebSocket.OPEN) {
            this.clientSockets.set(clientId, s);
            ws = s;
            break;
          }
        } catch {}
      }
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      return safeSend(ws, message);
    }
    return false;
  }

  /**
   * Handle incoming WebSocket connection to /api/omegle/room/{roomId}?token={signedToken}
   */
  async fetch(request: Request): Promise<Response> {
    const jsonHeaders = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    };

    try {
      const url = new URL(request.url);

      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response(JSON.stringify({ error: "Expected WebSocket Upgrade" }), { status: 426, headers: jsonHeaders });
      }

      const token = url.searchParams.get("token");
      if (!token) {
        return new Response(JSON.stringify({ error: "Missing room token" }), { status: 401, headers: jsonHeaders });
      }

      const payload: RoomTokenPayload | null = await verifyRoomToken(token);
      if (!payload) {
        return new Response(JSON.stringify({ error: "Invalid or expired room token" }), { status: 403, headers: jsonHeaders });
      }

      const roomId = url.pathname.replace("/api/omegle/room/", "").split("?")[0];
      if (payload.roomId !== roomId) {
        return new Response(JSON.stringify({ error: "Token roomId mismatch" }), { status: 403, headers: jsonHeaders });
      }

      const now = Date.now();

      // Enforce strict 2-peer authorization bound to exact matchId & clientIds
      const roomRows = this.ctx.storage.sql.exec<{
        room_id: string;
        match_id: string;
        initiator_id: string | null;
        responder_id: string | null;
        initiator_session_id: string | null;
        responder_session_id: string | null;
        status: string;
        negotiation_started: number;
      }>("SELECT * FROM room_meta WHERE room_id = ?", roomId).toArray();

      if (roomRows.length === 0) {
        // First participant in this room DO: initialize metadata
        const initId = payload.role === "initiator" ? payload.clientId : null;
        const respId = payload.role === "responder" ? payload.clientId : null;
        const initSession = payload.role === "initiator" ? payload.sessionId : null;
        const respSession = payload.role === "responder" ? payload.sessionId : null;
        this.ctx.storage.sql.exec(
          `INSERT INTO room_meta (room_id, match_id, initiator_id, responder_id, initiator_session_id, responder_session_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          roomId,
          payload.matchId,
          initId,
          respId,
          initSession,
          respSession,
          now,
          now
        );
      } else {
        const meta = roomRows[0];
        if (meta.negotiation_started === 1) {
          this.negotiationStarted = true;
        }

        // Must belong to the exact matchId
        if (meta.match_id !== payload.matchId) {
          return new Response(JSON.stringify({ error: "Match mismatch for this room" }), { status: 403, headers: jsonHeaders });
        }

        // Must match authorized participant slots
        if (payload.role === "initiator") {
          if (meta.initiator_id && meta.initiator_id !== payload.clientId) {
            return new Response(JSON.stringify({ error: "Unauthorized initiator" }), { status: 403, headers: jsonHeaders });
          }
          if (!meta.initiator_id || !meta.initiator_session_id) {
            this.ctx.storage.sql.exec(
              "UPDATE room_meta SET initiator_id = ?, initiator_session_id = ?, updated_at = ? WHERE room_id = ?",
              payload.clientId,
              payload.sessionId,
              now,
              roomId
            );
          }
        } else if (payload.role === "responder") {
          if (meta.responder_id && meta.responder_id !== payload.clientId) {
            return new Response(JSON.stringify({ error: "Unauthorized responder" }), { status: 403, headers: jsonHeaders });
          }
          if (!meta.responder_id || !meta.responder_session_id) {
            this.ctx.storage.sql.exec(
              "UPDATE room_meta SET responder_id = ?, responder_session_id = ?, updated_at = ? WHERE room_id = ?",
              payload.clientId,
              payload.sessionId,
              now,
              roomId
            );
          }
        }
      }

      // Verify room capacity: strictly 2 participants max
      const existingSockets = this.ctx.getWebSockets();
      let activeParticipants = 0;
      for (const ws of existingSockets) {
        try {
          const att = ws.deserializeAttachment() as RoomSocketAttachment;
          if (att && att.clientId !== payload.clientId && ws.readyState === WebSocket.OPEN) {
            activeParticipants++;
          }
        } catch {}
      }

      if (activeParticipants >= 2) {
        return new Response(JSON.stringify({ error: "Room full" }), { status: 409, headers: jsonHeaders });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server);

      const attachment: RoomSocketAttachment = {
        clientId: payload.clientId,
        sessionId: payload.sessionId,
        matchId: payload.matchId,
        roomId: payload.roomId,
        role: payload.role,
        matchAck: false,
        matchAckDeadline: now + 15000, // 15s acknowledgment deadline
        lastHeartbeat: now,
        joinedAt: now,
      };

      server.serializeAttachment(attachment);
      this.clientSockets.set(payload.clientId, server);
      await this.ensureAlarmScheduled();

      // Send room-ready confirmation strictly to connecting client
      safeSend(server, {
        protocolVersion: 2,
        type: "room-ready",
        roomId: payload.roomId,
        matchId: payload.matchId,
        role: payload.role,
        recipientClientId: payload.clientId,
        recipientSessionId: payload.sessionId,
      });

      return new Response(null, { status: 101, webSocket: client });
    } catch (err: any) {
      return new Response(
        JSON.stringify({ error: "ROOM_ERROR", message: "Failed to establish room connection" }),
        { status: 500, headers: jsonHeaders }
      );
    }
  }

  /**
   * Cloudflare WebSocket Hibernation: webSocketMessage handler
   */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      console.log("[room] message rejected: invalid JSON");
      return;
    }

    let att: RoomSocketAttachment;
    try {
      att = ws.deserializeAttachment() as RoomSocketAttachment;
      if (!att) return;
    } catch {
      return;
    }

    const now = Date.now();
    att.lastHeartbeat = now;
    this.clientSockets.set(att.clientId, ws);

    const msgType = data.type;

    // Validate allowed message types
    const allowedTypes = [
      "match_ack",
      "match-ack",
      "offer",
      "answer",
      "ice-candidate",
      "chat",
      "typing",
      "heartbeat",
      "next",
      "leave",
    ];
    if (!allowedTypes.includes(msgType)) {
      console.log(`[room] message rejected: unsupported type ${msgType}`);
      return;
    }

    // Validate roomId and matchId if provided in payload
    if (data.roomId && data.roomId !== att.roomId) {
      console.log("[room] message rejected: roomId mismatch");
      return;
    }
    if (data.matchId && data.matchId !== att.matchId) {
      console.log("[room] message rejected: matchId mismatch");
      return;
    }
    if (data.senderSessionId && data.senderSessionId !== att.sessionId) {
      console.log("[room] message rejected: senderSessionId mismatch");
      return;
    }

    switch (msgType) {
      case "match_ack":
      case "match-ack": {
        att.matchAck = true;
        ws.serializeAttachment(att);
        this.acks.add(att.sessionId);

        const isInit = att.role === "initiator";
        const ackCol = isInit ? "initiator_ack" : "responder_ack";
        try {
          this.ctx.storage.sql.exec(
            `UPDATE room_meta SET ${ackCol} = 1, updated_at = ? WHERE room_id = ?`,
            now,
            att.roomId
          );
        } catch {}

        safeSend(ws, {
          protocolVersion: 2,
          type: "match_acknowledged",
          matchId: att.matchId,
          roomId: att.roomId,
          recipientClientId: att.clientId,
          recipientSessionId: att.sessionId,
        });

        // Check if both peers have acknowledged
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        let otherAtt: RoomSocketAttachment | null = null;
        if (otherWs) {
          try {
            otherAtt = otherWs.deserializeAttachment() as RoomSocketAttachment;
          } catch {}
        }

        // Check DB for negotiationStarted if not set in memory
        if (!this.negotiationStarted) {
          try {
            const meta = this.ctx.storage.sql
              .exec<{ negotiation_started: number }>(
                "SELECT negotiation_started FROM room_meta WHERE room_id = ?",
                att.roomId
              )
              .toArray()[0];
            if (meta?.negotiation_started === 1) {
              this.negotiationStarted = true;
            }
          } catch {}
        }

        // Emit both_ready strictly ONCE when both peers are confirmed ready
        if (!this.negotiationStarted && otherWs && otherAtt && (otherAtt.matchAck || this.acks.has(otherAtt.sessionId))) {
          this.negotiationStarted = true;
          try {
            this.ctx.storage.sql.exec(
              "UPDATE room_meta SET negotiation_started = 1, updated_at = ? WHERE room_id = ?",
              now,
              att.roomId
            );
          } catch {}

          const initWs = att.role === "initiator" ? ws : otherWs;
          const initAtt = att.role === "initiator" ? att : otherAtt;
          const respWs = att.role === "responder" ? ws : otherWs;
          const respAtt = att.role === "responder" ? att : otherAtt;

          safeSend(initWs, {
            protocolVersion: 2,
            type: "both_ready",
            matchId: att.matchId,
            roomId: att.roomId,
            role: "initiator",
            polite: false,
            recipientClientId: initAtt.clientId,
            recipientSessionId: initAtt.sessionId,
          });

          safeSend(respWs, {
            protocolVersion: 2,
            type: "both_ready",
            matchId: att.matchId,
            roomId: att.roomId,
            role: "responder",
            polite: true,
            recipientClientId: respAtt.clientId,
            recipientSessionId: respAtt.sessionId,
          });

          // Internal notification to Matchmaker DO: mark match active
          try {
            const mmNamespace = this.env.MATCHMAKER || this.env.OMEGLE_MATCHMAKER;
            if (mmNamespace) {
              const mmStub = mmNamespace.get(mmNamespace.idFromName("global-v1"));
              mmStub.fetch("http://internal/internal/match-active?matchId=" + encodeURIComponent(att.matchId)).catch(() => {});
            }
          } catch (e) {
            console.warn("[room] Failed to notify matchmaker of active match:", e);
          }
        }
        break;
      }

      case "offer": {
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        if (!otherWs) {
          console.log("[room] message rejected: partner not connected for offer");
          return;
        }
        console.log(`[room] offer received from ${att.role}`);
        otherWs.send(text);
        console.log("[room] offer forwarded to responder");
        break;
      }

      case "answer": {
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        if (!otherWs) {
          console.log("[room] message rejected: partner not connected for answer");
          return;
        }
        console.log(`[room] answer received from ${att.role}`);
        otherWs.send(text);
        console.log("[room] answer forwarded to initiator");
        break;
      }

      case "ice-candidate": {
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        if (!otherWs) {
          console.log("[room] message rejected: partner not connected for ice-candidate");
          return;
        }
        otherWs.send(text);
        console.log("[room] ICE forwarded");
        break;
      }

      case "chat":
      case "typing": {
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        if (otherWs) {
          otherWs.send(text);
        }
        break;
      }

      case "next":
      case "leave": {
        const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
        if (otherWs) {
          let otherAtt: RoomSocketAttachment | null = null;
          try {
            otherAtt = otherWs.deserializeAttachment() as RoomSocketAttachment;
          } catch {}
          safeSend(otherWs, {
            protocolVersion: 2,
            type: "partner_left",
            roomId: att.roomId,
            matchId: att.matchId,
            recipientClientId: otherAtt?.clientId,
            recipientSessionId: otherAtt?.sessionId,
            reason: msgType,
          });
        }
        this.clientSockets.delete(att.clientId);
        ws.close(1000, msgType);
        break;
      }

      case "heartbeat": {
        att.lastHeartbeat = now;
        ws.serializeAttachment(att);
        safeSend(ws, {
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

  async webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean) {
    this.handleSocketDisconnection(ws, "disconnected");
  }

  async webSocketError(ws: WebSocket, _error: unknown) {
    this.handleSocketDisconnection(ws, "error");
  }

  private handleSocketDisconnection(ws: WebSocket, reason: string) {
    try {
      const att = ws.deserializeAttachment() as RoomSocketAttachment;
      if (!att) return;
      this.clientSockets.delete(att.clientId);
      this.acks.delete(att.sessionId);
      const otherWs = this.ctx.getWebSockets().find((s) => s !== ws && s.readyState === WebSocket.OPEN);
      if (otherWs) {
        let otherAtt: RoomSocketAttachment | null = null;
        try {
          otherAtt = otherWs.deserializeAttachment() as RoomSocketAttachment;
        } catch {}
        safeSend(otherWs, {
          protocolVersion: 2,
          type: "partner_left",
          roomId: att.roomId,
          matchId: att.matchId,
          recipientClientId: otherAtt?.clientId,
          recipientSessionId: otherAtt?.sessionId,
          reason,
        });
      }
    } catch {}
  }

  private async ensureAlarmScheduled() {
    try {
      const currentAlarm = await this.ctx.storage.getAlarm();
      if (!currentAlarm) {
        await this.ctx.storage.setAlarm(Date.now() + 5000);
      }
    } catch {}
  }

  /**
   * Periodic Alarm: Heartbeat expiration & 15s match-ack deadline
   */
  async alarm() {
    const now = Date.now();
    const sockets = this.ctx.getWebSockets();

    if (sockets.length === 0) {
      return;
    }

    for (const s of sockets) {
      try {
        const att = s.deserializeAttachment() as RoomSocketAttachment;
        if (!att) continue;

        // 1. Heartbeat timeout (45s)
        if (now - att.lastHeartbeat > 45000) {
          this.clientSockets.delete(att.clientId);
          this.acks.delete(att.sessionId);
          s.close(1000, "Heartbeat expired");
          continue;
        }

        // 2. 15-second match-ack deadline check
        if (!this.negotiationStarted && !att.matchAck && att.matchAckDeadline && now > att.matchAckDeadline) {
          safeSend(s, {
            protocolVersion: 2,
            type: "match_timeout",
            recipientClientId: att.clientId,
            recipientSessionId: att.sessionId,
            message: "Match acknowledgement timed out",
          });
          this.clientSockets.delete(att.clientId);
          this.acks.delete(att.sessionId);
          s.close(1000, "Match ack timeout");

          const otherWs = this.ctx.getWebSockets().find((other) => other !== s && other.readyState === WebSocket.OPEN);
          if (otherWs) {
            let otherAtt: RoomSocketAttachment | null = null;
            try {
              otherAtt = otherWs.deserializeAttachment() as RoomSocketAttachment;
            } catch {}
            safeSend(otherWs, {
              protocolVersion: 2,
              type: "partner_left",
              roomId: att.roomId,
              matchId: att.matchId,
              recipientClientId: otherAtt?.clientId,
              recipientSessionId: otherAtt?.sessionId,
              reason: "partner_ack_timeout",
            });
          }
        }
      } catch {}
    }

    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(now + 5000);
    }
  }
}

export class Room extends OmegleRoom {}

