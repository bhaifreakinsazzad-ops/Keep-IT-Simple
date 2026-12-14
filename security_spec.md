# Keep IT Simple — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Email Verification**: All Firestore reads and writes require an authenticated user (`request.auth != null`), and all mutations require `request.auth.token.email_verified == true`.
2. **PII Isolation**: User email addresses reside exclusively at `/users/{userId}/private/{docId}`, readable and writable only by `request.auth.uid == userId` (or verified bootstrapped admin). `/users/{userId}` stores only non-PII `displayName` and `role` (`member` on self-registration).
3. **Strict Ownership & Anti-Privilege-Escalation**: Users cannot self-assign `role == 'admin'` during `/users/{userId}` creation or update; admin privileges resolve via `/admins/{uid}` or verified admin email (`sharifbhaisazzad@gmail.com`).
4. **Master Gate & Subcollection Isolation**: Workspace snapshots (`/users/{userId}/workspaces/{workspaceId}`) and AI Studio logs (`/users/{userId}/aiLogs/{logId}`) verify the parent `/users/{userId}` exists, lock `ownerId == request.auth.uid` on create/update, and enforce `createdAt == request.time` / `updatedAt == request.time`.
5. **Terminal State Locking**: Once a `WorkspaceSnapshot` transitions to `status == 'archived'`, non-admin clients cannot mutate its fields.
6. **Bounded Strings & Arrays**: Every string (`docTitle <= 160`, `content <= 20000`, `summary <= 8000`) and array (`tags.size() <= 10`) is bounded; document IDs match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read/write to `/users/u1/workspaces/w1`.
2. Unverified email user (`email_verified: false`) attempting `create` on `/users/u1`.
3. Self-privilege escalation (`role: "admin"`) during `create` on `/users/u1`.
4. Shadow update adding ghost field `isVerified: true` to `/users/u1/workspaces/w1`.
5. Identity spoofing setting `ownerId: "victim-uid"` inside `/users/attacker/workspaces/w1`.
6. Cross-user PII read (`get /users/victim/private/profile`) by non-owner authenticated user.
7. Oversized ID poisoning (`1.5KB` document ID string) on `/users/u1/workspaces/{longId}`.
8. Unbounded content poisoning (`content` > `20000` chars) on `/users/u1/workspaces/w1`.
9. Client timestamp forgery (`createdAt` != `request.time`) on document creation.
10. Post-archive mutation on a `WorkspaceSnapshot` whose existing `status == 'archived'`.
11. Unbounded tags list (`tags.size() > 10` or non-string first element) on `/users/u1/aiLogs/l1`.
12. Cross-tenant `list` query attempting to list `/users/victim/workspaces` without matching `request.auth.uid`.
