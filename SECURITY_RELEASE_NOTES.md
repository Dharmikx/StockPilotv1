# StockPilot security update (pilot candidate)

## Added
- Employee signup requests a department role; the server stores `requestedRole` but assigns `viewer` until owner/admin approval. Never trust self-selected permissions.
- Owner/admin Team page shows requested role and can assign actual role; only owner may promote another admin.
- Current session invalidated on password reset, role change and logout using `sessionVersion` checked against the database on each authenticated request. Existing JWTs from earlier builds are accepted only for users with sessionVersion 0.
- Read authorization expanded for department-specific endpoints. All business reads remain organization-scoped.
- Company joining code withheld from non-admin users.
- API starts listening only after successful MongoDB connection.
- Logout button already existed; UI now clears local session state even if logout request fails (remote revocation is not guaranteed when offline).

## Security gaps still requiring work before production
- Complete route-by-route authorization matrix and cross-tenant integration tests, including every nested ID and write endpoint.
- CSRF defense beyond Origin/SameSite; Origin can be absent in non-browser clients.
- Session revocation across concurrent sessions; current design logs out *all* sessions for that user.
- Auth endpoint brute-force protection should be tested against real reverse-proxy IP configuration.
- Audit logging of privileged role changes, logout and sensitive exports.
- Automated browser and MongoDB integration tests, backup/restore, deployment secrets, and concurrency tests.

## Verification
- Node syntax and existing unit tests; see command output. No claim of full security certification.
