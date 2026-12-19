/**
 * Express middleware factory for Zod schema validation.
 * Usage: router.post('/', validate(schema), handler)
 *
 * Supports both `body` only and `params + body` validation.
 * Pass true as second arg to validate req.params instead of req.body.
 */
function validate(schema, target = 'body') {
  return (req, res, next) => {
    const data = target === 'body' ? req.body : req.params;
    const result = schema.safeParse(data);
    if (!result.success) {
      const formatted = result.error.flatten();
      return res.status(400).json({
        error: 'Validation failed',
        code: 'VALIDATION_ERROR',
        fields: formatted.fieldErrors,
        issues: result.error.issues.map(i => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    // Zod defaults are useful for creates, but must not silently populate
    // omitted fields during partial PUT/PATCH updates.
    if (target === 'body') {
      if (req.method === 'PUT' || req.method === 'PATCH') {
        const suppliedKeys = new Set(Object.keys(data || {}));
        req.validatedBody = Object.fromEntries(
          Object.entries(result.data).filter(([key]) => suppliedKeys.has(key))
        );
      } else {
        req.validatedBody = result.data;
      }
      // req.body stays assigned for the handlers that read fields from it. A
      // handler that forwards a whole payload into a model reads validatedBody,
      // so the provenance is visible where it matters and the mass-assignment
      // ratchet can tell the two apart.
      req.body = req.validatedBody;
    }
    next();
  };
}

module.exports = { validate };
