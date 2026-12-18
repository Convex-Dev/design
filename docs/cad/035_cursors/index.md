# CAD035: Lattice Cursors

## Overview

Lattice Cursors provide mutable access points into immutable CVM data structures. They bridge the gap between Convex's immutable value semantics and the practical need for stateful updates in applications working with the Data Lattice.

A cursor can be thought of as a mutable pointer that references an immutable value. When the value is "updated", the cursor atomically switches to reference a new immutable value while the old value remains unchanged. This pattern preserves all benefits of immutable data (structural sharing, safe concurrency, Merkle verification) while providing a familiar mutable interface.

## Scope

This CAD specifies **storage and update mechanisms** used by application
components. [CAD024](/docs/cad/data_lattice) defines abstract merge semantics;
[CAD038](/docs/cad/lattice_auth) defines authorisation; and
[CAD045](/docs/cad/lattice_apps) defines the components that bind those rules to
storage, domain operations and publication. A cursor does not choose application
policy or own persistence.

The [cursor contract](#cursor-contract) is the behaviour every cursor MUST
provide; its atomic write operations apply to writable cursors.
[Optional capabilities](#optional-capabilities) are behaviour a cursor
type MAY provide; a cursor type that provides one MUST follow the rules given for
it.

## Motivation

The Data Lattice (CAD024) provides decentralised storage using immutable, content-addressable data structures. While immutability offers strong guarantees for verification and replication, applications need practical mechanisms to:

1. **Track mutable state** - Applications need to maintain and update their current view of lattice data
2. **Navigate nested structures** - Complex data often requires access to deeply nested values
3. **Perform atomic updates** - Concurrent writers need atomic read-modify-write operations
4. **Transform and cache values** - Expensive computations benefit from caching and lazy evaluation
5. **Synchronise changes** - Distributed systems need mechanisms to merge divergent states

Cursors solve these problems by providing a thin mutable layer over immutable data.

## Cursor contract

### Values

A **cursor** holds a reference to an immutable CVM value (see CAD002) and
provides atomic operations for reading and updating that reference.

All CVM values are encoded according to the format specified in CAD003. Cursors
operate on these values but do not affect their encoding or identity. Cursors have
no encoding of their own: they are runtime constructs that hold references to
encoded values.

### Representation precedence

When reconciling a prepared edit, an implementation SHOULD prefer the
destination's representation wherever the result is equal to the destination,
including at unchanged locations within the edit.

When switching to persisted data, the implementation SHOULD prefer the
representation returned by persistence at the saved location. A working copy
adopting a publication SHOULD prefer the published representation.

These preferences apply only to equivalent values. They do not decide which
value wins a conflict. A change of representation alone preserves the entire
value, including any enclosing keys and signed data.

### Reads

Every cursor MUST offer a required read (`get`), an explicit optional read
(`getOrDefault`) and a presence check (`exists`), at its own location and at a
nested path below it.

Required reads use these semantics:

- Maps and Indexes: a present key returns its associated value; an absent or unsupported key addresses no value.
- Vectors and Lists: an integer index within bounds returns the element at that position; any other key addresses no value.
- Sets: a present member returns the inclusion value; an absent member MUST raise a missing-value error.
- A root holding nil and a collection entry storing nil are present values. Reading either MUST return nil.
- A path below nil, another scalar or a missing entry is absent.

An optional read returns the supplied fallback only for absence; stored nil MUST
remain nil. Every unresolvable path MUST be treated as absent, including
incompatible containers or keys and out-of-range positions. Required reads MUST
raise a missing-value error; optional reads MUST return their fallback, and
presence checks MUST return false. This read behaviour MUST NOT implicitly replace
incompatible containers on writes. Each read MUST determine presence and value
from one snapshot. Separate calls need not observe the same snapshot.

### Atomic operations

A writable cursor MUST support the following operations:

| Operation | Signature | Description |
|-----------|-----------|-------------|
| `set` | `(V) → void` | Sets value atomically |
| `getAndSet` | `(V) → V` | Sets value, returns previous |
| `compareAndSet` | `(expected, new) → bool` | Writes if the current value matches the expected value, returns whether it matched |
| `getAndUpdate` | `(fn: V→V) → V` | Applies function, returns old value |
| `updateAndGet` | `(fn: V→V) → V` | Applies function, returns new value |
| `getAndAccumulate` | `(x, fn: (V,V)→V) → V` | Combines with x, returns old |
| `accumulateAndGet` | `(x, fn: (V,V)→V) → V` | Combines with x, returns new |

All atomic operations MUST behave as if executed instantaneously with respect to
other atomic operations on the same cursor, and MUST remain atomic under
concurrent access. A cursor derived from another, such as a path or a view, gets
its atomicity from the atomic operations of the cursor it is derived from.

The implementation defines how `compareAndSet` matches the expected value.
A match MUST imply equality under [CAD002](/docs/cad/values). The comparison
and any resulting write MUST be atomic. A failed comparison MUST leave the
cursor unchanged.

The caller supplies the update function. It receives the current value, including
nil, and returns the value to write. No ambient lattice substitutes a zero value.
The caller can test a condition and compute a replacement in the same atomic
update, returning the input to leave the value unchanged.

An implementation MAY run the function again on a fresh snapshot after a
concurrent change. The function SHOULD be free of side effects. For the
successful attempt, `getAndUpdate` returns the value before the update and
`updateAndGet` returns the value after it.

**Refused writes:** A cursor that is read-only, or whose location does not exist
and that cannot construct it, MUST raise an error for every atomic write
operation, whether or not it would change the value, and MUST leave the value
unchanged. A cursor constructs a location only as a lazy cursor; otherwise an
entry is created by writing the container that holds it.

**Lazy cursors:** A lazy cursor is made with the construction of its location,
supplied by whoever makes it, and MAY have a default value. A component MAY bind a
child through a lazy cursor within the component's own value, as
[CAD045](/docs/cad/lattice_apps) permits.

- A component bound to a lazy cursor MUST behave as it would bound to an ordinary
  cursor whose value, while the location does not exist, is the lazy cursor's
  default, except that writes are refused where the location cannot be
  constructed.
- While its location does not exist, a lazy cursor MUST read as its default value,
  or as absent where it has none. A stored nil is present.
- A write that changes the value MUST construct the location, and any containers
  missing on the way to it, in the same atomic operation.
- A write that leaves the value unchanged MUST construct nothing.
- Where the location cannot be constructed, every write MUST be refused, whatever
  the value, and MUST leave the value unchanged.
- Reads MUST NOT construct.

### Paths

The `path` operation creates a new cursor focused on a nested location:

```
path(key1, key2, ...) → Cursor
```

- An empty path returns the same cursor (or equivalent).
- A single key navigates one level into the structure.
- Multiple keys navigate to arbitrary depth.

Path construction MUST NOT read or create state. A path cursor MUST delegate all
operations atomically to its parent cursor, using standard CVM collection access
semantics for navigation.

Path keys are CVM values (see CAD002). Common key types:

- Keywords (e.g., `:data`, `:fs`)
- Integers (for indexed collections)
- Strings (for string-keyed maps)
- Any valid CVM value (maps support arbitrary keys)

Path updates use associative (`assoc` / `assocIn`) semantics:

- For maps: `assoc-in` style nested update
- For vectors: index-based update
- A path write to a location that does not exist is an error. A path MUST NOT write through a signed envelope as if it were an ordinary record.

### Value conversion

Implementations SHOULD support automatic conversion from host language types to CVM values where unambiguous:

- Strings → CVM String
- Integers → CVM Long
- Floating point → CVM Double
- Booleans → CVM Boolean
- Null/nil → CVM nil

For complex types (maps, vectors, etc.), implementations SHOULD preserve CVM values and convert host equivalents using the encoding rules in CAD003.

## Optional capabilities

### Working copies

A forkable cursor can create independent working storage, a **fork**. The
reconciliation function is supplied with each `sync(merge)`, and a fork judges
changes against the value it and its destination last agreed on. A detached
snapshot can instead use independent root storage.

On sync, an unchanged working value adopts the destination; an unchanged
destination accepts the working value. If both changed, the fork applies its
operation-supplied reconciliation function. It publishes atomically and retries when
concurrent writes require it. A successful sync returns the published
snapshot; later edits may remain pending. A failed preparation or merge MUST NOT
install a partially prepared value.

Ordinary writable cursors, including paths and transformed views over forks,
implement `sync(merge)` as a read-only operation. They MUST NOT invoke the merge
function or publish enclosing storage, and they return nil for absence. An empty
path returns the same cursor and therefore retains that cursor's sync behaviour.

The fork stops at its destination and MUST NOT invoke publication on an enclosing
component or host. Components choose this boundary and supply reconciliation and,
where needed, stored-value conversion functions. Signing failure and storage or
validation errors may prevent publication; sync is not guaranteed to succeed for
arbitrary inputs or unavailable capabilities.

A fork MAY start from an absent location as nil without creating destination
state. A transaction starts with a required read of its location, so a location
that does not exist is an error before any of its operations run.

### Transformed views

A transformed view reads and writes through a source cursor using functions. A
writable transformed view has the atomic operations of the cursor contract.

Except for a lazy cursor with a default, transforms MUST preserve source absence
without invoking their read function.

#### Projections

A projection takes explicit read and write functions. The owning component
supplies any construction rule for absent storage. For present source storage, a
supplied projection defines its own viewed value, including nil; absence MUST NOT
be inferred from a nil projection result.

#### Default cursors

A cursor has no default; only a lazy cursor supplies one. A *default cursor* is a
lazy cursor whose location is its source's whole value: its reads and atomic
update functions see the default in place of an absent or nil source. Unlike an
optional read, it substitutes for stored nil too. Reading or writing back that
default MUST leave the source absent. A changed value is written to the source;
writing nil clears it and restores the default. Whoever makes it chooses the
default's type. For example, a record can read as an empty map before its fields
are written, while a set component handles its own absent field as an empty set.
No lattice policy or container type is inferred by navigation.

#### Signed and stamped views

A signed view takes an explicit authoring function and exposes an unsigned view
over signed storage. A stamped view takes a clock and stamp function. Components
bind authorisation and other policy before exposing these views. Path navigation
does not insert either view automatically. Incoming signed data is merged at its
envelope boundary, and incoming timestamps are preserved rather than re-stamped.

A write that retries after a concurrent change is signed or stamped again, so a
retried stamped write is stamped no earlier than the write it lost to.

### Read-only views

A read-only view observes or transforms an underlying value. Read-only views MUST:

- Provide the reads of the cursor contract
- Throw an error (or equivalent) for all mutation operations
- Support path navigation (returning new path cursors over the view)

A function view applies its function to the source value on each read and MUST
NOT cache the result. Read-only views are not required to be safe for concurrent
use; implementations MAY require external synchronisation for concurrent access
to cached values.

### Cached views

A cached view MAY return a value it read from its source earlier instead of
reading the source again, for example until a time-to-live expires. Caches MUST
retain presence together with the value.

## Components and lattices

Components may use abstract lattice definitions from CAD024 for merge, validation
and correctly typed empty values. A cursor applies the functions the component
supplies. The component that owns a level translates external keys before
constructing a view
([CAD036](/docs/cad/lattice_node#json-key-compatibility)).

## Reference implementation

The reference implementation is in the Convex `convex-core` module (Java), package
`convex.lattice.cursor`. Its
[design notes](https://github.com/Convex-Dev/convex/blob/develop/convex-core/docs/LATTICE_CURSOR_DESIGN.md)
describe every class and how they compose. The key classes are:

| Class | Role |
|---|---|
| `ACursor` | Base class of every cursor: reads, atomic operations and path navigation at one location. Code written against it works the same over root storage, a path or a view, so a component need not know where its value lives. It holds no lattice, signer, clock or store. Writable cursors extend `AForkableCursor`, which adds forking. |
| `Root` | Atomic storage for one value, and the only cursor that holds a value rather than reaching it through another. Its atomic updates underpin those of derived cursors. |
| `ForkedCursor` | A working copy with its own root, reconciled with its destination on each sync. A component can make many local edits and sign or stamp them once, when it publishes. |
| `ATransformCursor` | Base class of writable views, including paths, projections and default, signed and stamped views. It reads through a view function and rebuilds the source on a changed write, so every view has the same atomic operations. |

## See also

- [CAD002: CVM Values](/docs/cad/values) - Immutable value types
- [CAD003: Encoding](/docs/cad/encoding) - Binary encoding format
- [CAD024: Data Lattice](/docs/cad/data_lattice) - Distributed storage
- [CAD028: DLFS](/docs/cad/dlfs) - Distributed filesystem using lattice
- [CAD036: Lattice Node](/docs/cad/lattice_node) - Networked lattice replication
- [CAD045: Lattice Applications](/docs/cad/lattice_apps) - Components that own cursors
