// Live Production Acceptance Test Suite against https://chitchatpro.buzz
const BASE_HTTP = "https://chitchatpro.buzz";
const BASE_WS = "wss://chitchatpro.buzz";

async function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`✅ PASS: ${message}`);
}

async function testHttp426() {
  console.log("\n--- TEST 1: Non-WebSocket requests return HTTP 426 in Production ---");
  const resWs = await fetch(`${BASE_HTTP}/api/omegle/ws`);
  assert(resWs.status === 426, `/api/omegle/ws returns status 426 (got ${resWs.status})`);

  const resSocket = await fetch(`${BASE_HTTP}/api/omegle/socket`);
  assert(resSocket.status === 426, `/api/omegle/socket returns status 426 (got ${resSocket.status})`);
}

function connectWs(endpoint = "/api/omegle/ws") {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE_WS}${endpoint}`);
    const timeout = setTimeout(() => reject(new Error("WS_TIMEOUT")), 8000);
    const messages = [];

    ws.onmessage = (event) => {
      try {
        messages.push(JSON.parse(event.data));
      } catch (e) {
        messages.push(event.data);
      }
    };

    ws.onopen = () => {
      clearTimeout(timeout);
      resolve({ ws, messages });
    };

    ws.onerror = (err) => {
      clearTimeout(timeout);
      reject(err);
    };
  });
}

function waitForMessage(messages, predicate, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const found = messages.find(predicate);
      if (found) {
        clearInterval(interval);
        resolve(found);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error(`Timeout waiting for message. Received: ${JSON.stringify(messages)}`));
      }
    }, 50);
  });
}

async function testWebSocketHandshake() {
  console.log("\n--- TEST 2: Production WebSocket Handshake & Welcome on canonical /api/omegle/ws ---");
  const clientA = await connectWs("/api/omegle/ws");
  assert(clientA.ws.readyState === WebSocket.OPEN, "Canonical /api/omegle/ws reaches OPEN on production");

  const welcomeA = await waitForMessage(clientA.messages, (m) => m.type === "welcome");
  assert(Boolean(welcomeA.clientId), `Received welcome with clientId: ${welcomeA.clientId}`);
  assert(Boolean(welcomeA.sessionId), `Welcome contains sessionId: ${welcomeA.sessionId}`);

  console.log("\n--- TEST 3: Production Backward compatibility on /api/omegle/socket ---");
  const clientB = await connectWs("/api/omegle/socket");
  assert(clientB.ws.readyState === WebSocket.OPEN, "Backward-compatible /api/omegle/socket reaches OPEN on production");

  const welcomeB = await waitForMessage(clientB.messages, (m) => m.type === "welcome");
  assert(Boolean(welcomeB.clientId), `Received welcome on /api/omegle/socket with clientId: ${welcomeB.clientId}`);

  clientA.ws.close();
  clientB.ws.close();
  await new Promise((r) => setTimeout(r, 500));
}

async function testPairingAndSignaling() {
  console.log("\n--- TEST 4: Two live clients join, match atomically, and exchange signaling ---");
  const client1 = await connectWs("/api/omegle/ws");
  const client2 = await connectWs("/api/omegle/ws");

  const w1 = await waitForMessage(client1.messages, (m) => m.type === "welcome");
  const w2 = await waitForMessage(client2.messages, (m) => m.type === "welcome");

  // Client 1 joins queue
  client1.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "join",
    mode: "video",
    interests: ["production-test"],
    sessionId: w1.sessionId
  }));

  const queued1 = await waitForMessage(client1.messages, (m) => m.type === "queued");
  assert(queued1.type === "queued", "Client 1 receives queued message");

  // Client 2 joins queue
  client2.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "join",
    mode: "video",
    interests: ["production-test"],
    sessionId: w2.sessionId
  }));

  // Both should receive matched with the same matchId
  const match1 = await waitForMessage(client1.messages, (m) => m.type === "matched");
  const match2 = await waitForMessage(client2.messages, (m) => m.type === "matched");

  assert(match1.matchId === match2.matchId, `Both clients matched with same matchId: ${match1.matchId}`);
  assert(match1.roomId === `room_${match1.matchId}`, `RoomId is room_\${matchId}: ${match1.roomId}`);
  assert(match1.roomId === match2.roomId, `Both receive same roomId: ${match1.roomId}`);
  assert(
    (match1.role === "initiator" && match2.role === "responder") ||
    (match1.role === "responder" && match2.role === "initiator"),
    `Roles are asymmetric: C1=${match1.role}, C2=${match2.role}`
  );
  assert(Boolean(match1.roomToken) && Boolean(match2.roomToken), "Both clients received private roomToken");

  // Now both connect to the dedicated Room DO
  console.log("\n--- TEST 5: Production Private Room DO connection and WebRTC negotiation handshake ---");
  const roomClient1 = await connectWs(`/api/omegle/room/${match1.roomId}?token=${encodeURIComponent(match1.roomToken)}`);
  const roomClient2 = await connectWs(`/api/omegle/room/${match2.roomId}?token=${encodeURIComponent(match2.roomToken)}`);

  assert(roomClient1.ws.readyState === WebSocket.OPEN, "Room Client 1 reaches OPEN in production");
  assert(roomClient2.ws.readyState === WebSocket.OPEN, "Room Client 2 reaches OPEN in production");

  // Both send match-ack
  roomClient1.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "match-ack",
    matchId: match1.matchId,
    roomId: match1.roomId
  }));

  roomClient2.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "match-ack",
    matchId: match2.matchId,
    roomId: match2.roomId
  }));

  // Both receive begin-negotiation
  const begin1 = await waitForMessage(roomClient1.messages, (m) => m.type === "begin-negotiation");
  const begin2 = await waitForMessage(roomClient2.messages, (m) => m.type === "begin-negotiation");
  assert(begin1.matchId === match1.matchId, "Client 1 received begin-negotiation");
  assert(begin2.matchId === match2.matchId, "Client 2 received begin-negotiation");

  // Initiator sends offer
  const initiator = match1.role === "initiator" ? roomClient1 : roomClient2;
  const responder = match1.role === "initiator" ? roomClient2 : roomClient1;

  initiator.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "offer",
    matchId: match1.matchId,
    roomId: match1.roomId,
    payload: { sdp: "dummy_sdp_offer" }
  }));

  const offerReceived = await waitForMessage(responder.messages, (m) => m.type === "offer");
  assert(offerReceived.payload?.sdp === "dummy_sdp_offer", "Responder received offer from initiator in production");

  // Responder sends answer
  responder.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "answer",
    matchId: match1.matchId,
    roomId: match1.roomId,
    payload: { sdp: "dummy_sdp_answer" }
  }));

  const answerReceived = await waitForMessage(initiator.messages, (m) => m.type === "answer");
  assert(answerReceived.payload?.sdp === "dummy_sdp_answer", "Initiator received answer from responder in production");

  // Exchange ICE candidate
  initiator.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "ice-candidate",
    matchId: match1.matchId,
    roomId: match1.roomId,
    payload: { candidate: { candidate: "candidate:dummy 1 UDP ..." } }
  }));

  const iceReceived = await waitForMessage(responder.messages, (m) => m.type === "ice-candidate");
  assert(iceReceived.payload?.candidate?.candidate?.includes("dummy 1"), "Responder received ICE candidate from initiator in production");

  // Test Partner Left on close
  console.log("\n--- TEST 6: Disconnect partner notifies correctly in production ---");
  roomClient1.ws.close();
  const partnerLeft = await waitForMessage(roomClient2.messages, (m) => m.type === "partner-left");
  assert(partnerLeft.type === "partner-left", "Remaining client receives partner-left notification");

  roomClient2.ws.close();
  client1.ws.close();
  client2.ws.close();
  await new Promise((r) => setTimeout(r, 500));
}

async function testFourClientsTwoIsolatedPairs() {
  console.log("\n--- TEST 7: Four clients create exactly two isolated pairs in production ---");
  const clients = await Promise.all([
    connectWs("/api/omegle/ws"),
    connectWs("/api/omegle/ws"),
    connectWs("/api/omegle/ws"),
    connectWs("/api/omegle/ws"),
  ]);

  const welcomes = await Promise.all(
    clients.map((c) => waitForMessage(c.messages, (m) => m.type === "welcome"))
  );

  // All 4 join
  clients.forEach((c, idx) => {
    c.ws.send(JSON.stringify({
      protocolVersion: 2,
      type: "join",
      mode: "video",
      sessionId: welcomes[idx].sessionId
    }));
  });

  const matches = await Promise.all(
    clients.map((c) => waitForMessage(c.messages, (m) => m.type === "matched", 10000))
  );

  const matchIds = matches.map((m) => m.matchId);
  const uniqueMatchIds = [...new Set(matchIds)];

  assert(uniqueMatchIds.length === 2, `Exactly 2 distinct pairs formed in production (got ${uniqueMatchIds.length})`);

  const counts = {};
  matchIds.forEach((id) => (counts[id] = (counts[id] || 0) + 1));
  const countsAreTwo = Object.values(counts).every((cnt) => cnt === 2);
  assert(countsAreTwo, "Every pair contains exactly 2 clients in production");

  clients.forEach((c) => c.ws.close());
  await new Promise((r) => setTimeout(r, 500));
}

async function testTwentyClientsTenIsolatedPairs() {
  console.log("\n--- TEST 8: Twenty clients create exactly ten isolated pairs in production ---");
  const clients = await Promise.all(
    Array.from({ length: 20 }, () => connectWs("/api/omegle/ws"))
  );

  const welcomes = await Promise.all(
    clients.map((c) => waitForMessage(c.messages, (m) => m.type === "welcome"))
  );

  clients.forEach((c, idx) => {
    c.ws.send(JSON.stringify({
      protocolVersion: 2,
      type: "join",
      mode: "video",
      sessionId: welcomes[idx].sessionId
    }));
  });

  const matches = await Promise.all(
    clients.map((c) => waitForMessage(c.messages, (m) => m.type === "matched", 12000))
  );

  const matchIds = matches.map((m) => m.matchId);
  const uniqueMatchIds = [...new Set(matchIds)];

  assert(uniqueMatchIds.length === 10, `Exactly 10 distinct pairs formed from 20 clients in production (got ${uniqueMatchIds.length})`);

  const counts = {};
  matchIds.forEach((id) => (counts[id] = (counts[id] || 0) + 1));
  const countsAreTwo = Object.values(counts).every((cnt) => cnt === 2);
  assert(countsAreTwo, "Every pair contains exactly 2 clients in production");

  clients.forEach((c) => c.ws.close());
  await new Promise((r) => setTimeout(r, 500));
}

async function testTextModeJoin() {
  console.log("\n--- TEST 9: Continue with Text immediately enters queued state in production ---");
  const client = await connectWs("/api/omegle/ws");
  const welcome = await waitForMessage(client.messages, (m) => m.type === "welcome");

  client.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "join",
    mode: "text",
    sessionId: welcome.sessionId
  }));

  const queued = await waitForMessage(client.messages, (m) => m.type === "queued");
  assert(queued.type === "queued", "Text-mode client receives queued state immediately in production");

  client.ws.close();
  await new Promise((r) => setTimeout(r, 500));
}

async function testPrivateEventIsolation() {
  console.log("\n--- TEST 10: Private Room Event Isolation in production (No cross-talk between pairs) ---");
  // Pair 1
  const p1A = await connectWs("/api/omegle/ws");
  const p1B = await connectWs("/api/omegle/ws");
  const w1A = await waitForMessage(p1A.messages, (m) => m.type === "welcome");
  const w1B = await waitForMessage(p1B.messages, (m) => m.type === "welcome");

  p1A.ws.send(JSON.stringify({ protocolVersion: 2, type: "join", mode: "video", sessionId: w1A.sessionId }));
  p1B.ws.send(JSON.stringify({ protocolVersion: 2, type: "join", mode: "video", sessionId: w1B.sessionId }));

  const m1A = await waitForMessage(p1A.messages, (m) => m.type === "matched");
  const m1B = await waitForMessage(p1B.messages, (m) => m.type === "matched");

  // Pair 2
  const p2A = await connectWs("/api/omegle/ws");
  const p2B = await connectWs("/api/omegle/ws");
  const w2A = await waitForMessage(p2A.messages, (m) => m.type === "welcome");
  const w2B = await waitForMessage(p2B.messages, (m) => m.type === "welcome");

  p2A.ws.send(JSON.stringify({ protocolVersion: 2, type: "join", mode: "video", sessionId: w2A.sessionId }));
  p2B.ws.send(JSON.stringify({ protocolVersion: 2, type: "join", mode: "video", sessionId: w2B.sessionId }));

  const m2A = await waitForMessage(p2A.messages, (m) => m.type === "matched");
  const m2B = await waitForMessage(p2B.messages, (m) => m.type === "matched");

  assert(m1A.roomId !== m2A.roomId, `Pairs have different roomIds: ${m1A.roomId} vs ${m2A.roomId}`);

  // Connect private room for Pair 1
  const r1A = await connectWs(`/api/omegle/room/${m1A.roomId}?token=${encodeURIComponent(m1A.roomToken)}`);
  const r1B = await connectWs(`/api/omegle/room/${m1B.roomId}?token=${encodeURIComponent(m1B.roomToken)}`);

  // Connect private room for Pair 2
  const r2A = await connectWs(`/api/omegle/room/${m2A.roomId}?token=${encodeURIComponent(m2A.roomToken)}`);
  const r2B = await connectWs(`/api/omegle/room/${m2B.roomId}?token=${encodeURIComponent(m2B.roomToken)}`);

  // Send unique message in Pair 1
  r1A.ws.send(JSON.stringify({
    protocolVersion: 2,
    type: "chat",
    matchId: m1A.matchId,
    roomId: m1A.roomId,
    payload: { text: "SECRET_PRODUCTION_PAIR_1" }
  }));

  // Pair 1 B must receive it
  const r1BMsg = await waitForMessage(r1B.messages, (m) => m.payload?.text === "SECRET_PRODUCTION_PAIR_1");
  assert(r1BMsg.payload?.text === "SECRET_PRODUCTION_PAIR_1", "Pair 1 Partner received private message in production");

  // Pair 2 must NOT receive it
  const leakedToP2A = r2A.messages.find((m) => m.payload?.text === "SECRET_PRODUCTION_PAIR_1");
  const leakedToP2B = r2B.messages.find((m) => m.payload?.text === "SECRET_PRODUCTION_PAIR_1");
  assert(!leakedToP2A && !leakedToP2B, "Zero leakage of private room messages to other pairs in production");

  [p1A, p1B, p2A, p2B, r1A, r1B, r2A, r2B].forEach((c) => c.ws.close());
  await new Promise((r) => setTimeout(r, 500));
}

async function runAll() {
  try {
    await testHttp426();
    await testWebSocketHandshake();
    await testPairingAndSignaling();
    await testFourClientsTwoIsolatedPairs();
    await testTwentyClientsTenIsolatedPairs();
    await testTextModeJoin();
    await testPrivateEventIsolation();
    console.log("\n=======================================================");
    console.log("🎉 ALL REAL PRODUCTION (chitchatpro.buzz) TESTS PASSED!");
    console.log("=======================================================\n");
    process.exit(0);
  } catch (err) {
    console.error("Test execution error:", err);
    process.exit(1);
  }
}

runAll();
