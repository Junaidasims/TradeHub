// Conversation.js — Represents a chat room between two users.
// Every time two users start chatting, one Conversation document is created.
// All messages between them belong to this conversation.

const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  listing:       { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' }, // Which item are they chatting about?
  participants:  [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],  // Array of user IDs in this chat (usually 2)
  lastMessage:   { type: String, default: '' },        // Preview text shown in the conversations list
  lastTimestamp: { type: Date, default: Date.now },    // Used to sort conversations by most recent
  unreadCount:   { type: Map, of: Number, default: {} }, // e.g. { "userId1": 3, "userId2": 0 } — per-user unread count
  createdAt:     { type: Date, default: Date.now }
});

module.exports = mongoose.model('Conversation', conversationSchema);
