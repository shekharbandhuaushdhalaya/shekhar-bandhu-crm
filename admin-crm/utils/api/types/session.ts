// Shapes returned by `routes/auth/*` and `routes/system/system.js`. Field names
// and optionality come from the Mongoose models and the `res.json()` calls, not
// from the screens that consume them.

/** A staff account as `GET /auth/users` and `GET /auth/me` return it. */
export interface AuthUser {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  canAccessCash?: boolean;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  lastActive?: string | null;
  passwordChangedAt?: string | null;
  /** Present on list/update responses: the firm the role was read from. */
  firmId?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** The slimmer `user` object embedded in the login and MFA payloads. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  canAccessCash?: boolean;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  workspaceProfile?: string;
  workspacesEnabled?: boolean;
}

/** `GET /auth/me` — the user plus the resolved workspace profile. */
export interface MeProfile extends AuthUser {
  workspaceProfile: string;
  workspacesEnabled: boolean;
}

export interface LoginResponse {
  token?: string;
  refreshToken?: string;
  expiresIn?: number;
  firmId?: string;
  user?: SessionUser;
  mfaRequired?: boolean;
  mfaToken?: string;
  // Set when the account's role is in MFA_REQUIRED_ROLES and it has not enrolled yet.
  mfaEnrollmentRequired?: boolean;
}

export interface MfaVerifyResponse {
  token: string;
  refreshToken?: string;
  user: SessionUser;
}

export interface MfaSetupResponse {
  secret: string;
  qrCode: string;
  otpauthUrl: string;
}

/** `GET /auth/firms` — the populated firm plus this user's membership on it. */
export interface FirmSummary {
  _id: string;
  name?: string;
  legalName?: string;
  gstin?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  country?: string;
  pincode?: string;
  currency?: string;
  timezone?: string;
  active?: boolean;
  membershipId: string;
  role: string;
  isDefault: boolean;
}

export interface SwitchFirmResponse {
  token: string;
  firmId: string;
  role: string;
  expiresIn: number;
}

/** `DELETE /auth/users/:id` removes the membership, not the account. */
export interface UserRemovalResponse {
  message: string;
  userId: string;
  firmId: string;
}

export interface MfaToggleResponse {
  success: boolean;
  message?: string;
}

/** `GET|PUT /system/settings` — one `company_config` document. */
export interface SystemSettings {
  key?: string;
  firmName?: string;
  firmAddress?: string;
  firmEmail?: string;
  firmPhone?: string;
  firmGstin?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankBranch?: string;
  bankUpi?: string;
  invoicePrefix?: string;
  quotationPrefix?: string;
  challanPrefix?: string;
  dispatchPrefix?: string;
  defaultTerms?: string;
  defaultGstRate?: number;
  signatureUrl?: string;
  /** Only present when the request asked for `includeAssets=true`. */
  signatureBase64?: string;
  qrImageUrl?: string;
  qrImageBase64?: string;
  dscSignatoryName?: string;
  dscCertificateName?: string;
  paymentGatewayEnabled?: boolean;
  /** Off unless the firm deducts TDS or collects TCS. */
  tdsTcsEnabled?: boolean;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  geminiApiKey?: string;
  manufacturingLicenseNo?: string;
  gmpCertificateNo?: string;
  licenseValidTill?: string | null;
  gmpValidTill?: string | null;
  licenceValidityType?: 'perpetual' | 'time_bound' | 'unknown';
  stateUtCode?: string;
  licenceSerial?: string;
  spcReissueDeadline?: string | null;
  /** Trade category → discount percent. */
  tradeDiscountMatrix?: Record<string, number>;
  salesPolicy?: {
    autoApproveBelow?: number;
    maxAutoDiscountPercent?: number;
    blockCreditLimit?: boolean;
    allowBackorder?: boolean;
  };
}

/** One `AuditLog` document. */
export interface AuditLogEntry {
  _id: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  action: string;
  description: string;
  ipAddress?: string;
  deviceInfo?: string;
  details?: unknown;
  firmId?: string | null;
  requestId?: string;
  resource?: string;
  resourceId?: string;
  reason?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLogPage {
  logs: AuditLogEntry[];
  total: number;
  pages: number;
  currentPage: number;
}
