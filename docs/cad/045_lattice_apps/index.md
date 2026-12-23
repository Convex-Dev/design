# CAD045: Lattice Applications

## Overview

A lattice application keeps its state in the Data Lattice, edits it locally and
exchanges it with other nodes by merge. This CAD states the rules that make such
applications work: how their state is composed, where local edits become visible,
how signed and timestamped data is authored and merged, and where application
state is registered. Applications that follow these rules converge and enforce
ownership the same way on every implementation.

## Scope

[CAD024](/docs/cad/data_lattice) defines lattice values and merge semantics;
[CAD035](/docs/cad/cursors) defines cursors; [CAD036](/docs/cad/lattice_node)
defines replication between nodes; [CAD038](/docs/cad/lattice_auth) defines who
may sign for an owner; and [CAD053](/docs/cad/lattice_regions) allocates the
shared region names. This CAD builds on them.

## Specification

### Terms

- **Region**: a named part of the lattice with its own data format and merge rule.
- **Host**: the node-local holder of published state, which the node replicates
  (CAD036).
- **Component**: the part of an implementation that holds an application's state
  at one path. It applies the merge rule for that path to incoming values and
  publishes local edits there.
- **Publication boundary**: the path at which a component publishes. Its
  **destination** is the state at that path in the enclosing component or host.

### Composition

Applications SHOULD compose their state from the standard lattice types defined
in CAD024:

| Lattice | Merge | Zero | Typical use |
|---|---|---|---|
| **LWW Lattice** | Higher timestamp wins | `nil` | Mutable registers (profiles, records) |
| **Index Lattice** | Union of keys, child merge per entry | Empty Index | Ordered collections (feeds, logs, time series) |
| **Map Lattice** | Union of keys, child merge per entry | Empty Map | Unordered collections (follow lists, metadata) |
| **Set Lattice** | Set union | Empty Set | Grow-only memberships (tags, permissions) |
| **Owner Lattice** | Per-owner merge with signer authorisation and signature verification | Empty Map or Index | Per-owner namespaces |
| **Signed Lattice** | Verify the envelope, then select an input or merge an authorised signed payload | `nil` | Cryptographic ownership |
| **Keyed Lattice** | Per-key dispatch to distinct child lattices | Empty Index | Sections with different children |

Composition reads bottom-up from the data model. A social feed is an ordered
collection of posts, each edited last-write-wins:

```
Feed = IndexLattice(LWWLattice)
       ↑ union of posts    ↑ per-post conflict resolution
```

Such an expression describes data and merge rules. It does not prescribe how an
implementation structures the code that applies them.

A custom lattice type is appropriate when data needs a merge rule that the
standard types do not provide. Named children alone do not need one: each child
can have its own component. A custom merge SHOULD satisfy the merge properties of
CAD024; how it merges is the application's decision, and a merge without them
gives up the convergence they guarantee. On an exact tie it SHOULD keep the own value, as CAD024 does; it MAY
instead define a symmetric tiebreaker where its domain needs equal-priority
values to converge immediately. Merge MUST handle absent values. An empty
destination MUST NOT bypass validation of received values or owner verification.

A lattice's zero value MUST have the correct container type for its level. A
component MAY construct a missing container from it when a write changes state,
and MUST NOT create a container of any other type. Reading or navigating MUST NOT
create state.

### Publication

Local edits become visible to others only when a component publishes them. A
component either writes through to its destination, so that each edit is a
publication, or keeps a working copy that it publishes when the application
chooses. These rules hold for every component:

1. **Edits are private until published.** Edits in a working copy are not visible
   at the destination and are not replicated.
2. **Publication is atomic at its boundary.** Observers of the destination see
   all of a publication or none of it. A failed publication, whether from signing,
   validation or storage, leaves the destination unchanged.
3. **Publication affects only its destination.** It MUST preserve every other
   path, including concurrent updates and removals there. It MUST NOT publish
   enclosing state, and it does not persist the host: durability is specified by
   CAD036 and [CAD048](/docs/cad/stores).
4. **Separate boundaries publish independently.** An aggregate that must update
   atomically MUST lie within one boundary.
5. **A component's merge covers its whole boundary.** A component published at
   `[:region]` merges the whole region; giving it a merge for part of the region
   does not narrow what it publishes. A component that manages only
   `[:region :a]` SHOULD be published at that path.

Reconciling a working copy with its destination is the component's, as specified by
CAD035. For valid values the result MUST equal merging the two, except where one side
removed something since they last agreed: a component whose region another
application also changes, such as one that drops records it does not retain, SHOULD
keep that removal, so that publishing its own edits does not restore what the other
removed.

### Interest

A node's **interest** describes the state it wants, which may be a whole
region or selected paths within it. A pull requests a value once. Where
supported, a subscription requests continuing updates. An observer can
watch changes to locally held state without requesting any network traffic.
None of these choices grants permission to read or publish the data.

A node chooses which regions its applications serve and which values to
merge, retain and propagate. A node MAY also relay regions that none of its
applications serve. A relay that lacks a region's merge rule can choose which
versions to keep or forward. Forwarding a value makes no claim that it passed
the region's validation. The receiving application still applies its own rules.

Dropping a region is the node's decision, never an effect of publication, which
preserves every other path (rule 3 above). One application therefore cannot
remove another's regions from a node that hosts both.

### Delivery

A value received from another node is delivered to the component for its path.

- Delivering a whole value and delivering the same data at a path within it MUST
  give the same result, under the same merge and authorisation rules.
- A component ignores incoming data for regions it does not serve, unless the
  node relays them.
- Delivery does not publish local edits. Receiving merges tolerate duplicate
  delivery, as merge is idempotent.

### Signed data

Signed data is authored and merged under the ownership rules of CAD038.

One application can manage components for many owners. For example, a
service can sign for two agents under separate DIDs and retain a third
agent's signed data without a signer for that agent. Each component checks
the authority for its owner independently of the identity, if any, of the
[node](../036_lattice_node/index.md) hosting or delivering the data.

**Owners and signers.** In an owner partition the map key identifies the owner
(a public key, address or DID) and the key in the envelope identifies the signer.
CAD038 decides which signers may author for an owner. The same rule MUST apply to
whole-map delivery, owner-path delivery and local authoring. Data signed by one
key and placed under an owner it is not authorised for MUST be rejected, however
it is delivered, and the existing value kept.

**Incoming envelopes** MUST pass the CAD038 checks, and the payload MUST pass the
value lattice's validation, before acceptance. Local authoring MUST apply the same
checks.

**Merge never signs.** Selecting an existing envelope keeps its signature.
Producing a new signed value, during merge or a publication conflict, requires an
authorised signer supplied explicitly for that purpose. Without one, the
established envelope is kept.

**Signers are explicit.** A signing boundary is bound to its owner rule and to a
signer function. The same function governs local edits and any re-signing. It is
not inherited from an enclosing collection or host, and changing the available
keys cannot replace the owner rule. Navigating to a path never grants signing
authority.

**Signer results are checked.** A signer's result MUST contain exactly the
requested payload, a valid signature and a key authorised for the owner;
otherwise it MUST be rejected before storage. A null result means signing is
unavailable: the local edit fails and the destination is unchanged. Unchanged
writes and selection of an existing envelope do not invoke the signer.

**Envelopes are whole.** No path addresses the inside of a signed envelope: a
change beneath it requires a complete new envelope at its slot.

**Drafts stay private.** Unsigned edits under a signing boundary are not
published until they are signed and published at that boundary. Publishing an
enclosing collection MUST NOT publish outstanding drafts. Opening a view or a
draft creates no state.

Direct storage access by an operator bypasses these checks. It is not an
authorisation mechanism.

### Timestamped records

A timestamped record is a map with Keyword keys and a `:timestamp` field holding
an Integer in the 64-bit range. Its merge is whole-record LWW:

- A received record without such a `:timestamp` is ignored.
- A held value without one, such as an unstamped empty container, is replaced by
  a received record.
- Otherwise the record with the higher timestamp wins, and on a tie the held
  record is kept.

Local edits are stamped; received records are not:

- A local edit that changes a record MUST stamp the whole record with one reading
  of the application's clock, used as given and not advanced from stored state.
- A write that leaves the record unchanged MUST keep its timestamp.
- A received record MUST NOT be re-stamped. Delivery supplies a complete record,
  not a path within it.
- When a timestamped record is signed, it is stamped before signing, and its
  envelope is selected by the same ordering.

To delete a record's contents, publish a stamped empty record. Clearing the
record to `nil` removes it locally but is not replicated as a deletion.

### Data model

Applications SHOULD use Keyword keys for record fields.

Applications that need chronological ordering (feeds, logs, event streams) SHOULD
use an Index with blob keys that encode the timestamp big-endian, so that blob
ordering matches chronological ordering.

Under a union merge, removing an entry from one replica does not remove it from
others: a later merge restores it. Applications using a union merge MUST
represent deletion with a tombstone or another explicit removal rule, and MUST
stamp a tombstone so that it wins over the live version it deletes. A whole-value
LWW register can instead publish a newer value with the entry removed, as
specified in CAD024.

| Need | Container | Reason |
|---|---|---|
| Lattice-level containers | Index | Sorted; resolves Keyword and String keys identically, which keeps JSON keys stable; correct zero value |
| Leaf records, dynamic key sets | Hash Map | Efficient for small unordered maps |
| Ordered sequences | Index with blob keys | Lexicographic ordering |
| Single mutable values | LWW register | Simple register semantics |

### Registration

The root Keyed Lattice holds two kinds of section: ecosystem regions directly
under the root, and application regions under `:app`.

#### Ecosystem regions

Sections directly under the root are allocated by the Convex Foundation. A root
region is typically a facility that many applications use, such as storage (`:fs`,
`:kv`), peer-to-peer co-ordination (`:p2p`) or a social graph (`:social`).
[CAD053](/docs/cad/lattice_regions) is the official list: each region's key, its
status and where its data representation is defined. Which regions an application
merges is for the application; it ignores data it does not serve.

An application MUST NOT register a section of its own directly under the root.
An application that uses a facility reads and writes that facility's region under
the rules its definition sets.

#### Application regions

State that belongs to a single application MUST be registered under `:app`, a
Keyed Lattice whose keys are application names and whose children are each
application's own lattice:

```
root = KeyedLattice(..., :app → KeyedLattice(:myapp → MyAppLattice))
```

The application's state is then at `[:app <name> ...]`. An application name is a
Keyword chosen by the application, not allocated by the Foundation, and SHOULD be
distinctive enough not to collide with other applications a node might host.

`:app` composes as the root does, one level down. A node registers the
applications it hosts. On merge, an application it does not know is ignored and
one it already holds is kept, so hosting one application never requires hosting
another, and adding an application never requires a new root region.

## Reference Implementation

The reference implementation is in the `convex.lattice` package of the Convex
`convex-core` module. Its key abstract classes are `ALattice` (lattice
definitions), `ALatticeComponent` (components), `ASignedComponent` (signing
boundaries), `AOwnedMap` (owner partitions) and `LatticeHost` (published state).
`Timestamped` implements timestamped records. The generic `LWWLattice` default
for `:timestamp` maps differs: it reads a missing timestamp as 0 rather than
ignoring the record.

The design of lattice applications is described in
`convex-core/docs/LATTICE_APPLICATIONS.md` in the Convex repository, which also
lists executable examples. Class-level detail is in the Javadoc.

## See Also

- [CAD024: Data Lattice](/docs/cad/data_lattice) — Lattice merge foundations and standard lattice types
- [CAD035: Lattice Cursors](/docs/cad/cursors) — Cursors and working copies
- [CAD036: Lattice Node](/docs/cad/lattice_node) — Networked lattice replication
- [CAD038: Lattice Authentication](/docs/cad/lattice_auth) — Owner verification and signing
- [CAD053: Lattice Regions](/docs/cad/lattice_regions) — The official list of root regions
- [CAD037: KV Database](/docs/cad/kv_database) — Example lattice application (key-value store)
- [CAD028: DLFS](/docs/cad/dlfs) — Example lattice application (distributed filesystem)
