// index.js — The main entry point for the backend server.
// This file does the following things in order:
//   1. Create the Express app and HTTP server
//   2. Set up security and middleware (CORS, cookies, helmet)
//   3. Connect to the MongoDB database
//   4. Register all database models
//   5. Register all API routes
//   6. Set up Socket.io for real-time messaging
//   7. Start listening on a port
//   8. Run a background task every 10 minutes to auto-expire rentals

const express = require('express');
const path = require('path');
const http = require('http');         // Node.js built-in — needed to attach Socket.io
const mongoose = require('mongoose'); // MongoDB library
const cors = require('cors');         // Allows the frontend domain to call our API
const cookieParser = require('cookie-parser'); // Reads cookies from requests
const helmet = require('helmet');     // Adds security headers automatically
const rateLimit = require('express-rate-limit'); // Limits how many requests one IP can make
const { Server } = require('socket.io'); // Real-time WebSocket library
const jwt = require('jsonwebtoken');  // Used to verify tokens for socket connections
require('dotenv').config();           // Loads variables from the .env file

// ============================================================
// STEP 1: Create the Express app and HTTP server
// We wrap Express in an HTTP server so Socket.io can attach to it
// ============================================================
const app = express();
const server = http.createServer(app);

// Tell Express to trust the proxy headers from Render/Vercel
// This is needed to get the real client IP address behind a reverse proxy
app.set('trust proxy', 1);

// ============================================================
// STEP 2: Set up allowed origins for CORS
// CORS controls which frontend domains are allowed to call our API.
// Without this, the browser would block requests from the frontend.
// ============================================================

// These origins are always allowed (local development)
const defaultOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:5173'
];

// Also allow any origins set in the FRONTEND_URL or CLIENT_URL env variables
// (these are set in Render/Vercel for production)
const envOriginString = process.env.FRONTEND_URL || process.env.CLIENT_URL || '';
const envOrigins = envOriginString
  .split(',')
  .map(function (url) { return url.trim().replace(/\/+$/, ''); })
  .filter(function (url) { return url.length > 0; });

// Combine all allowed origins into one list (no duplicates)
const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

// This function checks if an incoming request's origin is allowed
function isOriginAllowed(origin, callback) {
  // Allow requests with no origin (e.g. server-to-server, Postman)
  if (!origin) {
    return callback(null, true);
  }

  // Remove trailing slash before comparing
  const cleanOrigin = origin.replace(/\/+$/, '');

  // Allow if it's in our list OR if it's any Vercel preview URL
  if (allowedOrigins.includes(cleanOrigin) || cleanOrigin.endsWith('.vercel.app')) {
    return callback(null, true);
  }

  // Allow all origins as a fallback (can be tightened in production)
  return callback(null, true);
}

// ============================================================
// STEP 3: Create the Socket.io server
// Attach it to the same HTTP server as Express
// ============================================================
const io = new Server(server, {
  cors: {
    origin: isOriginAllowed,
    credentials: true
  }
});

// Make the io object available inside route handlers via req.app.get('io')
app.set('io', io);

// ============================================================
// STEP 4: Apply security middleware
// ============================================================

// helmet adds secure HTTP headers (protects against common attacks)
app.use(helmet({
  contentSecurityPolicy: false,                             // Disabled — our app loads external resources
  crossOriginResourcePolicy: { policy: 'cross-origin' }    // Allow images to load cross-origin
}));

// cors allows the frontend to call our API
app.use(cors({
  origin: isOriginAllowed,
  credentials: true  // Allow cookies to be sent with requests
}));

app.use(cookieParser()); // Parse cookies from incoming requests
app.use(express.json()); // Parse JSON request bodies

// Serve uploaded images as public static files
// e.g. GET /uploads/photo.jpg returns the image file
app.use('/uploads', function (req, res, next) {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, 'uploads')));

// ============================================================
// STEP 5: Rate limiting on auth routes
// This limits each IP to 30 login/register attempts per 15 minutes.
// Prevents brute-force password attacks.
// ============================================================
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes in milliseconds
  max: 30,                   // Maximum 30 requests per window
  message: { msg: 'Too many requests, please try again later' }
});

// ============================================================
// STEP 6: Connect to MongoDB
// ============================================================
mongoose.connect(process.env.MONGO_URI)
  .then(function () { console.log('MongoDB Connected'); })
  .catch(function (err) { console.error('MongoDB connection error:', err); });

// ============================================================
// STEP 7: Register all Mongoose models
// We import them here so Mongoose knows about them before any
// route uses .populate() to reference them
// ============================================================
require('./models/User');
require('./models/Listing');
require('./models/Conversation');
require('./models/Message');
require('./models/Rental');
require('./models/TradeProposal');
require('./models/Notification');
require('./models/Review');
require('./models/WishlistRequest');
require('./models/Payment');

// ============================================================
// STEP 8: Register all API routes
// Each route file handles a specific part of the application
// ============================================================
app.use('/api/auth',          authLimiter, require('./routes/auth'));
app.use('/api/listings',      require('./routes/listings'));
app.use('/api/users',         require('./routes/users'));
app.use('/api/conversations', require('./routes/conversations'));
app.use('/api/messages',      require('./routes/messages'));
app.use('/api/rentals',       require('./routes/rentals'));
app.use('/api/trades',        require('./routes/trades'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/reviews',       require('./routes/reviews'));
app.use('/api/wishlist',      require('./routes/wishlist'));
app.use('/api/upload',        require('./routes/upload'));
app.use('/api/ai',            require('./routes/ai'));
app.use('/api/payments',      require('./routes/payments'));

// Simple health check endpoint — used by Render to verify the server is running
app.get('/api/health', function (req, res) {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Root route — just confirms the API is live
app.get('/', function (req, res) {
  res.send('TradeHub API v2');
});

// ============================================================
// STEP 9: Socket.io — real-time messaging
//
// How it works:
//   - Each user connects with their JWT token
//   - The server verifies the token and stores the user's id
//   - Each user joins a personal "room" named after their id
//   - When chatting, users join a conversation room by its id
//   - Messages sent to a room are received by everyone in that room
// ============================================================

// Middleware: runs before every socket connection is accepted.
// Verifies the user's token — rejects connections without a valid token.
io.use(function (socket, next) {
  const token = socket.handshake.auth?.token;

  if (!token) {
    return next(new Error('Authentication error'));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.userId = decoded.user?.id || decoded.id;
    next(); // Token valid — allow the connection
  } catch (err) {
    next(new Error('Authentication error'));
  }
});

// Handle a new socket connection
io.on('connection', function (socket) {
  console.log('User connected: ' + socket.userId);

  // Each user automatically joins a room named after their own id.
  // This lets us send notifications directly to one specific user.
  socket.join(socket.userId);

  // ---- Conversation room management ----

  // When a user opens a chat, they join that conversation's room
  socket.on('join_conversation', function (conversationId) {
    socket.join(conversationId);
  });

  // When a user leaves a chat, they leave the room
  socket.on('leave_conversation', function (conversationId) {
    socket.leave(conversationId);
  });

  // ---- Sending a message ----
  // When a user sends a message, we:
  //   1. Verify they are a participant in the conversation
  //   2. Save the message to MongoDB
  //   3. Update the conversation's last message and unread counts
  //   4. Emit 'new_message' to all participants
  socket.on('send_message', async function (data) {
    try {
      const Message = require('./models/Message');
      const Conversation = require('./models/Conversation');

      // Security check: make sure the sender is in this conversation
      const conversation = await Conversation.findOne({
        _id: data.conversationId,
        participants: socket.userId
      });

      if (!conversation) {
        console.log('Unauthorized send_message attempt by ' + socket.userId);
        return;
      }

      // Save the message to the database
      const message = new Message({
        conversation: data.conversationId,
        sender: socket.userId,
        text: data.text,
        imageUrl: data.imageUrl || '',
        itemContext: data.itemContext || null
      });
      await message.save();

      // Fill in sender details for the response
      const populatedMessage = await Message.findById(message._id)
        .populate('sender', 'name avatar')
        .populate('itemContext', 'title');

      // Update the conversation's last message preview
      conversation.lastMessage = data.text || '📷 Image';
      conversation.lastTimestamp = new Date();

      // Increase unread count for every participant except the sender
      for (let i = 0; i < conversation.participants.length; i++) {
        const participantId = conversation.participants[i].toString();
        if (participantId !== socket.userId) {
          const currentCount = conversation.unreadCount.get(participantId) || 0;
          conversation.unreadCount.set(participantId, currentCount + 1);
        }
      }
      await conversation.save();

      // Send the message to all participants' personal rooms
      for (let i = 0; i < conversation.participants.length; i++) {
        const participantId = conversation.participants[i].toString();

        // Everyone gets the new message
        io.to(participantId).emit('new_message', populatedMessage);

        // Everyone except the sender gets an unread count update
        if (participantId !== socket.userId) {
          io.to(participantId).emit('unread_count_updated', {
            conversationId: data.conversationId,
            count: conversation.unreadCount.get(participantId) || 0
          });
        }
      }
    } catch (err) {
      console.error('send_message error:', err);
    }
  });

  // ---- Typing indicators ----

  // User started typing — tell everyone else in the conversation
  socket.on('typing_start', function (data) {
    socket.to(data.conversationId).emit('user_typing', {
      userId: socket.userId,
      name: data.name,
      conversationId: data.conversationId
    });
  });

  // User stopped typing
  socket.on('typing_stop', function (data) {
    socket.to(data.conversationId).emit('user_stopped_typing', {
      userId: socket.userId,
      conversationId: data.conversationId
    });
  });

  // Handle disconnection
  socket.on('disconnect', function () {
    console.log('User disconnected: ' + socket.userId);
  });
});

// ============================================================
// STEP 10: Start the server
// ============================================================
const PORT = process.env.PORT || 5000;

server.listen(PORT, async function () {
  console.log('Server running on port ' + PORT);

  // Run the expired rentals check once at startup, then every 10 minutes
  await checkExpiredRentals();
  setInterval(checkExpiredRentals, 600000); // 600000ms = 10 minutes
});

// ============================================================
// BACKGROUND TASK: Auto-complete expired rentals
//
// This runs every 10 minutes.
// If a rental's end date has passed and it's still marked "active",
// we automatically:
//   1. Mark the rental as "completed"
//   2. Mark the listing as "expired" (so owner can re-list it)
//   3. Send a notification to the owner
// ============================================================
async function checkExpiredRentals() {
  try {
    const Rental = mongoose.model('Rental');
    const Listing = mongoose.model('Listing');

    // Find all rentals that are active but whose end date has passed
    const expiredRentals = await Rental.find({
      status: 'active',
      endDate: { $lt: new Date() } // $lt means "less than" (i.e. in the past)
    });

    if (expiredRentals.length > 0) {
      console.log('[Auto-Rental] Found ' + expiredRentals.length + ' expired rentals. Processing...');
    }

    // Process each expired rental one by one
    for (let i = 0; i < expiredRentals.length; i++) {
      const rental = expiredRentals[i];

      // Mark the rental as completed
      rental.status = 'completed';
      await rental.save();

      // Find the listing and mark it as expired
      const listing = await Listing.findById(rental.listing);
      if (listing) {
        listing.status = 'expired';
        listing.rentedUntil = null;
        await listing.save();

        // Notify the owner that their rental period has ended
        const Notification = mongoose.model('Notification');
        const notification = new Notification({
          recipient: listing.seller,
          type: 'listing_expired',
          message: 'Your rental period for "' + listing.title + '" has ended. Would you like to re-list it?',
          link: '/listing/' + listing._id
        });
        await notification.save();

        // Send the notification in real-time
        io.to(listing.seller.toString()).emit('new_notification', notification);

        // Tell all browsers the listing status changed
        io.emit('listing_updated', { listingId: listing._id, status: 'expired' });

        console.log('[Auto-Rental] Listing "' + listing.title + '" rental ended. Moved to expired.');
      }
    }
  } catch (err) {
    console.error('[Auto-Rental] Check failed:', err);
  }
}
