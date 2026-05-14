import { useState, useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";

// ── Replace this with your deployed server URL after deploying backend ──
const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const C = {
  bg: "#080809",
  surface: "#111114",
  card: "#18181C",
  border: "#222228",
  accent: "#6366F1",
  accentHover: "#4F46E5",
  accentDim: "#6366F115",
  accentLight: "#A5B4FC",
  green: "#10B981",
  red: "#EF4444",
  text: "#F0F0F8",
  muted: "#7070A0",
  subtle: "#40404A",
  white: "#FFFFFF",
};

function generateRoomId() {
  return Math.random().toString(36).substring(2, 10);
}

// ── Home Screen ──────────────────────────────────────────────
function HomeScreen({ onCreateRoom, onJoinRoom }) {
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");

  const handleJoin = () => {
    const code = joinCode.trim();
    if (!code) { setError("Enter a room code or link"); return; }
    const id = code.includes("/") ? code.split("/").pop() : code;
    onJoinRoom(id);
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24 }}>

      {/* Background glow */}
      <div style={{ position: "fixed", top: "30%", left: "50%", transform: "translateX(-50%)", width: 600, height: 400, background: `radial-gradient(ellipse, ${C.accentDim} 0%, transparent 70%)`, pointerEvents: "none" }} />

      <div style={{ width: "100%", maxWidth: 420, position: "relative" }}>

        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: C.text, letterSpacing: "-0.03em", marginBottom: 8 }}>
            Meet<span style={{ color: C.accentLight }}>ly</span>
          </div>
          <div style={{ fontSize: 15, color: C.muted, lineHeight: 1.6 }}>
            Private video calls. No signup.<br />Share a link, connect instantly.
          </div>
        </div>

        {/* Create room */}
        <button onClick={onCreateRoom}
          style={{
            width: "100%", padding: "16px", borderRadius: 14, border: "none",
            background: `linear-gradient(135deg, ${C.accent} 0%, #8B5CF6 100%)`,
            color: C.white, fontSize: 16, fontWeight: 700, cursor: "pointer",
            fontFamily: "inherit", marginBottom: 12, transition: "opacity 0.15s",
            boxShadow: `0 8px 32px ${C.accentDim}`, letterSpacing: "-0.01em",
          }}
          onMouseEnter={e => e.currentTarget.style.opacity = "0.9"}
          onMouseLeave={e => e.currentTarget.style.opacity = "1"}>
          Create a room
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "20px 0" }}>
          <div style={{ flex: 1, height: 1, background: C.border }} />
          <div style={{ fontSize: 13, color: C.subtle }}>or join existing</div>
          <div style={{ flex: 1, height: 1, background: C.border }} />
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={joinCode}
            onChange={e => { setJoinCode(e.target.value); setError(""); }}
            onKeyDown={e => e.key === "Enter" && handleJoin()}
            placeholder="Paste room link or code..."
            style={{
              flex: 1, padding: "13px 16px", background: C.surface,
              border: `1px solid ${error ? C.red : C.border}`, borderRadius: 12,
              color: C.text, fontSize: 14, fontFamily: "inherit", outline: "none",
              transition: "border-color 0.15s",
            }}
            onFocus={e => e.target.style.borderColor = C.accent}
            onBlur={e => e.target.style.borderColor = error ? C.red : C.border}
          />
          <button onClick={handleJoin}
            style={{ padding: "13px 20px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, color: C.text, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", transition: "all 0.15s", whiteSpace: "nowrap" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = C.accent; e.currentTarget.style.color = C.accentLight; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.text; }}>
            Join →
          </button>
        </div>
        {error && <div style={{ fontSize: 13, color: C.red, marginTop: 8 }}>{error}</div>}

        {/* Features */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 40 }}>
          {[
            { icon: "🔒", label: "Private", sub: "End-to-end" },
            { icon: "⚡", label: "Instant", sub: "No signup" },
            { icon: "💬", label: "Chat", sub: "Text + video" },
          ].map(f => (
            <div key={f.label} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 10px", textAlign: "center" }}>
              <div style={{ fontSize: 20, marginBottom: 4 }}>{f.icon}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 2 }}>{f.label}</div>
              <div style={{ fontSize: 11, color: C.muted }}>{f.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Call Screen ──────────────────────────────────────────────
function CallScreen({ roomId, onLeave }) {
  const [status, setStatus] = useState("waiting"); // waiting | connected | ended
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [showChat, setShowChat] = useState(false);
  const [unread, setUnread] = useState(0);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const messagesEndRef = useRef(null);
  const peerIdRef = useRef(null);

  const roomUrl = `${window.location.origin}/${roomId}`;

  const copyLink = () => {
    navigator.clipboard.writeText(roomUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const cleanup = useCallback(() => {
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    pcRef.current?.close();
    socketRef.current?.disconnect();
  }, []);

  const handleLeave = useCallback(() => {
    cleanup();
    onLeave();
  }, [cleanup, onLeave]);

  const createPeerConnection = useCallback((socket) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    // Add local tracks
    localStreamRef.current?.getTracks().forEach(track => {
      pc.addTrack(track, localStreamRef.current);
    });

    // Remote stream
    pc.ontrack = (e) => {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = e.streams[0];
      }
    };

    // ICE candidates
    pc.onicecandidate = (e) => {
      if (e.candidate && peerIdRef.current) {
        socket.emit("ice-candidate", { to: peerIdRef.current, candidate: e.candidate });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setStatus("connected");
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed") setStatus("ended");
    };

    return pc;
  }, []);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      // Get media
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      } catch (err) {
        console.error("Media error:", err);
      }

      // Connect socket
      const socket = io(SERVER_URL, { transports: ["websocket"] });
      socketRef.current = socket;

      socket.on("connect", () => {
        socket.emit("join-room", roomId);
      });

      socket.on("joined", ({ others }) => {
        if (others.length > 0) {
          // Someone already in room — initiate call
          peerIdRef.current = others[0];
          const pc = createPeerConnection(socket);
          pc.createOffer().then(offer => {
            pc.setLocalDescription(offer);
            socket.emit("offer", { to: others[0], offer });
          });
        }
      });

      socket.on("user-joined", async (peerId) => {
        peerIdRef.current = peerId;
        createPeerConnection(socket);
      });

      socket.on("offer", async ({ from, offer }) => {
        peerIdRef.current = from;
        const pc = pcRef.current || createPeerConnection(socket);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("answer", { to: from, answer });
      });

      socket.on("answer", async ({ answer }) => {
        await pcRef.current?.setRemoteDescription(new RTCSessionDescription(answer));
      });

      socket.on("ice-candidate", async ({ candidate }) => {
        try { await pcRef.current?.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
      });

      socket.on("chat-message", ({ message }) => {
        if (!mounted) return;
        setMessages(m => [...m, { text: message, from: "them", time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }]);
        setUnread(u => u + 1);
      });

      socket.on("user-left", () => {
        if (!mounted) return;
        setStatus("ended");
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      });

      socket.on("room-full", () => {
        if (!mounted) return;
        setStatus("full");
      });
    };

    init();
    return () => { mounted = false; cleanup(); };
  }, [roomId, createPeerConnection, cleanup]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = () => {
    const msg = chatInput.trim();
    if (!msg || !socketRef.current) return;
    socketRef.current.emit("chat-message", { roomId, message: msg });
    setMessages(m => [...m, { text: msg, from: "me", time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }]);
    setChatInput("");
  };

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setMicOn(track.enabled); }
  };

  const toggleCam = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) { track.enabled = !track.enabled; setCamOn(track.enabled); }
  };

  if (status === "full") return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Room is full</div>
      <div style={{ fontSize: 14, color: C.muted }}>This room already has 2 people in it.</div>
      <button onClick={onLeave} style={{ padding: "10px 24px", background: C.accent, border: "none", borderRadius: 10, color: C.white, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Go back</button>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", flexDirection: "column", color: C.text, fontFamily: "inherit" }}>

      {/* Header */}
      <div style={{ height: 52, background: C.surface, borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 20px", flexShrink: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-0.02em" }}>
          Meet<span style={{ color: C.accentLight }}>ly</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ fontSize: 12, color: C.muted, background: C.card, padding: "4px 10px", borderRadius: 6, fontFamily: "monospace" }}>{roomId}</div>
          <button onClick={copyLink}
            style={{ padding: "6px 12px", background: copied ? C.green + "22" : C.card, border: `1px solid ${copied ? C.green : C.border}`, borderRadius: 8, color: copied ? C.green : C.muted, fontSize: 12, cursor: "pointer", fontFamily: "inherit", fontWeight: 600, transition: "all 0.2s" }}>
            {copied ? "Copied!" : "Copy link"}
          </button>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: status === "connected" ? C.green : status === "waiting" ? C.accent : C.red, boxShadow: `0 0 8px ${status === "connected" ? C.green : status === "waiting" ? C.accent : C.red}` }} />
          <div style={{ fontSize: 12, color: C.muted }}>
            {status === "connected" ? "Connected" : status === "waiting" ? "Waiting for guest..." : "Call ended"}
          </div>
        </div>
      </div>

      {/* Main */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* Video area */}
        <div style={{ flex: 1, position: "relative", background: "#050506" }}>

          {/* Remote video */}
          <video ref={remoteVideoRef} autoPlay playsInline
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />

          {/* Waiting overlay */}
          {status !== "connected" && (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "rgba(5,5,6,0.9)", gap: 16 }}>
              {status === "waiting" ? (
                <>
                  <div style={{ fontSize: 14, color: C.muted, marginBottom: 8 }}>Share this link to invite someone</div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <div style={{ padding: "10px 16px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, color: C.accentLight, fontFamily: "monospace", maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {roomUrl}
                    </div>
                    <button onClick={copyLink}
                      style={{ padding: "10px 16px", background: C.accent, border: "none", borderRadius: 10, color: C.white, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                      {copied ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: C.subtle, marginTop: 8 }}>Waiting for them to join...</div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.text }}>Call ended</div>
                  <div style={{ fontSize: 14, color: C.muted }}>The other person left the room.</div>
                  <button onClick={onLeave} style={{ marginTop: 8, padding: "10px 24px", background: C.accent, border: "none", borderRadius: 10, color: C.white, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                    Go home
                  </button>
                </>
              )}
            </div>
          )}

          {/* Local video (picture-in-picture) */}
          <div style={{ position: "absolute", bottom: 80, right: 16, width: 160, height: 100, borderRadius: 12, overflow: "hidden", border: `2px solid ${C.border}`, background: C.card, boxShadow: "0 4px 20px rgba(0,0,0,0.5)" }}>
            <video ref={localVideoRef} autoPlay playsInline muted
              style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
            {!camOn && (
              <div style={{ position: "absolute", inset: 0, background: C.card, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>📷</div>
            )}
          </div>

          {/* Controls */}
          <div style={{ position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 10, alignItems: "center" }}>
            {[
              { icon: micOn ? "🎤" : "🔇", label: micOn ? "Mute" : "Unmute", action: toggleMic, active: micOn },
              { icon: camOn ? "📹" : "📷", label: camOn ? "Stop video" : "Start video", action: toggleCam, active: camOn },
            ].map(btn => (
              <button key={btn.label} onClick={btn.action}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 16px", background: btn.active ? "rgba(255,255,255,0.1)" : "rgba(239,68,68,0.2)", border: `1px solid ${btn.active ? "rgba(255,255,255,0.15)" : C.red + "44"}`, borderRadius: 12, cursor: "pointer", color: C.text, fontFamily: "inherit", transition: "all 0.15s" }}>
                <span style={{ fontSize: 20 }}>{btn.icon}</span>
                <span style={{ fontSize: 10, color: C.muted }}>{btn.label}</span>
              </button>
            ))}

            {/* Chat toggle */}
            <button onClick={() => { setShowChat(s => !s); setUnread(0); }}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 16px", background: showChat ? C.accentDim : "rgba(255,255,255,0.1)", border: `1px solid ${showChat ? C.accent : "rgba(255,255,255,0.15)"}`, borderRadius: 12, cursor: "pointer", color: C.text, fontFamily: "inherit", position: "relative", transition: "all 0.15s" }}>
              <span style={{ fontSize: 20 }}>💬</span>
              <span style={{ fontSize: 10, color: C.muted }}>Chat</span>
              {unread > 0 && !showChat && (
                <div style={{ position: "absolute", top: 4, right: 4, width: 16, height: 16, borderRadius: "50%", background: C.red, fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{unread}</div>
              )}
            </button>

            {/* End call */}
            <button onClick={handleLeave}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "10px 20px", background: C.red, border: "none", borderRadius: 12, cursor: "pointer", color: C.white, fontFamily: "inherit" }}>
              <span style={{ fontSize: 20 }}>📵</span>
              <span style={{ fontSize: 10 }}>End</span>
            </button>
          </div>
        </div>

        {/* Chat panel */}
        {showChat && (
          <div style={{ width: 300, background: C.surface, borderLeft: `1px solid ${C.border}`, display: "flex", flexDirection: "column", flexShrink: 0 }}>
            <div style={{ padding: "14px 16px", borderBottom: `1px solid ${C.border}`, fontSize: 13, fontWeight: 600, color: C.text }}>Chat</div>

            <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
              {messages.length === 0 && (
                <div style={{ fontSize: 13, color: C.subtle, textAlign: "center", marginTop: 20 }}>No messages yet</div>
              )}
              {messages.map((m, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: m.from === "me" ? "flex-end" : "flex-start" }}>
                  <div style={{
                    maxWidth: "80%", padding: "8px 12px", borderRadius: m.from === "me" ? "12px 12px 4px 12px" : "12px 12px 12px 4px",
                    background: m.from === "me" ? C.accent : C.card,
                    color: C.text, fontSize: 13, lineHeight: 1.5, wordBreak: "break-word",
                  }}>
                    {m.text}
                  </div>
                  <div style={{ fontSize: 10, color: C.subtle, marginTop: 2 }}>{m.time}</div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            <div style={{ padding: "12px 14px", borderTop: `1px solid ${C.border}`, display: "flex", gap: 8 }}>
              <input value={chatInput} onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && sendMessage()}
                placeholder="Type a message..."
                style={{ flex: 1, padding: "9px 12px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, fontFamily: "inherit", outline: "none" }}
                onFocus={e => e.target.style.borderColor = C.accent}
                onBlur={e => e.target.style.borderColor = C.border}
              />
              <button onClick={sendMessage}
                style={{ padding: "9px 14px", background: C.accent, border: "none", borderRadius: 8, color: C.white, fontSize: 14, cursor: "pointer" }}>→</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── App root ─────────────────────────────────────────────────
export default function App() {
  const [roomId, setRoomId] = useState(() => {
    const path = window.location.pathname.replace(/^\//, "");
    return path || null;
  });

  const handleCreateRoom = () => {
    const id = generateRoomId();
    window.history.pushState({}, "", `/${id}`);
    setRoomId(id);
  };

  const handleJoinRoom = (id) => {
    window.history.pushState({}, "", `/${id}`);
    setRoomId(id);
  };

  const handleLeave = () => {
    window.history.pushState({}, "", "/");
    setRoomId(null);
  };

  if (roomId) return <CallScreen roomId={roomId} onLeave={handleLeave} />;
  return <HomeScreen onCreateRoom={handleCreateRoom} onJoinRoom={handleJoinRoom} />;
}
