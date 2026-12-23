---
sidebar_position: 56
---

# CAD056: Peer-to-peer discovery

**Draft for review.** The reference implementation exchanges node records and
direct-key identity records. The extensions for DID owners and published
directories are proposals. This draft allocates no new root region and
introduces no network messages.

## Scope

A [lattice node](../036_lattice_node/index.md) can learn about another node
from a third party without opening a connection to the advertised node.
The reader verifies the original statement independently of the route by
which it arrived. A reader can have a route without a record, or a record
without a route.

[CAD053](../053_lattice_regions/index.md) allocates the regions. Their
separation lets a node exchange routing information without collecting
identity claims, and lets a principal change its claims independently of
any node's network configuration.

| Path | Statement | Authority |
| --- | --- | --- |
| `[:p2p :nodes N]` | How to try reaching node N | Node key N |
| `[:id K]` | Which nodes identity K claims to operate | Identity key K |
| `[:local N :p2p]` | Which peers N wants to remember and what N has observed | Local node N |

The first two paths hold independent signed records. The third is a service
record inside N's signed local slot under [CAD024](../024_data_lattice/index.md).
Discovery, saving a reference, connecting, recommending a node and granting
access are separate decisions.

## Record ownership and merge

`:p2p` is a Keyed Lattice represented by an Index. Its `:nodes` child and
the separate `:id` region are Owner Lattices represented by Hash Maps.
In the current format each owner is a 32-byte public key. Each value is
a signed envelope containing a Hash Map with Keyword fields.

A receiver MUST verify the signature, check that the signer matches the
owner key and validate the record before using it for discovery. The same
checks apply to a whole root, a region and a single owner slot
([CAD038](../038_lattice_auth/index.md)). A relay can forward an envelope
unchanged. A signature establishes who made a claim. A reader still needs
to check addresses, identity bindings and permissions independently.

Each record has a `:timestamp` in milliseconds from the owner's clock,
an Integer in the signed 64-bit range. Use the whole-record ordering of
[CAD045](../045_lattice_apps/index.md). A later valid record replaces the
held record for that owner. A tie retains the held record. Writers SHOULD
use strictly increasing timestamps for successive versions, including
after a restart. Two different records with equal timestamps can leave
replicas in disagreement.

An omitted owner slot makes no assertion about that owner. A newer signed
record can withdraw an earlier claim by omitting it from the replacement
record. Evicting the newer record can allow an older version to be accepted
again. A first-time reader cannot establish freshness from a signature alone.

## Node records

The node key identifies the signer of the advertisement. A node need not
publish a DID or enumerate the principals it serves.

| Field | Representation and meaning |
| --- | --- |
| `:timestamp` | Required. Orders this node's advertisements. |
| `:transports` | Required Vector of public transport URI Strings. An empty Vector advertises no direct endpoint. |
| `:pops` | Optional Vector of at most 16 distinct node keys other than the signer. These points of presence are possible intermediaries. Defaults to empty. |
| `:relay` | Optional Boolean indicating willingness to relay point messages. Defaults to false. |
| `:regions` | Optional Set of region Keywords of interest. It MUST exclude `:local`. |
| `:type` | Optional String identifying the node software. |
| `:version` | Optional String identifying the software version. |

Only advertise endpoints intended for public use. A receiver MAY ignore
unsupported transports. Naming a point of presence does not establish that
the intermediary has accepted the node or can currently reach it.

## Identity records

An identity record contains `:timestamp` and `:nodes`, a Vector of node
keys which the signer claims to operate. The Vector may be empty. Optional
fields are `:name`, a display String, and `:metadata`, a Hash Map.
Neither a name nor a metadata alias proves control of another identifier.

Several identities can name the same node. Looking up the identities that
name a node can only report the claims a reader has retained. The result
may omit principals the node serves and include claims the node disputes.
Acting on a principal's behalf requires separate authority.

## Replication

A node can start with one reachable seed. It can send its own signed
advertisement, query the seed's published `:p2p` region and learn other
nodes from the response. Any node can serve retained records subject to
its disclosure policy. A seed has no special authority over those records.

On a small network a node MAY retain and exchange every valid public
discovery record within its resource limits. A node MAY instead request
or push individual signed slots using [CAD036](../036_lattice_node/index.md).
The complete signed record is the smallest independently verifiable unit.
A path query establishes no continuing subscription.

Nodes SHOULD preserve locally chosen references when cached records are
evicted. A node can keep a reference while offline and recover a record
from a different source later. Replication for other participants is best
effort unless the operator undertakes to retain their data. Ordinary discovery
exchange MUST exclude `:local` on both receipt and publication. A serving
peer can observe the paths a reader requests.

## Proposed extensions

The following paths are for review. Implementations cannot yet rely on
them for interoperability.

### DID owners

The proposed extension keeps direct-key paths usable. A DID owner would
authorise a signer under [CAD043](../043_did/index.md) and CAD038 using
locally available, authenticated authority information. An unresolved
owner cannot be verified.

An application that needs continuity across signing key changes can save
a stable identifier such as an account DID, `did:convex:13`. A direct key
and its `did:key` identify a particular key. Changing that key changes both
identifiers. A stable identifier can preserve the owner's path across a
rotation. Support for different signature algorithms would also require
compatible envelope and verification rules.

Two decisions remain open for `:id`. Should a `did:key` lookup use the
existing raw-key slot or a separate DID slot? How should a new signed claim
bind its intended owner and purpose when a key can act for several DIDs?
The current signature covers the payload. The enclosing path is supplied
separately.

### Published node directories

A candidate path is `[:p2p :directories P]`, where P is a publisher DID.
The proposed collection is an owner Index. Each publisher signs one
timestamped record containing an Index of node keys to listings. This
places discovery of recommended nodes alongside discovery of their
transport advertisements. Each collection can be fetched independently.

The publisher selects the entries. A node that serves the directory may
simply be relaying it. A reader can fetch P's directory without fetching
every listed node's advertisement. A newer signed empty index withdraws
all of P's listings while leaving other publishers' selections and private
saves intact. A listing confers no authority to act for the listed node.

The entry format, publication policy and whether there is a wider use for
directories of other subjects remain open.

## Implementation status

The current P2P application validates foreign node advertisements and
bounds retention of unpinned node records. Its identity collection checks
the signature and owner but lacks equivalent field validation and retention
limits. The generic ordering used there treats a missing or invalid timestamp
as zero. This differs from CAD045, which requires ignoring such records.
Readers cannot assume that every retained identity payload is well formed.
