// Rental.js — Represents a rental agreement between a renter and an item owner.
// When a student rents an item, one Rental document is created.
// Status moves: pending → active → completed (or cancelled/rejected)

const mongoose = require('mongoose');

const rentalSchema = new mongoose.Schema({
  listing:   { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true }, // Which item is being rented
  renter:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // Who is borrowing the item
  owner:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // Who owns the item
  startDate: { type: Date },                                                            // When rental starts
  endDate:   { type: Date },                                                            // When rental ends
  totalCost: { type: Number, required: true },                                          // Total amount in rupees
  status: {
    type: String,
    enum: ['pending', 'active', 'completed', 'cancelled', 'rejected'],
    default: 'pending'
    // pending   = renter requested, waiting for owner to approve
    // active    = owner approved AND payment made
    // completed = rental period is over
    // cancelled = either party cancelled
    // rejected  = owner declined
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Rental', rentalSchema);
