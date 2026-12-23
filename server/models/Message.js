// Message.js — Represents a single chat message sent by a user.
// Many messages belong to one Conversation.

const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true }, // Which conversation this belongs to
  sender:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },          // Who sent this message
  text:         { type: String, default: '' },        // The actual message text
  imageUrl:     { type: String, default: '' },        // URL if the user sent an image
  itemContext:  { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' }, // Links message to a listing (shows "Re: HP Laptop" in chat)
  read:         { type: Boolean, default: false },    // Has the recipient read this message?
  createdAt:    { type: Date, default: Date.now }
});

// Index makes fetching all messages in a conversation in time order very fast
messageSchema.index({ conversation: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);
