// users.js — User profile and personal data routes.
// Routes:
//   GET /api/users/:id         — view a user's public profile
//   PUT /api/users/me          — update your own profile
//   GET /api/users/me/listings — get your own listings
//   GET /api/users/me/rentals  — get your rentals (as renter and as owner)
//   GET /api/users/me/trades   — get your trade proposals

const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Listing = require('../models/Listing');
const Rental = require('../models/Rental');
const TradeProposal = require('../models/TradeProposal');
const Review = require('../models/Review');
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// GET /api/users/:id
// Public profile page — anyone can view this, no login required
// Returns the user's info, their active listings, and their reviews
// ---------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    // .select('-password') means: return everything EXCEPT the password
    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    // Get all active listings by this user
    const listings = await Listing.find({
      seller: req.params.id,
      status: 'active'
    });

    // Get the most recent 10 reviews about this user
    const reviews = await Review.find({ reviewee: req.params.id })
      .populate('reviewer', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({ user, listings, reviews });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PUT /api/users/me
// Body: { name, college, avatar }
// Updates the logged-in user's own profile
// ---------------------------------------------------------
router.put('/me', auth, async (req, res) => {
  try {
    const { name, college, avatar } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      { name, college, avatar },
      { new: true } // Return the updated user, not the old one
    ).select('-password');

    res.json(updatedUser);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/users/me/listings
// Returns ALL listings posted by the logged-in user
// (includes sold, rented, expired — not just active)
// Used by the Dashboard page
// ---------------------------------------------------------
router.get('/me/listings', auth, async (req, res) => {
  try {
    const listings = await Listing.find({ seller: req.user.id })
      .sort({ createdAt: -1 }); // Most recent first

    res.json(listings);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/users/me/rentals
// Returns two lists:
//   asRenter — items you are renting from others
//   asOwner  — items you have rented out to others
// ---------------------------------------------------------
router.get('/me/rentals', auth, async (req, res) => {
  try {
    // Items this user is borrowing
    const asRenter = await Rental.find({ renter: req.user.id })
      .populate('listing', 'title images')
      .populate('owner', 'name');

    // Items this user has lent out
    const asOwner = await Rental.find({ owner: req.user.id })
      .populate('listing', 'title images')
      .populate('renter', 'name');

    res.json({ asRenter, asOwner });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/users/me/trades
// Returns all trade proposals the logged-in user has sent or received
// ---------------------------------------------------------
router.get('/me/trades', auth, async (req, res) => {
  try {
    const proposals = await TradeProposal.find({
      $or: [
        { proposer: req.user.id },  // Trades I proposed
        { receiver: req.user.id }   // Trades others sent to me
      ]
    })
      .populate('listing', 'title images')
      .populate('offeredListing', 'title images')
      .populate('proposer', 'name')
      .populate('receiver', 'name')
      .sort({ createdAt: -1 });

    res.json(proposals);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
