# CAD036: Lattice Node

## Overview

A **lattice node** is an active participant that stewards a Data Lattice root.
Its host holds the published state. Its applications decide how to edit and
merge that state. The node can operate locally or exchange selected data with
other nodes. Participation in Convex consensus is a separate role.

## Scope

This CAD specifies **network delivery and replication of hosted state**.
[CAD024](/docs/cad/data_lattice) defines abstract merge semantics and
[CAD038](/docs/cad/lattice_auth) defines authorisation. Incoming values are
delivered to the applications the node hosts, which apply their merge rules as
specified in [CAD045](/docs/cad/lattice_apps). References here to a node's lattice
mean the semantics of the regions it serves.

## Motivation

The Data Lattice (CAD024) provides the theoretical foundation for decentralised data storage. However, applications need practical infrastructure to:

1. **Host and serve lattice data** - Nodes that store and make data available
2. **Synchronise across networks** - Automatic replication between distributed nodes
3. **Handle partial data** - Recover missing data from peers during merges
4. **Propagate updates efficiently** - Minimise bandwidth with delta encoding
5. **Detect divergence** - Lightweight mechanisms to identify out-of-sync nodes

Lattice Nodes provide this infrastructure as a lightweight alternative to full blockchain peers, suitable for:
- Distributed file systems (DLFS - see CAD028)
- Content delivery networks
- Collaborative applications
- Federated data sharing
- Off-chain data for hybrid dApps

## Specification

### Nodes and identities

A node may operate without disclosing an identity of its own. One or more
[DIDs](../043_did/index.md) may name it. A particular operation, such as
publishing a signed node record, can require a key. Even without a public DID,
reuse of a key or endpoint can link interactions.

One node can serve many principals, including users, organisations and agents.
A principal can use several nodes. Hosting a principal's data, providing a
service to it or relaying its messages confers no authority to act for it.
An application acting for a principal needs authority for the particular
operation. [CAD038](../038_lattice_auth/index.md) governs signed state.

An **endpoint** describes where to try a transport. A **connection** is a live
communication channel. A **route** is a way to reach a destination, directly
or through intermediaries. A node can have several endpoints or advertise
none. For example, an outbound-only node can receive messages over a
connection it opened.

### Node Architecture

A Lattice Node consists of the following logical components:

```
┌──────────────────────────────────────────────────────────────┐
│                        Lattice Node                          │
│  Host + Applications + Authoritative Store Root             │
│  Merge + Logical Publication + Durability                   │
├──────────────────────────────────────────────────────────────┤
│  Listeners: socket acceptance and application routing       │
├───────────────────────┬──────────────────────────────────────┤
│ Propagation Group A   │ Propagation Group B (optional)       │
│ routes + trust        │ routes + trust                       │
│ protocol endpoint     │ protocol endpoint                    │
│ filtered serving view │ filtered serving view                │
│ serving store         │ serving store                        │
└───────────────────────┴──────────────────────────────────────┘
```

#### Host (State)

The host holds the node's published state. Updates to it MUST be atomic: a reader
sees a whole published value, never part of one.

#### Lattice (Merge)

The hosted applications define merge behaviour consistent with CAD024 and the
served regions' specifications. Validation of received values and CAD038
authorisation MUST be part of the receiving merge itself, not a separate check
that a caller could skip.

The host delivers roots and paths to the applications it hosts. The node
transport MUST NOT bypass their merge by applying a merge directly to published
state. Applications decide what to stage and publish (CAD045); the transport
replicates the state the host publishes.

#### Store (Persistence)

The store provides content-addressable storage for lattice values.

The store MUST:
- Support retrieval by cryptographic hash (SHA3-256)
- Track which data has been announced (for delta encoding)
- Handle persistence of Merkle tree structures
- Use the encoding format specified in CAD003

#### Store Publication and Durability

Published state and its reachable cells MUST be available from the node's
serving store before the node advertises that state as available. Retention and
store-relative persistence are defined by [CAD048](/docs/cad/stores).
Concurrent publication MUST NOT allow completion of an older publication to
replace a newer authoritative root with an obsolete snapshot.

Publication and replication acknowledgement do not by themselves imply crash
durability. A service offering a durable acknowledgement MUST state its
durability guarantee and ensure that the acknowledged state and its reachable
cells satisfy that guarantee before issuing the acknowledgement. Storage failure
MUST NOT be reported as durable success. A durability failure does not imply
rollback of state already published or replicated.

Implementations MAY use volatile storage or batch durable writes. This CAD does
not prescribe application APIs, flushing schedules or ownership of storage
lifecycle operations.

Published updates SHOULD become available to every applicable propagation group
according to that group's policy. Failure in one group MUST NOT invalidate
successful local publication or prevent another group from progressing.
Consecutive monotonic updates MAY coalesce.

#### Propagation Policy Groups

A propagation policy group is one network policy for a node's state: its own
peers, transport identity, trust state, ingress policy, published view and serving
store. A node SHOULD organise its replication into such groups, so that views for
different audiences, such as a public view and a trusted replication view, keep
separate peers, trust and limits.

The service running the node configures its groups; the generic node host SHOULD
NOT create or infer a default group. A node with no groups is a valid local
store-backed lattice host. Attaching a group to a node gives it only the merge
destination: the group SHOULD take its transport identity, filters and peer policy
from its own configuration, not inherit them from the node. A group uses its
transport signer only for challenges and responses. A group MUST NOT
sign lattice data: signing belongs to the applications' own signers
([CAD045](/docs/cad/lattice_apps)).

An inbound socket MUST be assigned to at most one group. Assignment selects a
serving capability but does not authenticate the remote. Only a live possession
proof for an application-admitted key may upgrade the socket into an
authenticated outbound route.

#### Incoming Message Routing

A service MAY reject an incoming connection, handle application messages directly,
or delegate lattice traffic to a selected propagation group. Accepting a socket
does not require assigning it to a group. Application message formats use the
transport and encoding rules in [CAD015](../015_peercomms/index.md).

Routing MUST preserve the message's physical source connection. Selecting a
handler or group does not authenticate that connection. A response matching an
outstanding request on that connection belongs to that request; it MUST NOT be
dispatched as an unsolicited application request.

A service MAY reject a message before delegating it to a group, without triggering
that group's acquisition or merge. Transport framing and resource limits still
apply to custom handlers. Delegation to a group retains the serving boundary and
merge authorisation requirements above; custom routing MUST NOT bypass them.

Acceptance into a handler or queue does not by itself acknowledge a completed
merge or durable storage. Such acknowledgements MUST describe the completed
operation and satisfy the publication and durability requirements above.

### Network Protocol

Lattice Nodes communicate using a binary protocol. Messages use the encoding format specified in CAD003.

#### Message Framing

Messages are framed as:
- VLQ-encoded length prefix
- Message payload (encoded per CAD003)

#### Message Types

Message types are identified by a Keyword tag at the start of the message payload (see CAD015). There are no numeric message type IDs.

| Tag | Name | Description |
|-----|------|-------------|
| `:DR` | DATA_REQUEST | Request missing data cells |
| `:DATA` | DATA | Stage bounded data cells ahead of a lattice root |
| `:PING` | PING | Connectivity test |
| `:LV` | LATTICE_VALUE | Announce lattice value update |
| `:LQ` | LATTICE_QUERY | Request lattice value at path |

#### PING (`:PING`)

Connectivity test message.

**Request format:**
```
[:PING id]
```
- `id`: Request identifier

**Response:** Successful Result containing the same `id` and the receiver's current
timestamp as its value.

Nodes MUST respond to PING messages with `Result(id, timestamp)`, where `timestamp` is
the receiver's current Unix time in milliseconds.

#### LATTICE_QUERY (`:LQ`)

Request lattice value at a path.

**Request format:**
```
[:LQ id path]
```
- `id`: Request identifier (for correlating response)
- `path`: Vector of keys specifying path into lattice (empty vector `[]` = root)

**Response:** Result message containing `(id, value)`
- `value`: Lattice value at the requested path (encoded per CAD003)

Nodes MUST respond with the current value at the specified path, or an error Result if the path is invalid.

#### LATTICE_VALUE (`:LV`)

Announce a lattice value update.

**Optimistic push format:**
```
[:LV path value]
```
- `path`: Vector of keys specifying path (empty vector `[]` = root)
- `value`: New lattice value to merge (encoded per CAD003)

An optimistic push is fire-and-forget. The receiver attempts the merge but MUST NOT
return a Result.

**Confirmed push format:**

```
[:LV id path value]
```

- `id`: Request identifier
- `path`: Vector of keys specifying path (empty vector `[]` = root)
- `value`: New lattice value to merge (encoded per CAD003)

A confirmed push requests a Result after the merge. Receivers distinguish the two forms
by vector length and MUST reject any other length. For compatibility, a four-field
message with a nil ID has the same fire-and-forget semantics as an optimistic push.

Messages MAY include delta-encoded data for bandwidth efficiency (see Delta Encoding below).

Upon receiving a LATTICE_VALUE message, the selected propagation group and node MUST:
1. Extract the path from the message
2. Validate the protocol path and route it through the configured application boundaries
3. Decode a complete value in the selected serving store, acquiring missing data
   from that same connection only when it is authenticated
4. Apply the group's complete-value ingress policy
5. Validate and merge the foreign value using the authoritative lattice semantics
6. Publish a changed authoritative node root
7. Trigger independent propagation-group notifications

For a confirmed push, the receiver MUST return a successful Result with the same ID only
after the authoritative merge and logical node-root publication complete. The
response MUST NOT depend on optional propagation-group broadcast completion.

#### DATA_REQUEST (`:DR`)

Request missing data cells by hash.

**Request format:**
```
[:DR id hash1 hash2 ...]
```
- `id`: Request identifier
- `hash1, hash2, ...`: SHA3-256 hashes of missing data cells (32-byte blobs)

**Response:** Message containing requested cells

Nodes SHOULD respond with available data from their store. Unavailable cells SHOULD be encoded as nil values.

#### DATA (`:DATA`)

Stage a bounded batch of independently addressable cells before a later
LATTICE_VALUE root announcement.

**Message format:**
```
[:DATA cell1 cell2 ...]
```

DATA does not carry a lattice path and MUST NOT trigger a merge. A node MUST
stage it only in the serving store of the propagation group to which the operator
assigned the connection. Missing DATA batches remain recoverable when the later
root triggers DATA_REQUEST acquisition.

### Value Encoding

All values exchanged between nodes MUST use the canonical encoding format specified in CAD003.

Key encoding properties:
- All CVM values have a unique canonical encoding
- Value ID = SHA3-256 hash of encoding
- Merkle tree structure enables incremental verification
- Multi-cell encoding supports complex nested values

### Missing Data Recovery

Lattice values are Merkle trees that may reference data not yet available locally. Nodes MUST implement missing data recovery.

#### Complete-Before-Merge Pattern

1. Decode the received value against the selected group's serving store
2. If an authenticated source omitted data, request the missing hash from that source
3. Retry decoding until the complete value is available or acquisition fails
4. Apply ingress policy to the complete value
5. Offer only the complete value to the authoritative lattice merge

An unverified connection MUST supply a complete value and MUST NOT trigger
missing-cell acquisition. This prevents unsolicited partial data from writing
arbitrary cells into a serving store.

#### Data Acquisition Algorithm

```
function acquire(source, servingStore, missingHash):
    require source.isAuthenticated()
    response = sendDataRequest(source, missingHash)
    if response contains valid data matching missingHash:
        store data in servingStore
        return data
    return null (acquisition failed)
```

### Delta Encoding

To minimise bandwidth, nodes SHOULD implement delta encoding for LATTICE_VALUE messages.

#### Novelty Detection

Nodes track which cells have been "announced" to the store. When broadcasting:
1. Walk the value's Merkle tree
2. Collect cells not previously announced
3. Mark collected cells as announced
4. Encode only novel cells

#### Delta Message Format

LATTICE_VALUE messages include encoded message data:
- Standard encoding: Only the value's top cell
- Delta encoding: All novel cells in dependency order

Receivers reconstruct the full value by:
1. Decoding received cells into local store
2. Resolving the top cell's references
3. Acquiring any still-missing data from peers

Nodes MUST bound the encoded size of each network message. Lattice propagation
MUST NOT impose a size limit on the value reachable from the announced root.
A small delta can refer to a large tree already held by the receiver. Each
message that supplies missing cells is subject to the same per-message rule.

### Update Propagation

Nodes SHOULD implement automatic propagation of updates to peers.

#### Broadcast Triggers

Propagation SHOULD be triggered when:
- Local value changes
- Merge produces a new value
- Periodic root sync interval elapses

#### Timing Parameters

| Parameter | Recommended Value | Description |
|-----------|-------------------|-------------|
| Root sync interval | 30 seconds | Interval for root-only sync |

#### Delta Broadcasting

When local values change:
1. Detect novel cells (not previously announced)
2. If the delta fits the application message limit, create one delta-encoded LATTICE_VALUE message
3. Otherwise partition novel cells into bounded DATA batches and append one root-only LATTICE_VALUE message
4. Broadcast the sequence to connected peers
5. Track announced values to avoid redundant transmission

#### Root Sync

Nodes SHOULD periodically broadcast root-only messages containing only the top cell's encoding.

Root sync provides:
- Lightweight divergence detection (typically 50-200 bytes)
- Trigger for pull-based recovery via DATA_REQUEST
- Bandwidth-efficient heartbeat mechanism

Receivers detecting divergence (merge triggers missing data) will automatically acquire missing cells.

### Peer Management

Each propagation group SHOULD maintain its own peer connections for
synchronisation, and SHOULD keep them persistent for efficient messaging.
Applications MAY translate discovery policy into bounded desired-peer intent for
one or more groups.

#### Synchronisation Operations

- **Manual sync**: Request root value from peer via LATTICE_QUERY, merge response
- **Automatic sync**: A group broadcasts to its connected peers on changes

### Path-Based Operations

Lattice Nodes support hierarchical access into nested lattice structures.

#### Path Semantics

- Empty path (`[]`) refers to root value
- Single key path (`[:key]`) accesses first level
- Deep path (`[:a :b :c]`) navigates nested structures

Path operations MUST:
- Represent every protocol path as a vector; nil, omitted and scalar paths are invalid
- Use the addressed component's merge policy, consistent with the served region semantics
- Apply each update atomically at its declared boundary; a component may stage changes before publishing them to the host

A node SHOULD accept deeply nested paths. Which paths a node accepts is its operator's choice: a node MAY reject a path longer than a configured limit, returning an error Result for a correlated message.

#### Sub-Lattice Resolution

Path delivery MUST apply the merge rule of the addressed region, with the same
owner and signing checks as whole-value delivery ([CAD045](/docs/cad/lattice_apps)).

#### JSON Key Compatibility

Lattice paths internally use CVM-native key types (Keywords, AccountKeys, etc.), but JSON-based APIs address paths with strings. The application component that owns each level translates them: it defines the names of its level and hands the remaining segments to the component responsible for them ([CAD045](/docs/cad/lattice_apps)). Resolving a path MUST NOT create or change stored state. A path MUST NOT write inside a signed envelope; a signed value is supplied as a complete envelope at its slot.

A component that addresses a value location as its JSON rendering shows it ([CAD044](/docs/cad/json)) MUST interpret each segment against the value it reaches:

| Container | Segment |
|---|---|
| Vector or list | A position: a non-negative decimal integer with no sign, whitespace or leading zero |
| Map or Index | The first existing key, including one holding nil, from: the string itself; the keyword, then the symbol, with that name; then the blob (hex, with or without `0x`), address (`#13` or `13`) and integer the segment parses as. Without such a key, the string itself, so a write creates a string field |
| Set or other value | No addressable children |

CVM-native code that already uses canonical key types does not need resolution.

### Thread Safety

Lattice Nodes MUST be thread-safe:
- Cursor operations MUST be atomic
- Multiple concurrent merges MUST produce consistent results
- Propagation MUST not interfere with local operations

Implementations SHOULD use appropriate synchronisation primitives (atomic references, locks, etc.) for the target language/platform.

## Standard Lattice Types

Nodes MAY implement these standard lattice types, which [CAD024](/docs/cad/data_lattice) defines:

| Type | Merge Behaviour | Zero Value |
|------|-----------------|------------|
| Set Lattice | Set union | Empty set |
| Max Lattice | Maximum value | 0 (or min value) |
| Map Lattice | Recursive merge of entries by key | Empty map |
| Index Lattice | Union of keys, per-entry child merge | Empty index |
| Keyed Lattice | Per-key statically-typed child lattices | Per-key zeros |
| LWW Lattice | Whole value with the newer timestamp wins (durable deletes) | nil |
| JSON Lattice | Structural navigation only (defines no merge) | Empty container by key shape |
| Data Lattice | Union of hash-indexed values | Empty index |
| Signed Lattice | Validates signatures on merge; signs on write at the boundary | nil |
| Owner Lattice | Per-owner signed data maps | Empty map |

The root lattice is a Keyed Lattice of regions. [CAD053](/docs/cad/lattice_regions) lists the regions and where each is defined. The root value is an Index with Keyword keys, so its entries are in lexicographic key order. A Keyword and a String with the same text address the same entry, so both CVM paths and JSON paths can reach it.

## Comparison with CPoS Peers

| Aspect | Lattice Node | CPoS Peer |
|--------|--------------|-----------|
| Purpose | Data replication | Global consensus |
| Consensus | None (CRDT merge) | Convergent Proof of Stake |
| State | Single lattice value | Full blockchain state |
| Messages | 5 types | Many (BELIEF, TRANSACT, etc.) |
| Authentication | Optional (per lattice type) | Ed25519 required |
| Ordering | Unordered (commutative) | Ordered transactions |

## Security Considerations

### Foreign Value Validation

Every incoming message is untrusted, including on an authenticated route.
A compromised node can answer a challenge correctly. Route admission can
affect which requests the node will handle, but never exempts a message
from protocol checks or a value from application validation.

The receiving merge MUST itself reject invalid received values (see [Lattice (Merge)](#lattice-merge)). This protects against:
- Malformed data injection
- Type confusion attacks
- Invalid lattice structures

### Signature Verification

When using Signed Lattice or Owner Lattice types, nodes MUST verify Ed25519 signatures on received data before accepting merges.

### Denial of Service Mitigation

Implementations SHOULD:
- Rate-limit incoming connections
- Limit maximum message sizes
- Timeout slow peers
- Bound retry attempts for data acquisition
- Limit concurrent pending requests

## Configuration

Lattice Nodes require the following configuration:

| Parameter | Required | Description |
|-----------|----------|-------------|
| Host | Yes | Published state and configured application components defining merge policy |
| Store | Yes | Storage backend for persistence |
| Port | No | Network port (default: implementation-defined) |

Optional configuration:
- Zero or more propagation groups, configured by the service running the node
- Per-group serving store and filtered view
- Per-group initial peer or discovery policy
- Propagation timing, queue, acquisition and message limits

## Reference implementation

The reference implementation is in the Convex `convex-peer` module (Java), package `convex.node`, with the application host in `convex.lattice` (`convex-core`).

| Specification concept | Java class |
|---|---|
| Application host | `LatticeHost` |
| Lattice Node | `NodeServer` |
| Lattice Node with listeners and groups | `LatticeNode` |
| Listener | `LatticeListener` |
| Propagation policy group | `LatticePropagator` |
| Outbound routes of a group | `LatticeConnectionManager` |

A `LatticeHost` is assembled with its applications and then served by `NodeServer`. `LatticeNode` is the standard assembly of a `NodeServer` with its listeners and propagation groups, each a `LatticePropagator` with its own serving store. The [lattice applications guide](https://github.com/Convex-Dev/convex/blob/develop/convex-core/docs/LATTICE_APPLICATIONS.md) describes how a service assembles these parts.

Some design choices may be useful to other implementers:

- **One encoding for every peer.** A delta is encoded once, and the same immutable messages are sent to each peer, so adding a peer does not repeat the encoding work.
- **Slow peers do not delay others.** Each connection has its own bounded queue. When one is full, only that peer misses the update, and it recovers through a later update or root sync.
- **Combined updates.** Updates that arrive while a group is still sending are combined, and the group sends only the latest state. This is how broadcasts are limited: there is no fixed minimum delay between them.
- **Configurable root sync.** Each group sends its root every 30 seconds by default, which also keeps quiet connections open. The interval can be changed, or root sync turned off.

The design documents on [lattice networking](https://github.com/Convex-Dev/convex/blob/develop/convex-peer/docs/LATTICE_NETWORKING.md) and [propagation](https://github.com/Convex-Dev/convex/blob/develop/convex-peer/docs/PROPAGATION.md) give the details.

## See Also

- [CAD002: CVM Values](/docs/cad/values) - Value types
- [CAD003: Encoding](/docs/cad/encoding) - Binary encoding format
- [CAD024: Data Lattice](/docs/cad/data_lattice) - Theoretical foundation
- [CAD028: DLFS](/docs/cad/dlfs) - Distributed filesystem
- [CAD035: Lattice Cursors](/docs/cad/cursors) - Cursor system
- [CAD037: KV Database](/docs/cad/kv_database) - Replicated key-value store
