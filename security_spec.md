# Security Specification — Kora Sohbet Serverless Firebase Architecture

## 1. Data Invariants
1. **Default-Deny Baseline**: Unmatched paths deny all reads and writes (`match /{document=**} { allow read, write: if false; }`).
2. **Email Verification Gate**: All authenticated data reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict PII Isolation**: Private user emails live strictly inside `/users/{userId}` (`allow get: if isOwner(userId); allow list, delete: if false`). Public handles, avatars, and banners live in `/public_profiles/{userId}` with zero PII fields.
4. **Master Gate for Servers**: Access to any `/servers/{serverId}/...` subcollection (`channels`, `messages`, `polls`, `forum_posts`, `replies`, `voice_participants`, `voice_reactions`, `typing`, `file_blobs`) requires active membership at `/servers/{serverId}/members/$(request.auth.uid)`.
5. **Participant Gate for DMs & Friendships**: Access to `/dm_threads/{threadId}` (and its messages/typing/file_blobs) and `/friendships/{relationId}` requires `request.auth.uid in participantIds` (`participantIds.size() == 2`).
6. **Terminal State Locking**: Accepted friendships (`status == 'accepted'`) cannot revert to `'pending'`, and closed polls (`closed == true`) reject subsequent vote updates.
7. **Temporal Integrity & Immutability**: All `createdAt` and `updatedAt` timestamps must match `request.time`. Author IDs (`uid`, `userId`, `ownerId`, `requesterId`), parent IDs (`serverId`, `channelId`, `postId`), and `createdAt` are immutable on update.
8. **Query Enforcer & Anti-Shadow-Update**: No blanket `allow list: if isSignedIn()` rules exist. All `create` rules enforce `keys().hasAll(...) && keys().hasOnly(...)` and all `update` rules run the full entity validator plus `affectedKeys().hasOnly(...)`.
9. **Private Friends-Only Access Gate**: Every workspace read/write requires `isApprovedUser()`, meaning either `isAdmin()` (`email_verified == true && email.lower() == 'sonmafya882@gmail.com'`) or an existing `/allowed_emails/{emailLower}` record.
10. **Atomic Single-Use Invite Redemption**: Non-admin users can only self-register in `/allowed_emails/{ownEmail}` via an atomic batch that simultaneously transitions an `'active'` `/access_invites/{code}` doc to `'used'` (`getAfter` + `existsAfter`).
11. **Featured Discovery Hub Isolation**: `/featured_servers/{serverId}` lists only `featured == true` non-PII server showcase projections and grants writes exclusively to verified server owners or permissioned server/channel/role managers.
12. **Owner-Only Showcase Entitlements**: `/showcase_packages/{userId}` restricts `get`, `create`, and `update` strictly to `isOwner(userId)` with `list` and `delete` denied.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Access**: `GET /public_profiles/uid_alice` or `LIST /dm_threads` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `CREATE /servers/srv_1/channels/ch_1/messages/m1` when `auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-User PII Leak**: `GET /users/uid_alice` by `uid_bob` -> `PERMISSION_DENIED`.
4. **Non-Member Server Snooping**: `LIST /servers/srv_secret/channels/ch_1/messages` by a user not present in `/servers/srv_secret/members/{uid}` -> `PERMISSION_DENIED`.
5. **Author Impersonation**: `CREATE /servers/srv_1/channels/ch_1/messages/m1` with `userId: "uid_alice"` while authenticated as `uid_bob` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: `CREATE /public_profiles/uid_bob` with extra `{ isAdmin: true, role: "admin" }` -> `PERMISSION_DENIED`.
7. **Document ID Poisoning**: `CREATE /servers/srv_1/channels/ch_1/messages/bad$id..` -> `PERMISSION_DENIED`.
8. **Value Poisoning (1MB Payload Attack)**: `CREATE /servers/srv_1/channels/ch_1/messages/m1` with `content` > 4000 chars or `attachments.size() > 10` -> `PERMISSION_DENIED`.
9. **Client-Forged Timestamp**: `CREATE /friendships/fr_1` with `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
10. **Friendship Hijack**: `UPDATE /friendships/fr_1` by the `requesterId` trying to self-accept (`status: 'accepted'`) -> `PERMISSION_DENIED`.
11. **Closed Poll Vote Manipulation**: `UPDATE /servers/srv_1/channels/ch_1/polls/p1` when `existing().closed == true` -> `PERMISSION_DENIED`.
12. **Blanket DM / Signal Scraping**: `LIST /dm_threads` or `LIST /voice_signals` without `array-contains` / `toUserId == auth.uid` scoping -> `PERMISSION_DENIED`.
13. **Uninvited Stranger Bypass**: Verified user `stranger@gmail.com` not in `/allowed_emails` attempting `CREATE /public_profiles/uid_stranger` or `CREATE /allowed_emails/stranger@gmail.com` with `addedBy: 'admin'` -> `PERMISSION_DENIED`.
14. **Reused / Revoked Invite Replay**: User attempting `UPDATE /access_invites/CODE123` when `existing().status != 'active'` or without creating `/allowed_emails/{ownEmail}` in the same batch -> `PERMISSION_DENIED`.
