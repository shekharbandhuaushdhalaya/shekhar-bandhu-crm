const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { isValidImageBuffer, uploadImageBuffer } = require('../../utils/imageUpload');
const ProductQuery = require('../../models/ProductQuery');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many inquiries submitted. Please try again later.' },
});
const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => cb(null, ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) });

router.post('/submit', inquiryLimiter, upload.single('image'), validate(schemas.querySubmitSchema), async (req, res) => {
  try {
    const { name, email, phone, productName, query, productId } = req.body;
    if (!name || !email || !phone || !productName || !query) {
      return res.status(400).json({ error: 'Missing required inquiry fields' });
    }
    if (req.file && !isValidImageBuffer(req.file.buffer, req.file.mimetype)) return res.status(400).json({ error: 'Invalid image content. Upload a valid JPEG, PNG or WebP image.' });
    const imageUrl = req.file ? await uploadImageBuffer(req.file.buffer, 'shekhar-bandhu/public-queries') : '';
    const doc = await ProductQuery.create({
      name,
      email,
      phone,
      productName,
      productId: productId || null,
      query,
      image: imageUrl,
    });
    if (req.io) req.io.emit('query_updated', { type: 'created', id: doc._id });
    return res.status(201).json({ message: 'Query submitted successfully', query: doc });
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to submit public inquiry' });
  }
});

module.exports = router;
