
import { io } from "socket.io-client";

const SOCKET_URL =
    import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

const socket = io(SOCKET_URL, {
    autoConnect: false,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
});

// ==========================================
// CONNECT SOCKET
// ==========================================

export const connectSocket = () => {
    const token = localStorage.getItem("token");

    if (!token) {
        console.warn("Socket connection skipped: authentication token missing.");
        return;
    }

    socket.auth = { token };

    if (!socket.connected) {
        socket.connect();
    }
};

// ==========================================
// DISCONNECT SOCKET
// ==========================================

export const disconnectSocket = () => {
    if (socket.connected) {
        socket.disconnect();
    }
};

// ==========================================
// UPDATE SOCKET AUTHENTICATION
// ==========================================

export const updateSocketToken = (token) => {
    if (!token) {
        disconnectSocket();
        socket.auth = {};
        return;
    }

    socket.auth = { token };

    if (socket.connected) {
        socket.disconnect();
        socket.connect();
    }
};

export default socket;
