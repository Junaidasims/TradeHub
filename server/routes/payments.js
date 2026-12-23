// payments.js — Handles Razorpay payment processing.
// Routes:
//   POST /api/payments/create-order — start a payment, get an order ID from Razorpay
//   POST /api/payments/verify       — confirm a payment after Razorpay processes it
//   GET  /api/payments/my           — get all payments for the current user

const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const crypto = require('crypto');       // Built-in Node.js module for signature verification
const auth = require('../middleware/auth');
const Payment = require('../models/Payment');
const Listing = require('../models/Listing');
const Rental = require('../models/Rental');
const Notification = require('../models/Notification');

// Create a Razorpay instance using our API keys from .env
// We only create it when needed — if keys are missing, we return a helpful error
function getRazorpay() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  // Check that keys are set and are real keys (not placeholder values)
  if (!keyId || !keySecret || keyId === 'rzp_test_YOUR_KEY_ID') {
    return null;
  }

  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

// ---------------------------------------------------------
// POST /api/payments/create-order
// Body: { listingId, rentalId? }
// Step 1 of payment: creates an order on Razorpay's servers
// Returns the order details needed to open the Razorpay checkout popup
// ---------------------------------------------------------
router.post('/create-order', auth, async (req, res) => {
  const razorpay = getRazorpay();

  if (!razorpay) {
    return res.status(503).json({
      msg: 'Payments are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to server/.env.'
    });
  }

  try {
    const { listingId, rentalId } = req.body;

    if (!listingId) {
      return res.status(400).json({ msg: 'listingId is required.' });
    }

    // Find the listing and get the seller's name
    const listing = await Listing.findById(listingId).populate('seller', 'name');

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found.' });
    }

    // A seller cannot pay for their own item
    if (listing.seller._id.toString() === req.user.id) {
      return res.status(400).json({ msg: 'You cannot pay for your own listing.' });
    }

    if (listing.status !== 'active') {
      return res.status(400).json({ msg: 'This listing is no longer available.' });
    }

    // Figure out the amount and whether this is a buy or rent payment
    let amountInPaise;
    let purpose;
    let rental = null;

    if (rentalId) {
      // This is a rental payment — use the rental's total cost
      rental = await Rental.findById(rentalId);
      if (!rental) return res.status(404).json({ msg: 'Rental not found.' });
      if (rental.renter.toString() !== req.user.id) {
        return res.status(401).json({ msg: 'Not your rental.' });
      }
      amountInPaise = Math.round(rental.totalCost * 100); // Convert rupees to paise
      purpose = 'rent';
    } else {
      // This is a buy payment — use the listing price
      amountInPaise = Math.round(listing.price * 100);
      purpose = 'sell';
    }

    // Razorpay requires a minimum of 100 paise (₹1)
    if (amountInPaise < 100) {
      return res.status(400).json({ msg: 'Amount must be at least ₹1.' });
    }

    // Create the order on Razorpay's servers
    const order = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: 'th_' + Date.now(),
      notes: {
        listingId: listing._id.toString(),
        buyerId: req.user.id,
        sellerId: listing.seller._id.toString(),
        purpose: purpose
      }
    });

    // Save the payment record in our database with status "created"
    const payment = new Payment({
      buyer: req.user.id,
      seller: listing.seller._id,
      listing: listing._id,
      rental: rental ? rental._id : null,
      razorpayOrderId: order.id,
      amount: amountInPaise,
      purpose: purpose
    });
    await payment.save();

    // Return everything the frontend needs to open the Razorpay popup
    res.json({
      orderId: order.id,
      amount: amountInPaise,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
      listingTitle: listing.title,
      sellerName: listing.seller.name,
      purpose: purpose
    });
  } catch (err) {
    console.error('[Payment] create-order error:', err.message || err);
    res.status(500).json({ msg: 'Failed to create payment order. Please try again.' });
  }
});

// ---------------------------------------------------------
// POST /api/payments/verify
// Body: { razorpayOrderId, razorpayPaymentId, razorpaySignature }
// Step 2 of payment: verify that the payment is genuine
// This uses HMAC-SHA256 cryptography to check Razorpay's signature
// ---------------------------------------------------------
router.post('/verify', auth, async (req, res) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res.status(400).json({ msg: 'Missing payment verification fields.' });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return res.status(503).json({ msg: 'Payment verification not configured.' });
  }

  try {
    // Generate our own signature using the order ID and payment ID
    // If this matches what Razorpay sent, the payment is genuine
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(razorpayOrderId + '|' + razorpayPaymentId)
      .digest('hex');

    if (expectedSignature !== razorpaySignature) {
      // Signatures don't match — payment might be tampered with
      await Payment.findOneAndUpdate(
        { razorpayOrderId },
        { status: 'failed', razorpayPaymentId }
      );
      return res.status(400).json({ msg: 'Payment verification failed. Signature mismatch.' });
    }

    // Signatures match — mark the payment as paid
    const payment = await Payment.findOneAndUpdate(
      { razorpayOrderId },
      { status: 'paid', razorpayPaymentId, razorpaySignature },
      { new: true }
    )
      .populate('listing')
      .populate('buyer', 'name')
      .populate('seller', 'name');

    if (!payment) {
      return res.status(404).json({ msg: 'Payment record not found.' });
    }

    // Update listing or rental status based on what was paid for
    if (payment.purpose === 'sell') {
      await Listing.findByIdAndUpdate(payment.listing._id, { status: 'sold' });
    } else if (payment.purpose === 'rent' && payment.rental) {
      await Rental.findByIdAndUpdate(payment.rental, { status: 'active' });
    }

    // Notify the seller that they received a payment
    const io = req.app.get('io');
    const notification = new Notification({
      recipient: payment.seller._id,
      type: 'payment_received',
      message: '💰 ' + payment.buyer.name + ' paid ₹' + (payment.amount / 100).toLocaleString() + ' for "' + payment.listing.title + '"',
      link: '/listing/' + payment.listing._id
    });
    await notification.save();

    if (io) {
      io.to(payment.seller._id.toString()).emit('new_notification', notification);
    }

    res.json({
      msg: 'Payment verified successfully.',
      paymentId: payment._id,
      amount: payment.amount / 100,
      purpose: payment.purpose
    });
  } catch (err) {
    console.error('[Payment] verify error:', err.message || err);
    res.status(500).json({ msg: 'Verification failed. Please contact support.' });
  }
});

// ---------------------------------------------------------
// GET /api/payments/my
// Returns all payments where the current user is either the buyer or the seller
// ---------------------------------------------------------
router.get('/my', auth, async (req, res) => {
  try {
    const payments = await Payment.find({
      $or: [
        { buyer: req.user.id },
        { seller: req.user.id }
      ]
    })
      .populate('listing', 'title images')
      .populate('buyer', 'name')
      .populate('seller', 'name')
      .sort({ createdAt: -1 }); // Most recent first

    res.json(payments);
  } catch (err) {
    console.error('[Payment] my error:', err.message || err);
    res.status(500).json({ msg: 'Failed to fetch payments.' });
  }
});

module.exports = router;
