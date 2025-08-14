// server.js
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import http from "http";
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
    },
});
app.use(cors());
app.use(express.json());
const emailToSocketMap = new Map();
const socketToEmailMap = new Map();
const roomToUsers = new Map();
io.on("connection", (socket) => {
    console.log("client connected", socket.id);
    socket.on("join-room", (data) => {
        const { roomId, emailId } = data || {};
        if (!roomId || !emailId) {
            return socket.emit("error", { message: "roomId and emailId are required" });
        }
        // Remove previous mapping for this email (if any)
        const existingSocket = emailToSocketMap.get(emailId);
        if (existingSocket && existingSocket !== socket.id) {
            socketToEmailMap.delete(existingSocket);
        }
        // Save maps
        emailToSocketMap.set(emailId, socket.id);
        socketToEmailMap.set(socket.id, emailId);
        socket.join(roomId);
        const roomUsers = roomToUsers.get(roomId) || new Set();
        roomUsers.add(emailId);
        roomToUsers.set(roomId, roomUsers);
        // send joined-room with other users in room (excluding this one)
        socket.emit("joined-room", {
            roomId,
            users: Array.from(roomUsers).filter(u => u !== emailId),
        });
        // notify others that new user joined
        socket.broadcast.to(roomId).emit("user-joined", { emailId });
    });
    // handle offer/answer forwarding
    socket.on("offer", (data) => {
        const { offer, to, from, roomId } = data || {};
        const toSocketId = emailToSocketMap.get(to);
        if (toSocketId) {
            io.to(toSocketId).emit("receive-offer", { offer, from, roomId });
        }
        else {
            console.log("offer: no socket found for", to);
        }
    });
    socket.on("answer", (data) => {
        const { answer, to, from, roomId } = data || {};
        const toSocketId = emailToSocketMap.get(to);
        if (toSocketId) {
            io.to(toSocketId).emit("receive-answer", { answer, from, roomId });
        }
        else {
            console.log("answer: no socket found for", to);
        }
    });
    // ICE forwarding (basic retry once)
    socket.on("ice-candidate", (data) => {
        const { candidate, to, from } = data || {};
        const toSocketId = emailToSocketMap.get(to);
        if (toSocketId) {
            io.to(toSocketId).emit("ice-candidate", { candidate, from });
        }
        else {
            // one retry after tiny delay
            setTimeout(() => {
                const retrySocket = emailToSocketMap.get(to);
                if (retrySocket) {
                    io.to(retrySocket).emit("ice-candidate", { candidate, from });
                }
            }, 500);
        }
    });
    // drawing-data fallback broadcast when DC not available
    socket.on("drawing-data", (data) => {
        console.log("drawing-data received");
        const { roomId, stroke } = data || {};
        if (!roomId)
            return;
        socket.broadcast.to(roomId).emit("drawing-data", { stroke });
    });
    socket.on('chat-message', ({ roomId, message, sender }) => {
        const chatData = { sender, message, time: Date.now() };
        io.to(roomId).emit('chat-message', chatData);
    });
    socket.on("disconnect", () => {
        const email = socketToEmailMap.get(socket.id);
        if (email) {
            emailToSocketMap.delete(email);
            socketToEmailMap.delete(socket.id);
            // remove from all rooms
            const rooms = Array.from(roomToUsers.keys());
            rooms.forEach((r) => {
                const set = roomToUsers.get(r);
                if (set && set.has(email)) {
                    set.delete(email);
                    if (set.size === 0) {
                        roomToUsers.delete(r);
                    }
                    else {
                        roomToUsers.set(r, set);
                        // notify remaining users
                        socket.broadcast.to(r).emit("user-left", { emailId: email });
                    }
                }
            });
        }
        console.log("client disconnected", socket.id);
    });
});
server.listen(8000, () => {
    console.log("signaling server listening on 8000");
});
//# sourceMappingURL=index.js.map