# Keeping Snoojote Online Through Restarts and Crashes

*I run Snoojote in production for a 4,400-member community on one VPS, with two Discord listeners sharing one SQLite ledger.*

A member can confirm a shop purchase while I’m deploying. If Discord grants the role and my process exits before it records the result, a refund could leave the member with both the role and the points. Meanwhile, someone can open a support ticket or post a link that needs moderation. I built the handoff around two questions. Which listener owns the next interaction? After a crash, what can the next process actually prove?

## What the two listeners share

Snoojote runs TypeScript on Bun. I use discord.js for Gateway events and API calls, and Drizzle with SQLite for balances, tickets and moderation records. Each feature keeps its handlers and services together under `src/features/`. The primary runs the scheduled content jobs. An optional standby, supervised by its own systemd unit, connects to Discord and handles commands and selected community events during a release.

Keeping the two processes on one host lets me spend a member’s points and reserve their purchase in the same transaction. It also gives the listeners one place to claim an incoming interaction. SQLite runs in write-ahead logging mode with full synchronous durability, foreign keys enabled and a one-second busy timeout. I keep the write transactions short. Once a reservation commits, I can release the writer, call Discord, then open a second transaction to record what I learned.

## Hand off the next interaction

Before I stop the primary, the deploy script installs the new revision’s locked dependencies in a staging directory, renders a CAPTCHA with that installation and takes an online database backup. With the enforcing standby enabled, the script must then see its heartbeat advance. A heartbeat file left over from an earlier process would tell me very little.

```mermaid
sequenceDiagram
    accTitle: How a release hands off Gateway work
    accDescr: The deployer verifies the standby heartbeat, drains accepted primary work in SQLite and restarts the primary. The standby handles eligible interactions during the restart. After primary login and command registration, the deployer reverses the drain and rotates the standby.
    participant D as Deployer
    participant P as Primary
    participant S as Standby
    participant DB as SQLite
    S-->>D: Heartbeat advances
    D->>DB: Mark primary draining
    P->>DB: Finish accepted work
    DB-->>D: No primary work in flight
    D->>P: Stop, switch release, start
    S->>DB: Claim incoming interaction
    P-->>D: Fresh login, service stable
    D->>D: Register release commands with Discord
    D->>DB: Route work away from standby
    DB-->>D: No standby work in flight
    D->>S: Rotate to new release
    S-->>D: New revision ready
```

Both listeners can receive the same button click. I use Discord’s interaction ID as the key for this insert, inside an immediate SQLite transaction that also checks the receiver’s drain marker:

```sql
INSERT INTO gateway_work(key,owner,started) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING
```

The key is unique. The winner runs the handler and marks the receipt finished when it exits. The standby usually gives the primary a 350-millisecond head start. If the standby wins, the primary sees the same conflict and skips the click. The deployer waits for outstanding primary receipts before stopping the service. Later, if the new primary is healthy and only the standby rotation fails, it reports a failed release and keeps the new primary up. I test the shell script itself because an extra stop call in that branch would take down the healthy process.

Link moderation has its own journal. Both listeners can see a message, but its ID contributes once to the moderation decision. The guard can also quarantine an eligible new arrival. If the role grant returns after the primary has already verified the member, the guard checks the membership again and removes the restriction. These measures cover a planned restart. A crash during an API call can still leave its result unknown, and a member may need to retry an interrupted command.

## Recover a purchase without issuing a second refund

When a member buys a role, I debit their account only if the balance covers the price. The pending purchase is inserted in that same transaction. A partial unique index limits each member to one unresolved purchase:

```sql
CREATE UNIQUE INDEX `shop_purchase_pending_user_idx` ON `shop_purchases` (`user_id`) WHERE "shop_purchases"."status" = 'pending';
```

On startup and once a minute, the recovery worker checks pending purchases against Discord. A role that is present lets it commit the inventory entry and mark the purchase complete together. A confirmed absence lets it restore the points and mark the purchase refunded together. Both terminal updates require the row to still be pending, so a later recovery pass cannot credit the refund twice.

```mermaid
stateDiagram-v2
    accTitle: The three durable states of a role purchase
    accDescr: The debit creates a pending purchase. An inconclusive role check leaves it pending. Confirmed delivery commits inventory and completion. Confirmed absence or reversal commits the credit and refund.
    direction TB
    [*] --> pending : Debit and reserve
    pending --> pending : Role state unclear
    pending --> completed : Delivery confirmed
    pending --> refunded : Absence confirmed
```

The self-loop is deliberate. If a live grant reports an error, I check whether the member owned the role before the purchase. I preserve a pre-existing role. If compensation requires removing a newly granted role, I verify its removal before refunding. An inconclusive lookup leaves a pending debit and enough information for the worker to try again.

| Workflow | What survives a restart |
| --- | --- |
| Message rewards | The message ID, eligible points, quest progress and streak check-in commit together. A replay finds the receipt. Reactions and announcements happen after commit and are best effort. |
| Voice rewards | Earned time commits with a per-member cursor and revision. After a long gap in observations, I settle through the last confirmation and resume from the present. Seeing someone in voice now cannot establish how long they stayed. |
| Verification and link moderation | Each challenge belongs to one membership, including its join time, and retains its attempts and expiry. A deletion is safe to retry. An ambiguous ban that is now absent goes to a moderator because someone may have deliberately lifted it. |
| Support tickets | Recovery can find a partially created channel by its ID or ticket-specific topic. On startup, a separate scan looks for the earliest surviving staff reply, excluding bots and the requester, and records the message’s original timestamp. |

In the message-reward test, I exit a child process after the streak write but before the transaction commits. There is no receipt and no user row. I then race a post-commit exit against a replay. The fixture finishes with five points, one check-in and one receipt. That test exercises both sides of the commit boundary with the same message.

## Score the wait the member was actually quoted

A ticket has two clocks. Creation starts the initial wait. Posting the estimate starts the remaining wait I told the member to expect. If someone opens a ticket at 09:00, sees an estimate at 10:00 and gets a staff reply at noon, the forecast is scored against two hours. Using the creation time would charge it for an hour that had already passed.

- **History.** I blend the median of recent replies with a weekday and time-of-day baseline. Sparse groups fall back to the wider community history.
- **Staff.** Presence and recent participation contribute to capacity. A responder’s own reply times influence the forecast once they have five usable samples.
- **Queue.** I compare unanswered tickets per unit of staff capacity with historical load and cap the adjustment at either end.

I store the model version and issuance time alongside the estimate. The evaluator takes the first valid forecast issued before the reply:

```ts
export function selectIssuedForecast(snapshots: ForecastSnapshot[], start: Date, before: Date) {
    return snapshots
        .filter(
            (entry) =>
                entry.createdAt.getTime() >= start.getTime() &&
                entry.createdAt.getTime() < before.getTime() &&
                Number.isFinite(entry.estimatedMs) &&
                entry.estimatedMs > 0,
        )
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
}
```

I haven’t benchmarked this model against a naive rolling average on the same production cohort yet. The backtest reports median and mean absolute error and the share of over- and underestimates for answered initial waits. It also counts tickets still open at the cutoff, tickets closed unanswered and cases where the requester left. Reopening a ticket preserves that original outcome. Those counts tell me whose experience is missing from the error figures.

## Keep concurrent work bounded and private

If 100 ticket requests arrive together, they can share a staff-capacity lookup. I use `SingleFlight` to give callers for the same key the same pending promise. Both success and failure clear it, so the next caller can fetch fresh data:

```ts
    run(key: K, work: () => Promise<V>): Promise<V> {
        const existing = this.requests.get(key);
        if (existing) return existing;
        const request = Promise.resolve().then(work);
        this.requests.set(key, request);
        const clear = () => {
            if (this.requests.get(key) === request) this.requests.delete(key);
        };
        void request.then(clear, clear);
        return request;
    }
```

For changes to the same ticket, `SerialQueue` preserves their order and lets the next operation proceed after a rejection. `RateLimitService` counts attempts in expiring per-key windows. All three keep their state in process memory. Work that needs one owner across a restart goes through SQLite.

I check privacy at the point a message could gain a new audience. The starboard republishes messages that collect reactions, so it checks source visibility, rejects private threads and respects a parent channel’s age restriction. When a member’s DMs are closed, the default public fallback omits the private embed and attachments. The test inspects the outgoing payload, including who can be mentioned.

I also ship the font used to draw CAPTCHA challenges. CI renders them with an empty fontconfig, decodes the PNG and checks that each allowed character produces a distinct, sufficiently large glyph. A correctly sized image full of missing-character boxes would fail. On the VPS, systemd restricts filesystem access and privilege escalation. The deploy identity gets a forced SSH command and narrowly scoped service privileges. A scheduled check inspects those protections and the state of OS security updates.

## What I test, and where I’d look at ten times the traffic

The repo carries 35 Bun test suites alongside a shell suite for the deploy script. The database tests apply the real migrations in memory. One starts a child with an inherited production environment and verifies that an existing database is byte-for-byte unchanged afterwards. A synthetic staff-capacity test issues 100 concurrent requests against 3,000 fixture members and expects a single membership fetch. The separate economy benchmark checks that transfers conserve the total balance. I use these fixtures to catch regressions. Production throughput needs its own measurement. [Quality run](https://github.com/carlosmezquita/snoojote/actions/runs/46759164357)

At ten times the traffic, I’d measure time waiting for the SQLite writer and the time each release spends draining. WAL lets readers make progress alongside a writer, but writes still take turns. If growth came from many communities, Discord’s guild-based shard routing would give me a useful way to divide ownership. If it came from one busy community, adding listeners would still leave its writes contending for the same database. [SQLite WAL concurrency](https://sqlite.org/wal.html#concurrency) · [Discord Gateway sharding](https://docs.discord.com/developers/events/gateway#sharding)

Both listeners share a host and a disk. Losing that host is a different recovery problem from replacing a process. I accept the extra handoff work because, even after a restart, I can follow a member’s click to one claimed interaction, one pending debit and the evidence I need to decide whether to refund.

[Snoojote repository](https://github.com/carlosmezquita/snoojote) · [Architecture](https://github.com/carlosmezquita/snoojote/blob/main/docs/ARCHITECTURE.md) · [Operations](https://github.com/carlosmezquita/snoojote/blob/main/docs/OPERATIONS.md) · [Deploy script](https://github.com/carlosmezquita/snoojote/blob/main/ops/deploy.sh)
