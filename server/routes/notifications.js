// notifications.js — Fetches and marks notifications as read.
// Routes:
//   GET   /api/notifications          — get all notifications for the logged-in user
//   PATCH /api/notifications/read-all — mark all notifications as read
//   PATCH /api/notifications/:id/read — mark one notification as read

const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// GET /api/notifications
// Returns the 50 most recent notifications for the logged-in user
// ---------------------------------------------------------
router.get('/', auth, async (req, res) => {
  try {
    const notifications = await Notification.find({ recipient: req.user.id })
      .sort({ createdAt: -1 }) // Most recent first
      .limit(50);

    res.json(notifications);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/notifications/read-all
// Marks ALL unread notifications as read for the logged-in user
// Called when the user opens the notifications page
// ---------------------------------------------------------
router.patch('/read-all', auth, async (req, res) => {
  try {
    // Update all unread notifications belonging to this user
    await Notification.updateMany(
      { recipient: req.user.id, read: false },
      { read: true }
    );

    res.json({ msg: 'All notifications marked as read' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// PATCH /api/notifications/:id/read
// Marks one specific notification as read
// ---------------------------------------------------------
router.patch('/:id/read', auth, async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id);

    if (!notification) {
      return res.status(404).json({ msg: 'Notification not found' });
    }

    // Only the recipient of the notification can mark it as read
    if (notification.recipient.toString() !== req.user.id) {
      return res.status(401).json({ msg: 'Not authorized' });
    }

    notification.read = true;
    await notification.save();

    res.json(notification);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
