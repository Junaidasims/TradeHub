// reviews.js — Handles star ratings and comments between users.
// After a trade or purchase, a buyer can leave a review for the seller.
// Routes:
//   POST /api/reviews           — submit a review
//   GET  /api/reviews/user/:id  — get all reviews written about a user

const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const User = require('../models/User');
const auth = require('../middleware/auth');

// ---------------------------------------------------------
// POST /api/reviews
// Body: { revieweeId, listingId, rating, comment }
// Creates a review and immediately updates the reviewer's average rating
// ---------------------------------------------------------
router.post('/', auth, async (req, res) => {
  const { revieweeId, listingId, rating, comment } = req.body;

  try {
    // Save the review
    const review = new Review({
      reviewer: req.user.id,  // The person writing the review
      reviewee: revieweeId,   // The person being reviewed
      listing: listingId,
      rating: rating,
      comment: comment || ''
    });
    await review.save();

    // Recalculate the reviewee's average rating across all their reviews
    const allReviews = await Review.find({ reviewee: revieweeId });

    // Add up all ratings and divide by the count
    let totalRating = 0;
    for (let i = 0; i < allReviews.length; i++) {
      totalRating += allReviews[i].rating;
    }
    const averageRating = totalRating / allReviews.length;

    // Round to 1 decimal place (e.g. 4.3) and update the user's profile
    await User.findByIdAndUpdate(revieweeId, {
      rating: Math.round(averageRating * 10) / 10,
      totalRatings: allReviews.length
    });

    // Return the review with the reviewer's name and avatar
    const populatedReview = await Review.findById(review._id)
      .populate('reviewer', 'name avatar');

    res.json(populatedReview);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// ---------------------------------------------------------
// GET /api/reviews/user/:id
// Returns all reviews written about a specific user
// Used on the public profile page
// ---------------------------------------------------------
router.get('/user/:id', async (req, res) => {
  try {
    const reviews = await Review.find({ reviewee: req.params.id })
      .populate('reviewer', 'name avatar')
      .populate('listing', 'title')
      .sort({ createdAt: -1 }); // Most recent first

    res.json(reviews);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
