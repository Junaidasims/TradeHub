// Notification.js — Represents an in-app notification for a user.
// Created whenever something important happens (payment received, trade proposal, etc.)
// Also sent in real-time via Socket.io so the bell icon updates instantly.

const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Who should see this notification
  type: {
    type: String,
    enum: [
      'message',
      'trade_proposal',
      'trade_accepted',
      'trade_declined',
      'rental_confirmed',
      'rental_request',
      'review',
      'tracking_request',
      'tracking_response',
      'smart_alert',
      'payment_received',
      'listing_expired'
    ],
    required: true
  },
  message:   { type: String, required: true },     // e.g. "Junaid paid ₹15,000 for your HP Laptop"
  data:      { type: Object },                     // Optional extra data like { rentalId: "..." }
  link:      { type: String, default: '' },        // Where to go when clicked e.g. "/listing/abc123"
  read:      { type: Boolean, default: false },    // Has the user seen this notification?
  createdAt: { type: Date, default: Date.now }
});

// Index to quickly find all unread notifications for a user
notificationSchema.index({ recipient: 1, read: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
