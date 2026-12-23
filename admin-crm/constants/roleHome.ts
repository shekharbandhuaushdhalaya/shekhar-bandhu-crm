/**
 * The simple home: four to six large buttons per role, each naming a job in the words
 * the person doing it uses. Every route below is a path in constants/routes.ts, and
 * every label carries both languages so the home renders in the language the reader
 * chose without a second table to keep in step.
 *
 * A role this table has never heard of gets the office list. A button that leads
 * nowhere is worse than a button that leads to the dashboard.
 */
export type HomeFlow = 'money-received';

export interface HomeButton {
  /** Stable id, so a test can name a button without its label. */
  key: string;
  en: string;
  hi: string;
  /** Ionicons glyph name. Kept as a string so this module stays plain data. */
  icon: string;
  /** Where the button goes in the full workspace. */
  route: string;
  /** Set when the button opens a guided flow in the simple home instead. */
  flow?: HomeFlow;
}

// A sale needs an order and a challan behind it, so this button opens the screen that
// makes both (it calls /sales-workflow/quick-sale). Four questions here would end in a
// refusal, and /invoices/sale refuses a new bill by design.
const BILL: HomeButton = { key: 'bill', en: 'Bill a customer', hi: 'ग्राहक को बिल', icon: 'receipt-outline', route: '/sales-workspace' };
const MONEY_IN: HomeButton = { key: 'money-in', en: 'Money received', hi: 'पैसे मिले', icon: 'cash-outline', route: '/payments', flow: 'money-received' };

const OFFICE: HomeButton[] = [
  BILL,
  MONEY_IN,
  { key: 'customers', en: 'Customers', hi: 'ग्राहक', icon: 'people-outline', route: '/parties/customers' },
  { key: 'orders', en: 'Orders', hi: 'ऑर्डर', icon: 'cart-outline', route: '/orders' },
  { key: 'approvals', en: 'Approvals', hi: 'मंजूरी', icon: 'checkmark-done-outline', route: '/approval-centre' },
  { key: 'reports', en: 'Reports', hi: 'रिपोर्ट', icon: 'stats-chart-outline', route: '/reports' },
];

const ROLE_HOME: Record<string, HomeButton[]> = {
  admin: OFFICE,
  owner: OFFICE,
  manager: [
    BILL,
    MONEY_IN,
    { key: 'customers', en: 'Customers', hi: 'ग्राहक', icon: 'people-outline', route: '/parties/customers' },
    { key: 'orders', en: 'Orders', hi: 'ऑर्डर', icon: 'cart-outline', route: '/orders' },
    { key: 'approvals', en: 'Approvals', hi: 'मंजूरी', icon: 'checkmark-done-outline', route: '/approval-centre' },
  ],
  agent: [
    BILL,
    MONEY_IN,
    { key: 'customers', en: 'Customers', hi: 'ग्राहक', icon: 'people-outline', route: '/parties/customers' },
    { key: 'tasks', en: 'My day', hi: 'मेरा दिन', icon: 'calendar-outline', route: '/tasks' },
  ],
  mr: [
    { key: 'my-day', en: 'My day', hi: 'मेरा दिन', icon: 'calendar-outline', route: '/mr-my-day' },
    { key: 'visit', en: 'Log a visit', hi: 'विज़िट दर्ज करें', icon: 'location-outline', route: '/mr/visits' },
    { key: 'doctors', en: 'Doctors', hi: 'डॉक्टर', icon: 'medkit-outline', route: '/doctors' },
    { key: 'order', en: 'Book an order', hi: 'ऑर्डर बुक करें', icon: 'cart-outline', route: '/orders' },
  ],
  accounts: [
    MONEY_IN,
    { key: 'payments-out', en: 'Payments out', hi: 'देय भुगतान', icon: 'card-outline', route: '/payments/runs' },
    { key: 'ageing', en: 'Ageing', hi: 'एजिंग', icon: 'hourglass-outline', route: '/ageing' },
    { key: 'gst', en: 'GST returns', hi: 'GST रिटर्न', icon: 'document-text-outline', route: '/gst-returns' },
    { key: 'books', en: 'Books', hi: 'बहीखाता', icon: 'calculator-outline', route: '/accounting' },
  ],
  factory: [
    { key: 'production', en: 'Manufacturing', hi: 'उत्पादन', icon: 'construct-outline', route: '/manufacturing' },
    { key: 'quality', en: 'Quality check', hi: 'गुणवत्ता जाँच', icon: 'shield-checkmark-outline', route: '/incoming-qc' },
    { key: 'stock', en: 'Stock movements', hi: 'स्टॉक गतिविधि', icon: 'cube-outline', route: '/stockmovements' },
    { key: 'licences', en: 'Licences', hi: 'लाइसेंस', icon: 'ribbon-outline', route: '/licences' },
  ],
};

const FALLBACK_ROLE = 'office';

export function normalizeHomeRole(role: string | null | undefined): string {
  const key = typeof role === 'string' ? role.trim().toLowerCase() : '';
  return Object.prototype.hasOwnProperty.call(ROLE_HOME, key) ? key : FALLBACK_ROLE;
}

export function roleHomeFor(role: string | null | undefined): HomeButton[] {
  return ROLE_HOME[normalizeHomeRole(role)] || OFFICE;
}

/**
 * Which list a person gets: the workspace they are in first, because that is what the
 * whole app already navigates by, and their role when the workspace says nothing the
 * table knows.
 */
export function homeProfileFor(user: { workspaceProfile?: string | null; role?: string | null } | null | undefined): string {
  const profile = typeof user?.workspaceProfile === 'string' ? user.workspaceProfile.trim().toLowerCase() : '';
  if (profile && Object.prototype.hasOwnProperty.call(ROLE_HOME, profile)) return profile;
  return normalizeHomeRole(user?.role);
}

/** `simple` swaps the dashboard for these buttons; `workspace` is the app as it was. */
export type HomeMode = 'simple' | 'workspace';

export function homeModeFor(preferences: { simpleHome?: boolean } | null | undefined): HomeMode {
  return preferences?.simpleHome === true ? 'simple' : 'workspace';
}

/** The guided flow a button opens, when it has one. */
export function flowForButton(button: HomeButton): HomeFlow | null {
  return button.flow ?? null;
}
