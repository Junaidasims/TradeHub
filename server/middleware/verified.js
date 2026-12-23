// verified.js — This middleware checks if the user's account is verified.
// It runs AFTER auth.js on routes that require a verified account
// (like creating a listing or making a rental).
// Currently all users are verified by default, but the check is kept for future use.

const User = require('../models/User');

module.exports = async function (req, res, next) {
  try {
    // Find the user in the database using the id that auth.js attached to the request
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }

    // If the user is not verified, block the request
    if (!user.isVerified) {
      return res.status(403).json({
        msg: 'Please verify your email address to perform this action.',
        unverified: true
      });
    }

    // User is verified — move on to the actual route
    next();
  } catch (err) {
    console.error('Verified middleware error:', err);
    res.status(500).send('Server Error');
  }
};
