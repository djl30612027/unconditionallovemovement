# Security Specification — Unconditional Love Movement

## 1. Data Invariants
1. **Strict PII Isolation**: `joinSubmissions` documents contain PII (`name`, `email`, `phone`, `city`, `note`). No unauthenticated visitor or non-admin signed-in user may `get` or `list` any document in `joinSubmissions`.
2. **Verified Admin Only**: Access to read, list, or delete `joinSubmissions` requires `request.auth != null`, `request.auth.token.email_verified == true`, and either the bootstrapped owner email (`djl3061@gmail.com`) or an existing `/admins/$(request.auth.uid)` document.
3. **Immutable Public Submissions**: Once created, a `joinSubmissions` document cannot be updated by anyone via the client SDK.
4. **Strict Creation Schema & Size Bounds**: Every created `joinSubmissions` document must pass `isValidId(submissionId)` and `isValidJoinSubmission(incoming())`, enforcing exact required/allowed keys, string types, length bounds matching `firebase-blueprint.json`, email regex, language allowlist (`en` | `zh`), and `incoming().createdAt == request.time`.
5. **No Self-Promoted Admins**: `/admins/{adminId}` forbids all client `create`, `update`, `delete`, and `list` operations. A signed-in user may only `get` their own admin marker.
6. **Default Deny**: All unmatched paths default to `allow read, write: if false;`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection**: `{ name: "Ada", email: "ada@example.com", phone: "", city: "", note: "", language: "en", createdAt: SERVER, isAdmin: true }` → rejected (`hasOnly`).
2. **Oversized Name**: `name` length 121+ chars → rejected (`size() <= 120`).
3. **Oversized Comment**: `note` length 2001+ chars → rejected (`size() <= 2000`).
4. **Malformed Email**: `email: "not-an-email"` → rejected (email regex).
5. **Invalid Language Enum**: `language: "fr"` → rejected (`in ['en', 'zh']`).
6. **Forged Timestamp**: `createdAt: "2020-01-01T00:00:00Z"` → rejected (`== request.time`).
7. **ID Poisoning**: Document ID `../../bad/id` or 129+ chars → rejected (`isValidId`).
8. **Type Confusion**: `phone: 1234567890` (number instead of string) → rejected (`is string`).
9. **Missing Required Field**: Omitting `note` or `email` → rejected (`hasAll`).
10. **Unverified Email Spoof**: Signed-in user with `token.email == "djl3061@gmail.com"` and `email_verified: false` reading `joinSubmissions` → rejected.
11. **Non-Owner PII Read/List**: Signed-in verified user `other@example.com` calling `getDocs(collection(db, 'joinSubmissions'))` → rejected.
12. **Self-Promotion to Admin**: Non-admin user calling `setDoc(doc(db, 'admins', uid), { email: "me@example.com" })` → rejected (`allow write: if false`).
