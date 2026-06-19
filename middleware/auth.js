const jwt = require('jsonwebtoken');

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'super_secret_jwt_key_1234567890');
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ message: 'Invalid or expired token.' });
  }
};

const verifyAdmin = (req, res, next) => {
  verifyToken(req, res, () => {
    if (req.user.role === 'admin') {
      next();
    } else {
      res.status(403).json({ message: 'Access forbidden. Admin role required.' });
    }
  });
};

const verifyCreatorOrAdmin = (req, res, next) => {
  verifyToken(req, res, () => {
    if (req.user.role === 'creator' || req.user.role === 'admin') {
      next();
    } else {
      res.status(403).json({ message: 'Access forbidden. Creator or Admin role required.' });
    }
  });
};

module.exports = {
  verifyToken,
  verifyAdmin,
  verifyCreatorOrAdmin
};
