import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  X,
  ShieldCheck,
  MessageSquare,
  SwitchCamera,
  Flag,
  Play,
  FileText,
  Sliders,
  Settings,
  MoreVertical,
} from "lucide-react";

export type OmegleState =
  | "idle"
  | "requesting-media"
  | "signaling-connecting"
  | "queued"
  | "matched"
  | "negotiating"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

interface PartnerInfo {
  name: string;
  country: string;
  countryName: string;
  flag: string;
  region: string;
  interests?: string[];
}

interface ChatMessage {
  id: string;
  sender: "me" | "stranger" | "system";
  text: string;
  time: string;
  translatedText?: string;
}

interface OmegleMeshProps {
  onClose: () => void;
  autoStart?: boolean;
  isStandalonePage?: boolean;
}

interface CachedTurnCredentials {
  iceServers: RTCIceServer[];
  fetchedAt: number;
  ttl: number;
}

export const OmegleMesh: React.FC<OmegleMeshProps> = ({ onClose, autoStart = true }) => {
  // 1. Core State Machine & Exact Statuses
  const [state, setState] = useState<OmegleState>("idle");
  const [statusText, setStatusText] = useState<string>("Tap Start to begin");
  const [partner, setPartner] = useState<PartnerInfo | null>(null);
  const [availablePartners, setAvailablePartners] = useState<number>(0);
  const [liveUsers, setLiveUsers] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
      try {
        const res = await fetch("/api/omegle/stats", { cache: "no-store" });
        if (res.ok && active) {
          const d = await res.json();
          if (typeof d.liveUsers === "number") {
            setLiveUsers(d.liveUsers);
          } else if (typeof d.totalOnline === "number") {
            setLiveUsers(d.totalOnline);
          } else if (typeof d.connectedSockets === "number") {
            setLiveUsers(d.connectedSockets);
          }
          if (typeof d.availablePartners === "number") {
            setAvailablePartners(d.availablePartners);
          }
        }
      } catch {}
    };

    fetchStats();
    const interval = setInterval(fetchStats, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const [, setRole] = useState<"initiator" | "responder" | null>(null);
  const [language] = useState<string>("any");
  const [countryPreference] = useState<string>("any");

  // 2. Media & Hardware State
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isTextOnly, setIsTextOnly] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraPermissionError, setCameraPermissionError] = useState<string | null>(null);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [showRetryNow, setShowRetryNow] = useState<boolean>(false);

  // Mobile Picture-in-Picture movable state
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);
  const pipDragStartRef = useRef<{ startX: number; startY: number; initialX: number; initialY: number } | null>(null);

  // Mobile Bottom Sheet Chat state (Closed by default)
  const [isMobileChatOpen, setIsMobileChatOpen] = useState<boolean>(false);
  const isMobileChatOpenRef = useRef<boolean>(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState<boolean>(false);

  // Available Devices
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoDevice, setSelectedVideoDevice] = useState<string>("");
  const [selectedAudioDevice, setSelectedAudioDevice] = useState<string>("");
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // 3. User, Preferences & Safety State
  const [has18Confirmed, setHas18Confirmed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("chitchat_18_confirmed") === "true";
    } catch {
      return false;
    }
  });
  const [show18Modal, setShow18Modal] = useState<boolean>(() => {
    try {
      return localStorage.getItem("chitchat_18_confirmed") !== "true";
    } catch {
      return true;
    }
  });
  const [showReportModal, setShowReportModal] = useState<boolean>(false);
  const [reportReason, setReportReason] = useState<string>("inappropriate");

  // Filter preferences
  const [interests, setInterests] = useState<string[]>([]);
  const [interestInput, setInterestInput] = useState<string>("");

  // 4. Chat & Metrics State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isStrangerTyping, setIsStrangerTyping] = useState<boolean>(false);
  const [pingMs, setPingMs] = useState<number | null>(null);

  // 5. Unread Messages State
  const [isChatMinimized, setIsChatMinimized] = useState<boolean>(false);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);

  // 6. Safe Debug Panel State (Strictly ?debug=1)
  const isDebugParam = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("debug") === "1";
  const [isDebugVisible, setIsDebugVisible] = useState<boolean>(isDebugParam);

  const [wsState, setWsState] = useState<string>("IDLE");
  const [isIdleAfterDelay, setIsIdleAfterDelay] = useState<boolean>(false);
  const [debugSignalingState, setDebugSignalingState] = useState<string>("stable");
  const [debugIceGatheringState, setDebugIceGatheringState] = useState<string>("new");
  const [debugIceConnectionState, setDebugIceConnectionState] = useState<string>("new");
  const [debugConnectionState, setDebugConnectionState] = useState<string>("new");
  const [selectedCandidateType, setSelectedCandidateType] = useState<string>("none");
  const isAcquiringMediaRef = useRef<boolean>(false);
  const connectionGenerationRef = useRef<number>(0);
  const connectingPromiseRef = useRef<Promise<WebSocket> | null>(null);
  const queueJoinedForClientIdRef = useRef<string | null>(null);
  const joinedSessionIdRef = useRef<string | null>(null);
  const negotiationStartedMatchIdRef = useRef<string | null>(null);
  const negotiationWatchdogTimerRef = useRef<any>(null);
  const handleNextPartnerRef = useRef<((source?: string) => void) | null>(null);

  // 7. References
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const mobileChatBottomRef = useRef<HTMLDivElement>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const roomWsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const matchIdRef = useRef<string | null>(null);
  const roomIdRef = useRef<string | null>(null);
  const roomTokenRef = useRef<string | null>(null);
  const roleRef = useRef<"initiator" | "responder" | null>(null);
  const sequenceRef = useRef<number>(0);

  // Track active state in ref to avoid stale closures in listeners
  const stateRef = useRef<OmegleState>("idle");
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    isMobileChatOpenRef.current = isMobileChatOpen;
  }, [isMobileChatOpen]);

  // Perfect Negotiation pattern variables
  const politeRef = useRef<boolean>(false);
  const makingOfferRef = useRef<boolean>(false);
  const ignoreOfferRef = useRef<boolean>(false);
  const isSettingRemoteAnswerPendingRef = useRef<boolean>(false);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const hasRemoteMediaReceivedRef = useRef<boolean>(false);

  // ICE Restart backoff limiter
  const iceRestartCountRef = useRef<number>(0);
  const iceRestartTimerRef = useRef<any>(null);

  // Session started flag
  const startedRef = useRef(false);
  const userStoppedRef = useRef(false);
  const reconnectTimerRef = useRef<any>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const textOnlyRef = useRef<boolean>(isTextOnly);
  const interestsRef = useRef<string[]>(interests);
  const languageRef = useRef<string>(language);
  const countryPreferenceRef = useRef<string>(countryPreference);
  const scheduleReconnectRef = useRef<() => void>(() => {});

  useEffect(() => {
    textOnlyRef.current = isTextOnly;
  }, [isTextOnly]);

  useEffect(() => {
    interestsRef.current = interests;
  }, [interests]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    countryPreferenceRef.current = countryPreference;
  }, [countryPreference]);

  // Cloudflare Realtime TURN Credentials Cache & Fetcher
  const turnCredentialsRef = useRef<CachedTurnCredentials | null>(null);
  const turnFetchPromiseRef = useRef<Promise<RTCIceServer[]> | null>(null);

  const isTurnCredentialsExpired = useCallback((): boolean => {
    if (!turnCredentialsRef.current) return true;
    const ageSeconds = (Date.now() - turnCredentialsRef.current.fetchedAt) / 1000;
    // Consider expired if within 60 seconds of TTL expiration
    return ageSeconds >= (turnCredentialsRef.current.ttl - 60);
  }, []);

  const fetchTurnCredentials = useCallback(
    async (forceRefresh = false): Promise<RTCIceServer[]> => {
      // Return cached credentials if valid and not forcing refresh
      if (!forceRefresh && turnCredentialsRef.current && !isTurnCredentialsExpired()) {
        return turnCredentialsRef.current.iceServers;
      }

      if (turnFetchPromiseRef.current) {
        return turnFetchPromiseRef.current;
      }

      const fetchPromise = (async () => {
        let attempt = 0;
        const maxAttempts = 5;

        while (attempt < maxAttempts) {
          try {
            const res = await fetch("/api/turn-credentials", {
              method: "GET",
              cache: "no-store",
              headers: {
                "Cache-Control": "no-store",
              },
            });

            if (!res.ok) {
              throw new Error(`HTTP ${res.status}`);
            }

            const data = await res.json();
            const rawServers = data.iceServers || (Array.isArray(data) ? data : null);

            if (!rawServers) {
              throw new Error("Invalid iceServers response");
            }

            // Normalize to RTCIceServer[]:
            // Preserves ALL Cloudflare transports (TURN UDP, TURN TCP, TURN TLS 443/5349, STUN)
            const iceServers: RTCIceServer[] = Array.isArray(rawServers) ? rawServers : [rawServers];

            // Diagnostic requirement 11:
            console.log("[turn] credentials received");

            turnCredentialsRef.current = {
              iceServers,
              fetchedAt: Date.now(),
              ttl: typeof data.ttl === "number" && data.ttl > 60 ? data.ttl : 3600,
            };

            return iceServers;
          } catch (err) {
            attempt++;
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
            console.warn(`[turn] Fetch attempt ${attempt}/${maxAttempts} failed. Retrying in ${delay}ms...`, err);

            if (attempt >= maxAttempts) {
              // Fail closed: Requirement 9: Show a connection error, retry with exponential backoff, do not create a STUN-only connection silently
              setStatusText("Connection error: TURN service unavailable");
              setState("error");
              throw new Error("TURN_CREDENTIALS_FAILED");
            }

            await new Promise((r) => setTimeout(r, delay));
          }
        }
        throw new Error("TURN credential fetch exhausted retries");
      })();

      turnFetchPromiseRef.current = fetchPromise;
      try {
        return await fetchPromise;
      } finally {
        turnFetchPromiseRef.current = null;
      }
    },
    [isTurnCredentialsExpired]
  );

  // Pre-fetch TURN credentials only after 18+ confirmation
  useEffect(() => {
    if (has18Confirmed) {
      fetchTurnCredentials().catch((err) => {
        console.warn("[turn] Pre-fetch on mount error:", err);
      });
    }
  }, [has18Confirmed, fetchTurnCredentials]);

  // Keep ref up to date for handleSocketMessage
  const handleSocketMessageRef = useRef<(data: string) => void>(() => {});

  // --------------------------------------------------------------------------
  // MEDIA CONTROLS: Mute, Camera, Flip, PiP Dragging
  // --------------------------------------------------------------------------
  const toggleMic = useCallback(() => {
    if (localStreamRef.current) {
      const next = !isMicMuted;
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
      setIsMicMuted(next);
    }
  }, [isMicMuted]);

  const toggleCamera = useCallback(() => {
    if (localStreamRef.current) {
      const next = !isCameraOff;
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = !next;
      });
      setIsCameraOff(next);
    }
  }, [isCameraOff]);

  const handlePipTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    pipDragStartRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initialX: rect.left,
      initialY: rect.top,
    };
  };

  const handlePipTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pipDragStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - pipDragStartRef.current.startX;
    const deltaY = touch.clientY - pipDragStartRef.current.startY;
    const newX = Math.max(8, Math.min(window.innerWidth - 118, pipDragStartRef.current.initialX + deltaX));
    const newY = Math.max(56, Math.min(window.innerHeight - 230, pipDragStartRef.current.initialY + deltaY));
    setPipPos({ x: newX, y: newY });
  };

  const handlePipTouchEnd = () => {
    pipDragStartRef.current = null;
  };

  // --------------------------------------------------------------------------
  // TEARDOWN & RECOVERY: Safely clean up WebRTC
  // --------------------------------------------------------------------------
  const clearNegotiationWatchdog = useCallback(() => {
    if (negotiationWatchdogTimerRef.current) {
      clearTimeout(negotiationWatchdogTimerRef.current);
      negotiationWatchdogTimerRef.current = null;
    }
  }, []);

  const closePeerConnection = useCallback(() => {
    clearNegotiationWatchdog();
    if (peerConnRef.current) {
      peerConnRef.current.onicecandidate = null;
      peerConnRef.current.ontrack = null;
      peerConnRef.current.onconnectionstatechange = null;
      peerConnRef.current.oniceconnectionstatechange = null;
      peerConnRef.current.onnegotiationneeded = null;
      peerConnRef.current.close();
      peerConnRef.current = null;
    }
    if (dataChannelRef.current) {
      dataChannelRef.current.close();
      dataChannelRef.current = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    hasRemoteMediaReceivedRef.current = false;
    pendingIceCandidatesRef.current = [];
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    isSettingRemoteAnswerPendingRef.current = false;
    iceRestartCountRef.current = 0;
    if (iceRestartTimerRef.current) {
      clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    setPingMs(null);
  }, [clearNegotiationWatchdog]);

  const closePeerConnectionRef = useRef(closePeerConnection);
  useEffect(() => {
    closePeerConnectionRef.current = closePeerConnection;
  }, [closePeerConnection]);

  // Clean local media tracks exclusively on Stop or Exit (Preserve across Next/rematch)
  const stopLocalMediaTracks = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  }, []);

  // Strict Matchmaker WebSocket Message Sender
  const sendMatchmaker = useCallback((data: any) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        const payload = typeof data === "string" ? JSON.parse(data) : data;
        const msg = {
          protocolVersion: 2,
          ...(clientIdRef.current ? { clientId: clientIdRef.current } : {}),
          ...(sessionIdRef.current ? { sessionId: sessionIdRef.current } : {}),
          ...payload,
        };
        ws.send(JSON.stringify(msg));
      } catch (err) {
        console.warn("[matchmaker-ws] Send error:", err);
      }
    }
  }, []);

  // Strict Room Signaling WebSocket Message Sender
  const sendRoomSignal = useCallback((data: any) => {
    const rws = roomWsRef.current;
    if (rws && rws.readyState === WebSocket.OPEN) {
      try {
        const payload = typeof data === "string" ? JSON.parse(data) : data;
        const msg = {
          protocolVersion: 2,
          ...(roomIdRef.current ? { roomId: roomIdRef.current } : {}),
          ...(matchIdRef.current ? { matchId: matchIdRef.current } : {}),
          ...(clientIdRef.current ? { senderClientId: clientIdRef.current } : {}),
          ...(sessionIdRef.current ? { senderSessionId: sessionIdRef.current } : {}),
          ...payload,
        };
        rws.send(JSON.stringify(msg));
      } catch (err) {
        console.warn("[room-ws] Send error:", err);
      }
    }
  }, []);

  // Join Waiting Queue Exactly Once Per Session
  const joinQueueOnce = useCallback(
    (clientId?: string, sessionId?: string, mode?: "text" | "video") => {
      const cId = clientId || clientIdRef.current;
      const sId = sessionId || sessionIdRef.current;
      const chosenMode = mode || (textOnlyRef.current ? "text" : "video");

      if (!sId) {
        console.warn("[queue] Cannot join queue: missing sessionId");
        return;
      }
      if (joinedSessionIdRef.current === sId) {
        return;
      }

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        joinedSessionIdRef.current = sId;
        queueJoinedForClientIdRef.current = cId;
        sendMatchmaker({
          type: "join",
          mode: chosenMode,
          interests: interestsRef.current,
          language: languageRef.current,
          countryPreference: countryPreferenceRef.current,
          clientId: cId,
          sessionId: sId,
        });
        console.log("[queue] join sent");
      }
    },
    [sendMatchmaker]
  );

  // Connect to dedicated 1-on-1 OmegleRoom Durable Object
  const connectRoomWebSocket = useCallback((newRoomId: string, token: string, newMatchId: string) => {
    if (roomWsRef.current) {
      try {
        roomWsRef.current.close(1000, "Opening new room");
      } catch {}
      roomWsRef.current = null;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const roomUrl = `${protocol}//${window.location.host}/api/omegle/room/${encodeURIComponent(newRoomId)}?token=${encodeURIComponent(token)}`;
    console.log(`[room-ws] Connecting to private room DO: ${newRoomId}`);

    const rws = new WebSocket(roomUrl);
    roomWsRef.current = rws;

    let heartbeatTimer: any = null;

    rws.onopen = () => {
      console.log("[room-ws] connected");
      heartbeatTimer = setInterval(() => {
        if (rws.readyState === WebSocket.OPEN) {
          rws.send(JSON.stringify({ protocolVersion: 2, type: "heartbeat" }));
        }
      }, 15000);

      const ackPayload = {
        protocolVersion: 2,
        type: "match_ack",
        clientId: clientIdRef.current,
        sessionId: sessionIdRef.current,
        matchId: newMatchId,
        roomId: newRoomId,
      };
      // Send match_ack strictly to private room DO (delegated authoritative signaling DO)
      rws.send(JSON.stringify(ackPayload));
      console.log("[match] ack sent");
    };

    rws.onmessage = (event) => {
      handleSocketMessageRef.current(event.data);
    };

    rws.onclose = () => {
      console.log(`[room-ws] Room socket closed for ${newRoomId}`);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (roomWsRef.current === rws) {
        roomWsRef.current = null;
      }
    };

    rws.onerror = (err) => {
      console.warn(`[room-ws] Room socket error:`, err);
    };
  }, []);

  // --------------------------------------------------------------------------
  // CAMERA LIFECYCLE: Acquire once; reuse across Next; switch smoothly
  // --------------------------------------------------------------------------
  const attachLocalPreview = useCallback((stream: MediaStream) => {
    localStreamRef.current = stream;
    stream.getVideoTracks().forEach((t) => {
      t.onended = () => {
        console.warn("[media] Local video track ended");
        setStatusText("Camera access ended — enable camera again");
      };
    });

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.onloadedmetadata = () => {
        localVideoRef.current?.play().catch(() => {});
      };
    }
  }, []);

  const acquireMediaWithFallback = useCallback(
    async (mode: "user" | "environment", videoDevId?: string, audioDevId?: string) => {
      if (isTextOnly || textOnlyRef.current) return;
      if (isAcquiringMediaRef.current) return;
      // Reuse live local video stream across Next/rematch/requeue
      if (localStreamRef.current && localStreamRef.current.getVideoTracks().some((t) => t.readyState === "live")) {
        console.log("[media] Reusing active local video stream");
        return;
      }
      isAcquiringMediaRef.current = true;

      setCameraPermissionError(null);
      setState((prev) => (prev === "idle" ? "requesting-media" : prev));

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoDevId
            ? { deviceId: { exact: videoDevId } }
            : { facingMode: mode, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: audioDevId ? { deviceId: { exact: audioDevId } } : true,
        });

        attachLocalPreview(stream);
        setIsMicMuted(false);
        setIsCameraOff(false);

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          setVideoDevices(devices.filter((d) => d.kind === "videoinput"));
          setAudioDevices(devices.filter((d) => d.kind === "audioinput"));
        } catch {}
      } catch (err: any) {
        console.warn("[media] Standard camera constraints failed. Trying fallback audio/video...", err);
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          attachLocalPreview(fallbackStream);
          setIsMicMuted(false);
          setIsCameraOff(false);
        } catch (fbErr: any) {
          console.error("[media] All media acquisition failed:", fbErr);
          const errorName = fbErr?.name || err?.name;
          let message = "Camera unavailable. Allow camera access from browser settings or continue with text chat.";
          if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
            message = "Camera/mic permissions were denied. Enable permissions in browser settings or continue with text.";
          } else if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
            message = "No camera found on your device. Connect a camera or continue with text.";
          } else if (errorName === "NotReadableError" || errorName === "TrackStartError") {
            message = "Camera is currently in use by another application or tab. Close other apps and try again.";
          } else if (errorName === "OverconstrainedError" || errorName === "ConstraintNotSatisfiedError") {
            message = "Requested camera resolution not supported. Tap Try Again or continue with text.";
          }
          setCameraPermissionError(message);
          throw fbErr;
        }
      } finally {
        isAcquiringMediaRef.current = false;
      }
    },
    [isTextOnly, attachLocalPreview]
  );

  // Smooth Camera Flipping (Front <-> Back)
  const flipCamera = async () => {
    const nextMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextMode);

    try {
      const replacementStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const newVideoTrack = replacementStream.getVideoTracks()[0];

      if (peerConnRef.current && newVideoTrack) {
        const videoSender = peerConnRef.current.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
          console.log("[media] Replaced video track with facingMode:", nextMode);
        }
      }

      if (localStreamRef.current && newVideoTrack) {
        const oldTrack = localStreamRef.current.getVideoTracks()[0];
        if (oldTrack) {
          oldTrack.stop();
          localStreamRef.current.removeTrack(oldTrack);
        }
        localStreamRef.current.addTrack(newVideoTrack);
      }

      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
    } catch (err) {
      console.warn("[media] flipCamera error:", err);
    }
  };

  // --------------------------------------------------------------------------
  // WEBRTC DATA CHANNEL & CHAT PROTOCOL
  // --------------------------------------------------------------------------
  const setupDataChannel = useCallback((dc: RTCDataChannel) => {
    dataChannelRef.current = dc;
    dc.onopen = () => {
      console.log("[datachannel] open");
      console.log("[datachannel] Chat channel open");
      clearNegotiationWatchdog();
    };
    dc.onclose = () => {
      console.log("[datachannel] Chat channel closed");
    };
    dc.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === "chat") {
          const newMsg: ChatMessage = {
            id: payload.id || "msg_" + Date.now(),
            sender: "stranger",
            text: payload.text,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          };
          setMessages((prev) => [...prev, newMsg]);
          setIsStrangerTyping(false);

          if (!isMobileChatOpenRef.current) {
            setUnreadMessagesCount((prev) => prev + 1);
          }
        } else if (payload.type === "typing") {
          setIsStrangerTyping(Boolean(payload.isTyping));
        }
      } catch {}
    };
  }, [clearNegotiationWatchdog]);

  // Connection State Monitor
  const checkConnectionState = useCallback(() => {
    const pc = peerConnRef.current;
    if (!pc) return;

    setDebugSignalingState(pc.signalingState);
    setDebugIceGatheringState(pc.iceGatheringState);
    setDebugIceConnectionState(pc.iceConnectionState);
    setDebugConnectionState(pc.connectionState);

    const isConnected =
      pc.connectionState === "connected" ||
      (pc.iceConnectionState === "connected" && hasRemoteMediaReceivedRef.current) ||
      (pc.iceConnectionState === "completed" && hasRemoteMediaReceivedRef.current);

    if (isConnected && stateRef.current !== "connected") {
      clearNegotiationWatchdog();
      console.log("[ice] state: connected");
      console.log("[peer] connection established");
      setState("connected");
      setStatusText("Connected to Stranger");
      iceRestartCountRef.current = 0;
    }
  }, [clearNegotiationWatchdog]);

  // Safe ICE Failure Handler
  const handleIceFailure = useCallback(() => {
    const pc = peerConnRef.current;
    if (!pc) return;

    if (iceRestartCountRef.current < 2) {
      iceRestartCountRef.current++;
      console.log(`[webrtc] ICE failure detected. Triggering restart attempt ${iceRestartCountRef.current}...`);
      setState("reconnecting");
      setStatusText("Reconnecting...");

      try {
        pc.restartIce();
      } catch {
        handleNextPartnerRef.current?.("ice_restart_fallback");
        return;
      }

      iceRestartTimerRef.current = setTimeout(() => {
        if (
          peerConnRef.current?.connectionState === "failed" ||
          peerConnRef.current?.iceConnectionState === "failed"
        ) {
          if (iceRestartCountRef.current >= 2) {
            console.log("[webrtc] ICE restarts exhausted. Skipping to next partner.");
            handleNextPartnerRef.current?.("ice_restart_exhausted");
          } else {
            handleIceFailure();
          }
        }
      }, 10000);
    } else {
      console.log("[webrtc] ICE restarts exhausted. Re-queueing while keeping camera alive.");
      handleNextPartnerRef.current?.("ice_restart_exhausted");
    }
  }, []);

  // --------------------------------------------------------------------------
  // PERFECT NEGOTIATION PATTERN & INITIALIZATION
  // --------------------------------------------------------------------------
  const startNegotiation = useCallback(
    async (isPolitePeer: boolean): Promise<RTCPeerConnection> => {
      closePeerConnection();

      politeRef.current = isPolitePeer;
      makingOfferRef.current = false;
      ignoreOfferRef.current = false;
      isSettingRemoteAnswerPendingRef.current = false;
      pendingIceCandidatesRef.current = [];
      hasRemoteMediaReceivedRef.current = false;

      // Requirement 7: Before every new RTCPeerConnection: fetch /api/turn-credentials,
      // read returned iceServers, pass them into new RTCPeerConnection({ iceServers })
      const iceServers = await fetchTurnCredentials();

      console.log(`[webrtc] Initializing RTCPeerConnection (polite=${isPolitePeer}, role=${roleRef.current})`);

      const pc = new RTCPeerConnection({
        iceServers,
        iceTransportPolicy: "all",
        iceCandidatePoolSize: 10,
      });
      peerConnRef.current = pc;

      // Attach existing live local media tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          if (track.readyState === "live") {
            pc.addTrack(track, localStreamRef.current!);
            console.log(`[media] Attached live local ${track.kind} track (enabled=${track.enabled})`);
          }
        });
      }

      // Initiator creates data channel; Responder waits for ondatachannel
      if (!isPolitePeer) {
        const dc = pc.createDataChannel("chat", { ordered: true });
        setupDataChannel(dc);
      } else {
        pc.ondatachannel = (event) => {
          setupDataChannel(event.channel);
        };
      }

      // Inbound remote media tracks arrive
      pc.ontrack = (event) => {
        hasRemoteMediaReceivedRef.current = true;
        console.log(`[webrtc] Remote ${event.track.kind} track arrived (readyState=${event.track.readyState})`);

        if (remoteVideoRef.current) {
          if (event.streams && event.streams[0]) {
            remoteVideoRef.current.srcObject = event.streams[0];
          } else {
            let inbound = remoteVideoRef.current.srcObject as MediaStream;
            if (!inbound) {
              inbound = new MediaStream();
              remoteVideoRef.current.srcObject = inbound;
            }
            inbound.addTrack(event.track);
          }
          remoteVideoRef.current.play().catch(() => {
            setNeedsTapToPlay(true);
          });
        }
        checkConnectionState();
      };

      // Candidate generation with diagnostics
      pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
          if (candidate.type) {
            console.log(`[ice] candidate type: ${candidate.type}`);
          }
          sendRoomSignal({
            type: "ice-candidate",
            matchId: matchIdRef.current,
            sequence: ++sequenceRef.current,
            payload: { candidate },
          });
        }
      };

      pc.onconnectionstatechange = () => {
        console.log(`[peer] connection state: ${pc.connectionState}`);
        if (pc.connectionState === "connected") {
          console.log("[peer] connection established");
          clearNegotiationWatchdog();
        }
        checkConnectionState();
        if (pc.connectionState === "failed") {
          handleIceFailure();
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log(`[ice] connection state: ${pc.iceConnectionState}`);
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          console.log("[ice] state: connected");
          clearNegotiationWatchdog();
        }
        checkConnectionState();
        if (pc.iceConnectionState === "failed") {
          handleIceFailure();
        }
      };

      // Stats & RTT Ping Monitor
      const statsInterval = setInterval(async () => {
        if (pc.connectionState === "connected") {
          try {
            const stats = await pc.getStats();
            stats.forEach((report) => {
              if (report.type === "candidate-pair" && report.state === "succeeded") {
                if (report.currentRoundTripTime) {
                  setPingMs(Math.round(report.currentRoundTripTime * 1000));
                }
              }
              if (report.type === "remote-candidate" || report.type === "local-candidate") {
                if (report.candidateType) {
                  console.log(`[ice] candidate type: ${report.candidateType}`);
                  setSelectedCandidateType(report.candidateType);
                }
              }
            });
          } catch {}
        } else if (pc.connectionState === "closed") {
          clearInterval(statsInterval);
        }
      }, 2000);

      return pc;
    },
    [closePeerConnection, fetchTurnCredentials, sendRoomSignal, setupDataChannel, checkConnectionState, handleIceFailure, clearNegotiationWatchdog]
  );

  // Asynchronous ensurePeerConnection helper
  const ensurePeerConnection = useCallback(
    async (isPolite: boolean): Promise<RTCPeerConnection> => {
      if (peerConnRef.current && peerConnRef.current.signalingState !== "closed") {
        return peerConnRef.current;
      }
      return await startNegotiation(isPolite);
    },
    [startNegotiation]
  );

  // --------------------------------------------------------------------------
  // WEBSOCKET SIGNALING PROTOCOL & TWO-SIDED ATOMIC MATCH HANDSHAKE
  // --------------------------------------------------------------------------
  const handleSocketMessage = useCallback(
    async (raw: string) => {
      let data: any;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }

      // Discard messages not addressed to this client
      if (data.recipientClientId && clientIdRef.current && data.recipientClientId !== clientIdRef.current) {
        console.warn(`[ws] Discarding message intended for ${data.recipientClientId}, current client is ${clientIdRef.current}`);
        return;
      }
      if (data.recipientSessionId && sessionIdRef.current && data.recipientSessionId !== sessionIdRef.current) {
        console.warn(`[ws] Discarding message intended for session ${data.recipientSessionId}, current session is ${sessionIdRef.current}`);
        return;
      }

      const msgType = data.type;

      switch (msgType) {
        case "welcome": {
          clientIdRef.current = data.clientId;
          sessionIdRef.current = data.sessionId;
          console.log("[ws] welcome received");
          if (typeof data.availablePartners === "number") {
            setAvailablePartners(data.availablePartners);
          }
          if (typeof data.liveUsers === "number") {
            setLiveUsers(data.liveUsers);
          } else if (typeof data.totalOnline === "number") {
            setLiveUsers(data.totalOnline);
          }
          // Join queue exactly once after welcome delivers clientId & sessionId
          if (
            !userStoppedRef.current &&
            stateRef.current !== "matched" &&
            stateRef.current !== "negotiating" &&
            stateRef.current !== "connected"
          ) {
            joinQueueOnce(data.clientId, data.sessionId, textOnlyRef.current ? "text" : "video");
          }
          break;
        }

        case "stats": {
          if (typeof data.availablePartners === "number") {
            setAvailablePartners(data.availablePartners);
          }
          if (typeof data.liveUsers === "number") {
            setLiveUsers(data.liveUsers);
          } else if (typeof data.totalOnline === "number") {
            setLiveUsers(data.totalOnline);
          }
          break;
        }

        case "queue_joined":
        case "queued": {
          console.log("[queue] join confirmed");
          setState("queued");
          setStatusText("Waiting for another active person");
          setPartner(null);
          closePeerConnection();
          if (typeof data.availablePartners === "number") {
            setAvailablePartners(data.availablePartners);
          }
          if (typeof data.liveUsers === "number") {
            setLiveUsers(data.liveUsers);
          } else if (typeof data.totalOnline === "number") {
            setLiveUsers(data.totalOnline);
          }
          break;
        }

        case "matched": {
          console.log("[match] assigned");
          const newMatchId = data.matchId;
          const newRoomId = data.roomId;
          const newRoomToken = data.roomToken || data.token;
          const assignedRole = data.role as "initiator" | "responder";

          if (matchIdRef.current && matchIdRef.current === newMatchId && (stateRef.current === "matched" || stateRef.current === "negotiating" || stateRef.current === "connected")) {
            console.log("[match] Ignoring duplicate matched message for active matchId:", newMatchId);
            break;
          }

          matchIdRef.current = newMatchId;
          roomIdRef.current = newRoomId;
          roomTokenRef.current = newRoomToken;
          roleRef.current = assignedRole;
          setRole(assignedRole);
          setPartner(data.partner);

          console.log(`[match] clientId=${clientIdRef.current} matchId=${newMatchId} roomId=${newRoomId} role=${assignedRole}`);

          setState("matched");
          setStatusText("Partner found");

          setMessages([
            {
              id: "sys_" + Date.now(),
              sender: "system",
              text: `🎉 Partner found from ${data.partner?.region || data.partner?.countryName || "Global"}! Connecting...`,
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ]);

          if (newRoomId && newRoomToken) {
            connectRoomWebSocket(newRoomId, newRoomToken, newMatchId);
          } else {
            // Direct fallback
            const ackMsg = {
              protocolVersion: 2,
              type: "match_ack",
              clientId: clientIdRef.current,
              sessionId: sessionIdRef.current,
              matchId: newMatchId,
              roomId: newRoomId,
            };
            sendMatchmaker(ackMsg);
            console.log("[match] ack sent");
          }
          break;
        }

        case "both_ready": {
          const negotiationMatchId = data.matchId || matchIdRef.current;
          if (!negotiationMatchId || negotiationStartedMatchIdRef.current === negotiationMatchId) {
            console.log("[match] Ignoring duplicate both_ready for match:", negotiationMatchId);
            break;
          }
          negotiationStartedMatchIdRef.current = negotiationMatchId;
          console.log("[match] both ready");

          // Start 15-second negotiation watchdog timer
          clearNegotiationWatchdog();
          negotiationWatchdogTimerRef.current = setTimeout(() => {
            if (stateRef.current === "negotiating") {
              console.warn("[webrtc] Negotiation watchdog timeout after 15s");
              setStatusText("Connection failed. Finding another person...");
              closePeerConnection();
              if (roomWsRef.current) {
                try {
                  roomWsRef.current.close(1000, "Negotiation watchdog timeout");
                } catch {}
                roomWsRef.current = null;
              }
              sendMatchmaker({
                type: "negotiation_failed",
                matchId: matchIdRef.current,
                sessionId: sessionIdRef.current,
              });
              handleNextPartnerRef.current?.("negotiation_timeout");
            }
          }, 15000);

          setState("negotiating");
          setStatusText("Establishing secure connection");

          // Both clients initialize their RTCPeerConnection before offer/answer
          const isResponder = roleRef.current === "responder";
          try {
            const pc = await ensurePeerConnection(isResponder);

            // Only the initiator creates the offer
            if (!isResponder && pc) {
              makingOfferRef.current = true;
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendRoomSignal({
                type: "offer",
                matchId: matchIdRef.current,
                sequence: ++sequenceRef.current,
                payload: { sdp: pc.localDescription },
              });
              console.log("[signal] offer sent");
            }
          } catch (err) {
            console.error("[webrtc] RTCPeerConnection negotiation initialization failed:", err);
          } finally {
            makingOfferRef.current = false;
          }
          break;
        }

        case "begin-negotiation": {
          // Ignored in favor of canonical both_ready
          break;
        }

        case "offer": {
          if (data.matchId && matchIdRef.current && data.matchId !== matchIdRef.current) return;
          console.log("[signal] offer received");

          let pc = peerConnRef.current;
          if (!pc || pc.signalingState === "closed") {
            try {
              pc = await ensurePeerConnection(true);
            } catch (err) {
              console.error("[webrtc] Responder ensurePeerConnection failed on offer:", err);
              return;
            }
          }

          if (!pc) {
            console.error("[webrtc] Responder PC initialization failed");
            return;
          }

          try {
            const rawSdp = data.payload?.sdp;
            const sdpInit: RTCSessionDescriptionInit = 
              typeof rawSdp === "string" 
                ? { type: "offer", sdp: rawSdp } 
                : rawSdp?.sdp 
                  ? { type: rawSdp.type || "offer", sdp: rawSdp.sdp } 
                  : rawSdp;

            await pc.setRemoteDescription(new RTCSessionDescription(sdpInit));

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            sendRoomSignal({
              type: "answer",
              matchId: matchIdRef.current,
              sequence: ++sequenceRef.current,
              payload: { sdp: pc.localDescription },
            });
            console.log("[signal] answer sent");

            // Flush queued remote ICE candidates
            while (pendingIceCandidatesRef.current.length > 0) {
              const candidate = pendingIceCandidatesRef.current.shift();
              if (candidate) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
              }
            }
          } catch (err) {
            console.error("[webrtc] Error processing offer:", err);
          }
          break;
        }

        case "answer": {
          if (data.matchId && matchIdRef.current && data.matchId !== matchIdRef.current) return;
          console.log("[signal] answer received");
          const pc = peerConnRef.current;
          if (!pc) return;

          try {
            const rawSdp = data.payload?.sdp;
            const sdpInit: RTCSessionDescriptionInit = 
              typeof rawSdp === "string" 
                ? { type: "answer", sdp: rawSdp } 
                : rawSdp?.sdp 
                  ? { type: rawSdp.type || "answer", sdp: rawSdp.sdp } 
                  : rawSdp;

            await pc.setRemoteDescription(new RTCSessionDescription(sdpInit));

            // Flush queued remote ICE candidates
            while (pendingIceCandidatesRef.current.length > 0) {
              const candidate = pendingIceCandidatesRef.current.shift();
              if (candidate) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
              }
            }
          } catch (err) {
            console.error("[webrtc] Error processing answer:", err);
          }
          break;
        }

        case "ice-candidate": {
          if (data.matchId && matchIdRef.current && data.matchId !== matchIdRef.current) return;
          const candidate = data.payload?.candidate;
          if (!candidate) return;

          if (candidate.type) {
            console.log(`[ice] candidate type: ${candidate.type}`);
          }

          const pc = peerConnRef.current;
          if (pc && pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceCandidatesRef.current.push(candidate);
          }
          break;
        }

        case "chat": {
          if (data.payload && data.payload.text) {
            const newMsg: ChatMessage = {
              id: data.payload.id || "msg_" + Date.now(),
              sender: "stranger",
              text: data.payload.text,
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            };
            setMessages((prev) => [...prev, newMsg]);
            setIsStrangerTyping(false);

            if (!isMobileChatOpenRef.current) {
              setUnreadMessagesCount((prev) => prev + 1);
            }
          }
          break;
        }

        case "typing": {
          setIsStrangerTyping(Boolean(data.payload?.isTyping));
          break;
        }

        case "partner_left":
        case "partner-left": {
          console.log("[signal] Partner left. Finding someone new while keeping camera alive...");
          clearNegotiationWatchdog();
          closePeerConnection();
          if (roomWsRef.current) {
            try {
              roomWsRef.current.close(1000, "Partner left");
            } catch {}
            roomWsRef.current = null;
          }
          setPartner(null);
          matchIdRef.current = null;
          roomIdRef.current = null;
          roomTokenRef.current = null;
          roleRef.current = null;
          negotiationStartedMatchIdRef.current = null;
          setState("queued");
          setStatusText("Partner disconnected — finding someone new");
          setMessages((prev) => [
            ...prev,
            {
              id: "sys_" + Date.now(),
              sender: "system",
              text: "Partner disconnected. Searching for someone new...",
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ]);
          break;
        }

        case "requeued": {
          console.log("[queue] requeued confirmed");
          clearNegotiationWatchdog();
          closePeerConnection();
          if (roomWsRef.current) {
            try {
              roomWsRef.current.close(1000, "Requeued");
            } catch {}
            roomWsRef.current = null;
          }
          setPartner(null);
          matchIdRef.current = null;
          roomIdRef.current = null;
          roomTokenRef.current = null;
          roleRef.current = null;
          negotiationStartedMatchIdRef.current = null;

          setState("queued");
          setStatusText("Searching for another active person");
          setMessages((prev) => [
            ...prev,
            {
              id: "sys_" + Date.now(),
              sender: "system",
              text: data.message || "Searching for another active person...",
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ]);
          if (sessionIdRef.current) {
            joinedSessionIdRef.current = sessionIdRef.current;
          }
          break;
        }

        case "match_timeout": {
          console.warn("[match] Match acknowledgement timed out. Finding someone else...");
          clearNegotiationWatchdog();
          closePeerConnection();
          if (roomWsRef.current) {
            try {
              roomWsRef.current.close(1000, "Match timeout");
            } catch {}
            roomWsRef.current = null;
          }
          setPartner(null);
          matchIdRef.current = null;
          roomIdRef.current = null;
          roomTokenRef.current = null;
          roleRef.current = null;
          negotiationStartedMatchIdRef.current = null;
          setState("queued");
          setStatusText("Match timed out — finding someone new");
          joinedSessionIdRef.current = null;
          joinQueueOnce();
          break;
        }

        case "error": {
          console.warn("[ws] Backend error message:", data.message);
          if (data.message && data.message.includes("timed out")) {
            clearNegotiationWatchdog();
            closePeerConnection();
            if (roomWsRef.current) {
              try {
                roomWsRef.current.close(1000, "Match timeout");
              } catch {}
              roomWsRef.current = null;
            }
            setPartner(null);
            matchIdRef.current = null;
            roomIdRef.current = null;
            roomTokenRef.current = null;
            roleRef.current = null;
            negotiationStartedMatchIdRef.current = null;
            setState("queued");
            setStatusText("Connection failed, finding someone else");
            joinedSessionIdRef.current = null;
            joinQueueOnce();
          }
          break;
        }
      }
    },
    [closePeerConnection, connectRoomWebSocket, ensurePeerConnection, joinQueueOnce, sendRoomSignal, sendMatchmaker, clearNegotiationWatchdog]
  );

  useEffect(() => {
    handleSocketMessageRef.current = handleSocketMessage;
  }, [handleSocketMessage]);

  // --------------------------------------------------------------------------
  // MATCHMAKER WEBSOCKET CONNECTION & AUTO-CONNECT STATE MACHINE
  // --------------------------------------------------------------------------
  const ensureMatchmakerConnected = useCallback((): Promise<WebSocket> => {
    // 1. Reuse existing OPEN socket with valid clientId
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && clientIdRef.current) {
      return Promise.resolve(wsRef.current);
    }

    // 2. Await existing in-flight connection
    if (connectingPromiseRef.current) {
      return connectingPromiseRef.current;
    }

    // 3. Create only one socket when none exists
    const currentGen = ++connectionGenerationRef.current;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/api/omegle/ws`;
    console.log(`[ws] Connecting to matchmaker (gen=${currentGen}): ${url}`);
    console.log("[ws] upgrade started");

    setWsState("CONNECTING");

    const promise = new Promise<WebSocket>((resolve, reject) => {
      let timeoutTimer: any = null;
      let pingTimer: any = null;
      let settled = false;

      // Close previous socket if it was still closing/broken
      if (wsRef.current && wsRef.current.readyState !== WebSocket.OPEN) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }

      const ws = new WebSocket(url);
      wsRef.current = ws;

      timeoutTimer = setTimeout(() => {
        if (!settled && currentGen === connectionGenerationRef.current) {
          settled = true;
          console.warn("[ws] Connection or welcome timed out after 8s");
          try {
            ws.close();
          } catch {}
          if (wsRef.current === ws) wsRef.current = null;
          reject(new Error("MATCHMAKER_CONNECT_TIMEOUT"));
        }
      }, 8000);

      ws.onopen = () => {
        if (currentGen !== connectionGenerationRef.current) return;
        console.log("[ws] open");
        reconnectAttemptsRef.current = 0;
        setShowRetryNow(false);
        setWsState("CONNECTED");
        setIsIdleAfterDelay(false);

        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ protocolVersion: 2, type: "heartbeat" }));
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        if (currentGen !== connectionGenerationRef.current) return;
        let parsed: any;
        try {
          parsed = JSON.parse(event.data);
        } catch {}

        // Resolve only after WebSocket OPEN and welcome event
        if (parsed && parsed.type === "welcome" && !settled) {
          settled = true;
          clearTimeout(timeoutTimer);
          clientIdRef.current = parsed.clientId;
          sessionIdRef.current = parsed.sessionId;
          console.log("[ws] welcome received");
          resolve(ws);
        }

        handleSocketMessageRef.current(event.data);
      };

      ws.onclose = (event) => {
        if (pingTimer) clearInterval(pingTimer);
        if (timeoutTimer) clearTimeout(timeoutTimer);

        if (currentGen !== connectionGenerationRef.current) {
          return;
        }

        console.warn(
          `[ws] closed code=${event.code} reason=${event.reason || "none"} clean=${event.wasClean}`
        );
        console.log("[ws] Disconnected from matchmaker DO");
        setWsState("IDLE");

        // Clear current clientId, join state, and socket reference
        clientIdRef.current = null;
        sessionIdRef.current = null;
        queueJoinedForClientIdRef.current = null;
        if (wsRef.current === ws) {
          wsRef.current = null;
        }

        if (!settled) {
          settled = true;
          reject(new Error("MATCHMAKER_CLOSED_BEFORE_WELCOME"));
        }

        if (userStoppedRef.current) {
          setState("idle");
          setStatusText("Session stopped. Tap Start to chat again.");
          return;
        }

        scheduleReconnectRef.current();
      };

      ws.onerror = (err) => {
        if (currentGen !== connectionGenerationRef.current) return;
        console.warn("[ws] Matchmaker error:", err);
        if (!settled) {
          settled = true;
          clearTimeout(timeoutTimer);
          reject(err);
        }
      };
    }).finally(() => {
      if (connectingPromiseRef.current === promise) {
        connectingPromiseRef.current = null;
      }
    });

    connectingPromiseRef.current = promise;
    return promise;
  }, []);

  const connectAndJoin = useCallback(
    async (options: {
      mode: "text" | "video";
      interests: string[];
      language: string;
      countryPreference: string;
    }) => {
      setState("signaling-connecting");
      setStatusText("Connecting to matchmaker...");

      const socket = await ensureMatchmakerConnected();

      if (!socket || socket.readyState !== WebSocket.OPEN) {
        throw new Error("MATCHMAKER_NOT_OPEN");
      }

      if (clientIdRef.current && sessionIdRef.current) {
        joinQueueOnce(clientIdRef.current, sessionIdRef.current, options.mode);
      }

      setState("queued");
      setStatusText("Waiting for another active person");
    },
    [ensureMatchmakerConnected, joinQueueOnce]
  );

  const scheduleReconnect = useCallback(() => {
    if (userStoppedRef.current) {
      setState("idle");
      return;
    }

    clearTimeout(reconnectTimerRef.current);

    const attempt = reconnectAttemptsRef.current++;
    const base = Math.min(1000 * 2 ** attempt, 10000);
    const jitter = Math.floor(Math.random() * 500);

    setState("reconnecting");
    setStatusText("Reconnecting to matchmaker...");

    reconnectTimerRef.current = setTimeout(async () => {
      if (userStoppedRef.current) return;
      try {
        await connectAndJoin({
          mode: textOnlyRef.current ? "text" : "video",
          interests: interestsRef.current,
          language: languageRef.current,
          countryPreference: countryPreferenceRef.current,
        });
        setShowRetryNow(false);
      } catch (err) {
        console.warn("[ws] Reconnect attempt failed:", err);
        setShowRetryNow(true);
        scheduleReconnect();
      }
    }, base + jitter);
  }, [connectAndJoin]);

  useEffect(() => {
    scheduleReconnectRef.current = scheduleReconnect;
  }, [scheduleReconnect]);

  const continueWithText = useCallback(async () => {
    setIsTextOnly(true);
    textOnlyRef.current = true;
    setCameraPermissionError(null);
    setIsCameraOff(true);
    setIsMicMuted(true);

    stopLocalMediaTracks();
    setState("signaling-connecting");
    setStatusText("Connecting with text chat...");

    try {
      // Reuses existing healthy matchmaker socket without closing it
      const socket = await ensureMatchmakerConnected();
      if (socket && socket.readyState === WebSocket.OPEN && clientIdRef.current && sessionIdRef.current) {
        joinedSessionIdRef.current = null;
        joinQueueOnce(clientIdRef.current, sessionIdRef.current, "text");
        setState("queued");
        setStatusText("Waiting for another active person");
      }
    } catch (err) {
      console.warn("[ws] continueWithText connect error:", err);
      setShowRetryNow(true);
      scheduleReconnect();
    }
  }, [ensureMatchmakerConnected, joinQueueOnce, scheduleReconnect, stopLocalMediaTracks]);

  const startAutoConnect = useCallback(async () => {
    if (!has18Confirmed) return;
    setShowRetryNow(false);
    userStoppedRef.current = false;
    reconnectAttemptsRef.current = 0;

    if (!textOnlyRef.current) {
      setState("requesting-media");
      setStatusText("Requesting camera and microphone access...");
      try {
        await acquireMediaWithFallback(facingMode);
      } catch (err) {
        console.warn("[media] Auto-connect media error:", err);
        // Media acquisition failed -> camera error modal is displayed.
        // Gating requirement: Stop here! User must select Try Again or Continue with Text.
        return;
      }
    }

    try {
      await connectAndJoin({
        mode: textOnlyRef.current ? "text" : "video",
        interests: interestsRef.current,
        language: languageRef.current,
        countryPreference: countryPreferenceRef.current,
      });
      setShowRetryNow(false);
    } catch (err) {
      console.warn("[ws] startAutoConnect connect error:", err);
      setShowRetryNow(true);
      scheduleReconnect();
    }
  }, [has18Confirmed, acquireMediaWithFallback, connectAndJoin, facingMode, scheduleReconnect]);

  // Handle Next Partner click or Esc (Keeps local camera live)
  const handleNextPartner = useCallback(
    (source: string = "user_next") => {
      console.log(`[flow] Next partner triggered via ${source}. Keeping camera alive...`);
      clearNegotiationWatchdog();
      closePeerConnection();
      if (roomWsRef.current) {
        try {
          roomWsRef.current.close(1000, "User skipped to next");
        } catch {}
        roomWsRef.current = null;
      }
      setPartner(null);
      matchIdRef.current = null;
      roomIdRef.current = null;
      roomTokenRef.current = null;
      roleRef.current = null;
      negotiationStartedMatchIdRef.current = null;

      // Do NOT set "queued" immediately — wait for server "requeued" confirmation
      setStatusText("Skipping to next person...");

      // Requirement 10: Fetch fresh TURN credentials if expired
      if (isTurnCredentialsExpired()) {
        fetchTurnCredentials(true).catch((err) => {
          console.warn("[turn] Refresh on next partner failed:", err);
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: "sys_" + Date.now(),
          sender: "system",
          text: "Skipped to next. Searching for someone new...",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);

      sendMatchmaker({
        type: "next",
        reason: source,
        interests: interestsRef.current,
        language: languageRef.current,
        countryPreference: countryPreferenceRef.current,
        mode: textOnlyRef.current ? "text" : "video",
        sessionId: sessionIdRef.current,
      });
    },
    [clearNegotiationWatchdog, closePeerConnection, isTurnCredentialsExpired, fetchTurnCredentials, sendMatchmaker]
  );

  useEffect(() => {
    handleNextPartnerRef.current = handleNextPartner;
  }, [handleNextPartner]);

  // Stop Session (Stops local media tracks and closes sockets)
  const handleStopSession = useCallback(() => {
    userStoppedRef.current = true;
    clearTimeout(reconnectTimerRef.current);
    clearNegotiationWatchdog();
    closePeerConnection();
    stopLocalMediaTracks();
    setPartner(null);
    matchIdRef.current = null;
    roomIdRef.current = null;
    roomTokenRef.current = null;
    roleRef.current = null;
    negotiationStartedMatchIdRef.current = null;
    joinedSessionIdRef.current = null;
    setState("idle");
    setStatusText("Session stopped. Tap Start to chat again.");
    sendMatchmaker({ type: "leave" });
    if (roomWsRef.current) {
      try {
        roomWsRef.current.close(1000, "User stopped session");
      } catch {}
      roomWsRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, "User stopped session");
      } catch {}
      wsRef.current = null;
    }
  }, [clearNegotiationWatchdog, closePeerConnection, sendMatchmaker, stopLocalMediaTracks]);

  // Block Stranger
  const handleBlock = () => {
    if (partner) {
      handleNextPartner("block_partner");
    }
  };

  // Keyboard Shortcuts (Esc = Next, Enter in chat = send)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (stateRef.current === "queued" || stateRef.current === "matched" || stateRef.current === "negotiating" || stateRef.current === "connected") {
          e.preventDefault();
          handleNextPartner("escape_key");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNextPartner]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    mobileChatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Send message through DataChannel or Room WS
  const handleSendMessage = () => {
    if (!inputText.trim()) return;

    const newMsg: ChatMessage = {
      id: "msg_" + Date.now(),
      sender: "me",
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, newMsg]);
    setInputText("");

    const dc = dataChannelRef.current;
    if (dc && dc.readyState === "open") {
      try {
        dc.send(JSON.stringify({ type: "chat", id: newMsg.id, text: newMsg.text }));
      } catch {}
    } else {
      sendRoomSignal({ type: "chat", payload: { id: newMsg.id, text: newMsg.text } });
    }
  };

  // Send typing indicator
  const sendTypingSignal = (isTyping: boolean) => {
    const dc = dataChannelRef.current;
    if (dc && dc.readyState === "open") {
      try {
        dc.send(JSON.stringify({ type: "typing", isTyping }));
      } catch {}
    } else {
      sendRoomSignal({ type: "typing", payload: { isTyping } });
    }
  };

  // Auto-start on mount only if autoStart is true AND has18Confirmed is true
  useEffect(() => {
    if (has18Confirmed && autoStart && !startedRef.current) {
      startedRef.current = true;
      startAutoConnect();
    }

    return () => {
      closePeerConnectionRef.current();
      stopLocalMediaTracks();
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Unmounting");
        } catch {}
      }
      if (roomWsRef.current) {
        try {
          roomWsRef.current.close(1000, "Unmounting");
        } catch {}
      }
    };
  }, [autoStart, has18Confirmed, startAutoConnect, stopLocalMediaTracks]);

  // Idle timeout detector
  useEffect(() => {
    if (wsState === "IDLE") {
      const t = setTimeout(() => setIsIdleAfterDelay(true), 1200);
      return () => clearTimeout(t);
    } else {
      setIsIdleAfterDelay(false);
    }
  }, [wsState]);

  // Interests management
  const handleAddInterest = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && interestInput.trim()) {
      e.preventDefault();
      const val = interestInput.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
      if (val && !interests.includes(val) && interests.length < 5) {
        setInterests((prev) => [...prev, val]);
      }
      setInterestInput("");
    }
  };

  const handleRemoveInterest = (tag: string) => {
    setInterests((prev) => prev.filter((t) => t !== tag));
  };

  const handleTapToPlay = () => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.play().then(() => {
        setNeedsTapToPlay(false);
      }).catch(() => {});
    }
  };

  return (
    <div className="w-full h-[100dvh] flex flex-col bg-[#07060D] text-white select-none overflow-hidden font-sans relative">
      {/* 
        ========================================================================
        1. 18+ MANDATORY SAFETY CONFIRMATION MODAL
        ========================================================================
      */}
      {show18Modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm bg-slate-900 border border-white/15 rounded-3xl p-6 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center mx-auto mb-3 border border-red-500/30">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-black text-white mb-2">Age Verification</h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-6">
              Omegle Live connects adults aged 18 and older for spontaneous live video conversations. You must be at least 18 years old to proceed.
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  try {
                    localStorage.setItem("chitchat_18_confirmed", "true");
                  } catch {}
                  setHas18Confirmed(true);
                  setShow18Modal(false);
                  startAutoConnect();
                }}
                className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 text-white font-black text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>I am 18+ — Enter Live Chat</span>
              </button>
              <button
                onClick={onClose}
                className="w-full min-h-[48px] py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 
        ========================================================================
        2. CAMERA UNAVAILABLE COMPACT OVERLAY (Requirement 6)
        ========================================================================
      */}
      {cameraPermissionError && !show18Modal && !isTextOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-slate-900 border border-white/15 rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center mx-auto mb-3 border border-red-500/30">
              <VideoOff className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-white mb-2">Camera unavailable</h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-6">
              {cameraPermissionError}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={async () => {
                  try {
                    await acquireMediaWithFallback(facingMode, selectedVideoDevice, selectedAudioDevice);
                    await connectAndJoin({
                      mode: "video",
                      interests: interestsRef.current,
                      language: languageRef.current,
                      countryPreference: countryPreferenceRef.current,
                    });
                  } catch (err) {
                    console.warn("[media] Retry camera failed:", err);
                  }
                }}
                className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 text-white font-bold text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
              <button
                onClick={continueWithText}
                className="w-full min-h-[48px] py-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-indigo-300" />
                <span>Continue with Text</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 
        ========================================================================
        3. PRE-MATCH SETTINGS MODAL (Interests & Hardware)
        ========================================================================
      */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-slate-900 border border-white/15 rounded-3xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setShowSettingsModal(false)}
              className="absolute top-4 right-4 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-xl hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-white mb-4 flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-400" />
              <span>Preferences & Devices</span>
            </h3>

            {/* Interests Setup */}
            <div className="mb-5">
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Matching Interests (Tags)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {interests.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-semibold"
                  >
                    #{tag}
                    <button onClick={() => handleRemoveInterest(tag)} className="hover:text-white ml-1">×</button>
                  </span>
                ))}
              </div>
              {interests.length < 5 && (
                <input
                  type="text"
                  placeholder="Add interest (press Enter)"
                  value={interestInput}
                  onChange={(e) => setInterestInput(e.target.value)}
                  onKeyDown={handleAddInterest}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              )}
            </div>

            {/* Camera Selector */}
            {videoDevices.length > 0 && (
              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Camera Device</label>
                <select
                  value={selectedVideoDevice}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedVideoDevice(id);
                    acquireMediaWithFallback(facingMode, id, selectedAudioDevice);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Default Camera</option>
                  {videoDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${d.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Microphone Selector */}
            {audioDevices.length > 0 && (
              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Microphone Device</label>
                <select
                  value={selectedAudioDevice}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedAudioDevice(id);
                    acquireMediaWithFallback(facingMode, selectedVideoDevice, id);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Default Microphone</option>
                  {audioDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Microphone ${d.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Text Only Option */}
            <div className="pt-3 border-t border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white">Text-Only Mode</div>
                <div className="text-[11px] text-slate-400">Chat without enabling camera or microphone</div>
              </div>
              <button
                onClick={() => {
                  if (isTextOnly) {
                    setIsTextOnly(false);
                    textOnlyRef.current = false;
                    acquireMediaWithFallback(facingMode);
                  } else {
                    continueWithText();
                  }
                }}
                className={`min-w-[48px] px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  isTextOnly ? "bg-indigo-600 text-white" : "bg-white/10 text-slate-300"
                }`}
              >
                {isTextOnly ? "Active" : "Enable"}
              </button>
            </div>

            <button
              onClick={() => setShowSettingsModal(false)}
              className="mt-6 w-full min-h-[48px] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs uppercase tracking-wider transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* 
        ========================================================================
        4. CLEAN HEADER BAR (Height <= 56px, NO Technical Text)
        ========================================================================
      */}
      <header className="h-14 max-h-[56px] flex items-center justify-between px-3 sm:px-5 bg-[#0E0D18]/95 border-b border-white/10 backdrop-blur-xl shrink-0 z-30">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-red-500 via-purple-500 to-indigo-500 flex items-center justify-center font-black text-sm shadow-md shadow-red-500/30 shrink-0">
            ⚡
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-white">ChitChat PRO</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
              Omegle Live
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Real-time Live Users Count */}
          <div 
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] sm:text-xs font-bold backdrop-blur-md shadow-[0_0_12px_rgba(16,185,129,0.15)]"
            title={`${liveUsers > 0 ? liveUsers.toLocaleString() : availablePartners} live users on Omegle Live (${availablePartners} in waiting queue)`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#10B981]" />
            <span>{liveUsers} {liveUsers === 1 ? "Live User" : "Live Users"}</span>
            {availablePartners > 0 && (
              <span className="text-white/40 text-[10px] hidden xs:inline font-normal">({availablePartners} in queue)</span>
            )}
          </div>

          {/* Preferences Button */}
          <button
            onClick={() => setShowSettingsModal(true)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-xs font-bold bg-white/5 text-slate-400 hover:text-white transition-all cursor-pointer"
            title="Preferences & Audio/Video Devices"
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Safe Debug Panel Toggle (Only visible with ?debug=1) */}
          {isDebugParam && (
            <button
              onClick={() => setIsDebugVisible((prev) => !prev)}
              className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isDebugVisible ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30" : "bg-white/5 text-slate-400 hover:text-white"
              }`}
              title="Toggle WebRTC Debug HUD"
            >
              <Sliders className="w-4 h-4" />
            </button>
          )}

          {/* Exit / Close Window Button */}
          <button
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-xl bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
            title="Exit Omegle Live"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </header>

      {/* 
        ========================================================================
        5. MAIN CONTENT AREA (Full-Screen Remote Video + Movable PiP Local Video)
        ========================================================================
      */}
      <div className="flex-1 relative flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* Video Screens Container */}
        <div className="flex-1 relative flex flex-col p-0 sm:p-3 overflow-hidden min-h-0">
          {/* Dual Videos Container: Full-screen on mobile, 2-column grid on desktop */}
          <div className="flex-1 relative sm:grid sm:grid-cols-2 gap-0 sm:gap-3 overflow-hidden min-h-0 w-full h-full">
            {/* 1. REMOTE VIDEO (Stranger) — Full screen on mobile */}
            <div className="absolute inset-0 sm:relative sm:inset-auto flex-1 rounded-none sm:rounded-3xl bg-[#12111D] border-0 sm:border sm:border-white/10 overflow-hidden flex items-center justify-center shadow-2xl group w-full h-full">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                onPlaying={() => {
                  console.log("[remote-video] playing");
                }}
                className="w-full h-full object-cover"
              />

              {/* Tap to play overlay */}
              {needsTapToPlay && (
                <div
                  onClick={handleTapToPlay}
                  className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 cursor-pointer"
                >
                  <div className="w-14 h-14 rounded-full bg-indigo-600 flex items-center justify-center text-white shadow-xl animate-pulse mb-2">
                    <Play className="w-6 h-6 fill-white ml-1" />
                  </div>
                  <span className="text-xs font-bold text-white">Tap to Play Stranger Video</span>
                </div>
              )}

              {/* Status Placeholder when Not Connected */}
              {state !== "connected" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-radial from-slate-900 to-[#0B0A14] select-none z-10">
                  <div className="relative w-16 h-16 sm:w-20 sm:h-20 mb-3 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-2 border-dashed border-indigo-500/40 animate-spin" style={{ animationDuration: "10s" }} />
                    <div className="absolute inset-2 rounded-full border-2 border-dashed border-red-500/30 animate-spin" style={{ animationDuration: "6s", animationDirection: "reverse" }} />
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-indigo-500/20 flex items-center justify-center text-xl sm:text-2xl animate-pulse">
                      🌍
                    </div>
                  </div>

                  <h4 className="text-sm sm:text-base font-extrabold text-white mb-1">
                    {statusText}
                  </h4>

                  <p className="text-[11px] sm:text-xs text-slate-400 max-w-xs leading-relaxed px-2">
                    {state === "queued"
                      ? "Connecting with active peers worldwide. No account required."
                      : state === "matched" || state === "negotiating"
                      ? "Match found. Negotiating secure peer connection..."
                      : state === "reconnecting"
                      ? "Network interrupted. Reconnecting..."
                      : state === "requesting-media"
                      ? "Allow camera & microphone access to meet people."
                      : state === "signaling-connecting"
                      ? "Connecting to live matchmaker..."
                      : "Tap Next anytime to meet someone new."}
                  </p>

                  {showRetryNow && (
                    <button
                      onClick={() => {
                        setShowRetryNow(false);
                        reconnectAttemptsRef.current = 0;
                        clearTimeout(reconnectTimerRef.current);
                        startAutoConnect();
                      }}
                      className="mt-3 px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-indigo-500/25 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Now</span>
                    </button>
                  )}
                </div>
              )}

              {/* Top-Left Partner Location Tag (Well away from top-right PiP box) */}
              {partner && (
                <div className="absolute top-3 left-3 z-20 max-w-[65%] rounded-2xl bg-[#090812]/90 border border-white/15 p-2.5 backdrop-blur-xl shadow-2xl animate-in slide-in-from-top-2 duration-300">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{partner.flag}</span>
                    <div className="truncate">
                      <div className="text-xs font-black text-white leading-tight truncate">
                        {partner.region || partner.countryName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium truncate">
                        {partner.name || "Stranger"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. LOCAL VIDEO (You) — Movable PiP Box on Mobile (110×150px) / Side-by-Side Panel on Desktop */}
            <div
              onTouchStart={handlePipTouchStart}
              onTouchMove={handlePipTouchMove}
              onTouchEnd={handlePipTouchEnd}
              style={pipPos ? { left: `${pipPos.x}px`, top: `${pipPos.y}px`, right: "auto", bottom: "auto" } : undefined}
              className={`absolute top-3 right-3 z-20 w-[110px] h-[150px] rounded-2xl border-2 border-white/25 shadow-2xl overflow-hidden bg-black/85 backdrop-blur-md cursor-grab active:cursor-grabbing transition-shadow sm:relative sm:top-auto sm:right-auto sm:z-auto sm:w-auto sm:h-auto sm:flex-1 sm:rounded-3xl sm:border sm:border-white/10 sm:cursor-default flex items-center justify-center ${
                cameraPermissionError && !isTextOnly ? "hidden" : ""
              }`}
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
              />

              {/* Text-Only Active Badge inside PiP */}
              {isTextOnly && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center bg-slate-900/95 z-10">
                  <FileText className="w-5 h-5 text-indigo-300 mb-1" />
                  <div className="text-[10px] font-bold text-white">Text Only</div>
                </div>
              )}

              {/* Camera Off Overlay */}
              {isCameraOff && !isTextOnly && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center bg-slate-900/90 z-10">
                  <VideoOff className="w-5 h-5 text-red-400 mb-1" />
                  <div className="text-[9px] font-bold text-slate-300">Camera Off</div>
                </div>
              )}
            </div>
          </div>

          {/* 
            ====================================================================
            DESKTOP BOTTOM ACTION BAR (Visible on screens >= 640px)
            ====================================================================
          */}
          <div className="hidden sm:flex items-center justify-between gap-2 p-2 bg-[#0E0D18]/95 border border-white/10 rounded-2xl backdrop-blur-xl shrink-0 mt-3">
            <div className="flex items-center gap-2">
              {wsState === "IDLE" && isIdleAfterDelay && (
                <button
                  disabled={state === "reconnecting"}
                  onClick={() => {
                    if (!has18Confirmed) {
                      setShow18Modal(true);
                    } else {
                      startAutoConnect();
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-indigo-600 hover:from-emerald-600 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 animate-pulse"
                >
                  <Play className="w-4 h-4" />
                  <span>Start</span>
                </button>
              )}

              <button
                onClick={() => handleNextPartner("user_next_click")}
                disabled={state !== "queued" && state !== "matched" && state !== "negotiating" && state !== "connected"}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg shadow-indigo-500/20 flex items-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Next</span>
                <span className="hidden lg:inline text-xs opacity-75 font-normal ml-0.5">(ESC)</span>
              </button>

              <button
                onClick={handleStopSession}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs sm:text-sm font-bold border border-white/10 transition-all cursor-pointer"
              >
                Stop
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={toggleMic}
                className={`p-2.5 rounded-xl border transition-all ${
                  isMicMuted ? "bg-red-500/20 border-red-500/40 text-red-400" : "bg-white/5 border-white/10 text-white hover:bg-white/10"
                }`}
                title={isMicMuted ? "Unmute Mic" : "Mute Mic"}
              >
                {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                onClick={toggleCamera}
                className={`p-2.5 rounded-xl border transition-all ${
                  isCameraOff ? "bg-red-500/20 border-red-500/40 text-red-400" : "bg-white/5 border-white/10 text-white hover:bg-white/10"
                }`}
                title={isCameraOff ? "Turn On Camera" : "Turn Off Camera"}
              >
                {isCameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              </button>

              <button
                onClick={flipCamera}
                className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all"
                title="Flip Camera"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>

              {/* Desktop Chat Sidebar Toggle (for large screens) */}
              <button
                onClick={() => {
                  setIsChatMinimized((prev) => !prev);
                  if (isChatMinimized) setUnreadMessagesCount(0);
                }}
                className="lg:hidden px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer relative"
              >
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <span>{isChatMinimized ? "Open Chat" : "Hide Chat"}</span>
                {unreadMessagesCount > 0 && isChatMinimized && (
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center animate-bounce">
                    {unreadMessagesCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* 
          ======================================================================
          DESKTOP CHAT SIDEBAR (Visible on screens >= 1024px)
          ======================================================================
        */}
        <div
          className={`hidden lg:flex flex-col bg-[#0B0A14] border-l border-white/10 transition-all duration-300 shrink-0 z-20 w-80 xl:w-96`}
        >
          {/* Chat Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#0E0D18]">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="text-xs font-bold text-white">Live Chat</span>
              {partner && (
                <span className="text-[11px] text-slate-400 truncate max-w-[120px]">
                  with {partner.name || "Stranger"}
                </span>
              )}
            </div>
          </div>

          {/* Messages Container */}
          <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-500">
                <MessageSquare className="w-8 h-8 mb-2 opacity-30 text-indigo-400" />
                <p className="text-xs">Messages are private & peer-to-peer</p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.sender === "me"
                      ? "items-end"
                      : m.sender === "system"
                      ? "items-center"
                      : "items-start"
                  }`}
                >
                  {m.sender === "system" ? (
                    <div className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] text-slate-400 my-1 text-center">
                      {m.text}
                    </div>
                  ) : (
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs break-words shadow ${
                        m.sender === "me"
                          ? "bg-indigo-600 text-white rounded-br-none"
                          : "bg-white/10 text-slate-100 rounded-bl-none border border-white/10"
                      }`}
                    >
                      <div>{m.text}</div>
                      <div className="text-[9px] opacity-60 text-right mt-0.5">{m.time}</div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={chatBottomRef} />
          </div>

          {/* Typing Indicator */}
          {isStrangerTyping && (
            <div className="px-3 py-1 text-[11px] text-amber-400 font-medium italic animate-pulse bg-white/5 border-t border-white/5">
              Stranger is typing...
            </div>
          )}

          {/* Desktop Chat Input */}
          <form onSubmit={handleSendMessage} className="p-2.5 border-t border-white/10 bg-[#0E0D18] flex items-center gap-2">
            <input
              type="text"
              placeholder="Type a message..."
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                sendTypingSignal(true);
              }}
              onBlur={() => sendTypingSignal(false)}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/5 border border-white/10 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/50"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center transition-all cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      {/* 
        ========================================================================
        6. MOBILE BOTTOM ACTION BAR (Requirement 5: Fixed above safe area)
        ========================================================================
      */}
      <div
        className="sm:hidden fixed inset-x-0 bottom-0 z-30 px-3 pt-2 bg-gradient-to-t from-black via-black/90 to-transparent backdrop-blur-xl flex items-center justify-between gap-1.5"
        style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}
      >
        {/* Mute Audio (min 48×48px) */}
        <button
          onClick={toggleMic}
          className={`min-w-[48px] min-h-[48px] rounded-2xl flex items-center justify-center transition-all ${
            isMicMuted ? "bg-red-500/20 border border-red-500/40 text-red-400" : "bg-white/10 text-white"
          }`}
          title={isMicMuted ? "Unmute Mic" : "Mute Mic"}
        >
          {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {/* Camera Video Toggle (min 48×48px) */}
        <button
          onClick={toggleCamera}
          className={`min-w-[48px] min-h-[48px] rounded-2xl flex items-center justify-center transition-all ${
            isCameraOff ? "bg-red-500/20 border border-red-500/40 text-red-400" : "bg-white/10 text-white"
          }`}
          title={isCameraOff ? "Turn On Camera" : "Turn Off Camera"}
        >
          {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </button>

        {/* Flip Camera (min 48×48px) */}
        <button
          onClick={flipCamera}
          className="min-w-[48px] min-h-[48px] rounded-2xl bg-white/10 text-white flex items-center justify-center active:scale-95 transition-all"
          title="Flip Camera"
        >
          <SwitchCamera className="w-5 h-5" />
        </button>

        {/* Chat Toggle with Unread Badge (min 48×48px) */}
        <button
          onClick={() => {
            setIsMobileChatOpen((prev) => {
              if (!prev) setUnreadMessagesCount(0);
              return !prev;
            });
          }}
          className="min-w-[48px] min-h-[48px] rounded-2xl bg-white/10 text-white flex items-center justify-center relative active:scale-95 transition-all"
          title="Chat"
        >
          <MessageSquare className="w-5 h-5 text-indigo-400" />
          {unreadMessagesCount > 0 && !isMobileChatOpen && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center animate-bounce shadow-md">
              {unreadMessagesCount}
            </span>
          )}
        </button>

        {/* Next Partner Button (Primary CTA, No "ESC" text on mobile!) */}
        <button
          onClick={() => handleNextPartner("user_next_click")}
          disabled={state !== "queued" && state !== "matched" && state !== "negotiating" && state !== "connected"}
          className="flex-1 min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-sm uppercase tracking-wider shadow-lg shadow-red-500/25 flex items-center justify-center gap-1.5 active:scale-95 transition-all"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Next</span>
        </button>

        {/* Overflow / More Menu Button (min 48×48px) */}
        <div className="relative">
          <button
            onClick={() => setShowOverflowMenu((prev) => !prev)}
            className="min-w-[48px] min-h-[48px] rounded-2xl bg-white/10 text-slate-300 hover:text-white flex items-center justify-center active:scale-95 transition-all"
            title="More Options"
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {showOverflowMenu && (
            <div className="absolute right-0 bottom-14 z-50 w-48 rounded-2xl bg-slate-900 border border-white/15 p-2 shadow-2xl backdrop-blur-2xl flex flex-col gap-1 animate-in slide-in-from-bottom-2 duration-150">
              <button
                onClick={() => {
                  setShowOverflowMenu(false);
                  handleStopSession();
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl hover:bg-white/10 text-slate-200 text-xs font-semibold flex items-center gap-2 text-left"
              >
                <span>⏹ Stop Chat</span>
              </button>
              <button
                onClick={() => {
                  setShowOverflowMenu(false);
                  setShowSettingsModal(true);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl hover:bg-white/10 text-slate-200 text-xs font-semibold flex items-center gap-2 text-left"
              >
                <Settings className="w-4 h-4 text-indigo-400" />
                <span>Settings</span>
              </button>
              <button
                onClick={() => {
                  setShowOverflowMenu(false);
                  setShowReportModal(true);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl hover:bg-red-500/20 text-red-300 text-xs font-semibold flex items-center gap-2 text-left"
              >
                <Flag className="w-4 h-4 text-red-400" />
                <span>Report Partner</span>
              </button>
              <button
                onClick={() => {
                  setShowOverflowMenu(false);
                  onClose();
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl hover:bg-white/10 text-slate-400 text-xs font-semibold flex items-center gap-2 text-left border-t border-white/10"
              >
                <X className="w-4 h-4" />
                <span>Exit</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 
        ========================================================================
        7. MOBILE BOTTOM SHEET CHAT OVERLAY (Max 45dvh, Closed by Default)
        ========================================================================
      */}
      {isMobileChatOpen && (
        <div
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 max-h-[45dvh] h-[45dvh] bg-[#0E0D18]/95 border-t border-white/15 rounded-t-3xl shadow-2xl backdrop-blur-2xl flex flex-col animate-in slide-in-from-bottom duration-200"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#12111D]">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="text-xs font-bold text-white">Live Chat</span>
              {partner && (
                <span className="text-[11px] text-slate-400 truncate max-w-[120px]">
                  with {partner.name || "Stranger"}
                </span>
              )}
            </div>
            <button
              onClick={() => setIsMobileChatOpen(false)}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center p-2 text-slate-400 hover:text-white"
              aria-label="Close Chat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-500">
                <MessageSquare className="w-6 h-6 mb-2 opacity-40 text-indigo-400" />
                <p className="text-xs">Send a message to start chatting</p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.sender === "me"
                      ? "items-end"
                      : m.sender === "system"
                      ? "items-center"
                      : "items-start"
                  }`}
                >
                  {m.sender === "system" ? (
                    <div className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] text-slate-400 my-1 text-center">
                      {m.text}
                    </div>
                  ) : (
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs break-words shadow ${
                        m.sender === "me"
                          ? "bg-indigo-600 text-white rounded-br-none"
                          : "bg-white/10 text-slate-100 rounded-bl-none border border-white/10"
                      }`}
                    >
                      <div>{m.text}</div>
                      <div className="text-[9px] opacity-60 text-right mt-0.5">{m.time}</div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={mobileChatBottomRef} />
          </div>

          {/* Typing Indicator */}
          {isStrangerTyping && (
            <div className="px-3 py-1 text-[11px] text-amber-400 font-medium italic animate-pulse bg-white/5 border-t border-white/5">
              Stranger is typing...
            </div>
          )}

          {/* Chat Input */}
          <form onSubmit={handleSendMessage} className="p-2 border-t border-white/10 bg-[#0E0D18] flex items-center gap-2">
            <input
              type="text"
              placeholder="Type a message..."
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                sendTypingSignal(true);
              }}
              onBlur={() => sendTypingSignal(false)}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/5 border border-white/10 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/50"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center transition-all cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* 
        ========================================================================
        8. REPORT MODAL
        ========================================================================
      */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-slate-900 border border-white/15 rounded-3xl p-6 shadow-2xl">
            <h3 className="text-base font-black text-white mb-2 flex items-center gap-2">
              <Flag className="w-4 h-4 text-red-400" />
              <span>Report Stranger</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              Help keep our community safe. Select a reason for reporting this user:
            </p>
            <div className="space-y-2 mb-5 text-xs">
              {[
                { id: "inappropriate", label: "Inappropriate / Nudity" },
                { id: "harassment", label: "Harassment or Hate Speech" },
                { id: "spam", label: "Spam or Advertising" },
                { id: "underage", label: "Under 18 User" },
              ].map((r) => (
                <label key={r.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 cursor-pointer">
                  <input
                    type="radio"
                    name="reportReason"
                    value={r.id}
                    checked={reportReason === r.id}
                    onChange={() => setReportReason(r.id)}
                    className="accent-red-500"
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowReportModal(false)}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowReportModal(false);
                  handleBlock();
                }}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
              >
                Submit & Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 
        ========================================================================
        9. DEBUG HUD (Strictly available ONLY with ?debug=1)
        ========================================================================
      */}
      {isDebugVisible && isDebugParam && (
        <div className="absolute top-16 left-4 z-50 p-4 rounded-2xl bg-black/90 border border-indigo-500/40 text-[11px] font-mono text-slate-200 shadow-2xl backdrop-blur-md max-w-xs space-y-1.5">
          <div className="font-bold text-indigo-300 border-b border-white/10 pb-1 flex justify-between items-center">
            <span>WebRTC Debug HUD (?debug=1)</span>
            <button onClick={() => setIsDebugVisible(false)} className="text-slate-400 hover:text-white">×</button>
          </div>
          <div>State: <span className="text-emerald-400">{state}</span></div>
          <div>Signaling: <span className="text-indigo-300">{debugSignalingState}</span></div>
          <div>ICE Gathering: <span className="text-indigo-300">{debugIceGatheringState}</span></div>
          <div>ICE Connection: <span className="text-indigo-300">{debugIceConnectionState}</span></div>
          <div>Connection: <span className="text-indigo-300">{debugConnectionState}</span></div>
          <div>Candidate: <span className="text-indigo-300">{selectedCandidateType}</span></div>
          {pingMs !== null && <div>Ping: <span className="text-amber-400">{pingMs}ms</span></div>}
          <div>MatchId: <span className="text-slate-400">{matchIdRef.current ? `${matchIdRef.current.slice(0, 10)}...` : "none"}</span></div>
          <div>Role: <span className="text-slate-400">{roleRef.current || "none"}</span></div>
        </div>
      )}
    </div>
  );
};

export default OmegleMesh;
