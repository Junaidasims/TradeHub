// User.js — This file defines what a "User" looks like in the database.
// Every time someone registers, MongoDB creates a new document that follows this shape.

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name:         { type: String, required: true },           // Full name e.g. "Junaid Asim"
  email:        { type: String, required: true, unique: true }, // Must be unique — no two users can share an email
  password:     { type: String, required: true },           // Stored as a bcrypt hash, never plain text
  college:      { type: String, default: '' },              // e.g. "MLRIT"
  avatar:       { type: String, default: '' },              // URL to profile picture
  rating:       { type: Number, default: 0 },               // Average star rating from reviews
  totalRatings: { type: Number, default: 0 },               // How many people have reviewed this user
  isVerified:   { type: Boolean, default: true },           // Email verification flag (defaults true for now)
  createdAt:    { type: Date, default: Date.now }           // When the account was created
});

module.exports = mongoose.model('User', userSchema);
