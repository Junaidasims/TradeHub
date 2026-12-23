// auth.js — Handles user registration, login, logout, and fetching the logged-in user.
// Routes:
//   POST /api/auth/register  — create a new account
//   POST /api/auth/login     — log in with email + password
//   POST /api/auth/logout    — clear the auth cookie
//   GET  /api/auth/me        — get the currently logged-in user's data

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');   // Used to hash passwords so we never store plain text
const jwt = require('jsonwebtoken'); // Used to create and verify tokens
const User = require('../models/User');
const auth = require('../middleware/auth'); // Protects the /me route

// ---------------------------------------------------------
// Helper: Create a JWT token for a user
// The token contains the user's id and expires in 7 days
// ---------------------------------------------------------
function generateToken(user) {
  return jwt.sign(
    { user: { id: user._id } },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ---------------------------------------------------------
// Helper: Cookie settings for storing the token
// In production: secure + sameSite=none (required for cross-origin)
// In development: not secure so it works on localhost
// ---------------------------------------------------------
function getCookieOptions() {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,                              // JS cannot read this cookie (prevents XSS attacks)
    maxAge: 7 * 24 * 60 * 60 * 1000,            // 7 days in milliseconds
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction                          // HTTPS only in production
  };
}

// ---------------------------------------------------------
// POST /api/auth/register
// Body: { name, email, password, college }
// Creates a new user account
// ---------------------------------------------------------
router.post('/register', async (req, res) => {
  const { name, email, password, college } = req.body;

  try {
    // Check if someone already has this email
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ msg: 'User already exists' });
    }

    // Hash the password — bcrypt turns "mypassword" into a secure scrambled string
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create the new user in the database
    const newUser = new User({
      name,
      email,
      password: hashedPassword,
      college: college || ''
    });
    await newUser.save();

    // Create a token so the user is logged in immediately after registering
    const token = generateToken(newUser);

    // Store token in a cookie
    res.cookie('token', token, getCookieOptions());

    // Also return token + user data in the response (frontend stores token in localStorage)
    res.json({
      token,
      user: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        college: newUser.college,
        avatar: newUser.avatar,
        rating: newUser.rating,
        isVerified: newUser.isVerified
      }
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/auth/login
// Body: { email, password }
// Logs in an existing user
// ---------------------------------------------------------
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  try {
    // Find the user by email
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ msg: 'Invalid credentials' });
    }

    // Compare the typed password against the stored hash
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ msg: 'Invalid credentials' });
      // Note: we say "Invalid credentials" for both wrong email AND wrong password
      // This is intentional — we don't tell attackers which one is wrong
    }

    // Password is correct — create a token
    const token = generateToken(user);

    // Store token in a cookie
    res.cookie('token', token, getCookieOptions());

    // Return token + user data
    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        college: user.college,
        avatar: user.avatar,
        rating: user.rating
      }
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/auth/logout
// Clears the auth cookie — logs the user out on the server side
// ---------------------------------------------------------
router.post('/logout', (req, res) => {
  const isProduction = process.env.NODE_ENV === 'production';

  res.clearCookie('token', {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction
  });

  res.json({ msg: 'Logged out' });
});

// ---------------------------------------------------------
// GET /api/auth/me
// Protected route — requires a valid token
// Returns the currently logged-in user's profile data
// ---------------------------------------------------------
router.get('/me', auth, async (req, res) => {
  try {
    // req.user.id was attached by the auth middleware
    // .select('-password') means: return everything except the password field
    const user = await User.findById(req.user.id).select('-password');

    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    res.json(user);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
