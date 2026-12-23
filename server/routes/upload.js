// upload.js — Handles image uploads for listing photos.
// Routes:
//   POST /api/upload          — upload a single image, returns its URL
//   POST /api/upload/multiple — upload up to 5 images, returns array of URLs
//
// Images are saved in the server's /uploads/ folder.
// They are served publicly via Express static files in index.js.

const express = require('express');
const router = express.Router();
const multer = require('multer'); // Library for handling file uploads
const path = require('path');     // Built-in Node.js module for file paths
const fs = require('fs');         // Built-in Node.js module for the filesystem
const auth = require('../middleware/auth');

// Make sure the uploads folder exists — create it if it doesn't
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// ---------------------------------------------------------
// Configure where and how to save uploaded files
// ---------------------------------------------------------
const storage = multer.diskStorage({
  // Save all files in the /uploads/ folder
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  // Give each file a unique name using the current timestamp + random number
  // This prevents two files from ever having the same name
  filename: function (req, file, cb) {
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1000000000);
    const fileExtension = path.extname(file.originalname); // e.g. ".jpg"
    cb(null, uniqueName + fileExtension);
  }
});

// Only allow image files — reject PDFs, videos, etc.
function fileFilter(req, file, cb) {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true); // Accept the file
  } else {
    cb(new Error('Only image files are allowed'), false); // Reject the file
  }
}

// Set up multer with our storage config, file filter, and 8MB size limit
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 8 * 1024 * 1024 } // 8 MB in bytes
});

// ---------------------------------------------------------
// Helper: Build the base URL for the uploaded file
// In production on Render, we use the BACKEND_URL env variable
// In development, we build it from the request headers
// ---------------------------------------------------------
function getBaseUrl(req) {
  if (process.env.BACKEND_URL) {
    // Remove any trailing slash
    return process.env.BACKEND_URL.replace(/\/+$/, '');
  }
  // Build from request (works on localhost)
  const protocol = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return protocol + '://' + host;
}

// ---------------------------------------------------------
// POST /api/upload
// Accepts a single image file in the form field named "image"
// Returns: { url: "https://backend.com/uploads/filename.jpg" }
// ---------------------------------------------------------
router.post('/', auth, upload.single('image'), function (req, res) {
  if (!req.file) {
    return res.status(400).json({ msg: 'No file uploaded' });
  }

  const fileUrl = getBaseUrl(req) + '/uploads/' + req.file.filename;
  res.json({ url: fileUrl });
});

// ---------------------------------------------------------
// POST /api/upload/multiple
// Accepts up to 5 image files in the form field named "images"
// Returns: { urls: ["https://...jpg", "https://...jpg"] }
// ---------------------------------------------------------
router.post('/multiple', auth, upload.array('images', 5), function (req, res) {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ msg: 'No files uploaded' });
  }

  const baseUrl = getBaseUrl(req);
  const urls = req.files.map(function (file) {
    return baseUrl + '/uploads/' + file.filename;
  });

  res.json({ urls });
});

module.exports = router;
