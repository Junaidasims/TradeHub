// socket.js — Manages the WebSocket connection to the backend.
//
// WebSockets are like a phone call that stays open — the server can push
// data to the browser at any time without the browser asking first.
// This is how instant messages and real-time notifications work.
//
// We only ever create ONE connection (called a Singleton pattern).
// If a connection already exists, we reuse it instead of creating a new one.

import { io } from 'socket.io-client';

// Get the backend server URL from the environment variable.
// We strip "/api" from the end because Socket.io connects to the base URL,
// not the /api path (e.g. "https://backend.onrender.com", not ".../api")
const rawUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
const SOCKET_URL = rawUrl.replace(/\/api\/?$/, '').replace(/\/+$/, '') || 'http://localhost:5000';

// This variable holds the single socket connection.
// It starts as null — no connection until the user logs in.
let socket = null;

// Returns the current socket (or null if not connected)
export function getSocket() {
  return socket;
}

// Creates a new socket connection using the user's auth token.
// Called when the user logs in.
export function connectSocket(token) {
  // If already connected, just return the existing connection
  if (socket && socket.connected) {
    return socket;
  }

  // Create a new connection to the backend
  socket = io(SOCKET_URL, {
    auth: { token: token },    // Send the JWT token so the server can verify our identity
    withCredentials: true,     // Send cookies too
    transports: ['websocket', 'polling'] // Try WebSocket first, fall back to HTTP polling
  });

  // Log when connection succeeds
  socket.on('connect', function () {
    console.log('Socket connected:', socket.id);
  });

  // Log if connection fails
  socket.on('connect_error', function (err) {
    console.error('Socket connection error:', err.message);
  });

  return socket;
}

// Closes the socket connection and clears it.
// Called when the user logs out.
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

// Default export as an object (some files import it this way)
const socketUtil = { getSocket, connectSocket, disconnectSocket };
export default socketUtil;
