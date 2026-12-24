// test/webrtc-signaling-test.mjs
// Automated 4-client matchmaking and signaling isolation test using native WebSocket

const BASE_WS = "ws://127.0.0.1:8787";

function createClient(clientIndex) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${BASE_WS}/api/omegle/socket`);
    let clientId = null;
    let matchData = null;
    let roomWs = null;
    let role = null;
    let beginNegotiationReceived = false;
    let receivedOffer = null;
    let receivedAnswer = null;

    ws.onopen = () => {
      // Send join
      ws.send(JSON.stringify({
        protocolVersion: 2,
        type: "join",
        interests: ["tech", "coding"],
        language: "en",
        mode: "video"
      }));
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === "welcome") {
        clientId = data.clientId;
      } else if (data.type === "matched") {
        matchData = data;
        role = data.role;
        
        // Connect to Room DO
        const token = data.roomToken || data.token;
        roomWs = new WebSocket(`${BASE_WS}/api/omegle/room/${data.roomId}?token=${encodeURIComponent(token)}`);
        
        roomWs.onopen = () => {
          // Send match-ack
          roomWs.send(JSON.stringify({
            protocolVersion: 2,
            type: "match-ack",
            matchId: data.matchId,
            roomId: data.roomId
          }));
        };

        roomWs.onmessage = (roomEvent) => {
          const roomMsg = JSON.parse(roomEvent.data);

          if (roomMsg.type === "begin-negotiation") {
            beginNegotiationReceived = true;
            if (role === "initiator") {
              // Initiator sends offer
              roomWs.send(JSON.stringify({
                protocolVersion: 2,
                type: "offer",
                matchId: matchData.matchId,
                payload: { sdp: { type: "offer", sdp: `v=0\r\no=initiator_${clientIndex} 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n` } }
              }));
              console.log(`[Client ${clientIndex}] [signal-send] type=offer matchId=${matchData.matchId}`);
            }
          } else if (roomMsg.type === "offer") {
            receivedOffer = roomMsg;
            console.log(`[Client ${clientIndex}] [signal-receive] type=offer matchId=${roomMsg.matchId}`);
            if (role === "responder") {
              // Requirement 7: Responder receives offer and replies with answer
              roomWs.send(JSON.stringify({
                protocolVersion: 2,
                type: "answer",
                matchId: matchData.matchId,
                payload: { sdp: { type: "answer", sdp: `v=0\r\no=responder_${clientIndex} 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n` } }
              }));
              console.log(`[Client ${clientIndex}] [signal-send] type=answer matchId=${matchData.matchId}`);
            }
          } else if (roomMsg.type === "answer") {
            receivedAnswer = roomMsg;
            console.log(`[Client ${clientIndex}] [signal-receive] type=answer matchId=${roomMsg.matchId}`);
          }
        };
      }
    };

    // Helper to get client state after test run
    setTimeout(() => {
      resolve({
        clientIndex,
        clientId,
        matchData,
        role,
        beginNegotiationReceived,
        receivedOffer,
        receivedAnswer,
        close: () => {
          try { ws.close(); } catch {}
          try { roomWs?.close(); } catch {}
        }
      });
    }, 3000);
  });
}

async function runTests() {
  console.log("🚀 Starting 4-Client WebRTC Signaling & Isolation Acceptance Test...");

  // Launch 4 clients simultaneously
  const clientPromises = [1, 2, 3, 4].map(idx => createClient(idx));
  const clients = await Promise.all(clientPromises);

  console.log("\n--- Client Results Summary ---");
  for (const c of clients) {
    console.log(`Client ${c.clientIndex}: clientId=${c.clientId} role=${c.role} matchId=${c.matchData?.matchId} roomId=${c.matchData?.roomId} beginNeg=${c.beginNegotiationReceived}`);
  }

  // Verification 1: All 4 clients must receive matches
  const matchedClients = clients.filter(c => c.matchData && c.matchData.matchId);
  if (matchedClients.length !== 4) {
    console.error(`❌ FAIL: Expected 4 matched clients, but got ${matchedClients.length}`);
    process.exit(1);
  }
  console.log("✅ PASS: All 4 clients received matches");

  // Verification 2: Check distinct rooms / pairs
  const roomIds = [...new Set(clients.map(c => c.matchData.roomId))];
  const matchIds = [...new Set(clients.map(c => c.matchData.matchId))];

  if (roomIds.length !== 2 || matchIds.length !== 2) {
    console.error(`❌ FAIL: Expected exactly 2 distinct rooms and matchIds, but got ${roomIds.length} rooms and ${matchIds.length} matchIds`);
    process.exit(1);
  }
  console.log(`✅ PASS: Exactly 2 isolated pairs formed (Rooms: ${roomIds.join(", ")})`);

  // Verification 3: Each pair has exactly 1 initiator and 1 responder
  for (const rid of roomIds) {
    const pair = clients.filter(c => c.matchData.roomId === rid);
    if (pair.length !== 2) {
      console.error(`❌ FAIL: Room ${rid} has ${pair.length} clients, expected 2`);
      process.exit(1);
    }
    const roles = pair.map(c => c.role).sort();
    if (roles[0] !== "initiator" || roles[1] !== "responder") {
      console.error(`❌ FAIL: Room ${rid} does not have [initiator, responder], got: ${roles.join(", ")}`);
      process.exit(1);
    }
    console.log(`✅ PASS: Room ${rid} correctly paired 1 initiator and 1 responder`);
  }

  // Verification 4: All clients received begin-negotiation
  const allBeginNeg = clients.every(c => c.beginNegotiationReceived);
  if (!allBeginNeg) {
    console.error("❌ FAIL: Not all clients received begin-negotiation");
    process.exit(1);
  }
  console.log("✅ PASS: Dual begin-negotiation reached both peers in each room");

  // Verification 5: Responder answered initiator offer with type=answer
  const responders = clients.filter(c => c.role === "responder");
  for (const resp of responders) {
    if (!resp.receivedOffer) {
      console.error(`❌ FAIL: Responder Client ${resp.clientIndex} did not receive offer!`);
      process.exit(1);
    }
  }
  const initiators = clients.filter(c => c.role === "initiator");
  for (const init of initiators) {
    if (!init.receivedAnswer) {
      console.error(`❌ FAIL: Initiator Client ${init.clientIndex} did not receive answer!`);
      process.exit(1);
    }
  }
  console.log("✅ PASS: Responder received offer and sent answer, initiator received answer in all isolated rooms");

  // Clean up
  clients.forEach(c => c.close());

  console.log("\n🎉 ALL 4-CLIENT WEBRTC SIGNALING TESTS PASSED PERFECTLY!\n");
  process.exit(0);
}

runTests().catch(err => {
  console.error("Test execution error:", err);
  process.exit(1);
});
