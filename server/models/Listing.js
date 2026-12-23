// Listing.js — This file defines what a marketplace listing looks like in the database.
// Every item posted by a student creates one document following this shape.

const mongoose = require('mongoose');

const listingSchema = new mongoose.Schema({
  title:           { type: String, required: true },        // e.g. "HP Laptop i5"
  description:     { type: String, default: '' },           // Details about the item
  category:        { type: String, required: true },        // e.g. "Electronics", "Books"
  condition:       { type: String, enum: ['New', 'Like New', 'Good', 'Fair'], required: true },
  type:            [{ type: String, enum: ['sell', 'rent', 'trade'], required: true }], // Can be multiple e.g. ['sell', 'rent']
  price:           { type: Number, default: 0 },            // Selling price in rupees
  rentPrice:       { type: Number, default: 0 },            // Rent price per period in rupees
  rentPeriod:      { type: String, enum: ['daily', 'weekly', 'monthly'] }, // How rent is charged
  rentedUntil:     { type: Date },                          // When the current rental ends
  tradePreference: { type: String, default: '' },           // What the seller wants in exchange
  images:          [String],                                // Array of image URLs
  seller:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Who posted this
  status:          { type: String, enum: ['active', 'sold', 'rented', 'traded', 'expired'], default: 'active' },
  views:           { type: Number, default: 0 },            // How many times this listing was viewed
  location: {                                               // GPS coordinates stored as GeoJSON
    type:        { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] }        // [longitude, latitude]
  },
  address:         { type: String, default: '' },           // Human-readable address e.g. "MLRIT Campus, Dundigal"
  createdAt:       { type: Date, default: Date.now }
});

// Indexes make database queries faster
listingSchema.index({ location: '2dsphere' }); // Needed for GPS/proximity queries
listingSchema.index({ seller: 1 });            // Fast lookup of a seller's listings
listingSchema.index({ status: 1 });            // Fast filtering by status
listingSchema.index({ category: 1 });          // Fast filtering by category
listingSchema.index({ createdAt: -1 });        // Fast sorting newest first

module.exports = mongoose.model('Listing', listingSchema);
