// Payment.js — Tracks every payment made through Razorpay.
// Think of it as the receipt log for all money on the platform.
// Status moves: created → paid (or failed)

const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  buyer:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // Who paid
  seller:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },    // Who received
  listing:  { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true }, // Which item
  rental:   { type: mongoose.Schema.Types.ObjectId, ref: 'Rental', default: null },   // Set if this is a rental payment

  // These three IDs come from Razorpay
  razorpayOrderId:   { type: String, required: true, unique: true }, // Created when we start the payment
  razorpayPaymentId: { type: String, default: '' },                   // Created after user pays
  razorpaySignature: { type: String, default: '' },                   // Used to verify the payment is real

  amount:   { type: Number, required: true },                   // Amount in paise (₹1 = 100 paise)
  currency: { type: String, default: 'INR' },
  purpose:  { type: String, enum: ['sell', 'rent'], required: true }, // Was this a buy or rent payment?
  status:   { type: String, enum: ['created', 'paid', 'failed'], default: 'created' },

  createdAt: { type: Date, default: Date.now }
});

// Indexes for fast lookups
paymentSchema.index({ buyer: 1 });
paymentSchema.index({ seller: 1 });
paymentSchema.index({ listing: 1 });
paymentSchema.index({ razorpayOrderId: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
