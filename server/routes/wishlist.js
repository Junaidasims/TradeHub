// wishlist.js — The "reverse marketplace" where buyers post what they NEED.
// Other students can then say "I have this!" by submitting an offer.
// Routes:
//   GET   /api/wishlist              — get all open requests (public)
//   GET   /api/wishlist/mine         — get the logged-in user's own requests
//   POST  /api/wishlist              — create a new request
//   POST  /api/wishlist/:id/offer    — offer to fulfil a request
//   PATCH /api/wishlist/:id/fulfill  — accept an offer (request owner only)
//   GET   /api/wishlist/:id/status   — get a request's status
//   PATCH /api/wishlist/:id/decline-offer — decline an offer
//   PATCH /api/wishlist/:id/close    — close a request without fulfilling it
//   DELETE /api/wishlist/:id         — delete a request (owner only)

const express = require('express');
const router = express.Router();
const WishlistRequest = require('../models/WishlistRequest');
require('../models/User');
require('../models/Listing');
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// GET /api/wishlist
// Returns all OPEN requests (public — no login needed)
// Optional query filters: ?category=Books&urgency=high
// ---------------------------------------------------------
router.get('/', async (req, res) => {
  const { category, urgency, status } = req.query;

  // Build filter — default to showing only open requests
  const filter = {};
  if (category) filter.category = category;
  if (urgency)  filter.urgency = urgency;
  filter.status = status || 'open';

  try {
    const requests = await WishlistRequest.find(filter)
      .populate('user', 'name avatar college')
      .sort({ createdAt: -1 }); // Most recent first

    res.json(requests);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/wishlist/mine
// Returns the logged-in user's own requests (all statuses)
// ---------------------------------------------------------
router.get('/mine', auth, async (req, res) => {
  try {
    const requests = await WishlistRequest.find({ user: req.user.id })
      .populate('user', 'name avatar')
      .populate('offers.user', 'name avatar')
      .populate('fulfilledBy', 'name avatar')
      .sort({ createdAt: -1 });

    res.json(requests);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/wishlist
// Body: { title, description, category, budget, urgency }
// Creates a new wishlist request
// ---------------------------------------------------------
router.post('/', auth, async (req, res) => {
  const { title, description, category, budget, urgency } = req.body;

  try {
    const request = new WishlistRequest({
      user: req.user.id,
      title: title,
      description: description,
      category: category || 'Other',
      budget: budget || 0,
      urgency: urgency || 'medium'
    });
    await request.save();

    // Return with user details filled in
    const populatedRequest = await WishlistRequest.findById(request._id)
      .populate('user', 'name avatar college');

    res.json(populatedRequest);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/wishlist/:id/offer
// Body: { message }
// A seller says "I have this item!" — creates/finds a conversation
// and sends the offer as a message
// ---------------------------------------------------------
router.post('/:id/offer', auth, async (req, res) => {
  const { message } = req.body;

  try {
    const request = await WishlistRequest.findById(req.params.id)
      .populate('user', 'name');

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    // A user cannot offer to fulfil their own request
    if (request.user._id.toString() === req.user.id) {
      return res.status(400).json({ msg: 'Cannot fulfill your own request' });
    }

    // Add this offer to the request's offers array
    request.offers.push({
      user: req.user.id,
      message: message || 'I can help with this!'
    });
    await request.save();

    // Find or create a conversation between the offerer and the request owner
    const Conversation = require('../models/Conversation');
    const Message = require('../models/Message');
    const User = require('../models/User');

    const offerer = await User.findById(req.user.id);

    let conversation = await Conversation.findOne({
      participants: { $all: [req.user.id, request.user._id] }
    });

    if (!conversation) {
      conversation = new Conversation({
        participants: [req.user.id, request.user._id],
        unreadCount: new Map([
          [req.user.id, 0],
          [request.user._id.toString(), 0]
        ])
      });
      await conversation.save();
    }

    // Build the offer message text
    let offerText = '📋 **Wishlist Offer**\n\nI\'d like to fulfill your request: "' + request.title + '"\n';
    if (request.budget > 0) {
      offerText += 'Budget: ₹' + request.budget + '\n';
    }
    if (message) {
      offerText += '\nMy message: ' + message;
    }
    offerText += '\n\n🔗 [wishlist-offer:' + request._id + ']';

    // Save the offer message
    const newMessage = new Message({
      conversation: conversation._id,
      sender: req.user.id,
      text: offerText
    });
    await newMessage.save();

    // Update the conversation's last message preview
    conversation.lastMessage = 'Wishlist offer: ' + request.title;
    conversation.lastTimestamp = new Date();

    // Increase unread count for the request owner
    const ownerIdStr = request.user._id.toString();
    const currentCount = conversation.unreadCount.get(ownerIdStr) || 0;
    conversation.unreadCount.set(ownerIdStr, currentCount + 1);
    await conversation.save();

    // Send real-time events via Socket.io
    const io = req.app.get('io');
    const populatedMessage = await Message.findById(newMessage._id)
      .populate('sender', 'name avatar');

    io.to(conversation._id.toString()).emit('new_message', populatedMessage);
    io.to(ownerIdStr).emit('unread_count_updated', {
      conversationId: conversation._id,
      count: conversation.unreadCount.get(ownerIdStr) || 0
    });

    // Notify the request owner about the offer
    const Notification = require('../models/Notification');
    const notification = new Notification({
      recipient: request.user._id,
      type: 'trade_proposal',
      message: (offerer?.name || 'Someone') + ' offered to fulfill your request: "' + request.title + '"',
      link: '/messages?convo=' + conversation._id
    });
    await notification.save();
    io.to(ownerIdStr).emit('new_notification', notification);

    res.json({ conversationId: conversation._id, requestId: request._id });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/wishlist/:id/fulfill
// Body: { offerId }
// The request owner accepts one of the offers
// Changes: request status → fulfilled
// ---------------------------------------------------------
router.patch('/:id/fulfill', auth, async (req, res) => {
  const { offerId } = req.body;

  try {
    const request = await WishlistRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    // Only the person who made the request can accept an offer
    if (request.user.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    // Find the specific offer being accepted
    const offer = request.offers.id(offerId);
    if (!offer) {
      return res.status(404).json({ msg: 'Offer not found' });
    }

    // Mark the request as fulfilled
    request.status = 'fulfilled';
    request.fulfilledBy = offer.user;
    request.fulfilledListing = offer.listingId || null;
    await request.save();

    // Notify the person who made the offer that it was accepted
    const Notification = require('../models/Notification');
    const notification = new Notification({
      recipient: offer.user,
      type: 'trade_accepted',
      message: 'Your offer for "' + request.title + '" was accepted!',
      link: '/wishlist'
    });
    await notification.save();

    const io = req.app.get('io');
    io.to(offer.user.toString()).emit('new_notification', notification);

    // Return with all details filled in
    const populatedRequest = await WishlistRequest.findById(request._id)
      .populate('user', 'name avatar')
      .populate('fulfilledBy', 'name avatar');

    res.json(populatedRequest);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/wishlist/:id/status
// Returns the status of a request and the offer ID
// Used to show "Offer Accepted" or "Offer Declined" in the chat
// ---------------------------------------------------------
router.get('/:id/status', auth, async (req, res) => {
  try {
    const request = await WishlistRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    const isOwner = request.user.toString() === req.user.id;
    let offerId = null;

    if (isOwner && request.offers.length > 0) {
      // Return the latest offer ID for the owner
      offerId = request.offers[request.offers.length - 1]._id;
    } else {
      // Find the current user's own offer
      for (let i = 0; i < request.offers.length; i++) {
        if (request.offers[i].user.toString() === req.user.id) {
          offerId = request.offers[i]._id;
          break;
        }
      }
    }

    res.json({ status: request.status, offerId, isOwner });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/wishlist/:id/decline-offer
// The request owner declines an offer
// The request stays open so more offers can come in
// ---------------------------------------------------------
router.patch('/:id/decline-offer', auth, async (req, res) => {
  try {
    const request = await WishlistRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    if (request.user.toString() !== req.user.id) {
      return res.status(403).json({ msg: 'Not authorized' });
    }

    // Get the most recent offer
    const lastOffer = request.offers[request.offers.length - 1];

    if (lastOffer) {
      // Notify the offerer that their offer was declined
      const Notification = require('../models/Notification');
      const notification = new Notification({
        recipient: lastOffer.user,
        type: 'trade_declined',
        message: 'Your offer for "' + request.title + '" was declined',
        link: '/wishlist'
      });
      await notification.save();

      const io = req.app.get('io');
      io.to(lastOffer.user.toString()).emit('new_notification', notification);

      // Remove the declined offer from the array
      request.offers.pull(lastOffer._id);
      await request.save();
    }

    res.json({ msg: 'Offer declined', status: request.status });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/wishlist/:id/close
// The request owner closes their request (stops accepting offers)
// ---------------------------------------------------------
router.patch('/:id/close', auth, async (req, res) => {
  try {
    const request = await WishlistRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    if (request.user.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    request.status = 'closed';
    await request.save();

    res.json(request);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// DELETE /api/wishlist/:id
// Permanently delete a request — owner only
// ---------------------------------------------------------
router.delete('/:id', auth, async (req, res) => {
  try {
    const request = await WishlistRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ msg: 'Request not found' });
    }

    if (request.user.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    await request.deleteOne();
    res.json({ msg: 'Request deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
