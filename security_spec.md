# Security Specification — RouteLedger Firestore Rules

## 1. Data Invariants
1. **Owner Integrity**: Every `addresses`, `routes`, `volunteers`, and `charges` document must carry `ownerUid == request.auth.uid` on creation, and `ownerUid` is strictly immutable on updates.
2. **Parent Route Master Gate**: Every `routes/{routeId}/stops/{stopId}` document must belong to an existing parent `routes/{routeId}` document. Only the route owner, admin, or the route's explicitly assigned verified volunteer (`assignedVolunteerEmail == request.auth.token.email`) may read or check in on stops.
3. **Role Escalation Prevention**: Users cannot assign themselves `'admin'` in `users/{userId}` unless they match the bootstrapped verified admin email (`sholomberzwiebelphone@gmail.com`). Regular users may only create `'volunteer'` profiles.
4. **Tiered Stop Updates**: Assigned volunteers may ONLY update check-in fields (`checkedIn`, `checkedInAt`, `checkedInByUid`, `checkedInByName`, `checkInNote`, `updatedAt`) on stops—they cannot modify stop fees, addresses, or route ownership.
5. **Temporal Integrity**: `createdAt`, `updatedAt`, and `checkedInAt` must match `request.time`.
6. **PII Isolation**: User profiles (`users`), volunteer contacts (`volunteers`), and client billing records (`charges`) are never readable via blanket `isSignedIn()`.
7. **Strict Key & Size Enforcement**: Every create verifies `keys().hasAll(...) && keys().hasOnly(...)`; every update validates `isValid*()` and `affectedKeys().hasOnly(...)`; every string enforces `.size()` limits; all document IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}`.
2. Self-elevation: non-admin user creating `/users/{uid}` with `role: "admin"`.
3. Cross-user read on `/addresses/{id}` where `ownerUid != request.auth.uid`.
4. Shadow field injection on `/routes/{id}` create (`isFreeForever: true`).
5. Owner spoofing on `/routes/{id}` create (`ownerUid: "victim_uid"`).
6. Timestamp backdating on `/routes/{id}` (`createdAt: 2020-01-01`).
7. Unassigned volunteer attempting check-in update on `/routes/{routeId}/stops/{stopId}`.
8. Assigned volunteer attempting to alter `stopFeeCents` or `address` during stop update.
9. Path ID poisoning (`routeId` exceeding 128 chars or containing spaces/slashes).
10. Resource exhaustion: 10KB string injected into `checkInNote` or `title`.
11. Unauthenticated or non-owner listing `/charges` without owner scoping.
12. Deleting or tampering with immutable `createdAt` or `ownerUid` on `/charges/{id}` update.
