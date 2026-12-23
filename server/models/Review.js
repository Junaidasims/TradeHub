// Review.js — Represents a star rating and optional comment left by one user for another.
// After a successful trade or purchase, the buyer can review the seller.

const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },   // Who wrote the review
  reviewee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },   // Who is being reviewed
  listing:  { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true }, // Which item this review is about
  rating:   { type: Number, min: 1, max: 5, required: true },                        // Star rating 1 to 5
  comment:  { type: String, default: '' },                                            // Optional written comment
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Review', reviewSchema);
