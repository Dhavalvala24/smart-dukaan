# Smart Dukaan — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to `request.auth.uid == userId` and requires a verified account (`request.auth.token.email_verified == true`) for writes.
2. Every `/shops/{shopId}` document has an immutable `ownerId == request.auth.uid`. Non-owners cannot read, list, create, update, or delete another user's shop.
3. Every subcollection document under `/shops/{shopId}/{subcollection}/{docId}` must satisfy the Master Gate: the parent `/shops/{shopId}` document exists and its `ownerId == request.auth.uid`, AND the document's own `shopId == shopId` and `ownerId == request.auth.uid`.
4. All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid` (never delegating filtering solely to client queries).
5. All monetary fields are stored as integer paise (`int` or `number >= 0`) and validated against strict bounds.
6. All string fields enforce explicit `.size()` ceilings; all document IDs enforce `^[a-zA-Z0-9_\-]+$` and `<= 128` characters.
7. Invoice `items` array is strictly bounded (`size() >= 1 && size() <= 50`) with first-element type validation (`items[0] is map`).
8. Cancelled invoices (`status == 'cancelled'`) are terminal and cannot be mutated further.
9. Audit ledgers (`payments` and `inventory_movements`) are append-only: client updates and deletes are denied.
10. Timestamps (`createdAt`, `updatedAt`) are strictly bound to `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Shop Read**: `GET /shops/shop_1` with `auth == null`.
2. **Cross-Tenant Shop Theft**: `GET /shops/shop_victim` signed in as `attacker_uid`.
3. **Unverified Email Spoof Write**: `CREATE /shops/shop_1` where `email_verified == false`.
4. **Identity Spoofing on Create**: `CREATE /shops/shop_1` with `ownerId: "victim_uid"`.
5. **Shadow Ghost Field Injection**: `CREATE /shops/shop_1/products/prod_1` containing unexpected key `isVerified: true`.
6. **Path Variable ID Poisoning**: `CREATE /shops/shop_1/products/invalid$id!with*spaces`.
7. **Denial-of-Wallet String Bloat**: `CREATE /shops/shop_1/products/prod_2` with `name` of 5,000 characters.
8. **Unbounded Invoice Items Array**: `CREATE /shops/shop_1/invoices/inv_1` with 60 line items (`> 50`).
9. **Immutable Field Hijack**: `UPDATE /shops/shop_1/products/prod_1` attempting to change `ownerId` or `createdAt`.
10. **Terminal State Violation**: `UPDATE /shops/shop_1/invoices/inv_cancelled` attempting to flip `status` from `'cancelled'` back to `'paid'`.
11. **Audit Ledger Tampering**: `UPDATE` or `DELETE` on `/shops/shop_1/payments/pay_1` or `/shops/shop_1/inventory_movements/mov_1`.
12. **Blanket List Scraping**: `LIST /shops` without scoping to `ownerId == request.auth.uid` or reading another user's customer PII.
