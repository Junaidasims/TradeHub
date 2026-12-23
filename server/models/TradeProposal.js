// TradeProposal.js — Represents a trade offer between two students.
// User A says: "I'll give you my item X if you give me your item Y."
// Status moves: pending → accepted (or declined)

const mongoose = require('mongoose');

const tradeProposalSchema = new mongoose.Schema({
  listing:        { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true }, // The item User B has (that User A wants)
  offeredListing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true }, // The item User A is offering in exchange
  proposer:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // User A — the one who made the offer
  receiver:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // User B — the one who received the offer
  conversation:   { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },            // The chat where this was proposed
  status:         { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
  createdAt:      { type: Date, default: Date.now }
});

module.exports = mongoose.model('TradeProposal', tradeProposalSchema);
