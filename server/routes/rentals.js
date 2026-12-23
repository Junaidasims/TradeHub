// rentals.js — Manages the full rental lifecycle.
// Routes:
//   GET   /api/rentals/:id          — get one rental by id
//   POST  /api/rentals              — create a rental request (renter → pending)
//   PATCH /api/rentals/:id/approve  — owner approves the rental (pending → active)
//   PATCH /api/rentals/:id/reject   — owner rejects the rental (pending → rejected)
//   PATCH /api/rentals/:id/status   — complete or cancel a rental

const express = require('express');
const router = express.Router();
const Rental = require('../models/Rental');
const Listing = require('../models/Listing');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');
const verified = require('../middleware/verified');

// ---------------------------------------------------------
// GET /api/rentals/:id
// Get one rental by its id — used to show rental details in the chat
// ---------------------------------------------------------
router.get('/:id', auth, async (req, res) => {
  try {
    const rental = await Rental.findById(req.params.id)
      .populate('renter', 'name avatar')
      .populate('owner', 'name avatar')
      .populate('listing', 'title images price rentPrice category type');

    if (!rental) {
      return res.status(404).json({ msg: 'Rental not found' });
    }

    res.json(rental);
  } catch (err) {
    console.error(err.message);
    if (err.kind === 'ObjectId') {
      return res.status(404).json({ msg: 'Rental not found' });
    }
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/rentals
// Body: { listingId }
// Creates a new rental request with status "pending"
// Also sends a notification to the item owner
// ---------------------------------------------------------
router.post('/', auth, verified, async (req, res) => {
  const { listingId } = req.body;

  try {
    const listing = await Listing.findById(listingId);

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    if (listing.status !== 'active') {
      return res.status(400).json({ msg: 'Listing not available' });
    }

    // Create the rental record
    const rental = new Rental({
      listing: listingId,
      renter: req.user.id,
      owner: listing.seller,
      totalCost: listing.rentPrice || listing.price,
      status: 'pending'
    });
    await rental.save();

    // Get the renter's name to include in the notification
    const User = require('../models/User');
    const renter = await User.findById(req.user.id);

    // Notify the owner that someone wants to rent their item
    const notification = new Notification({
      recipient: listing.seller,
      type: 'rental_request',
      message: (renter?.name || 'A student') + ' has submitted a rental request for "' + listing.title + '". Please review it in your dashboard.',
      data: { rentalId: rental._id },
      link: '/notifications'
    });
    await notification.save();

    // Send notification in real-time
    const io = req.app.get('io');
    io.to(listing.seller.toString()).emit('new_notification', notification);

    res.json(rental);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/rentals/:id/approve
// Owner approves the rental request
// Changes: rental status → active, listing status → rented
// Also notifies the renter
// ---------------------------------------------------------
router.patch('/:id/approve', auth, async (req, res) => {
  try {
    const rental = await Rental.findById(req.params.id);

    if (!rental) {
      return res.status(404).json({ msg: 'Rental not found' });
    }

    // Only the owner of the item can approve
    if (rental.owner.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    if (rental.status !== 'pending') {
      return res.status(400).json({ msg: 'Request already processed' });
    }

    // Check the listing is still available
    const listing = await Listing.findById(rental.listing);
    if (listing.status !== 'active') {
      return res.status(400).json({ msg: 'Listing no longer available' });
    }

    // Approve the rental
    rental.status = 'active';
    await rental.save();

    // Mark the listing as rented so it no longer shows as available
    listing.status = 'rented';
    await listing.save();

    // Notify the renter that their request was approved
    const notification = new Notification({
      recipient: rental.renter,
      type: 'rental_confirmed',
      message: 'Your rental for "' + listing.title + '" was approved!',
      link: '/dashboard'
    });
    await notification.save();

    const io = req.app.get('io');
    io.to(rental.renter.toString()).emit('new_notification', notification);

    // Tell all browsers the listing status changed to rented
    io.emit('listing_updated', { listingId: listing._id, status: 'rented' });

    res.json(rental);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/rentals/:id/reject
// Owner rejects the rental request
// Changes: rental status → rejected
// Also notifies the renter
// ---------------------------------------------------------
router.patch('/:id/reject', auth, async (req, res) => {
  try {
    const rental = await Rental.findById(req.params.id);

    if (!rental) {
      return res.status(404).json({ msg: 'Rental not found' });
    }

    if (rental.owner.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    rental.status = 'rejected';
    await rental.save();

    const listing = await Listing.findById(rental.listing);

    // Notify the renter that their request was declined
    const notification = new Notification({
      recipient: rental.renter,
      type: 'trade_declined',
      message: 'Your rental request for "' + (listing?.title || 'an item') + '" was declined.',
      link: '/listings'
    });
    await notification.save();

    const io = req.app.get('io');
    io.to(rental.renter.toString()).emit('new_notification', notification);

    res.json(rental);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/rentals/:id/status
// Complete or cancel an active rental
// Either the owner or the renter can do this
// When completed/cancelled: listing goes back to "active"
// ---------------------------------------------------------
router.patch('/:id/status', auth, async (req, res) => {
  try {
    const rental = await Rental.findById(req.params.id);

    if (!rental) {
      return res.status(404).json({ msg: 'Rental not found' });
    }

    // Both the owner and the renter are allowed to complete/cancel
    const isOwner = rental.owner.toString() === req.user.id;
    const isRenter = rental.renter.toString() === req.user.id;

    if (!isOwner && !isRenter) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    rental.status = req.body.status;
    await rental.save();

    // When a rental ends (completed or cancelled), make the listing available again
    if (req.body.status === 'completed' || req.body.status === 'cancelled') {
      const listing = await Listing.findById(rental.listing);
      listing.status = 'active';
      await listing.save();

      const io = req.app.get('io');
      io.emit('listing_updated', { listingId: listing._id, status: 'active' });
    }

    res.json(rental);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
