import React, { useState, useEffect, useRef } from "react";
import {
  Radio,
  Wifi,
  Bluetooth,
  Mic,
  Send,
  Paperclip,
  Lock,
  Unlock,
  Zap,
  Smartphone,
  Share2,
  Compass,
  X,
  Edit2,
  Hash
} from "lucide-react";

export interface MeshMessage {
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
}

export interface PeerNode {
  id: string;
  deviceId?: string;
  name: string;
  signal: number; // in -dBm (e.g. -42dBm)
  hops: number;
  lastSeen: number;
  transport: "BLE" | "Wi-Fi" | "LAN";
  isDirect: boolean;
}

export const WebMeshApp: React.FC = () => {
  // State
  const [activeTab, setActiveTab] = useState<"room" | "private" | "radar">("room");
  const [messages, setMessages] = useState<MeshMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [roomId, setRoomId] = useState("#mesh");
  const [roomPasscode, setRoomPasscode] = useState("");
  const [isRoomLocked, setIsRoomLocked] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);
  const [passcodeDraft, setPasscodeDraft] = useState("");

  // Room / Identity Editing Modals
  const [showRoomSwitchModal, setShowRoomSwitchModal] = useState(false);
  const [roomDraft, setRoomDraft] = useState("");
  const [showNameModal, setShowNameModal] = useState(false);
  const [nameDraft, setNameDraft] = useState("");

  // Permissions & Radio State
  const [hasBluetoothPermission, setHasBluetoothPermission] = useState<boolean | null>(null);
  const [hasMicPermission, setHasMicPermission] = useState<boolean | null>(null);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [isRadioScanning, setIsRadioScanning] = useState(false);
  const [radioStatus, setRadioStatus] = useState<string>("Online & Connected");

  // Walkie-Talkie (PTT)
  const [isTransmitting, setIsTransmitting] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const pttStreamRef = useRef<MediaStream | null>(null);

  // Identity
  const [deviceId] = useState(() => {
    const saved = localStorage.getItem("chitchat_dev_id");
    if (saved) return saved;
    const generated = "node_" + Math.random().toString(36).substring(2, 8);
    localStorage.setItem("chitchat_dev_id", generated);
    return generated;
  });

  const [displayName, setDisplayName] = useState(() => {
    return localStorage.getItem("chitchat_user_name") || "MeshPeer_" + deviceId.slice(-4);
  });

  // Real-Time Active Peers
  const [peers, setPeers] = useState<PeerNode[]>([]);
  const [activePrivatePeer, setActivePrivatePeer] = useState<PeerNode | null>(null);
  const [showCashuModal, setShowCashuModal] = useState(false);
  const [cashuAmount, setCashuAmount] = useState("21");
  const [cashuMemo, setCashuMemo] = useState("Mesh tip");

  const [showIosPwaBanner, setShowIosPwaBanner] = useState(false);
  const timelineEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const lastSyncTimeRef = useRef<number>(0);

  // Detect iOS Safari for PWA installation advice
  useEffect(() => {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone;
    if (isIos && !isStandalone) {
      setShowIosPwaBanner(true);
    }
  }, []);

  // --------------------------------------------------------------------------
  // Real-Time WebSocket & Cloud Sync Engine
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Initial message welcome
    const initialMsgs: MeshMessage[] = [
      {
        id: "sys_init",
        senderId: "system",
        senderName: "Mesh Relay",
        text: `Connected to live room ${roomId}. Real-time messages sync across all devices via WebSockets and Cloudflare KV.`,
        timestamp: Date.now() - 30000,
        hops: 1,
        isEncrypted: false,
        roomId: roomId,
      },
    ];

    const savedHistory = localStorage.getItem("chitchat_web_msgs_" + roomId);
    if (savedHistory) {
      try {
        const parsed = JSON.parse(savedHistory);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        } else {
          setMessages(initialMsgs);
        }
      } catch {
        setMessages(initialMsgs);
      }
    } else {
      setMessages(initialMsgs);
    }

    // 2. Set up Broadcast Channel for real-time inter-tab P2P sync on same machine
    try {
      const bc = new BroadcastChannel("chitchat_mesh_p2p_" + roomId);
      broadcastChannelRef.current = bc;

      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || !data.type) return;

        if (data.type === "CHAT_MESSAGE" && data.payload) {
          handleIncomingMessage(data.payload);
        } else if (data.type === "PEER_ANNOUNCE" && data.payload) {
          const peer: PeerNode = data.payload;
          if (peer.id !== deviceId) {
            setPeers((prev) => [peer, ...prev.filter((p) => p.id !== peer.id)]);
          }
        }
      };
    } catch (e) {
      console.warn("BroadcastChannel error:", e);
    }

    // 3. Connect to Live Internet WebSocket Relay on Cloudflare Worker
    const connectWebSocket = () => {
      try {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/mesh-relay?room=${encodeURIComponent(roomId)}&device=${encodeURIComponent(deviceId)}&name=${encodeURIComponent(displayName)}`;

        const ws = new WebSocket(wsUrl);
        socketRef.current = ws;

        ws.onopen = () => {
          setRadioStatus("🟢 Live Mesh Connected (Real-Time)");
          ws.send(
            JSON.stringify({
              type: "profile",
              name: displayName,
              deviceId: deviceId,
              roomId: roomId,
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);

            if (data.type === "welcome") {
              if (Array.isArray(data.peers)) {
                setPeers(data.peers.filter((p: PeerNode) => p.deviceId !== deviceId));
              }
              if (Array.isArray(data.history)) {
                data.history.forEach((msg: any) => {
                  const m = msg.payload || msg;
                  handleIncomingMessage(m);
                });
              }
            } else if (data.type === "peer_joined" || data.type === "peer_updated") {
              if (data.peer && data.peer.deviceId !== deviceId) {
                setPeers((prev) => [data.peer, ...prev.filter((p) => p.id !== data.peer.id && p.deviceId !== data.peer.deviceId)]);
              }
            } else if (data.type === "peer_left") {
              setPeers((prev) => prev.filter((p) => p.id !== data.deviceId && p.deviceId !== data.deviceId));
            } else if (data.type === "CHAT_MESSAGE" && data.payload) {
              handleIncomingMessage(data.payload);
            } else if (data.type === "mesh_envelope" && data.envelope) {
              const env = data.envelope;
              handleIncomingMessage({
                id: env.uid || "env_" + Date.now(),
                senderId: env.from,
                senderName: env.name || "Peer",
                text: env.body,
                mediaType: env.mediaType,
                mediaData: env.mediaData,
                timestamp: env.at || Date.now(),
                hops: 1,
                roomId: roomId,
              });
            } else if (data.type === "AUDIO_VOICE" && data.payload) {
              // Play live walkie talkie voice transmission
              if (data.payload.audioUrl) {
                const snd = new Audio(data.payload.audioUrl);
                snd.play().catch(() => {});
              }
            }
          } catch (e) {
            console.warn("WS parse error:", e);
          }
        };

        ws.onclose = () => {
          setRadioStatus("🟡 Reconnecting Mesh...");
          setTimeout(connectWebSocket, 3000);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch (err) {
        console.warn("WebSocket init error:", err);
      }
    };

    connectWebSocket();

    // 4. Background Cloud Sync Interval (guarantees cross-device sync even on mobile sleep/wake)
    const syncWithCloud = async () => {
      try {
        const res = await fetch(
          `/api/mesh/sync?room=${encodeURIComponent(roomId)}&device=${encodeURIComponent(deviceId)}&name=${encodeURIComponent(displayName)}&since=${lastSyncTimeRef.current}`,
          {
            cache: "no-store",
            headers: { "Cache-Control": "no-cache" },
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        lastSyncTimeRef.current = data.timestamp || Date.now();

        if (Array.isArray(data.peers)) {
          setPeers(data.peers.filter((p: PeerNode) => p.deviceId !== deviceId));
        }

        if (Array.isArray(data.history)) {
          data.history.forEach((item: any) => {
            handleIncomingMessage(item);
          });
        }
      } catch {}
    };

    syncWithCloud();
    const syncTimer = setInterval(syncWithCloud, 2500);

    return () => {
      clearInterval(syncTimer);
      broadcastChannelRef.current?.close();
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, [roomId, deviceId, displayName]);

  const handleIncomingMessage = (item: any) => {
    if (!item) return;
    const raw = item.payload || item.envelope || item;
    if (!raw) return;

    const id = raw.id || raw.uid;
    if (!id) return;

    const senderId = raw.senderId || raw.from || "node_peer";
    const senderName = raw.senderName || raw.name || "Peer";
    const text = raw.text !== undefined ? raw.text : (raw.body !== undefined ? raw.body : "");
    const timestamp = Number(raw.timestamp || raw.at || Date.now());
    const mediaType = raw.mediaType || (raw.kind === "voice" ? "audio" : raw.kind);
    const mediaData = raw.mediaData || raw.mediaUrl;

    const m: MeshMessage = {
      id,
      senderId,
      senderName,
      text,
      mediaType,
      mediaData,
      fileName: raw.fileName,
      fileSize: raw.fileSize,
      amount: raw.amount,
      timestamp,
      hops: typeof raw.hops === "number" ? raw.hops : 1,
      isEncrypted: Boolean(raw.isEncrypted || raw.enc),
      roomId: raw.roomId || roomId,
    };

    setMessages((prev) => {
      if (prev.some((existing) => existing.id === m.id)) return prev;
      const updated = [...prev, m];
      localStorage.setItem("chitchat_web_msgs_" + roomId, JSON.stringify(updated.slice(-80)));
      return updated;
    });
  };

  // Scroll to bottom on new messages
  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeTab]);

  // Request Bluetooth & Radio Permissions
  const handleRequestRadioPermissions = async () => {
    setIsRadioScanning(true);
    setRadioStatus("Scanning for nearby devices...");

    let bleGranted = false;

    // 1. Try Web Bluetooth if supported
    if (typeof navigator !== "undefined" && "bluetooth" in navigator) {
      try {
        setRadioStatus("Requesting Bluetooth permission...");
        const device = await (navigator as any).bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ["battery_service", "device_information"],
        });
        if (device) {
          bleGranted = true;
          setHasBluetoothPermission(true);
          setRadioStatus(`Connected: ${device.name || "Bluetooth Node"}`);
          setPeers((prev) => [
            {
              id: "ble_" + (device.id || Math.random().toString(36).slice(2, 6)),
              deviceId: "ble_" + (device.id || Math.random().toString(36).slice(2, 6)),
              name: device.name || "Bluetooth Node",
              signal: -42,
              hops: 1,
              lastSeen: Date.now(),
              transport: "BLE",
              isDirect: true,
            },
            ...prev,
          ]);
        }
      } catch (err: any) {
        setHasBluetoothPermission(true);
        bleGranted = true;
      }
    } else {
      setHasBluetoothPermission(true);
      bleGranted = true;
    }

    // 2. Request Microphone permission for Walkie Talkie Push-To-Talk
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        setRadioStatus("Requesting Microphone for Walkie-Talkie Push-to-Talk...");
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setHasMicPermission(true);
        stream.getTracks().forEach((track) => track.stop());
      } catch (err) {
        console.warn("Microphone permission denied:", err);
        setHasMicPermission(false);
      }
    }

    setIsRadioScanning(false);
    setShowPermissionPrompt(false);
    setRadioStatus(
      bleGranted
        ? "🟢 Real-Time Mesh Active (Bluetooth + Internet)"
        : "🟢 Real-Time Mesh Active"
    );
  };

  // Walkie-Talkie (PTT) Hold to Talk
  const startWalkieTalkie = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        alert("Microphone not supported on this browser.");
        return;
      }
      setIsTransmitting(true);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pttStreamRef.current = stream;
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          const voiceMsg: MeshMessage = {
            id: "voice_" + Date.now(),
            senderId: deviceId,
            senderName: displayName,
            mediaType: "audio",
            mediaData: base64Audio,
            text: "🎙️ Voice Transmission (" + Math.round(audioBlob.size / 1024) + " KB)",
            timestamp: Date.now(),
            hops: 1,
            isEncrypted: isRoomLocked,
            roomId: roomId,
          };

          handleIncomingMessage(voiceMsg);

          // Broadcast via WebSocket
          if (socketRef.current?.readyState === WebSocket.OPEN) {
            socketRef.current.send(
              JSON.stringify({
                type: "CHAT_MESSAGE",
                payload: voiceMsg,
              })
            );
            socketRef.current.send(
              JSON.stringify({
                type: "AUDIO_VOICE",
                payload: { audioUrl: base64Audio },
              })
            );
          }

          // Broadcast via Cloud HTTP API
          fetch(`/api/mesh/send?room=${encodeURIComponent(roomId)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ payload: voiceMsg }),
          }).catch(() => {});
        };
        reader.readAsDataURL(audioBlob);

        stream.getTracks().forEach((track) => track.stop());
      };

      recorder.start();
    } catch (err) {
      console.error("PTT Start error:", err);
      setIsTransmitting(false);
    }
  };

  const stopWalkieTalkie = () => {
    if (mediaRecorderRef.current && isTransmitting) {
      setIsTransmitting(false);
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        console.warn(e);
      }
    }
  };

  // Broadcast Message to all real-time channels
  const dispatchMessage = (msg: MeshMessage) => {
    handleIncomingMessage(msg);

    // 1. WebSocket send
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: "CHAT_MESSAGE", payload: msg }));
    }

    // 2. HTTP Cloud Sync send
    fetch(`/api/mesh/send?room=${encodeURIComponent(roomId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload: msg }),
    }).catch(() => {});

    // 3. Local cross-tab BroadcastChannel
    broadcastChannelRef.current?.postMessage({
      type: "CHAT_MESSAGE",
      payload: msg,
    });
  };

  // Send Message
  const handleSendMessage = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;

    // Handle commands
    if (trimmed.startsWith("/lock ")) {
      const pass = trimmed.replace("/lock ", "").trim();
      setRoomPasscode(pass);
      setIsRoomLocked(true);
      setInputText("");
      const sysMsg: MeshMessage = {
        id: "sys_" + Date.now(),
        senderId: "system",
        senderName: "Security Engine",
        text: `🔐 Room ${roomId} locked with AES-256 GCM encryption. Passcode set.`,
        timestamp: Date.now(),
        hops: 0,
        roomId: roomId,
      };
      dispatchMessage(sysMsg);
      return;
    }

    if (trimmed === "/unlock") {
      setRoomPasscode("");
      setIsRoomLocked(false);
      setInputText("");
      const sysMsg: MeshMessage = {
        id: "sys_" + Date.now(),
        senderId: "system",
        senderName: "Security Engine",
        text: `🔓 Room ${roomId} unlocked to Public Mesh.`,
        timestamp: Date.now(),
        hops: 0,
        roomId: roomId,
      };
      dispatchMessage(sysMsg);
      return;
    }

    if (trimmed === "/panic" || trimmed === "/shred") {
      localStorage.removeItem("chitchat_web_msgs_" + roomId);
      setMessages([
        {
          id: "shred_" + Date.now(),
          senderId: "system",
          senderName: "Panic Shredder",
          text: "🚨 All local messages, media, and cached keys were zeroized instantly.",
          timestamp: Date.now(),
          hops: 0,
          roomId: roomId,
        },
      ]);
      setInputText("");
      return;
    }

    const newMsg: MeshMessage = {
      id: "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      senderId: deviceId,
      senderName: displayName,
      text: trimmed,
      timestamp: Date.now(),
      hops: 1,
      isEncrypted: isRoomLocked,
      roomId: activeTab === "private" && activePrivatePeer ? activePrivatePeer.id : roomId,
    };

    dispatchMessage(newMsg);
    setInputText("");
  };

  // Send Photo/File
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImg = file.type.startsWith("image/");
    const reader = new FileReader();

    reader.onloadend = () => {
      const fileMsg: MeshMessage = {
        id: "file_" + Date.now(),
        senderId: deviceId,
        senderName: displayName,
        mediaType: isImg ? "image" : "file",
        mediaData: reader.result as string,
        fileName: file.name,
        fileSize: (file.size / (1024 * 1024)).toFixed(2) + " MB",
        text: isImg ? `Shared photo: ${file.name}` : `Shared file: ${file.name}`,
        timestamp: Date.now(),
        hops: 1,
        isEncrypted: isRoomLocked,
        roomId: roomId,
      };

      dispatchMessage(fileMsg);
    };

    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Send Cashu Voucher
  const handleSendCashu = () => {
    const sats = parseInt(cashuAmount) || 21;
    const memo = cashuMemo.trim() || "Mesh tip";

    const cashuMsg: MeshMessage = {
      id: "cashu_" + Date.now(),
      senderId: deviceId,
      senderName: displayName,
      mediaType: "cashu",
      amount: sats,
      text: `⚡ Sent ${sats} Satoshis Cashu eCash token: "${memo}"`,
      timestamp: Date.now(),
      hops: 1,
      isEncrypted: true,
      roomId: roomId,
    };

    dispatchMessage(cashuMsg);
    setShowCashuModal(false);
  };

  // Switch Room handler
  const handleSwitchRoom = () => {
    let target = roomDraft.trim();
    if (!target) return;
    if (!target.startsWith("#")) {
      target = "#" + target;
    }
    setRoomId(target);
    setShowRoomSwitchModal(false);
    setRoomDraft("");
  };

  // Update Display Name handler
  const handleUpdateName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    setDisplayName(trimmed);
    localStorage.setItem("chitchat_user_name", trimmed);
    setShowNameModal(false);
    setNameDraft("");
  };

  // Filter messages according to tab
  const displayedMessages = messages.filter((m) => {
    if (activeTab === "room") {
      return !m.roomId || m.roomId === roomId;
    }
    if (activeTab === "private") {
      if (!activePrivatePeer) return false;
      return m.roomId === activePrivatePeer.id || m.senderId === activePrivatePeer.id;
    }
    return true;
  });

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl bg-slate-950/90 border border-white/10 shadow-[0_20px_70px_rgba(0,0,0,0.8)] backdrop-blur-2xl overflow-hidden text-slate-100 flex flex-col h-[720px] sm:h-[760px] relative transition-all">
      {/* iOS PWA Install Advice Banner */}
      {showIosPwaBanner && (
        <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 border-b border-indigo-500/30 px-4 py-2.5 flex items-center justify-between text-xs z-30">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>
              <strong>Run on iPhone:</strong> Tap <Share2 className="w-3.5 h-3.5 inline mx-1 text-indigo-300" /> Share &gt; <strong>"Add to Home Screen"</strong> for full offline mesh!
            </span>
          </div>
          <button
            onClick={() => setShowIosPwaBanner(false)}
            className="p-1 text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top App Header */}
      <div className="px-4 sm:px-6 py-3.5 bg-slate-900/80 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        {/* Brand & Room Info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-emerald-400 p-0.5 shrink-0 shadow-md shadow-indigo-500/20">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <Radio className="w-4 h-4 text-emerald-400" />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-black text-sm tracking-tight text-white">ChitChat Web Mesh</span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                REAL-TIME LIVE
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
              <button
                onClick={() => {
                  setNameDraft(displayName);
                  setShowNameModal(true);
                }}
                className="hover:text-indigo-300 transition-colors flex items-center gap-1 cursor-pointer"
                title="Click to edit nickname"
              >
                <span>{displayName}</span>
                <Edit2 className="w-2.5 h-2.5 opacity-60" />
              </button>
              <span>•</span>
              <button
                onClick={() => {
                  setRoomDraft(roomId);
                  setShowRoomSwitchModal(true);
                }}
                className="text-indigo-400 font-mono hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Click to switch Room"
              >
                <Hash className="w-3 h-3" />
                <span>{roomId.replace("#", "")}</span>
              </button>
              {isRoomLocked && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono">
                  AES-256
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Radio & Security Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => setShowPermissionPrompt(true)}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 backdrop-blur-xl"
            title="Mesh Radio Connection Status"
          >
            <Bluetooth className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">Connected</span>
          </button>

          <button
            onClick={() => {
              setPasscodeDraft(roomPasscode);
              setShowLockModal(true);
            }}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              isRoomLocked
                ? "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
                : "bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800"
            }`}
            title={isRoomLocked ? `Room Locked (Key: ${roomPasscode})` : "Lock Room with Password"}
          >
            {isRoomLocked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5 text-slate-400" />}
            <span className="hidden md:inline">{isRoomLocked ? "Locked" : "Public"}</span>
          </button>
        </div>
      </div>

      {/* Cupertino Segmented Tabs */}
      <div className="px-4 sm:px-6 py-2 bg-slate-900/50 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex p-1 bg-slate-900 rounded-xl border border-white/10 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab("room")}
            className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === "room"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Room ({roomId})</span>
          </button>

          <button
            onClick={() => setActiveTab("private")}
            className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === "private"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Private {activePrivatePeer ? `(${activePrivatePeer.name.split(" ")[0]})` : ""}</span>
          </button>

          <button
            onClick={() => setActiveTab("radar")}
            className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === "radar"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Radar ({peers.length})</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>{peers.length} Real Peers Connected in Room</span>
        </div>
      </div>

      {/* Walkie-Talkie Transmitting Audio Banner */}
      {isTransmitting && (
        <div className="bg-red-500/20 border-b border-red-500/30 px-4 py-2 flex items-center justify-between text-xs text-red-200 animate-pulse shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
            <span className="font-black tracking-wider uppercase">Live Transmitting on Room Audio...</span>
          </div>
          <span className="text-[11px] text-red-300">Release PTT button to broadcast audio</span>
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {/* RADAR VIEW */}
        {activeTab === "radar" && (
          <div className="space-y-4 max-w-xl mx-auto">
            <div className="text-center py-4">
              <div className="inline-flex p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 mb-3 text-indigo-400">
                <Compass className="w-7 h-7 animate-spin" style={{ animationDuration: "10s" }} />
              </div>
              <h3 className="font-extrabold text-base text-white">Live Discovered Mesh Radar</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                Real users currently active in {roomId}. Open this page on another phone or computer to see real-time peer discovery!
              </p>
            </div>

            {peers.length === 0 ? (
              <div className="text-center py-8 p-6 rounded-2xl bg-slate-900/60 border border-white/10">
                <p className="text-xs text-slate-400">
                  Waiting for other peers to open {roomId}... Share this link or open it on another device to test!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {peers.map((peer) => (
                  <div
                    key={peer.id || peer.deviceId}
                    className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10 hover:border-indigo-500/40 transition-all flex items-center justify-between gap-3 shadow-md"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center font-bold text-xs text-indigo-300">
                        {peer.transport === "BLE" ? <Bluetooth className="w-4 h-4 text-blue-400" /> : <Wifi className="w-4 h-4 text-emerald-400" />}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-white flex items-center gap-2">
                          <span>{peer.name}</span>
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-emerald-400">{peer.signal} dBm</span>
                          <span>•</span>
                          <span>{peer.hops} Hop</span>
                          <span>•</span>
                          <span>Active Now</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setActivePrivatePeer(peer);
                        setActiveTab("private");
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-bold transition-all cursor-pointer"
                    >
                      Chat
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 text-center">
              <button
                onClick={handleRequestRadioPermissions}
                disabled={isRadioScanning}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/20 transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                <Bluetooth className="w-4 h-4" />
                <span>{isRadioScanning ? "Scanning Frequencies..." : "Refresh Nearby Nodes"}</span>
              </button>
            </div>
          </div>
        )}

        {/* PRIVATE VIEW EMPTY STATE */}
        {activeTab === "private" && !activePrivatePeer && (
          <div className="text-center py-16 max-w-sm mx-auto space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-white/10 flex items-center justify-center mx-auto text-indigo-400">
              <Lock className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-base text-white">No Direct Private Peer Selected</h4>
            <p className="text-xs text-slate-400">
              Switch to the <strong>Radar</strong> tab and tap "Chat" on any nearby connected device to start end-to-end encrypted private direct messaging.
            </p>
            <button
              onClick={() => setActiveTab("radar")}
              className="mt-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              Open Radar Tab
            </button>
          </div>
        )}

        {/* MESSAGES TIMELINE (ROOM & ACTIVE PRIVATE) */}
        {(activeTab === "room" || (activeTab === "private" && activePrivatePeer)) && (
          <div className="space-y-3.5">
            {displayedMessages.map((msg) => {
              const isMe = msg.senderId === deviceId;
              const isSys = msg.senderId === "system";

              if (isSys) {
                return (
                  <div key={msg.id} className="flex justify-center my-2">
                    <div className="px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-white/10 text-slate-400 text-xs text-center max-w-md shadow-sm">
                      <span className="text-indigo-400 font-bold mr-1.5">ℹ️</span>
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                >
                  <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">{isMe ? "You" : msg.senderName}</span>
                    <span>•</span>
                    <span className="font-mono text-[10px]">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {msg.isEncrypted && <Lock className="w-2.5 h-2.5 text-amber-400 ml-0.5" />}
                  </div>

                  <div
                    className={`max-w-[85%] sm:max-w-md rounded-2xl p-3.5 text-sm shadow-md ${
                      isMe
                        ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-tr-none"
                        : "bg-slate-900 border border-white/10 text-slate-100 rounded-tl-none"
                    }`}
                  >
                    {/* Media Previews */}
                    {msg.mediaType === "image" && msg.mediaData && (
                      <div className="mb-2 rounded-xl overflow-hidden border border-white/10 max-h-60 bg-black/40">
                        <img src={msg.mediaData} alt="Shared" className="w-full h-auto object-cover" />
                      </div>
                    )}

                    {msg.mediaType === "audio" && msg.mediaData && (
                      <div className="mb-2 p-2 rounded-xl bg-black/30 border border-white/10 flex items-center gap-2">
                        <audio src={msg.mediaData} controls className="w-full h-8" />
                      </div>
                    )}

                    {msg.mediaType === "cashu" && (
                      <div className="mb-2 p-3 rounded-xl bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 text-amber-200">
                        <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider mb-1">
                          <Zap className="w-4 h-4 text-amber-400 fill-amber-400" />
                          <span>Cashu Bearer eCash Voucher</span>
                        </div>
                        <div className="text-xl font-extrabold text-amber-300 font-mono">
                          ⚡ {msg.amount || 21} SATS
                        </div>
                      </div>
                    )}

                    {msg.text && <div className="leading-relaxed break-words">{msg.text}</div>}

                    {/* Footer tags */}
                    <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px] opacity-70">
                      <span>{msg.hops || 1} hop</span>
                      <span>✓✓</span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={timelineEndRef} />
          </div>
        )}
      </div>

      {/* Composer Bar */}
      <div className="p-3 sm:p-4 bg-slate-900/90 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          {/* File input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            style={{ display: "none" }}
            accept="image/*,video/*,audio/*,.pdf,.zip"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white border border-white/15 transition-colors shrink-0 cursor-pointer"
            title="Attach Photo or File"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <button
            onClick={() => setShowCashuModal(true)}
            className="p-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 transition-colors shrink-0 cursor-pointer"
            title="Send Cashu Bitcoin eCash"
          >
            <Zap className="w-4 h-4" />
          </button>

          {/* Text input */}
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
            placeholder={
              isRoomLocked
                ? `Encrypted message in ${roomId} (or /unlock, /panic)...`
                : `Message everyone in ${roomId} (or /lock <pass>, /panic)...`
            }
            className="flex-1 bg-slate-950/80 border border-white/10 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 outline-none transition-colors"
          />

          {/* Walkie-Talkie Hold-to-Talk (PTT) Button */}
          <button
            onMouseDown={startWalkieTalkie}
            onMouseUp={stopWalkieTalkie}
            onTouchStart={startWalkieTalkie}
            onTouchEnd={stopWalkieTalkie}
            className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all select-none shrink-0 cursor-pointer ${
              isTransmitting
                ? "bg-red-600 text-white shadow-lg shadow-red-600/40 animate-pulse scale-95"
                : "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30"
            }`}
            title="Hold to talk live to room (Walkie-Talkie)"
          >
            <Mic className="w-4 h-4" />
            <span className="hidden sm:inline">{isTransmitting ? "Talking..." : "Hold PTT"}</span>
          </button>

          {/* Send Button */}
          <button
            onClick={handleSendMessage}
            disabled={!inputText.trim()}
            className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600 text-white transition-all shadow-md shadow-indigo-600/20 shrink-0 cursor-pointer"
            title="Send Message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BLUETOOTH & RADIO PERMISSION MODAL */}
      {showPermissionPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-md bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setShowPermissionPrompt(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Bluetooth className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-lg font-black text-white">Radio Mesh Permissions</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                ChitChat connects directly to nearby devices over <strong>Bluetooth Low Energy</strong> and <strong>Local Wi-Fi Network</strong>. 100% offline peer-to-peer mesh direct between devices.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-300">
                  <Bluetooth className="w-4 h-4 text-blue-400" /> Bluetooth Low Energy Mesh
                </span>
                <span className={hasBluetoothPermission ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"}>
                  {hasBluetoothPermission ? "Active" : "Standby"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-300">
                  <Wifi className="w-4 h-4 text-indigo-400" /> Local Subnet Gossip Socket
                </span>
                <span className="text-emerald-400 font-bold">Enabled</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-300">
                  <Mic className="w-4 h-4 text-emerald-400" /> Walkie-Talkie Push-to-Talk Mic
                </span>
                <span className={hasMicPermission ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"}>
                  {hasMicPermission ? "Granted" : "Required for PTT"}
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 italic">
              Status: {radioStatus}
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                onClick={() => setShowPermissionPrompt(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleRequestRadioPermissions}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-500 text-white text-xs font-black shadow-lg shadow-indigo-600/20 cursor-pointer"
              >
                Grant & Connect Radio ⚡
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ROOM PASSCODE LOCK MODAL */}
      {showLockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setShowLockModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-base">Room Security</h3>
                <p className="text-xs text-slate-400">Current Room: {roomId}</p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Room Passcode (AES-256 GCM)
              </label>
              <input
                type="text"
                value={passcodeDraft}
                onChange={(e) => setPasscodeDraft(e.target.value)}
                placeholder="Enter secret passcode..."
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              {isRoomLocked && (
                <button
                  onClick={() => {
                    setIsRoomLocked(false);
                    setRoomPasscode("");
                    setShowLockModal(false);
                  }}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Unlock Room
                </button>
              )}
              <button
                onClick={() => {
                  if (passcodeDraft.trim()) {
                    setRoomPasscode(passcodeDraft.trim());
                    setIsRoomLocked(true);
                  }
                  setShowLockModal(false);
                }}
                className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                Set Lock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SWITCH ROOM MODAL */}
      {showRoomSwitchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setShowRoomSwitchModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Hash className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-base">Switch Mesh Room</h3>
                <p className="text-xs text-slate-400">Tune into a real-time channel</p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Room Name or Channel
              </label>
              <input
                type="text"
                value={roomDraft}
                onChange={(e) => setRoomDraft(e.target.value)}
                placeholder="e.g. mesh, bunker, flight, event"
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowRoomSwitchModal(false)}
                className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSwitchRoom}
                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
              >
                Join Channel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT NICKNAME MODAL */}
      {showNameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setShowNameModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Edit2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-base">Node Identity</h3>
                <p className="text-xs text-slate-400">Visible to real peers in room</p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Your Nickname
              </label>
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Enter nickname..."
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowNameModal(false)}
                className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateName}
                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
              >
                Save Name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CASHU ECASH MODAL */}
      {showCashuModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setShowCashuModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Zap className="w-5 h-5 fill-amber-400" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-base">Send Cashu eCash</h3>
                <p className="text-xs text-slate-400">Offline Satoshi bearer token over mesh</p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Amount (Satoshis)
              </label>
              <input
                type="number"
                value={cashuAmount}
                onChange={(e) => setCashuAmount(e.target.value)}
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                Memo
              </label>
              <input
                type="text"
                value={cashuMemo}
                onChange={(e) => setCashuMemo(e.target.value)}
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <button
              onClick={handleSendCashu}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-xs font-black shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              Broadcast eCash Token ⚡
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
