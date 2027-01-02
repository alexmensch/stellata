# Retry — how often a service is asked

How a pull's requests fail and when a failed one is sent again: shared by the
TAP backend ([The TAP backend](../tap/README.md#the-tap-backend), which decides
which failure a reply is) and by the WGSN and wide-binaries pulls' plain
fetches. The archives' delays are in `GAIA`, `VIZIER` and `SIMBAD`
(`../tap/tap-pure.ts`).

- `retry-pure.ts` (+ test) — the error classes (`TapRefused` and
  `TapOverflow` end a pull; `TapTransient`, and `TapQueueFull` and `TapTimedOut`
  under it, are retried, a timed-out batch as
  [its halves](../README.md#a-batch-that-times-out)), `assertFileAnswered`, `withRetry` and the waits. The schedules are
  tested through `tapClient`, in `../tap/tap-pure.test.ts`.

A pull sends one request at a time, and sends a refused one again only after a
pause.

## Schedules

**A full ESA sync queue is waited out for about ten minutes, not the archive's
delays.** ESA refuses a sync query while 150 are queued, with a 503 HTML page
saying "maximum number of synchronous queued jobs (150) reached"
(`TapQueueFull`); it does not say whose jobs count towards the 150. The
refusals are intermittent: probes seconds apart got 1 answer in 3, then 1 in 6
(2026-12-29). So it is retried after 2, 4, 8, 16, 32 and 60 s, then every 120 s
(`QUEUE_FULL_DELAYS_MS`: 11 tries at most), and only then is ARI asked.
The pauses grow so that a long refusal is asked about less often. A schedule of
a minute or more logs one line when its first wait starts. Every other
transient failure keeps the archive's `retryDelaysMs` (Gaia's: 2, 4, 8, 16 s),
ESA's 429 included: it refused 24 runs 10 minutes apart across 5.5 hours
(2026-12-02), which no wait of minutes outlasts. The two are counted apart over
one query, so neither uses up or refills the other's tries (`withRetry`).
Neither schedule is part of a pull's describe: changing one stales no record.

**A busy SIMBAD is waited out on the same ten-minute schedule** (`SIMBAD`'s
`queueFullDelaysMs`). Harvard refuses with a 503 whose `QUERY_STATUS` says "TAP
service too busy! No connection available for the moment", also a
`TapQueueFull`, and as intermittently: four probes 12 s apart got 503, 200, 503,
503 (2026-12-31). Any other transient failure keeps SIMBAD's 1, 2, 4 s.

**ARI is asked twice for a query, 30 s apart** (its mirror's own
`retryDelaysMs`, which stand in for both of the archive's schedules). It is the
only mirror behind ESA, so a query both refuse ends the pull, and each restart
asks ARI again: on 2026-12-29 its `/tap` address refused all five tries of every
query it was sent, 11 queries in three hours. Two tries span the time the five did.

## Waits

**Every wait is lengthened by a random 0 to 20 %** (`RETRY_SPREAD`, in
`../pull.ts`'s `retrySleep`), so pulls refused at the same moment do not ask
again at the same moment. The 120 s pauses spread over 24 s, and the ten-minute
wait for a full queue takes ten to twelve. A wait is never shortened: a service
is asked no sooner than its schedule or its `Retry-After` says.

**A `Retry-After` header is honoured.** A refusal that states one, in seconds
or as a date, is waited out for that long when it is longer than the schedule's
own delay (`withRetry`, from `HttpReply.askedWait`), on every archive,
`/capabilities` and the WGSN pull's fetch included, and logged. A mirror whose
waits for one query would pass ten minutes in all (`LONGEST_ASKED_WAIT_MS`) is
left for the next one instead of being asked sooner than it said, and no later
query of the run asks it before then (`tapClient`'s `whenAllowed`). ESA's
queue-full 503 carries no such header (2026-12-29).
