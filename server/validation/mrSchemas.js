const { z } = require('zod');

// Request shapes for the MR endpoints that still validated inline. These describe
// types and bounds only: the handlers keep the business rules and their domain
// error codes (VISIT_CANCELLATION_REASON_REQUIRED, DOCTOR_PHONE_REQUIRED, ...).
const mrSchemas = {
  checkout: z.object({
    endKmReading: z.number().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  }).passthrough(),
  reasonOnly: z.object({ reason: z.string().optional() }).passthrough().default({}),
  decision: z.object({
    status: z.string(),
    rejectionReason: z.string().max(1000).optional(),
  }).passthrough(),
  expenseReverse: z.object({ reason: z.string().optional(), reference: z.string().optional() }).passthrough().default({}),
  otpSend: z.object({
    doctorId: z.string().optional(),
    doctorPhone: z.string().optional(),
    doctorName: z.string().optional(),
  }).passthrough(),
  otpVerify: z.object({
    otpKey: z.string().optional(),
    otp: z.union([z.string(), z.number()]).optional(),
  }).passthrough(),
  sampleReturn: z.object({
    items: z.array(z.object({
      productId: z.string(),
      batchNo: z.string().optional(),
      qty: z.union([z.number(), z.string()]),
    }).passthrough()),
    reason: z.string().optional(),
  }).passthrough(),
  sampleIssue: z.object({
    items: z.array(z.object({
      productId: z.string(),
      batchNo: z.string().optional(),
      qty: z.union([z.number(), z.string()]),
    }).passthrough()),
    warehouseId: z.string().optional(),
  }).passthrough(),
  sampleIssueToDoctor: z.object({
    mrId: z.string(),
    doctorId: z.string(),
    productId: z.string(),
    qty: z.union([z.number(), z.string()]).optional(),
    date: z.union([z.string(), z.number()]).optional(),
    batchNo: z.string().optional(),
  }).passthrough(),
  journeyPlan: z.object({
    plannedDate: z.union([z.string(), z.number()]).optional(),
    targetDoctors: z.array(z.unknown()).optional(),
  }).passthrough(),
  assignDoctors: z.object({
    mrId: z.string().optional(),
    doctorIds: z.array(z.string()).optional(),
    contactIds: z.array(z.string()).optional(),
    customerIds: z.array(z.string()).optional(),
    areaName: z.string().optional(),
    preferredVisitDay: z.string().optional(),
    reason: z.string().optional(),
  }).passthrough(),
  locationPing: z.object({
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    speed: z.number().optional(),
    accuracy: z.number().nullable().optional(),
  }).passthrough(),
  optimizeRoute: z.object({
    dayOfWeek: z.string().optional(),
    areaName: z.string().optional(),
    currentLat: z.number().optional(),
    currentLng: z.number().optional(),
  }).passthrough().default({}),
  whatsappSend: z.object({ doctorPhone: z.string().optional() }).passthrough().default({}),
  acknowledgeSamples: z.object({ doctorSignature: z.string().optional() }).passthrough().default({}),
};

module.exports = mrSchemas;
