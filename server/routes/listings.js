// listings.js — All routes for marketplace listings.
// Routes:
//   GET    /api/listings           — get all listings (with optional filters)
//   GET    /api/listings/:id       — get one listing by id
//   POST   /api/listings           — create a new listing (must be logged in)
//   PUT    /api/listings/:id       — edit a listing (owner only)
//   DELETE /api/listings/:id       — delete a listing (owner only)
//   POST   /api/listings/:id/interest — notify seller that someone wants to buy
//   PATCH  /api/listings/:id/status   — change status (sold, rented, etc.)
//   PATCH  /api/listings/:id/relist   — re-activate an expired listing

const express = require('express');
const router = express.Router();
const Listing = require('../models/Listing');
const jwt = require('jsonwebtoken');
require('../models/User'); // Register User so .populate() works
const auth = require('../middleware/auth');
const verified = require('../middleware/verified');

// ---------------------------------------------------------
// GET /api/listings
// Returns listings based on optional filters from query params
// Example: /api/listings?category=Electronics&sort=newest
// ---------------------------------------------------------
router.get('/', async (req, res) => {
  const { category, type, minPrice, maxPrice, condition, sort, search, seller } = req.query;

  // Try to get the logged-in user's id from their token (optional — guests can browse too)
  let userId = null;
  const token = req.cookies?.token || req.header('Authorization')?.replace('Bearer ', '');
  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      userId = decoded.user?.id || decoded.id;
    } catch (err) {
      // Token invalid or missing — that's fine, just treat as a guest
    }
  }

  // Build the filter object step by step
  let filter = {};

  if (seller) {
    // If a specific seller is requested, show ALL their listings regardless of status
    filter.seller = seller;
  } else if (userId) {
    // Logged-in users: show active listings, plus rented listings from OTHER sellers
    filter = {
      $or: [
        { status: 'active' },
        { status: 'rented', seller: { $ne: userId } }
      ]
    };
  } else {
    // Guests: show both active and rented listings
    filter.status = { $in: ['active', 'rented'] };
  }

  // Add optional filters one by one
  if (category) {
    filter.category = category;
  }
  if (type) {
    filter.type = type;
  }
  if (condition) {
    filter.condition = condition;
  }
  if (minPrice || maxPrice) {
    filter.price = {};
    if (minPrice) filter.price.$gte = Number(minPrice);
    if (maxPrice) filter.price.$lte = Number(maxPrice);
  }
  if (search) {
    // Search in both title and description (case-insensitive)
    filter.$or = [
      { title: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } }
    ];
  }

  // Choose sort order
  let sortOrder = { createdAt: -1 }; // Default: newest first
  if (sort === 'price_asc')  sortOrder = { price: 1 };
  if (sort === 'price_desc') sortOrder = { price: -1 };
  if (sort === 'popular')    sortOrder = { views: -1 };

  try {
    const listings = await Listing.find(filter)
      .populate('seller', 'name avatar rating')
      .sort(sortOrder);

    res.json(listings);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/listings/:id
// Returns one listing and increments its view count
// ---------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    // Find by id AND increase views by 1 at the same time
    const listing = await Listing.findByIdAndUpdate(
      req.params.id,
      { $inc: { views: 1 } }, // $inc adds 1 to the views field
      { new: true }           // Return the updated document
    ).populate('seller', 'name email avatar rating college createdAt');

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    res.json(listing);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/listings
// Creates a new listing (must be logged in and verified)
// Body: { title, description, category, condition, type, price, ... }
// ---------------------------------------------------------
router.post('/', auth, verified, async (req, res) => {
  const {
    title, description, category, condition, type,
    price, rentPrice, rentPeriod, tradePreference,
    images, lat, lng, address
  } = req.body;

  try {
    // Normalize condition capitalization to match the enum exactly
    // e.g. "like new" becomes "Like New"
    let finalCondition = condition
      ? condition.charAt(0).toUpperCase() + condition.slice(1).toLowerCase()
      : 'Good';
    if (finalCondition === 'Like new') finalCondition = 'Like New';

    // Normalize type to lowercase array e.g. ['sell', 'rent']
    let finalType = [];
    if (Array.isArray(type)) {
      finalType = type.map(t => t.toLowerCase());
    } else {
      finalType = [type?.toLowerCase() || 'trade'];
    }

    const listing = new Listing({
      title,
      description,
      category,
      condition: finalCondition,
      type: finalType,
      price: price || 0,
      rentPrice: rentPrice || 0,
      rentPeriod: rentPeriod?.toLowerCase() || 'daily',
      tradePreference,
      images: images || [],
      seller: req.user.id,
      location: {
        type: 'Point',
        coordinates: [Number(lng) || 0, Number(lat) || 0]
      },
      address: address || ''
    });

    await listing.save();

    // Return the listing with seller details filled in
    const populatedListing = await Listing.findById(listing._id)
      .populate('seller', 'name avatar rating');

    res.status(201).json(populatedListing);
  } catch (err) {
    console.error('Create listing error:', err);
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message).join(', ');
      return res.status(400).json({ msg: messages });
    }
    res.status(500).json({ msg: 'Server error while creating listing' });
  }
});

// ---------------------------------------------------------
// PUT /api/listings/:id
// Edit an existing listing — only the owner can do this
// ---------------------------------------------------------
router.put('/:id', auth, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    // Make sure the person editing is the one who created it
    if (listing.seller.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    // Apply all the updates from the request body
    const updates = req.body;
    Object.keys(updates).forEach(function(key) {
      listing[key] = updates[key];
    });

    await listing.save();
    res.json(listing);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// DELETE /api/listings/:id
// Delete a listing — only the owner can do this
// ---------------------------------------------------------
router.delete('/:id', auth, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    if (listing.seller.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    await listing.deleteOne();
    res.json({ msg: 'Listing deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/listings/:id/interest
// A buyer clicks "I'm interested" — sends a notification to the seller
// ---------------------------------------------------------
router.post('/:id/interest', auth, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id).populate('seller', 'name');

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    // A seller cannot buy their own item
    if (listing.seller._id.toString() === req.user.id) {
      return res.status(400).json({ msg: 'Cannot buy your own listing' });
    }

    const User = require('../models/User');
    const buyer = await User.findById(req.user.id);

    const Notification = require('../models/Notification');
    const notification = new Notification({
      recipient: listing.seller._id,
      type: 'trade_proposal',
      message: `💰 ${buyer?.name || 'Someone'} wants to buy your "${listing.title}" for ₹${listing.price}`,
      link: `/listing/${listing._id}`
    });
    await notification.save();

    // Send the notification in real-time via Socket.io
    const io = req.app.get('io');
    io.to(listing.seller._id.toString()).emit('new_notification', notification);

    res.json({ msg: 'Interest registered, seller notified' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/listings/:id/status
// Change a listing's status (e.g. mark as sold)
// Only the owner can do this
// ---------------------------------------------------------
router.patch('/:id/status', auth, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    if (listing.seller.toString() !== req.user.id) {
      return res.status(403).json({ msg: 'Only the item owner can change this listing status.' });
    }

    listing.status = req.body.status;
    await listing.save();

    // Tell all connected browsers about the status change in real-time
    const io = req.app.get('io');
    io.emit('listing_updated', { listingId: listing._id, status: listing.status });

    res.json(listing);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/listings/:id/relist
// Re-activate an expired listing so it shows up in the marketplace again
// Only the owner can do this
// ---------------------------------------------------------
router.patch('/:id/relist', auth, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);

    if (!listing) {
      return res.status(404).json({ msg: 'Listing not found' });
    }

    if (listing.seller.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    listing.status = 'active';
    listing.rentedUntil = null;
    await listing.save();

    // Tell all browsers the listing is active again
    const io = req.app.get('io');
    io.emit('listing_updated', { listingId: listing._id, status: 'active' });

    res.json(listing);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
