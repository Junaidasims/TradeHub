// WishlistRequest.js — A "reverse marketplace" post.
// Instead of sellers posting items, buyers post what they NEED.
// Other students can then say "I have this!" by submitting an offer.
// Status moves: open → fulfilled (or closed)

const mongoose = require('mongoose');

const WishlistRequestSchema = new mongoose.Schema({
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Who is looking for this item
  title:       { type: String, required: true, trim: true },                           // e.g. "Looking for a Calculus textbook"
  description: { type: String, default: '' },                                          // More details about what they need
  category:    { type: String, enum: ['Electronics', 'Books', 'Furniture', 'Clothing', 'Sports', 'Other'], default: 'Other' },
  budget:      { type: Number, default: 0 },                                           // Max amount willing to pay
  urgency:     { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },  // How urgently they need it
  status:      { type: String, enum: ['open', 'fulfilled', 'closed'], default: 'open' },

  // Who fulfilled this request (set when owner accepts an offer)
  fulfilledBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  fulfilledListing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null },

  // Array of people who said "I can help with this"
  offers: [{
    user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    message:   String,
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', default: null },
    createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

module.exports = mongoose.model('WishlistRequest', WishlistRequestSchema);
