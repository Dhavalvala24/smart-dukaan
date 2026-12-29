/**
 * Smart Dukaan — Firestore Security Rules Adversarial Test Specification
 * Covers the 12 "Dirty Dozen" security payloads defined in security_spec.md.
 * Run against Firebase Rules Emulator if @firebase/rules-unit-testing is available.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  pillar: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Shop Read',
    pillar: 'Pillar 1 / Master Gate',
    operation: 'get',
    path: 'shops/shop_owner_1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Cross-Tenant Shop Theft',
    pillar: 'Pillar 6 / PII Isolation',
    operation: 'get',
    path: 'shops/shop_victim',
    auth: { uid: 'attacker_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Spoof Write',
    pillar: 'Email Spoofing Test',
    operation: 'create',
    path: 'shops/shop_spoof',
    auth: { uid: 'attacker_uid', email_verified: false },
    payload: { ownerId: 'attacker_uid', name: 'Spoof Store' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Identity Spoofing on Create',
    pillar: 'Pillar 2 / Identity Integrity',
    operation: 'create',
    path: 'shops/shop_hijack',
    auth: { uid: 'attacker_uid', email_verified: true },
    payload: { ownerId: 'victim_uid', name: 'Hijack Store' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Shadow Ghost Field Injection',
    pillar: 'Pillar 2 / Strict Keys',
    operation: 'create',
    path: 'shops/shop_owner_1/products/prod_shadow',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: {
      shopId: 'shop_owner_1',
      ownerId: 'owner_uid',
      name: 'Tata Salt',
      isVerified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Path Variable ID Poisoning',
    pillar: 'Pillar 3 / Path Hardening',
    operation: 'create',
    path: 'shops/shop_owner_1/products/bad$id!spaces',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: { shopId: 'shop_owner_1', ownerId: 'owner_uid', name: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Denial-of-Wallet String Bloat',
    pillar: 'Pillar 3 / Size Limits',
    operation: 'create',
    path: 'shops/shop_owner_1/products/prod_bloat',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: {
      shopId: 'shop_owner_1',
      ownerId: 'owner_uid',
      name: 'A'.repeat(5000),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Unbounded Invoice Items Array',
    pillar: 'Pillar 5 / Array Guarding',
    operation: 'create',
    path: 'shops/shop_owner_1/invoices/inv_unbounded',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: {
      shopId: 'shop_owner_1',
      ownerId: 'owner_uid',
      items: Array.from({ length: 60 }, (_, idx) => ({ productId: `p_${idx}` })),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Immutable Field Hijack on Product Update',
    pillar: 'Pillar 2 / Immortal Fields',
    operation: 'update',
    path: 'shops/shop_owner_1/products/prod_1',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: { ownerId: 'other_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Terminal State Violation on Cancelled Invoice',
    pillar: 'Terminal State Locking',
    operation: 'update',
    path: 'shops/shop_owner_1/invoices/inv_cancelled',
    auth: { uid: 'owner_uid', email_verified: true },
    payload: { status: 'paid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Audit Ledger Tampering on Payments',
    pillar: 'Append-Only Ledger',
    operation: 'delete',
    path: 'shops/shop_owner_1/payments/pay_1',
    auth: { uid: 'owner_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Blanket List Scraping Across Tenants',
    pillar: 'Pillar 8 / Secure List Queries',
    operation: 'list',
    path: 'shops/shop_victim/customers',
    auth: { uid: 'attacker_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
