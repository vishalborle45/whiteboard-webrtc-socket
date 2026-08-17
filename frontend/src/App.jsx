import { BrowserRouter, Routes, Route, useNavigate } from "react-router-dom";
import { useState } from "react";
import RoomPage from "./pages/RoomPage";
import { PeerProvider } from "./providers/peer";
import { Socketprovider } from "./providers/socket";

function App() {
  const [email, setEmail] = useState("");
  const [roomId, setRoomId] = useState("");

  const navigate = useNavigate();

  const handleJoinRoom = () => {
    if (!email || !roomId) {
      return alert("email and roomId are required");
    }

    // Simply navigate to room page with email and roomId
    navigate(`/room/${roomId}?email=${encodeURIComponent(email)}`);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <Socketprovider>
        <PeerProvider>
          <Routes>
            <Route
              path="/"
              element={
                <div className="flex flex-col items-center justify-center min-h-screen p-4">
                  <div className="bg-white p-8 rounded-lg shadow-lg w-full max-w-md">
                    <h1 className="text-2xl font-bold text-center mb-2">
                      Join Collaboration Room
                    </h1>
                    <p className="text-center text-gray-600 text-sm mb-6">
                      Real-time video meetings, a shared whiteboard, and live
                      chat — powered by WebRTC peer-to-peer connections and
                      Socket.io signaling.
                    </p>
                    <input
                      type="email"
                      placeholder="Enter your email here"
                      className="w-full p-2 mb-4 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="Enter Room code"
                      className="w-full p-2 mb-4 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                      onChange={(e) => setRoomId(e.target.value)}
                    />
                    <button
                      onClick={handleJoinRoom}
                      className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600 transition-colors"
                    >
                      Enter Room
                    </button>
                  </div>
                </div>
              }
            />
            <Route path="/room/:roomId" element={<RoomPage />} />
          </Routes>
        </PeerProvider>
      </Socketprovider>
    </div>
  );
}

export default App;
