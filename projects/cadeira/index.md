# How Cadeira books the last table

Two callers can agree to the same table, but Cadeira’s receptionist can only confirm a reservation once PostgreSQL commits it. The test for that promise races two requests for the last table and checks that exactly one reservation and one guest notice survive.

I built the original Cadeira prototype with a team so restaurant staff could take phone bookings and follow calls from a dashboard. I later consolidated both applications into a strict TypeScript monorepo and added a keyless demo. In it, you can disconnect a staff tab halfway through a call and watch it recover the missing turns.

<!-- Team attribution before publication: [TEAMMATES] -->

## One dashboard, three ways to run it

The React dashboard uses Vite. Bun handles HTTP and WebSockets, with Hono routing HTTP requests. Both applications import `@cadeira/shared` for wire schemas, booking-policy settings and dashboard routes. A transcript turn has the same fields whether a timer generated it in a sandbox or a live call produced it.

The same dashboard connects to whichever of three server modes the deployment selects.

```mermaid
flowchart TB
    accTitle: Cadeira runtime modes
    accDescr: The dashboard connects to one of three server modes. Replay and demo keep state in memory. Live connects external call and speech providers to the booking service and PostgreSQL.
    web["Staff dashboard · React"]
    subgraph server["Cadeira server · APP_MODE"]
        replay["replay"]
        demo["demo"]
        live["live"]
    end
    fixture["Seeded call in memory"]
    sandbox["Per-visitor sandbox in memory"]
    pg[("PostgreSQL")]
    phone["Twilio Media Streams"]
    speech["Azure Speech"]
    model["OpenAI via LangChain"]

    web -->|"HTTP / WebSocket"| replay
    web -->|"Single origin / session cookie"| demo
    web -->|"Better Auth staff session"| live
    replay --> fixture
    demo -->|"Bounded LRU cache"| sandbox
    phone <-->|"Call audio"| live
    live <-->|"Recognition / synthesis"| speech
    live <-->|"Structured turn decision"| model
    live -->|"Calls, bookings and outbox"| pg
```

In `APP_MODE=replay`, opening the seeded call starts playback. A developer can open a second tab, lose the connection in one and compare their transcripts. In `APP_MODE=demo`, the built dashboard, API and socket share one origin. An HttpOnly cookie gives each visitor a separate in-memory restaurant and lets their tabs share it. After 20 idle minutes the sandbox expires. At the default limit of 200 sessions, admitting a visitor evicts the least recently used one.

The demo loads the synthetic server with secret loading disabled. Visitors can try a table conflict or a mid-call change of party size without placing a call or sending a message. The live path connects Twilio Media Streams to Azure Speech and uses LangChain’s OpenAI client to obtain a structured decision for each turn.

## When can the receptionist say “confirmed”?

The voice application remembers the last proposal. If the model’s next decision changes the party from two to four, the receptionist asks the caller to confirm four. When the decision matches the pending proposal, the application attempts the booking. Only a successful write produces the spoken confirmation.

Staff entry, the guest form and phone calls all use the same `book` function. It locks the team row, then checks the service against the venue’s local shifts. A sitting must fit entirely within lunch or dinner. The table hold starts before service if setup time is configured and lasts through the turnaround after service. A PostgreSQL test puts two people at the only table at noon. With a 90-minute service and a 15-minute turnaround, the next booking fails at 13:44 and succeeds at 13:45.

For public bookings, the server also enforces lead time, booking horizon and slot spacing. A large party can submit a pending request without holding a table. Approval checks capacity again. In the test, adding an inactive eight-seat table still leaves the party of eight pending. Activating it lets approval succeed.

**Two uncancelled bookings for the same assigned table cannot have overlapping holds.** PostgreSQL enforces that rule with a GiST exclusion constraint on the table ID and its occupied time range. The last-table test uses two distinct dashboard requests with different idempotency keys. They enter the same booking function as phone requests. The losing request returns `unavailable`, so the receptionist can ask for another time.

## How a disconnected tab catches up

With one socket per call, opening a second staff tab would displace the first. Replay and demo keep a collection of listeners for each call. Each listener receives its missing turns, then follows playback. Closing a tab removes its listener while the conversation continues.

The browser fetches the call history over HTTP, then opens a WebSocket with `afterSeq` set to its highest **contiguous** sequence. An event’s ID answers “have I seen this turn?” Its sequence answers “which turn am I missing?” The distinction matters when a history response and a socket replay cover some of the same turns.

If a tab has turns 1 and 3, it asks for everything after 1. The server can send 2 and 3. The browser merges by event ID and sorts by sequence, leaving one copy of each. The same rule recovers a turn committed while the browser was switching from HTTP history to the socket.

Consider one live call with three committed turns. Tab A last saw turn 1. Tab B is still subscribed and has already seen turn 2.

```mermaid
sequenceDiagram
    accTitle: Two staff tabs catch up on one call
    accDescr: One database read returns turns two and three. The hub checks each tab's access, then sends turns two and three to tab A and only turn three to tab B.
    participant A as Staff tab A
    participant B as Staff tab B
    participant H as Live transcript hub
    participant D as PostgreSQL
    A->>H: Reconnect with afterSeq=1
    Note over H: Tab B already has cursor 2
    H->>D: Read this call after sequence 1
    D-->>H: Turns 2 and 3
    H->>H: Reauthorise A
    H-->>A: Turn 2
    H-->>A: Turn 3
    H->>H: Reauthorise B
    H-->>B: Turn 3
```

Each live process groups watchers by organisation, team and call. During a sweep it reads PostgreSQL once from the oldest cursor in each group and rechecks each tab’s access before delivering new rows. Extra tabs on the same call add permission checks but share the history query. In the hub test, staff access is revoked for one tab between sweeps. Its socket closes before it can receive the next turn, while the other tab carries on.

## The email that might already have arrived

Creating a reservation and queuing an eligible guest notice use the same transaction. The outbox row captures the event, booking time, party size and permitted contact details. One database test makes the outbox reject the insert, then looks for the booking. Zero rows survive.

Once the worker contacts a provider, there’s a different failure to account for. The provider might accept an approval email a moment before the worker crashes recording the result. An immediate retry could give the guest two approvals. Each worker claims a job under a lease. If the lease expires while a guest send still has its payload, the job becomes `unconfirmed`.

The guest-message state machine gives that uncertainty a place to persist after the worker restarts.

```mermaid
stateDiagram-v2
    accTitle: Reconciling an uncertain guest notification
    accDescr: A worker claims a pending notice. If the send outcome is uncertain, a manager checks whether it was delivered before marking it delivered or returning it to the queue.
    [*] --> pending
    pending --> sending : worker claims lease
    sending --> sent : provider reports sent
    sending --> unconfirmed : provider outcome unknown
    sending --> unconfirmed : lease expires with payload intact
    unconfirmed --> delivered : manager verifies delivery
    unconfirmed --> pending : manager verifies non-delivery
    sent --> [*]
    delivered --> [*]
```

**An unconfirmed approval blocks a later guest cancellation for that booking.** A manager can check the provider’s record and mark the approval delivered, or record non-delivery to release it for retry. The database test queues both messages and makes the provider adapter return an unknown outcome for the approval. After the manager marks the approval delivered, the next dispatch sends the cancellation. Until then the database keeps the approval on record and the delivery outcome open.

## Who can read the call and the confirmation?

The server verifies Twilio’s signature on both the incoming webhook and the media WebSocket upgrade against the configured public address. The dialled number identifies the organisation and team. The stream must claim that call before the server allocates Azure Speech.

Staff access requires current membership in both the organisation and team. Another restaurant’s call or reservation ID returns the same 404 body as a missing one. If Better Auth refuses a team rename or deletion, the handler stops there. The denial test records every application SQL statement and finds only reads.

Guest confirmation links expire after 24 hours and expose only the booking time, party size and status. **Changing the email address or phone number revokes the booking’s active links in the edit transaction.** Retrying the original guest request is another way someone might obtain a receipt. Issuance checks the current contact under a row lock. After an email correction, the test tries both the old link and the original request and counts zero active receipts.

## What I’d change at scale

The live subscriber map belongs to one process. Three instances watching the same call still perform three history reads per sweep. Sweeps run serially, so a slow read can delay other calls. If that cost became material, I’d use PostgreSQL `LISTEN/NOTIFY` to wake watching processes and retain the sequence query so a process that missed a notification could catch up.

For this case study, 38 offline server tests and three PostgreSQL integration tests passed. They exercise interrupted streams and uncertain sends with synthetic providers. Before taking live traffic, I’d run calls through Twilio and Azure long enough to hear what happens when someone talks over the receptionist, loses the connection or hangs up during the final goodbye.

## Try the local replay

With access to the project source, local replay needs Bun 1.3.13 and Node 22.19. Run these two commands from the repository root.

```sh
bun install
bun run dev
```

Open the seeded call in two tabs and follow the same conversation. [Local calls dashboard](http://127.0.0.1:3000/dashboard/calls)

<!-- Publication links, when available: [Live Sandbox URL] · [GitHub Repo URL] -->
