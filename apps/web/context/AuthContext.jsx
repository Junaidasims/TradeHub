'use client';

// AuthContext.jsx — Manages who is logged in across the entire app.
//
// React Context is like a "shared box" of data that any component can read.
// Without context, we would have to pass the logged-in user as a prop
// through every single component — which gets messy quickly.
//
// This file creates the AuthContext box and fills it with:
//   user    — the logged-in user's data (or null if not logged in)
//   loading — true while we are checking if the user is still logged in
//   login   — a function to call after a successful login
//   logout  — a function to call when the user clicks "Log Out"

import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '@/lib/api';
import { connectSocket, disconnectSocket } from '@/lib/socket';

// Step 1: Create the context (the "shared box")
const AuthContext = createContext(undefined);

// Step 2: Create the Provider component.
// Wrap the entire app in this component (done in layout.jsx)
// so every page can access the user data.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);       // Logged-in user data, or null
  const [loading, setLoading] = useState(true); // True while checking login status on page load

  // -------------------------------------------------------
  // On first load: check if the user is already logged in
  // by looking for a token in localStorage.
  // If found, ask the backend to confirm the token is valid.
  // -------------------------------------------------------
  useEffect(function () {
    // Listen for the custom 'auth-logout' event fired by api.js
    // when the server returns a 401 (token expired or invalid)
    function handleForcedLogout() {
      setUser(null);
      disconnectSocket();
    }
    window.addEventListener('auth-logout', handleForcedLogout);

    // Check if a token was saved from a previous session
    async function checkIfLoggedIn() {
      const token = localStorage.getItem('token');

      if (token) {
        try {
          // Ask the backend: "is this token still valid?"
          const res = await api.get('/auth/me');
          setUser(res.data); // Token is valid — restore the user's session
          connectSocket(token); // Re-connect to Socket.io for real-time features
        } catch (err) {
          // Token is invalid or expired — clear it and treat user as logged out
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
      }

      setLoading(false); // Done checking — app can now render
    }

    checkIfLoggedIn();

    // Clean up the event listener when this component unmounts
    return function () {
      window.removeEventListener('auth-logout', handleForcedLogout);
    };
  }, []);

  // -------------------------------------------------------
  // login — called by the login and register pages after success
  // Saves the token and stores the user in state
  // -------------------------------------------------------
  async function login(token, userData) {
    // Save the token so it survives page refresh
    localStorage.setItem('token', token);

    if (userData) {
      // If user data was passed directly, use it right away
      setUser(userData);
    } else {
      // Otherwise fetch the full user data from the backend
      const res = await api.get('/auth/me');
      setUser(res.data);
    }

    // Connect to Socket.io now that the user is logged in
    connectSocket(token);
  }

  // -------------------------------------------------------
  // logout — called when the user clicks the logout button
  // Clears everything and disconnects from Socket.io
  // -------------------------------------------------------
  async function logout() {
    try {
      // Tell the backend to clear the httpOnly cookie
      await api.post('/auth/logout');
    } catch (err) {
      // Even if this fails, we still clear the local data
    }

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    disconnectSocket();
    setUser(null);
  }

  // Step 3: Provide the user data and functions to all child components
  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// Step 4: Export a simple hook so components can easily read the context.
// Usage in any component: const { user, login, logout } = useAuth();
export function useAuth() {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
