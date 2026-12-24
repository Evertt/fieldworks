# Engineer writes without reception

## Decision

Limit the first release to an explicit **save on phone and send** action for a short note on an already opened order, in the installed app. Keep the existing online form. Do not retry an ordinary failed submission as a new note. A lost response might mean the server already committed it. Keep chat online.

The mobile reader stores successful query answers for at most seven days. It can discard them when the session, version, locale or time zone changes (`src/mobile/offline.ts`). The transport may return a cached query while unreachable. A mutation always goes to the server (`src/mobile/transport.ts`). Never put queued work in that disposable cache or replay captured HTTP requests, cookies or multipart bodies.

## Contract for one note

1. Bind work to the configured backend, tenant, account, order ID and number from the original answer. Require the current shell and job to agree on the author. A different signed-in user never sees or drains this queue. Signing out hides pending work. The original account can resume on the same device. Keep no session credentials in the queue.
2. Generate one random UUID per intent before the first send. Persist immutable text and identity in a separate IndexedDB transaction. Clear the editor only after commit. If storage is unavailable or full, keep the editor and show the failure. WebView data can be lost when the OS evicts storage or someone clears the app. Use a protected, individual device. Local storage does not protect against a compromised phone.
3. Show **not sent yet** until an authenticated acknowledgement. Drain in the foreground on startup, reconnection and retry, including when another job is open. Do not promise background execution. Keep the same key across process death, simultaneous tabs, transport errors or a lost acknowledgement. Remove only the acknowledged intent. A failed local delete is safe to retry.
4. Check the tenant and actor on the server and use the engineer gate and current order access. A unique tenant and client key on the note is the final arbiter. The note and its activity commit together. An identical replay returns success with no second effect. Refuse another author, order or body for the same key. Never reuse a deleted order ID. Undo restores the original note and key together.
5. Changed assignment, closed work, invalid input or an identity mismatch must never move work to another job. Stop automatic retries on a definite refusal. Show the pending item for manual review and explicit discard. A timeout is ambiguous. Retain the key and retry. The phone must not treat a cached answer or an expired login as an acknowledgement.

## Later work

- **Time** needs one immutable client key per interval, captured local date, time zone and offset, explicit travel, breaks and corrections. Validate against current assignments, overlaps, existing intervals, locks and invoicing inside the write transaction. Resolve conflicts in a review screen. Never merge totals or change a signed record silently.
- **Photos** need quota checks before capture, durable private blob storage and resumable transfer. Verify content type, size and digest. Bind an upload to its actor, job and intent. Stage privately, attach once after checking access again, and sweep abandoned objects after a grace period. Remove local bytes only on durable acknowledgement or explicit discard.
- Test on a real phone with flight mode, force quit before and after the server commit, login expiry, account switch, revoked assignment, a full disk and an app upgrade. A server spec alone cannot establish WebView persistence.
