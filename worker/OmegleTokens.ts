// Token generation & verification for secure OmegleRoom connections
const SECRET = "chitchat_omegle_room_secret_key_2026_v2";

export interface RoomTokenPayload {
  clientId: string;
  sessionId: string;
  matchId: string;
  roomId: string;
  role: "initiator" | "responder";
  exp: number;
}

export async function signRoomToken(payload: RoomTokenPayload): Promise<string> {
  const enc = new TextEncoder();
  const data = JSON.stringify(payload);
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  const b64Data = btoa(data).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64Sig = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${b64Data}.${b64Sig}`;
}

export async function verifyRoomToken(token: string): Promise<RoomTokenPayload | null> {
  try {
    const [b64Data, b64Sig] = token.split(".");
    if (!b64Data || !b64Sig) return null;
    const enc = new TextEncoder();
    const rawData = atob(b64Data.replace(/-/g, "+").replace(/_/g, "/"));
    const rawSig = Uint8Array.from(atob(b64Sig.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify("HMAC", key, rawSig, enc.encode(rawData));
    if (!valid) return null;
    const payload = JSON.parse(rawData) as RoomTokenPayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
