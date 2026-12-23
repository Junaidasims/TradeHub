// auth.js — This middleware runs BEFORE any protected route.
// Its job is simple: check if the user has a valid token.
// If yes, let them through. If no, send back a 401 error.

const jwt = require('jsonwebtoken');

module.exports = function (req, res, next) {

  // Step 1: Try to get the token from the cookie first
  let token = req.cookies?.token;

  // Step 2: If no cookie token, check the Authorization header
  // The header looks like: "Bearer eyJhbGci..."
  if (!token) {
    const authHeader = req.header('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.replace('Bearer ', '');
    }
  }

  // Step 3: If we still have no token, block the request
  if (!token) {
    return res.status(401).json({ msg: 'No token, authorization denied' });
  }

  // Step 4: Verify the token using our secret key
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Attach the user's id to the request so routes can use it
    req.user = decoded.user || { id: decoded.id };
    next(); // Token is valid — move on to the actual route
  } catch (err) {
    res.status(401).json({ msg: 'Token is not valid' });
  }
};
