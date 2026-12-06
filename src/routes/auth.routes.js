const express = require('express');
const { isAuthenticated, verifyPinHandler } = require('../middleware/auth');

const router = express.Router();

router.get('/auth-status', (req, res) => {
  res.json({ authenticated: isAuthenticated(req) });
});

router.post('/pin-verify', verifyPinHandler);

module.exports = router;
