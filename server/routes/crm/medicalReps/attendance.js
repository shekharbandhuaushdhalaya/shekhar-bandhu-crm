const express = require('express');
const MrDailyLog = require('../../../models/MrDailyLog');
const { authorize } = require('../../../middleware/authorize');
const { getHaversineDistanceInMeters } = require('../../../services/medicalRepService');
const idempotency = require('../../../middleware/idempotency');
const mrSchemas = require('../../../validation/mrSchemas');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── Daily Attendance (Check-in / Check-out) ───

router.get('/:mrId/attendance', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const { from, to, page, limit } = req.query;
    const filter = { mrId: req.params.mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
        const legacyLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
    // The window sits on the find itself, so no path can read the whole collection.
    let query = MrDailyLog.find(filter).sort({ date: -1, _id: -1 }).limit(hasPagination ? limitNum : legacyLimit);
    
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrDailyLog.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/checkin', authorize('mr:attendance'), requireMrParamScope(), validate(schemas.mrCheckinSchema), idempotency, async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startKm = req.body.startKmReading ? Number(req.body.startKmReading) : 0;

    let log = await MrDailyLog.findOne({ mrId: req.params.mrId, date: today });
    if (log) {
      if (log.status === 'checked_in') {
        return res.status(400).json({ error: 'Already checked in today' });
      }
      log.status = 'checked_in';
      log.checkIn = { ...req.body, time: new Date() };
      if (startKm > 0) log.startKmReading = startKm;
      await log.save();
      return res.json(log);
    }
    log = await MrDailyLog.create({
      mrId: req.params.mrId,
      date: today,
      checkIn: { ...req.body, time: new Date() },
      startKmReading: startKm,
      status: 'checked_in',
    });
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'checkin', mrId: req.params.mrId });
    }
    res.status(201).json(log);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});



router.post('/:mrId/checkout', authorize('mr:attendance'), requireMrParamScope(), idempotency, validate(mrSchemas.checkout), async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const log = await MrDailyLog.findOne({ mrId: req.params.mrId, date: today });
    if (!log) return res.status(400).json({ error: 'No check-in found for today' });
    if (log.status === 'checked_out') return res.status(400).json({ error: 'Already checked out today' });
    
    const endKm = req.body.endKmReading ? Number(req.body.endKmReading) : 0;
    const hasLatitude = req.body.latitude !== undefined;
    const hasLongitude = req.body.longitude !== undefined;
    if (hasLatitude !== hasLongitude) return res.status(400).json({ error: 'Both latitude and longitude are required together' });
    if (hasLatitude && (typeof req.body.latitude !== 'number' || !Number.isFinite(req.body.latitude) || req.body.latitude < -90 || req.body.latitude > 90 || typeof req.body.longitude !== 'number' || !Number.isFinite(req.body.longitude) || req.body.longitude < -180 || req.body.longitude > 180)) {
      return res.status(400).json({ error: 'Valid numeric latitude and longitude are required' });
    }
    if (req.body.endKmReading !== undefined && (typeof req.body.endKmReading !== 'number' || !Number.isFinite(req.body.endKmReading) || req.body.endKmReading < 0)) return res.status(400).json({ error: 'End kilometre reading must be a non-negative number' });
    log.checkOut = {
      ...(hasLatitude ? { latitude: req.body.latitude, longitude: req.body.longitude } : {}),
      ...(typeof req.body.location === 'string' ? { location: req.body.location.slice(0, 300) } : {}),
      ...(typeof req.body.photo === 'string' ? { photo: req.body.photo.slice(0, 2048) } : {}),
      time: new Date()
    };
    log.endKmReading = endKm;
    log.status = 'checked_out';

    if (endKm > 0 && log.startKmReading > 0) {
      log.totalDistance = Math.max(0, endKm - log.startKmReading);
    }

    const ciLat = log.checkIn?.latitude;
    const ciLng = log.checkIn?.longitude;
    const coLat = req.body.latitude ?? log.checkOut?.latitude;
    const coLng = req.body.longitude ?? log.checkOut?.longitude;
    if ([ciLat, ciLng, coLat, coLng].every(value => value !== null && value !== undefined && Number.isFinite(Number(value)))) {
      const distMeters = getHaversineDistanceInMeters(ciLat, ciLng, coLat, coLng);
      if (distMeters !== null) {
        log.gpsDistance = Math.round((distMeters / 1000) * 100) / 100;
      }
    }

    if (!log.totalDistance && log.gpsDistance > 0) {
      log.totalDistance = log.gpsDistance;
    }

    await log.save();
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'checkout', mrId: req.params.mrId });
    }
    res.json(log);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

module.exports = router;
