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
] as const;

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
