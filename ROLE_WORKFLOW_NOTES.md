# StockPilot role inbox update

## Implemented
- Owner/admin see full navigation. Production, QC, store, viewer see their role-specific navigation.
- Server restricts sensitive GET endpoints and existing write permissions still apply.
- Persistent per-employee notifications, read/dismiss, badge and login popup.
- Notifications for new sales/job orders, production batches, inspection approval, material movement, setup transfers, production updates and tool movement.
- Role assignment remains in Team; notifications only target verified users in same organization.

## Known gaps before factory rollout
- Notifications are event alerts, not a strict workflow state machine. They do not block work done out of sequence.
- Store issue is currently inferred from tool/material movement, not a dedicated confirmed material+tool issue checklist.
- Completion notification currently reports outbound activity; automatic order-completed determination needs reconciliation of all dispatch/outward quantities.
- Notifications are delivered on next login or manual refresh; no WebSocket/push background polling.
- Notification insertion is best effort after response; failed notification delivery is logged but does not roll back the business transaction.
- No live MongoDB end-to-end or browser acceptance test has been run here.
