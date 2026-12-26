const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const erasureRequestService = require('../../services/erasureRequestService');
const { respondWithError } = require('../../utils/httpErrors');

const decideSchema = z.object({
  approve: z.boolean(),
  note: z.string().max(500).optional(),
}).strict();

const router = express.Router();

// The queue: what was asked for, by whom, and whether the firm has answered inside its deadline.
router.get('/', authorize('privacy:view'), async (req, res) => {
  try {
    const rows = await erasureRequestService.listRequests({ status: req.query.status });
    res.json(rows);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to read the erasure requests' });
  }
});

// Approving and rejecting share a route because they are the same decision with different answers,
// and the service refuses both when the decider is the person who raised the request.
router.post('/:id/decide', authorize('privacy:manage'), idempotency, validate(decideSchema), async (req, res) => {
  try {
    const request = await erasureRequestService.decide({
      id: req.params.id,
      approve: req.body.approve,
      note: req.body.note || '',
      decider: req.user?.id || req.user?._id || null,
      req,
    });
    res.json(request);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to record the decision' });
  }
});

// Separate from the decision on purpose: the person who agrees that a record must go is not
// always the person who runs the deletion, and the trail keeps both names.
router.post('/:id/execute', authorize('privacy:manage'), idempotency, async (req, res) => {
  try {
    const { request, result } = await erasureRequestService.execute({
      id: req.params.id,
      actor: req.user || null,
      req,
    });
    res.json({ request, result });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to carry out the erasure' });
  }
});

module.exports = router;
