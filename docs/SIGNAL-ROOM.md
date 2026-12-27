# Signal Room (3.9.0, preview — Marco merge/deploy gate)
Private Messages for Marco, Iggy, Killua only. Receipts per member
(sent/delivered/read), pinned strip, attachment chips with name/size/kind
guard (10 MB cap, validated before upload), search over body/sender/
attachment names, composer posts as Marco in the sample.
Production wiring: signal_messages + signal_receipts tables in the
existing OfficeState Durable Object, attachments to R2/KV with the same
guard, push via automation alerts outbox (chat + email ack), never a
public link. Sample thread is fictional; one honesty banner covers it.

## Activation storage (3.9.1, preview)
`signal_messages` + `signal_receipts` + `signal_attachments` (metadata
only) now exist in code in the OfficeState Durable Object with
authenticated routes (`GET|POST /api/signal/messages`,
`POST /api/signal/read`, `POST /api/signal/messages/:id/pin`). Marco posts
as marco from his session; Iggy/Killua post through the shared runner
credential and cannot impersonate Marco. Posting is idempotent by
clientId. Attachment binaries stay blocked (`storage_key` NULL,
`blocked-no-storage`) until Marco approves KV/R2 creation and binding.
Exact blockers/access: [ACTIVATION.md](ACTIVATION.md).
