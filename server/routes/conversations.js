// conversations.js — Manages chat conversation rooms between users.
// Routes:
//   GET   /api/conversations             — get all conversations for the logged-in user
//   POST  /api/conversations             — start a new conversation (or return existing one)
//   GET   /api/conversations/:id/messages — get all messages in a conversation
//   PATCH /api/conversations/:id/read    — mark all messages in a conversation as read

const express = require('express');
const router = express.Router();
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
require('../models/User');    // Register User model so .populate() works
require('../models/Listing'); // Register Listing model so .populate() works
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// GET /api/conversations
// Returns all conversations the logged-in user is part of
// Sorted by most recently active
// ---------------------------------------------------------
router.get('/', auth, async (req, res) => {
  try {
    // Find all conversations where the current user is in the participants array
    const conversations = await Conversation.find({ participants: req.user.id })
      .populate('participants', 'name avatar')  // Fill in user details instead of just IDs
      .populate('listing', 'title images')      // Fill in listing details
      .sort({ lastTimestamp: -1 });             // Most recent conversation first

    res.json(conversations);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// POST /api/conversations
// Body: { receiverId }
// Finds an existing conversation between the two users,
// or creates a new one if none exists.
// This prevents duplicate conversations between the same two people.
// ---------------------------------------------------------
router.post('/', auth, async (req, res) => {
  const { receiverId } = req.body;

  try {
    if (!receiverId) {
      return res.status(400).json({ msg: 'Receiver ID required' });
    }

    // A user cannot chat with themselves
    if (receiverId === req.user.id) {
      return res.status(400).json({ msg: 'Cannot start conversation with yourself' });
    }

    // Look for an existing conversation between exactly these two users
    // $all means both IDs must be in participants
    // $size: 2 means exactly 2 participants (not a group chat)
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user.id, receiverId], $size: 2 }
    }).populate('participants', 'name avatar');

    // If a conversation already exists, just return it
    if (conversation) {
      return res.json(conversation);
    }

    // No existing conversation — create a new one
    conversation = new Conversation({
      participants: [req.user.id, receiverId],
      unreadCount: new Map([
        [req.user.id, 0],
        [receiverId, 0]
      ])
    });
    await conversation.save();

    // Return the conversation with participant details filled in
    const populatedConversation = await Conversation.findById(conversation._id)
      .populate('participants', 'name avatar');

    res.json(populatedConversation);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/conversations/:id/messages
// Returns all messages in a conversation with pagination
// Only participants can read the messages (security check)
// Query params: ?page=1&limit=50
// ---------------------------------------------------------
router.get('/:id/messages', auth, async (req, res) => {
  try {
    // Security check: make sure the current user is actually in this conversation
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user.id
    });

    if (!conversation) {
      return res.status(401).json({ msg: 'Not authorized or conversation not found' });
    }

    // Pagination — default to page 1, 50 messages per page
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit; // How many messages to skip

    // Fetch the messages for this page
    const messages = await Message.find({ conversation: req.params.id })
      .populate('sender', 'name avatar')      // Fill in sender's name and avatar
      .populate('itemContext', 'title')        // Fill in the linked listing title
      .sort({ createdAt: 1 })                 // Oldest first (normal chat order)
      .skip(skip)
      .limit(limit);

    // Count total messages so the frontend can calculate total pages
    const total = await Message.countDocuments({ conversation: req.params.id });

    res.json({
      messages,
      total,
      page,
      pages: Math.ceil(total / limit)
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/conversations/:id/read
// Resets the unread count for the current user in this conversation to 0
// Called when the user opens and reads a conversation
// ---------------------------------------------------------
router.patch('/:id/read', auth, async (req, res) => {
  try {
    // Security check: only participants can mark as read
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      participants: req.user.id
    });

    if (!conversation) {
      return res.status(401).json({ msg: 'Not authorized or conversation not found' });
    }

    // Mark all unread messages from other users as read
    await Message.updateMany(
      {
        conversation: req.params.id,
        sender: { $ne: req.user.id }, // $ne means "not equal" — messages from others
        read: false
      },
      { read: true }
    );

    // Reset the unread count for this user to 0
    conversation.unreadCount.set(req.user.id, 0);
    await conversation.save();

    res.json({ msg: 'Messages marked as read' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
