const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Customer = require('../../models/Customer');
const config = require('../../src/config');
const { sendInternalError } = require('../../utils/sendInternalError');

const portalLoginSchemas = {
  login: z.object({
    email: z.string().optional(),
    password: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const portalLoginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many portal login attempts, please try again later.' },
});

// POST /api/portal/auth/login — Customer B2B self-service portal login
router.post('/login', portalLoginLimiter, validate(portalLoginSchemas.login), async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const customer = await Customer.findOne({ email: cleanEmail, ...(req.publicFirmId ? { firmId: req.publicFirmId } : {}) });

    if (!customer || !customer.portalEnabled || !customer.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, customer.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const payload = {
      customerId: customer._id.toString(),
      email: customer.email,
      scope: 'customer-portal',
      firmId: customer.firmId ? customer.firmId.toString() : req.publicFirmId
    };

    const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });

    res.json({
      token,
      customer: {
        id: customer._id,
        name: customer.name,
        company: customer.company,
        email: customer.email
      }
    });
  } catch (_) {
    sendInternalError(_, req, res, { message: 'Unable to complete portal login' });
  }
});

module.exports = router;
