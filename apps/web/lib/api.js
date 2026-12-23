// api.js — A pre-configured HTTP client for talking to the backend.
// Instead of writing the full backend URL and headers every time,
// we set them up once here and import this file wherever we need it.
//
// Built on top of "axios" — a popular library for making HTTP requests.
// It is simpler and more powerful than the browser's built-in fetch().

import axios from 'axios';

// Get the backend URL from the environment variable.
// In development this is "http://localhost:5000/api"
// In production this is the Render backend URL set in Vercel.
const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

// Remove any trailing slash to avoid double-slash URLs like "/api//listings"
const API_URL = rawApiUrl.replace(/\/+$/, '');

// Create the axios instance with our default settings
const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true  // Always send cookies (for the httpOnly auth cookie)
});

// ---------------------------------------------------------
// REQUEST interceptor — runs before EVERY request is sent
// Its job: attach the auth token from localStorage to the request header
// This is needed because Socket.io uses the token from localStorage
// and the cookie alone is not always reliable across environments
// ---------------------------------------------------------
api.interceptors.request.use(function (config) {
  // Only run in the browser (not during server-side rendering)
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = 'Bearer ' + token;
    }
  }
  return config;
});

// ---------------------------------------------------------
// RESPONSE interceptor — runs after EVERY response is received
// Its job: if the server returns 401 (Unauthorized), log the user out
// This handles cases like: token expired, token deleted from server side
// ---------------------------------------------------------
api.interceptors.response.use(
  // Success case — just pass the response through unchanged
  function (response) {
    return response;
  },
  // Error case — check if it's a 401 and handle logout
  function (error) {
    if (error.response && error.response.status === 401) {
      // Only run in the browser
      if (typeof window !== 'undefined') {
        // Clear the stored token and user data
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        // Fire a custom event — AuthContext listens for this and clears the user state
        window.dispatchEvent(new Event('auth-logout'));
      }
    }
    // Always reject the promise so the calling code can handle the error
    return Promise.reject(error);
  }
);

export default api;
