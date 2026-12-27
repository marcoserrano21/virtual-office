# Signal Room (3.9.0, preview — Marco merge/deploy gate)
Private Messages for Marco, Iggy, Killua only. Receipts per member
(sent/delivered/read), pinned strip, attachment chips with name/size/kind
guard (10 MB cap, validated before upload), search over body/sender/
attachment names, composer posts as Marco in the sample.
Production wiring: signal_messages + signal_receipts tables in the
existing OfficeState Durable Object, attachments to R2/KV with the same
guard, push via automation alerts outbox (chat + email ack), never a
public link. Sample thread is fictional; one honesty banner covers it.
