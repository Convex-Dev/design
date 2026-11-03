# CAD028: DLFS - Data Lattice File System

## Overview

The Data Lattice File System (DLFS) is a decentralised virtual file system built on the [Data Lattice](../024_data_lattice/index.md). It provides automatic synchronisation, conflict-free replication, and cryptographic verification of file data across distributed networks.

## Motivation

### The Problem with Centralised Storage

Today's cloud storage solutions (Dropbox, Google Drive, iCloud) require users to trust centralised providers with their data. This creates fundamental problems:

- **Single points of failure** - Provider outages mean no access to your files
- **Privacy concerns** - Providers can access, analyse, and monetise your data
- **Vendor lock-in** - Switching providers is difficult; your data is held hostage
- **Censorship risk** - Providers can delete your files or terminate your account
- **Subscription dependency** - Stop paying and lose access to your own data

### Why DLFS is Powerful

DLFS eliminates these problems through decentralised architecture:

**Self-Sovereign Storage**: You own your data. No third party can deny access, delete files, or terminate your account. Your cryptographic keys are the only authority.

**Automatic Conflict Resolution**: Unlike traditional distributed filesystems that fail on conflicts, DLFS uses CRDT-based merge semantics. Edit the same file on two offline devices? DLFS merges changes intelligently when they reconnect - no manual intervention required.

**Cryptographic Integrity**: Every file, every directory, every version is cryptographically verified through Merkle trees. Tampering is mathematically impossible without detection. The entire drive state can be verified with a single 32-byte hash.

**Efficient Synchronisation**: DLFS uses delta encoding and content-addressable storage. Sync only what changed, not the entire file. Identical content is automatically deduplicated across your entire filesystem.

**Offline-First Design**: Work offline indefinitely. DLFS is designed for intermittent connectivity. Changes merge automatically when connections are restored.

**Zero Infrastructure**: No servers to maintain, no databases to manage. DLFS drives replicate peer-to-peer using Lattice Nodes (CAD036).

**Future-Proof**: Based on immutable data structures and content addressing. Your data format will work decades from now - no proprietary formats, no migration nightmares.

## Design Goals

- Provide a decentralised alternative to cloud storage services
- Support peer-to-peer data replication (BitTorrent-style efficiency)
- Maintain compatibility with familiar personal computer file systems
- Provide POSIX compatibility as far as possible
- Leverage CRDT semantics for automatic conflict resolution
- Enable off-chain personal and/or private file systems
- Support cryptographic access control and optional encryption

## Overall Architecture

DLFS operates over a **P2P network** of Lattice Nodes (CAD036) that manage **drives** controlled by independent users.

```
┌─────────────────────────────────────────────────────────────────────┐
│                         DLFS Architecture                           │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐         │
│  │   Device A   │    │   Device B   │    │   Device C   │         │
│  │              │    │              │    │              │         │
│  │  ┌────────┐  │    │  ┌────────┐  │    │  ┌────────┐  │         │
│  │  │ Cursor │  │    │  │ Cursor │  │    │  │ Cursor │  │         │
│  │  └────────┘  │    │  └────────┘  │    │  └────────┘  │         │
│  │       │      │    │       │      │    │       │      │         │
│  │  ┌────────┐  │    │  ┌────────┐  │    │  ┌────────┐  │         │
│  │  │  DLFS  │  │    │  │  DLFS  │  │    │  │  DLFS  │  │         │
│  │  │ Drive  │  │    │  │ Drive  │  │    │  │ Drive  │  │         │
│  │  └────────┘  │    │  └────────┘  │    │  └────────┘  │         │
│  │       │      │    │       │      │    │       │      │         │
│  │  ┌────────┐  │    │  ┌────────┐  │    │  ┌────────┐  │         │
│  │  │Lattice │◄─┼────┼─►│Lattice │◄─┼────┼─►│Lattice │  │         │
│  │  │ Node   │  │    │  │ Node   │  │    │  │ Node   │  │         │
│  │  └────────┘  │    │  └────────┘  │    │  └────────┘  │         │
│  └──────────────┘    └──────────────┘    └──────────────┘         │
│                                                                     │
│         ◄──────────── P2P Replication ────────────►                │
│                    (Delta-encoded, automatic)                       │
└─────────────────────────────────────────────────────────────────────┘
```

**Lattice Cursors** (CAD035) provide atomic access to drive state, enabling thread-safe concurrent operations.

**Lattice Nodes** (CAD036) handle network replication, automatically propagating changes to peers with delta encoding.

**DLFSLattice** defines rsync-like merge semantics with the own-value preference
for exact timestamp ties specified below.

### Cryptographic Security

- **Authentication**: Only authorised users can update drives using Ed25519 digital signatures
- **Integrity**: Each drive state is a Merkle tree verifiable via SHA3-256 hashes
- **Content Addressing**: All data is collision-resistant and deduplicated
- **Optional Encryption**: Privacy through client-side encryption

### Decentralised Identity

W3C-style DIDs identify and validate users. This can be anchored on-chain via the Convex network as a secure public root of trust.

## Specification

### DLFS Drives

A DLFS drive manages and enables access to DLFS data, analogous to a mounted filesystem on a personal computer.

Conceptually, a drive is a cursor (CAD035) pointing to a Drive State, where filesystem operations atomically update the state.

#### Drive Implementations

DLFS drives MAY have multiple implementations:
- **In-memory drives**: Fast, volatile storage
- **Local drives**: Persistent storage backed by Etch or other stores
- **Remote drives**: Drawing data from the Data Lattice via Lattice Nodes
- **Read-only drives**: Immutable snapshots of another drive

Systems MAY determine custom access rules:
- Restricting access to authenticated users
- Read-only public access (e.g., web servers)
- Group-based permissions via SignedLattice

#### Drive State

The Drive State is the DLFS Node at the root of a drive.

The Drive State MUST be a valid DLFS directory node (the "root" directory).

Implementations SHOULD support immutable snapshots of Drive State.

#### Named drive registry and drive tombstones

An owner MAY expose multiple named drives through a registry that maps each drive
name to a DLFS node. A live registry value is a Drive State and therefore MUST be
a directory node. A deleted registry value is a **drive tombstone** with the
canonical form:

```
[nil 0x nil deletion-time]
```

The `0x` value is the zero-length Blob. A drive tombstone is therefore a valid
empty-file node under the existing DLFS node encoding, but it is not a Drive
State. Implementations MUST exclude drive tombstones from drive listings and
MUST NOT mount them as filesystems.

Deleting a named drive MUST replace its registry value with a drive tombstone;
it MUST NOT remove the name from the registry. Deletion is an ordinary local
modification: the tombstone MUST use the application-provided operation time
exactly, including when that time equals the update time of the live root it
replaces. Implementations MUST NOT advance or ratchet the operation time from
stored state. The local update directly overwrites the registry value, and the
updated tombstone is the own/current value in a later merge; it therefore wins
an equal-timestamp stale replica under the normal own-value tie rule.

Renaming a named drive MUST be one atomic registry update. The destination gets
the source root with its update time set to the operation time, while the source
gets a drive tombstone with the same operation time. Both values MUST use the
application-provided operation time exactly. The rename MUST NOT advance that
time based on the source root or an existing destination tombstone.

Recreating a deleted drive replaces the drive tombstone with a new empty
directory whose update time is the application-provided operation time exactly,
even when it equals the deletion time. The local directory directly overwrites
the tombstone and, as the own/current value, wins an equal-timestamp stale
tombstone in a later merge.

Drive tombstones use an existing valid node shape and require no additional
encoding rule. An implementation MAY remove one only when it can establish that
no replica can later reintroduce an older value for that drive name.

#### Drive State Hash

The Drive State Hash MUST be the SHA3-256 hash of the root node's encoding (its Value ID per CAD003).

This single hash cryptographically verifies the entire drive contents as a Merkle tree.

### DLFS URIs

DLFS operates as a fundamental Internet protocol with URI-based addressing.

**Proposed URI scheme:** `dlfs`

#### Global Addresses

```
dlfs:bob/shared/images/photo.png
```

Refers to drive `shared` controlled by user `bob`, file `photo.png` in directory `images`.

Usernames MUST be registered on CNS with a public DID in the `user` namespace (e.g., `user.bob`).

#### Hosted Drives

```
dlfs://dlfs.example.com/bob/shared/images/photo.png
```

Specifies a particular host for resolution. Implementations MAY support unregistered usernames.

#### Local Drives

```
dlfs:local:bob/private/documents/report.pdf
```

Local drives need not be publicly resolvable. They MAY be replicas of public drives.

#### HTTPS Mapping

DLFS URIs map to HTTP/HTTPS for web access:

```
https://dlfs.example.com/dlfs/bob/shared/images/photo.png
```

### DLFS Nodes

Each object in a DLFS drive is represented as a Node.

A Node is a Vector with the following structure:

```
[directory-contents file-contents metadata update-time tombstones? mtime? ...future-fields]
```

| Index | Field | Type | Description |
|-------|-------|------|-------------|
| 0 | directory-contents | Index or nil | Map of names to live child nodes |
| 1 | file-contents | Blob or nil | File data |
| 2 | metadata | Any or nil | Arbitrary metadata |
| 3 | update-time | Long | Application-supplied mutation clock used for merge ordering |
| 4 | tombstones | Index, nil or absent | Non-empty directory index of deleted child name → deletion timestamp; nil padding before later fields |
| 5 | mtime | Long, nil or absent | Content modification time in epoch milliseconds; absent or nil falls back to update-time |

Nodes MUST contain the first four fields. A populated tombstone slot MUST be a non-empty Index and MUST occur only on a directory. An unused tombstone slot MUST be omitted unless later fields require nil padding. Legacy nodes therefore have four fields, or five when carrying tombstones. File and directory nodes MAY carry the sixth field, `mtime`.

Readers MUST accept unknown trailing fields and ordinary mutations MUST preserve them. Reading a legacy node MUST NOT rewrite it.

Future extensions MAY include additional fields. Implementations MUST preserve unrecognised fields.

#### Compatibility

Adoption of the `mtime` field is a one-way format upgrade. Implementations that predate it accept only four- and five-field nodes and reject any node carrying `mtime`. An implementation that supports `mtime` reads legacy nodes unchanged, but its first ordinary mutation extends every node on the mutated path, including the drive root, because ancestors preserve their effective `mtime` while their update-time advances (see Modification Time). From then on an older implementation cannot read the drive. As a replica, it ignores incoming values for that drive under Robust Merge, so it stops converging without reporting an error.

Therefore:

- All replicas of a drive MUST support `mtime` before any replica writes an extended node. A replica with `mtime` support MUST accept legacy nodes from replicas that do not yet support it, and merge them under the ordinary rules.
- No downgrade is defined, and implementations are not required to produce nodes that older implementations accept. The only way to return to an older implementation is to restore a copy of the drive state taken before the upgrade, so operators SHOULD take one before upgrading.
- Because readers MUST accept unknown trailing fields, a later trailing extension does not make drives unreadable to implementations that conform to this version.

#### Directory Nodes

A directory node has:
- `directory-contents`: Index mapping String names to child DLFS nodes
- `file-contents`: nil

#### File Nodes

A file node has:
- `directory-contents`: nil
- `file-contents`: Blob containing file data

#### Child tombstones

A child tombstone records that a child name has been deleted, so that the deletion propagates during replication rather than being reintroduced by a merge with a peer that still holds the old entry. It is distinct from the drive tombstone used as a named-drive registry value.

Child tombstones are **not nodes** and never appear among the live directory entries. Instead, each directory node records its deletions in a separate tombstone index — the optional fifth node element (`tombstones`) — mapping each deleted child name to its deletion timestamp. Deleting a child removes it from the live `directory-contents` and records `name → deletion-time` in this index; creating or updating a name again clears any tombstone for it.

Because tombstones live outside the live entries, ordinary directory operations — listing, emptiness checks, and navigation — read only the live entries and never scan tombstones. The tombstone index participates only in merge (see Merge Semantics).

Implementations MAY support tombstone cleanup after replication completes (e.g., after a configurable retention period).

#### Metadata

The metadata field MAY contain:
- nil (no metadata)
- Any valid CVM value

Implementations MAY assign custom semantics to metadata.

#### Modification Time

`mtime` is separate from the mutation/merge clock. File content writes and truncation SHOULD set it to the application-supplied operation time. Directory entry creation, removal and replacement SHOULD update the immediate parent directory's `mtime`; changes only to a descendant's contents MUST NOT update an ancestor's `mtime`. Metadata-only edits and renames MUST preserve the effective `mtime`, materialising the legacy fallback before changing update-time if necessary.

Explicit modification-time setters MAY import an arbitrary timestamp, including an older one, while setting update-time to the current application-supplied operation time. Merge MUST use update-time, never `mtime`, to select scalar node fields. Directory metadata, `mtime` and unknown extensions follow the selected node (own on a tie). Merge MUST NOT synthesise optional timestamp fields or stamp a receiving clock.

No access, creation or status-change timestamp is defined. NIO adapters SHOULD report last access as effective `mtime`, creation as epoch zero, and ignore setters for unsupported times without mutating state. Attribute-preserving copies and moves SHOULD preserve effective `mtime`; ordinary copies SHOULD stamp the copied entry with destination operation time.

#### Update Time

The timestamp of the last operation modifying this node.

Implementations SHOULD update timestamps on all content or metadata changes.

Implementations SHOULD use timestamps to resolve replication conflicts (newer wins).

### DLFS File Names

File names MAY be any UTF-8 String of length 1 or more.

File names are **case sensitive**. For Windows compatibility, avoid names differing only by case.

**Recommended characters:**
- Alphabetic: `A-Z`, `a-z`
- Digits: `0-9` (except first position)
- Hyphen: `-`
- Dot: `.`
- Underscore: `_`

**Avoid** `-` and `.` as initial characters (special meanings in shells and Unix).

### Merge Semantics

DLFS uses rsync-like merge semantics via DLFSLattice:

#### Directory Merge

When merging two directories, the live entries and the tombstone indexes are reconciled together:

1. Entries present in both are merged recursively
2. Entries present only in one are included in the result
3. The two tombstone indexes are merged by taking the later (max) deletion timestamp per name
4. A name that is live on one side and tombstoned on the other is reconciled by timestamp: the later operation wins, so a newer deletion removes a stale live entry, and a newer write resurrects a name over an older tombstone
5. The merged directory timestamp is `max(timestamp_a, timestamp_b)`

Reconciliation is driven only from the set of names whose tombstones actually differ between the two sides; when neither side has tombstones the merge skips reconciliation entirely.

#### File/Node Merge

When merging non-directory nodes:
- The node with the newer timestamp wins
- Equal timestamps: first operand is favoured (deterministic)

#### Conflict Resolution

All conflicts resolve deterministically:
- **Timestamp-based**: Newer modifications win
- **Own-value tie preference**: on equal timestamps the first operand is favoured;
  this is the value already current at a local mutation, remote merge, persistence
  or publication boundary
- **Idempotent**: merge(a, a) = a

Merge is commutative when timestamps differ. Distinct equal-timestamp states are an
intentional exception: each replica retains its own/current state until a later
non-tied update resolves the conflict. Applications SHOULD advance their supplied
timestamp when they require an operation to supersede an independently produced
equal-time value; DLFS itself MUST NOT manufacture that ordering.

#### Robust Merge

Because merge combines data from untrusted peers, it fails closed on malformed input. Incoming foreign nodes are validated before they are accepted — a node must be a vector with at least the four required elements, a Long update time, a valid optional tombstone slot (including nil padding before extensions), and a Long or nil modification time when present. Unknown trailing fields MUST NOT cause rejection. If a foreign node is malformed, or a merge step would otherwise throw, the merge falls back to the local ("own") value rather than propagating the error. A malicious or corrupt value can therefore neither crash the merge (a denial of service) nor corrupt merged state — it is simply ignored.

### Replication

DLFS drives replicate via Lattice Nodes (CAD036).

#### Automatic Propagation

When drive state changes:
1. Root cursor sync publishes the authoritative Lattice Node value
2. The node independently notifies each propagation group the service configured
3. A group broadcasts its filtered, delta-encoded LATTICE_VALUE to its routes
4. Peers merge received state using DLFSLattice
5. Authenticated sources may supply missing data via DATA_REQUEST

#### Manual Synchronisation

Applications MAY trigger explicit sync:
1. Send LATTICE_QUERY to peer for current state
2. Merge response into local drive
3. Propagate merged state to other peers

#### Efficiency

- **Delta encoding**: Only novel cells transmitted
- **Content addressing**: Identical content deduplicated
- **Structural sharing**: Common subtrees shared between versions
- **Root sync**: Periodic lightweight divergence detection

### Path-Based Access

Drives support hierarchical path access via cursors (CAD035).

```
cursor.path(:fs, owner, "drivename", "path", "to", "file.txt")
```

The standard lattice ROOT structure positions DLFS at:
```
:fs → OwnerLattice(MapLattice(DLFSLattice))
```

This provides:
- Per-owner isolation via SignedLattice
- Multiple named drives per owner via MapLattice
- rsync-like merge within each drive via DLFSLattice

## Encoding

DLFS nodes use the standard encoding format specified in CAD003.

Node encoding:
- Vector tag followed by element encodings
- Index (for directories) uses radix tree encoding
- Blob (for files) uses chunked encoding for large files
- Timestamps as VLQ-encoded Long

Value identity is determined by encoding equality. Value ID is SHA3-256 hash of encoding.

---

## Reference Implementation

A reference implementation is provided in the Convex `convex-core` and
`convex-dlfs` modules (Java).

### Classes

| Specification Concept | Java Class | Package |
|-----------------------|------------|---------|
| DLFS Lattice | `DLFSLattice` | `convex.lattice.fs` |
| DLFS Node utilities | `DLFSNode` | `convex.lattice.fs` |
| Local Drive | `DLFSLocal` | `convex.lattice.fs.impl` |
| Java NIO FileSystem | `DLFileSystem` | `convex.lattice.fs` |
| Hosted drives | `DLFSApplication`, `DLFSDrive` | `convex.dlfs` |

### Node Structure Constants

```java
public static final long NODE_LENGTH = 4; // Required legacy prefix; later fields are optional
public static final int POS_DIR = 0;      // Directory entries index (live children)
public static final int POS_DATA = 1;     // File data blob
public static final int POS_METADATA = 2; // Arbitrary metadata
public static final int POS_UTIME = 3;    // Update timestamp
public static final int POS_TOMBS = 4;    // Non-empty directory tombstone index, or nil padding
public static final int POS_MTIME = 5;    // Optional content modification time
```

### Example: Local Drive with Cursor

```java
// Create a local DLFS drive in memory
DLFSLocal drive = DLFS.createLocal();

// Create a file node holding "Hello"
CVMLong timestamp = CVMLong.create(System.currentTimeMillis());
AVector<ACell> fileNode = DLFSNode.createEmptyFile(timestamp)
    .assoc(DLFSNode.POS_DATA, Blob.fromHex("48656c6c6f"));

// Update the drive state atomically through its root cursor
DLPath path = DLFS.checkPath(drive.getPath("/hello.txt"));
drive.getCursor().updateAndGet(root ->
    DLFSNode.updateNode(root, path, fileNode, timestamp)
);
```

### Example: Replicated Drive via Lattice Node

```java
// Open a host over the store and register the DLFS application
AKeyPair keyPair = AKeyPair.generate();
AStore store = EtchStore.createTemp();
LatticeHost<Index<Keyword, ACell>> host = LatticeHost.open(store);
DLFSApplication files = host.addApplication(new DLFSApplication(host, keyPair::signData));

// Network the host with one propagation group serving every inbound connection
LatticeNode<Index<Keyword, ACell>> node = new LatticeNode<>(host, NodeConfig.port(0))
    .setIdentity(DID.forKey(keyPair.getAccountKey()), keyPair);
LatticePropagator group = node.createPropagator();
node.serveAllInbound(group);
node.launch();

// Keep a peer connected; its name is resolved again whenever its route is lost
node.keepPeer(group, PeerResolver.parse("tcp://peer.example:18888"), null);

// Write a file, then sync the application and host to publish it to the group
DLFSDrive drive = files.drives(keyPair.getAccountKey()).getOrCreateDrive("main");
Files.writeString(drive.fileSystem().getPath("/hello.txt"), "Hello");
files.sync();
host.sync();

// Shut down: stop ingress and sync, then close the host, node and store
try (store; node; host) {
    node.stopIngress();
    files.sync();
}
```

### Example: Java NIO Integration

```java
// A DLFS drive is a Java NIO FileSystem
FileSystem fs = DLFS.createLocal();

// Use standard Java file operations
Path file = fs.getPath("/documents/report.txt");
Files.createDirectories(file.getParent());
Files.writeString(file, "Hello DLFS");
String content = Files.readString(file);

// Each write is a change to the drive's lattice value
```

### Implementation Notes

- `DLFSLattice` implements `ALattice<AVector<ACell>>` for merge operations
- `DLFSNode.merge()` provides the rsync-like recursive merge algorithm
- `DLFSLocal` wraps a cursor and store for local drive operations
- `DLFileSystem` provides Java NIO FileSystem SPI integration
- `DLFSApplication` in the convex-dlfs module hosts owners' drives on a
  `LatticeHost`, and `LatticeNode` from the convex-peer module replicates them

## CLI Support

DLFS drives can be started and managed from the command line via the `convex-cli` module:

```bash
convex dlfs start --port 8080 --auth ed25519
```

The CLI supports:
- Starting a DLFS server with configurable authentication
- Mounting drives for WebDAV access
- Drive management operations

## WebDAV Integration

DLFS drives are accessible via standard WebDAV at `/dlfs/{drive}/{path}`. The WebDAV layer supports GET, PUT, DELETE, MKCOL, PROPFIND, MOVE, and COPY operations.

### Sync After Mutations

WebDAV mutation operations (PUT, DELETE, MKCOL, MOVE, COPY) explicitly call `sync()` on the underlying cursor after each operation. This ensures changes propagate through the cursor chain to the root for persistence and lattice replication.

This is critical for durability: without the explicit sync, writes would remain in the cursor's local state and might be lost on restart.

## DID URL Resource Addressing

DLFS drives are addressable via DID URL paths for capability-based access control:

```
did:key:z6MkAlice.../dlfs/docs/specs
```

This enables fine-grained capability delegation using UCAN tokens ([CAD038](../038_lattice_auth/index.md)). A capability `{with: "did:key:z6Mk.../dlfs/docs/", can: "crud/read"}` grants read access to the `docs` directory and all its contents.

## See Also

- [CAD002: CVM Values](../002_values/index.md) - Value types
- [CAD003: Encoding](../003_encoding/index.md) - Binary encoding format
- [CAD024: Data Lattice](../024_data_lattice/index.md) - Theoretical foundation
- [CAD035: Lattice Cursors](../035_cursors/index.md) - Cursor system for state access
- [CAD036: Lattice Node](../036_lattice_node/index.md) - Network replication
