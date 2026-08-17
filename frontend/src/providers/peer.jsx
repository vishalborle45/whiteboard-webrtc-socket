// peer.js
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";

const PeerContext = createContext(null);

const iceServers = [
  { urls: "stun:stun.l.google.com:19302" },
  // add more STUN/TURN servers if you have them
];

export const UsePeer = () => useContext(PeerContext);

export const PeerProvider = ({ children }) => {
  const [connectionState, setConnectionState] = useState("new");
  const [remoteStream, setRemoteStream] = useState(null);
  const localIceCallbackRef = useRef(null);

  const peer = useMemo(() => {
    const p = new RTCPeerConnection({ iceServers });

    p.oniceconnectionstatechange = () => {
      setConnectionState(p.iceConnectionState);
    };

    p.onconnectionstatechange = () => {
      setConnectionState(p.connectionState);
    };

    // when local ICE discovered, call registered callback
    p.onicecandidate = (event) => {
      if (event.candidate) {
        const candidate = event.candidate;
        const cb = localIceCallbackRef.current;
        if (cb && typeof cb === "function") {
          cb(candidate);
        }
      }
    };

    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Receive remote audio/video tracks (video meeting) as they arrive
  useEffect(() => {
    peer.ontrack = (event) => {
      const [stream] = event.streams;
      setRemoteStream(stream);
    };
    return () => {
      peer.ontrack = null;
    };
  }, [peer]);

  const CreateOffer = useCallback(async () => {
    try {
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      return offer;
    } catch (err) {
      console.error("CreateOffer error:", err);
      throw err;
    }
  }, [peer]);

  const CreateAnswer = useCallback(async () => {
    try {
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      return answer;
    } catch (err) {
      console.error("CreateAnswer error:", err);
      throw err;
    }
  }, [peer]);

  const setRemoteDescription = useCallback(
    async (sdp) => {
      try {
        await peer.setRemoteDescription(new RTCSessionDescription(sdp));
      } catch (err) {
        console.error("setRemoteDescription error:", err);
        throw err;
      }
    },
    [peer],
  );

  const addIceCandidate = useCallback(
    async (candidate) => {
      try {
        if (!candidate) return;
        await peer.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("addIceCandidate error:", err);
        // swallow errors for intermittent candidate timing issues
      }
    },
    [peer],
  );

  const onLocalIceCandidate = useCallback((cb) => {
    // pass null to clear
    localIceCallbackRef.current = cb;
  }, []);

  // Attach local camera/mic tracks to the peer connection so they are
  // included in the next offer/answer (video meeting support).
  const addLocalTracks = useCallback(
    (stream) => {
      if (!stream) return;
      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });
    },
    [peer],
  );

  // Stop sending our tracks and reset the remote stream (e.g. on leave/unmount)
  const clearRemoteStream = useCallback(() => {
    setRemoteStream(null);
  }, []);

  // cleanup on unmount
  useEffect(() => {
    return () => {
      try {
        peer.close();
      } catch (e) {}
    };
  }, [peer]);

  return (
    <PeerContext.Provider
      value={{
        peer,
        CreateOffer,
        CreateAnswer,
        setRemoteDescription,
        addIceCandidate,
        onLocalIceCandidate,
        connectionState,
        remoteStream,
        addLocalTracks,
        clearRemoteStream,
      }}
    >
      {children}
    </PeerContext.Provider>
  );
};
