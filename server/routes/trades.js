// trades.js — Manages item trade proposals between two users.
// A trade is: "I'll give you my item X in exchange for your item Y."
// Routes:
//   POST  /api/trades     — propose a trade
//   PATCH /api/trades/:id — accept or decline a trade proposal

const express = require('express');
const router = express.Router();
const TradeProposal = require('../models/TradeProposal');
const Listing = require('../models/Listing');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// POST /api/trades
// Body: { listingId, offeredListingId, receiverId, conversationId }
// Creates a new trade proposal and notifies the receiver
// ---------------------------------------------------------
router.post('/', auth, async (req, res) => {
  const { listingId, offeredListingId, receiverId, conversationId } = req.body;

  try {
    // Save the trade proposal
    const proposal = new TradeProposal({
      listing: listingId,            // The item the proposer wants
      offeredListing: offeredListingId, // The item the proposer is offering
      proposer: req.user.id,
      receiver: receiverId,
      conversation: conversationId
    });
    await proposal.save();

    // Fill in listing and user details for the response
    const populatedProposal = await TradeProposal.findById(proposal._id)
      .populate('listing', 'title images')
      .populate('offeredListing', 'title images')
      .populate('proposer', 'name avatar');

    // Notify the receiver about the trade proposal
    const notification = new Notification({
      recipient: receiverId,
      type: 'trade_proposal',
      message: 'You received a trade proposal!',
      link: '/messages'
    });
    await notification.save();

    const io = req.app.get('io');
    io.to(receiverId.toString()).emit('new_notification', notification);

    res.json(populatedProposal);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/trades/:id
// Body: { status: 'accepted' or 'declined' }
// Only the receiver can accept or decline a trade proposal
// If accepted: both listings get marked as "traded"
// ---------------------------------------------------------
router.patch('/:id', auth, async (req, res) => {
  try {
    const proposal = await TradeProposal.findById(req.params.id);

    if (!proposal) {
      return res.status(404).json({ msg: 'Proposal not found' });
    }

    // Only the person who received the proposal can respond to it
    if (proposal.receiver.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    // Update the proposal status (accepted or declined)
    proposal.status = req.body.status;
    await proposal.save();

    const io = req.app.get('io');

    if (req.body.status === 'accepted') {
      // Mark both listings as traded — they are no longer available
      await Listing.findByIdAndUpdate(proposal.listing, { status: 'traded' });
      await Listing.findByIdAndUpdate(proposal.offeredListing, { status: 'traded' });

      // Tell all browsers both listings are now traded
      io.emit('listing_updated', { listingId: proposal.listing, status: 'traded' });
      io.emit('listing_updated', { listingId: proposal.offeredListing, status: 'traded' });

      // Notify the proposer that their offer was accepted
      const notification = new Notification({
        recipient: proposal.proposer,
        type: 'trade_accepted',
        message: 'Your trade proposal was accepted!',
        link: '/dashboard'
      });
      await notification.save();
      io.to(proposal.proposer.toString()).emit('new_notification', notification);

    } else {
      // Trade was declined — notify the proposer
      const notification = new Notification({
        recipient: proposal.proposer,
        type: 'trade_declined',
        message: 'Your trade proposal was declined.',
        link: '/dashboard'
      });
      await notification.save();
      io.to(proposal.proposer.toString()).emit('new_notification', notification);
    }

    res.json(proposal);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
