/**
 * The names of the app's cross-screen events, and nothing else.
 *
 * Kept free of React Native so a test can assert the whole set without a renderer:
 * the emitter in `appEvents.ts` wraps this, and a listener that names an event
 * that is not here is a type error rather than a silent no-op.
 */

/** Socket events the server broadcasts. Each is re-emitted locally as `<name>_event`. */
export const SOCKET_EVENTS = [
  // Manufacturing
  'mfg_stage_updated', 'mfg_batch_created', 'mfg_batch_completed', 'mfg_batch_cancelled',
  'qc_hold_alert', 'mfg_unit_updated', 'bom_updated', 'raw_material_updated',
  // Sales & Orders
  'order_updated', 'quotation_updated', 'customer_updated', 'vendor_updated',
  'pricing_updated', 'sales_target_updated',
  // Inventory & Warehouse
  'inventory_updated', 'product_updated', 'warehouse_updated', 'transfer_updated',
  'compliance_updated',
  // Invoices, Challans & Payments
  'invoice_updated', 'challan_updated', 'challan_created', 'payment_updated', 'credit_note_updated',
  'gst_return_updated',
  // CRM
  'contact_updated', 'medrep_updated', 'task_updated',
  // Operations
  'dispatch_updated', 'complaint_updated', 'sample_updated',
  'new_web_order',
  // Marketing
  'campaign_updated',
  // System
  'rbac_updated', 'settings_updated', 'notification_updated', 'query_updated',
  // Manufacturing quality records
  'deviation_updated', 'equipment_updated', 'line_clearance_updated',
  'mfg_batch_updated', 'mfg_batch_released', 'mfg_batch_qr_revoked',
  'mfg_pack_serials_generated', 'mfg_pack_serial_revoked',
  'recall_initiated', 'quality_alert', 'retention_sample_updated',
  // Procurement
  'po_updated', 'purchase_requisition_updated', 'supplier_quotation_updated',
  'supplier_return_updated', 'grn_updated', 'vendor_qualification_updated',
  // Finance
  'payment_run_updated',
  // CRM
  'lead_updated',
  // Marketing
  'whatsapp_broadcast',
] as const;

/**
 * Events the client hears but has no cached dataset to refresh, with the reason kept next
 * to them so the gap stays visible instead of looking like an oversight. Both are listed
 * as unconnected mounts in docs/CONNECTIVITY_AUDIT.md (F4).
 */
export const EVENTS_WITHOUT_DATASET: Partial<Record<(typeof SOCKET_EVENTS)[number], string>> = {
  retention_sample_updated: 'No screen reads /api/retention-samples yet, so there is no list to refresh.',
  whatsapp_broadcast: 'No screen reads /api/whatsapp-campaigns yet, so there is no campaign list to refresh.',
};

/**
 * Registered events the server does not send. Each needs a reason, and the reason has to
 * be true today: the parity test fails if the server starts emitting one of these.
 */
export const NEVER_EMITTED_OK: ReadonlyArray<{ name: (typeof SOCKET_EVENTS)[number]; reason: string }> = [
  {
    name: 'new_web_order',
    // The customer portal is the only thing that would place one, and it has no client
    // at all. Kept registered so the day it exists the client already listens.
    reason: 'The customer portal does not exist yet; docs/CONNECTIVITY_AUDIT.md section 3 holds the decision.',
  },
];

export type SocketEventName = (typeof SOCKET_EVENTS)[number];
export type SocketEventKey = `${SocketEventName}_event`;

export interface AppEventMap {
  global_loader: { isLoading: boolean };
  auth_error: undefined;
  auth_forbidden: undefined;
  open_global_search: undefined;
  open_sidebar: undefined;
  api_base_url_changed: string;
}

/** Socket payloads are server-defined and re-broadcast unchanged. */
export type AppEvents = AppEventMap & Record<SocketEventKey, unknown>;

export function socketEventKey(event: SocketEventName): SocketEventKey {
  return `${event}_event`;
}
