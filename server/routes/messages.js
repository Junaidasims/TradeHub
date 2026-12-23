// messages.js — Handles sending and deleting individual chat messages.
// Note: Socket.io is the PRIMARY way messages are sent (faster, real-time).
// This REST API is a FALLBACK used when the socket connection is unavailable.
// Routes:
//   POST   /api/messages      — send a message (REST fallback)
//   DELETE /api/messages/:id  — delete a message (sender only)

const express = require('express');
const router = express.Router();
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
require('../models/User'); // Register User model so .populate() works
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// POST /api/messages
// Body: { conversationId, text, imageUrl?, itemContext? }
// Sends a message via REST API (fallback when socket is unavailable)
// Also emits a real-time socket event so other users see it immediately
// ---------------------------------------------------------
router.post('/', auth, async (req, res) => {
  const { conversationId, text, imageUrl, itemContext } = req.body;

  try {
    // Find the conversation and check the user is a participant
    const conversation = await Conversation.findById(conversationId);

    if (!conversation) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    // Check the current user is actually in this conversation
    const participantIds = conversation.participants.map(function(p) {
      return p.toString();
    });
    if (!participantIds.includes(req.user.id)) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    // Create and save the new message
    const message = new Message({
      conversation: conversationId,
      sender: req.user.id,
      text: text || '',
      imageUrl: imageUrl || '',
      itemContext: itemContext || null
    });
    await message.save();

    // Update the conversation's last message preview and timestamp
    conversation.lastMessage = text || '📷 Image';
    conversation.lastTimestamp = new Date();

    // Increase the unread count for everyone EXCEPT the sender
    for (let i = 0; i < conversation.participants.length; i++) {
      const participantId = conversation.participants[i].toString();
      if (participantId !== req.user.id) {
        const currentCount = conversation.unreadCount.get(participantId) || 0;
        conversation.unreadCount.set(participantId, currentCount + 1);
      }
    }
    await conversation.save();

    // Fill in the sender's name/avatar and linked listing title
    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name avatar')
      .populate('itemContext', 'title');

    // Emit the new message to all participants via Socket.io
    const io = req.app.get('io');
    for (let i = 0; i < conversation.participants.length; i++) {
      const participantId = conversation.participants[i].toString();
      io.to(participantId).emit('new_message', populatedMessage);

      // Also update the unread badge for everyone except the sender
      if (participantId !== req.user.id) {
        io.to(participantId).emit('unread_count_updated', {
          conversationId,
          count: conversation.unreadCount.get(participantId) || 0
        });
      }
    }

    res.json(populatedMessage);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// DELETE /api/messages/:id
// Deletes a message — only the person who sent it can delete it
// Also emits a socket event so the message disappears from all open chat windows
// ---------------------------------------------------------
router.delete('/:id', auth, async (req, res) => {
  try {
    const message = await Message.findById(req.params.id);

    if (!message) {
      return res.status(404).json({ msg: 'Message not found' });
    }

    // Only the original sender can delete their message
    if (message.sender.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    await message.deleteOne();

    // Tell all users in the chat room that this message was deleted
    const io = req.app.get('io');
    io.to(message.conversation.toString()).emit('message_deleted', {
      messageId: message._id
    });

    res.json({ msg: 'Message deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
