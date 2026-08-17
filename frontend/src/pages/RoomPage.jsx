// RoomPage.jsx
import React, { useEffect, useCallback, useRef, useState } from "react";
import { UseSocket } from "../providers/socket";
import { useParams, useSearchParams } from "react-router-dom";
import { UsePeer } from "../providers/peer";
import { ReactSketchCanvas } from "react-sketch-canvas";
import Chat from "./Chat";

function RoomPage() {
  const socket = UseSocket();
  const { roomId } = useParams();
  const [searchParams] = useSearchParams();
  const email = searchParams.get("email");
  const [chatOpen, setChatOpen] = useState(false);
  const username = email || `User${Math.floor(Math.random() * 1000)}`;

  const {
    peer,
    CreateOffer,
    CreateAnswer,
    setRemoteDescription,
    addIceCandidate,
    onLocalIceCandidate, // register callback for local ice candidates
    connectionState,
    remoteStream,
    addLocalTracks,
  } = UsePeer();

  const canvasRef = useRef(null);
  const dataChannelRef = useRef(null);
  const targetEmailRef = useRef(null); // store who we're talking to for ICE forwarding
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);

  const [isChannelOpen, setIsChannelOpen] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [otherUserConnected, setOtherUserConnected] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [mediaError, setMediaError] = useState(null);

  // ---- Video meeting: capture local camera/mic and attach to the peer ----
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        // Attach tracks so they're included the next time an offer/answer is made
        addLocalTracks(stream);
      } catch (err) {
        console.error("Error accessing camera/mic:", err);
        setMediaError(
          "Camera/microphone unavailable. You can still draw and chat.",
        );
      }
    })();

    return () => {
      cancelled = true;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Play the remote peer's video/audio once it arrives
  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setMicOn(track.enabled);
    }
  }, []);

  const toggleCam = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setCamOn(track.enabled);
    }
  }, []);

  // Utility: send a structured message via dataChannel or fallback socket event
  const sendDrawingMessage = useCallback(
    (payload) => {
      const msg = JSON.stringify(payload);
      if (
        dataChannelRef.current &&
        dataChannelRef.current.readyState === "open"
      ) {
        dataChannelRef.current.send(msg);
      } else {
        // Fallback: broadcast through socket so peers still get messages
        if (socket && roomId) {
          socket.emit("drawing-data", { roomId, stroke: payload });
        }
      }
    },
    [socket, roomId],
  );

  // Setup handler for incoming data channel messages
  const setupDataChannel = useCallback(
    (channel) => {
      dataChannelRef.current = channel;

      channel.onopen = async () => {
        console.log("DataChannel open");
        setIsChannelOpen(true);
        // Send full canvas paths so the other peer syncs up
        try {
          const paths = await canvasRef.current?.exportPaths();
          sendDrawingMessage({ type: "full-sync", paths: paths || [] });
        } catch (e) {
          // ignore
        }
      };

      channel.onclose = () => {
        console.log("DataChannel closed");
        setIsChannelOpen(false);
      };

      channel.onmessage = async (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (!payload || !canvasRef.current) return;

          if (payload.type === "stroke") {
            // loadPaths expects an array of path objects
            await canvasRef.current.loadPaths([payload.stroke]);
          } else if (payload.type === "clear") {
            canvasRef.current.clearCanvas();
          } else if (payload.type === "undo") {
            canvasRef.current.undo();
          } else if (payload.type === "full-sync") {
            // Replace current canvas with remote canvas
            if (Array.isArray(payload.paths)) {
              // clear then load all
              await canvasRef.current.clearCanvas();
              if (payload.paths.length) {
                await canvasRef.current.loadPaths(payload.paths);
              }
            }
          }
        } catch (err) {
          console.error("Error handling DC message", err);
        }
      };
    },
    [sendDrawingMessage],
  );

  // Register local ICE candidate forwarder
  useEffect(() => {
    if (!onLocalIceCandidate || !socket) return;
    // onLocalIceCandidate gives us candidate objects as they appear locally
    const cb = (candidate) => {
      const to = targetEmailRef.current;
      if (!to) return;
      socket.emit("ice-candidate", {
        candidate,
        to,
        from: email,
        roomId,
      });
    };
    onLocalIceCandidate(cb);
    return () => {
      onLocalIceCandidate(null); // remove callback
    };
  }, [onLocalIceCandidate, socket, email, roomId]);

  // Join room once and re-join on socket reconnect
  useEffect(() => {
    if (!socket || !roomId || !email) return;

    const join = () => {
      socket.emit("join-room", { roomId, emailId: email });
    };

    // join initially
    join();

    // re-join after socket reconnects
    socket.on("connect", join);

    // Handle fallback drawing-data from server
    socket.on("drawing-data", ({ stroke }) => {
      if (!stroke || !canvasRef.current) return;
      // stroke may be a payload object like { type, stroke } from fallback
      const { type } = stroke || {};
      (async () => {
        if (!type) return; // ignore
        if (type === "stroke") {
          await canvasRef.current.loadPaths([stroke.stroke]);
        } else if (type === "clear") {
          canvasRef.current.clearCanvas();
        } else if (type === "undo") {
          canvasRef.current.undo();
        } else if (type === "full-sync") {
          await canvasRef.current.clearCanvas();
          if (Array.isArray(stroke.paths) && stroke.paths.length) {
            await canvasRef.current.loadPaths(stroke.paths);
          }
        }
      })();
    });

    return () => {
      socket.off("connect", join);
      socket.off("drawing-data");
    };
  }, [socket, roomId, email]);

  // Signaling handlers
  useEffect(() => {
    if (!socket || !peer || !email || !roomId) return;

    // once we receive joined-room the server sends the other users in room
    socket.on("joined-room", ({ users }) => {
      setIsConnected(true);
      const others = users || [];
      if (others.length > 0) {
        setOtherUserConnected(true);
        // If there are existing users, we (the newcomer) will *not* create offer here.
        // The existing users will receive 'user-joined' and create offers to the new user.
      } else {
        setOtherUserConnected(false);
      }
    });

    // existing users receive 'user-joined' when a new user comes in -> create offer
    socket.on("user-joined", async ({ emailId }) => {
      if (!emailId || emailId === email) return;
      setOtherUserConnected(true);

      try {
        // create data channel (initiator)
        const channel = peer.createDataChannel("drawing");
        targetEmailRef.current = emailId; // we will send ICE to this user
        setupDataChannel(channel);

        // local camera/mic tracks (if ready) were already attached via addLocalTracks,
        // so this offer will carry both the whiteboard data channel and video/audio.
        const offer = await CreateOffer();
        socket.emit("offer", { offer, to: emailId, from: email, roomId });
      } catch (err) {
        console.error("Error creating offer for user-joined:", err);
      }
    });

    socket.on("receive-offer", async ({ offer, from }) => {
      if (!offer || !from) return;
      try {
        targetEmailRef.current = from;
        await setRemoteDescription(offer);
        // When answering, set up datachannel handler to accept their channel
        peer.ondatachannel = (event) => {
          setupDataChannel(event.channel);
        };
        const answer = await CreateAnswer();
        socket.emit("answer", { answer, to: from, from: email, roomId });
      } catch (err) {
        console.error("Error handling received offer:", err);
      }
    });

    socket.on("receive-answer", async ({ answer, from }) => {
      if (!answer) return;
      try {
        await setRemoteDescription(answer);
      } catch (err) {
        console.error("Error setting remote description for answer:", err);
      }
    });

    // ICE candidates received from other peer via signaling
    socket.on("ice-candidate", async ({ candidate }) => {
      if (!candidate) return;
      try {
        await addIceCandidate(candidate);
      } catch (err) {
        console.error("Error adding remote ICE candidate:", err);
      }
    });

    // When someone leaves
    socket.on("user-left", ({ emailId }) => {
      if (!emailId) return;
      // If the user leaving was our target, clear state
      if (targetEmailRef.current === emailId) {
        targetEmailRef.current = null;
        if (dataChannelRef.current) {
          dataChannelRef.current.close();
          dataChannelRef.current = null;
        }
        setIsChannelOpen(false);
        setOtherUserConnected(false);
      }
    });

    return () => {
      socket.off("joined-room");
      socket.off("user-joined");
      socket.off("receive-offer");
      socket.off("receive-answer");
      socket.off("ice-candidate");
      socket.off("user-left");
    };
  }, [
    socket,
    peer,
    email,
    roomId,
    CreateOffer,
    CreateAnswer,
    setRemoteDescription,
    addIceCandidate,
    setupDataChannel,
  ]);

  // When a stroke is made locally, send it
  const handleStroke = useCallback(async () => {
    if (!canvasRef.current) return;
    try {
      const paths = await canvasRef.current.exportPaths();
      const latestStroke =
        paths && paths.length ? paths[paths.length - 1] : null;
      if (latestStroke) {
        sendDrawingMessage({ type: "stroke", stroke: latestStroke });
      }
    } catch (err) {
      console.error("Error exporting paths:", err);
    }
  }, [sendDrawingMessage]);

  const handleClear = useCallback(async () => {
    if (!canvasRef.current) return;
    await canvasRef.current.clearCanvas();
    sendDrawingMessage({ type: "clear" });
  }, [sendDrawingMessage]);

  const handleUndo = useCallback(async () => {
    if (!canvasRef.current) return;
    await canvasRef.current.undo();
    sendDrawingMessage({ type: "undo" });
  }, [sendDrawingMessage]);

  // cleanup on unmount
  useEffect(() => {
    return () => {
      if (dataChannelRef.current) {
        try {
          dataChannelRef.current.close();
        } catch (e) {}
        dataChannelRef.current = null;
      }
      targetEmailRef.current = null;
    };
  }, []);

  // UI
  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-6xl mx-auto">
        <div className="bg-white rounded-lg shadow-lg p-6 mb-4">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h2 className="text-2xl font-bold">Room: {roomId}</h2>
              <p className="text-gray-600">User: {email}</p>
            </div>
            <div className="flex gap-2">
              <span
                className={`px-3 py-1 rounded-full text-sm ${isConnected ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}
              >
                Room: {isConnected ? "Connected" : "Connecting..."}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-sm ${isChannelOpen ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}
              >
                Peer: {isChannelOpen ? "Connected" : "Waiting..."}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-sm ${otherUserConnected ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}`}
              >
                {otherUserConnected
                  ? "Other User Present"
                  : "Waiting for others"}
              </span>
            </div>
          </div>

          {/* Video meeting panel */}
          <div
            className="relative rounded-lg overflow-hidden bg-black mb-4"
            style={{ height: "360px" }}
          >
            {remoteStream ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-300 text-sm">
                {otherUserConnected
                  ? "Waiting for video..."
                  : "No one else has joined yet"}
              </div>
            )}

            {/* Local camera preview (picture-in-picture) */}
            <div
              className="absolute bottom-3 right-3 rounded-md overflow-hidden border-2 border-white shadow-lg bg-gray-800"
              style={{ width: "160px", height: "120px" }}
            >
              {camOn ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-300 text-xs">
                  Camera off
                </div>
              )}
            </div>

            {/* Mic / camera controls */}
            <div className="absolute bottom-3 left-3 flex gap-2">
              <button
                onClick={toggleMic}
                className={`px-3 py-2 rounded-full text-sm ${micOn ? "bg-gray-700 text-white" : "bg-red-600 text-white"}`}
              >
                {micOn ? "🎤 Mute" : "🔇 Unmute"}
              </button>
              <button
                onClick={toggleCam}
                className={`px-3 py-2 rounded-full text-sm ${camOn ? "bg-gray-700 text-white" : "bg-red-600 text-white"}`}
              >
                {camOn ? "📷 Stop Video" : "📷 Start Video"}
              </button>
            </div>

            {mediaError && (
              <div className="absolute top-3 left-3 right-3 bg-yellow-100 text-yellow-800 text-xs px-3 py-2 rounded">
                {mediaError}
              </div>
            )}
          </div>

          <div className="border rounded-lg p-2 bg-gray-50">
            <ReactSketchCanvas
              ref={canvasRef}
              strokeColor="#000"
              strokeWidth={2}
              width="100%"
              height="500px"
              onStroke={handleStroke}
              style={{
                border: "none",
                borderRadius: "0.5rem",
                backgroundColor: "white",
              }}
            />
          </div>

          <div className="mt-4 flex justify-center gap-4">
            <button
              onClick={handleClear}
              className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
            >
              Clear Canvas
            </button>
            <button
              onClick={handleUndo}
              className="px-4 py-2 bg-gray-500 text-white rounded hover:bg-gray-600 transition-colors"
            >
              Undo
            </button>
          </div>

          <div className="flex justify-between gap-2 mb-4 mt-4">
            <span
              className={`px-3 py-1 rounded-full text-sm ${connectionState === "connected" ? "bg-green-100 text-green-800" : connectionState === "connecting" ? "bg-yellow-100 text-yellow-800" : "bg-red-100 text-red-800"}`}
            >
              WebRTC: {connectionState}
            </span>
            <button
              style={{
                padding: "10px",
                background: "#333",
                color: "#fff",
                borderRadius: "8px",
              }}
              onClick={() => setChatOpen(true)}
            >
              💬 Chat
            </button>
          </div>
        </div>
      </div>
      {/* Chat Component */}
      {chatOpen && (
        <Chat username={username} onClose={() => setChatOpen(false)} />
      )}
    </div>
  );
}

export default RoomPage;
