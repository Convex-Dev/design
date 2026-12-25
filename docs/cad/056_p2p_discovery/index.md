---
sidebar_position: 56
---

# CAD056: Peer-to-peer discovery

**Draft for review.** The reference implementation exchanges node records and
direct-key identity records. The extensions for principal publications,
DID owners, published directories and consensus peer discovery are proposals.
This draft allocates no new root region and introduces no network messages.

## Scope

A [lattice node](../036_lattice_node/index.md) can learn about another node
from a third party without opening a connection to the advertised node.
The reader verifies the original statement independently of the route by
which it arrived. A reader can have a route without a record, or a record
without a route.

[CAD053](../053_lattice_regions/index.md) allocates separate regions for
principals and network discovery. A **principal** is an entity, such as a
person, organisation or agent, on whose behalf actions are taken. Its
identity record belongs to the principal and can exist independently of
any node advertisement. A node can serve many principals and may also
have an identity of its own.

| Path | Statement | Authority |
| --- | --- | --- |
| `[:p2p :nodes N]` | How to try reaching node N | Node key N |
| `[:id K]` | What the principal identified by K publishes about itself | Principal's key K |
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
unsupported transports.

### Points of presence

A point of presence (PoP) is an optional hint about where to try making
contact. A node can name a hub to help senders find a route quickly.
Senders MAY use a direct connection or another route they discover, even
if the node lists PoPs. An empty list says nothing about reachability.

The node signs the hint. The hub independently advertises any willingness
to relay. A PoP declaration makes no promise that the hub can reach the
node, will forward a message or will deliver it. A sender can use an
untrusted intermediary. Each party MUST verify the other party's claims
and messages independently of the route used.

## Principal identity records

### One signed publication per principal

Publishing in `:id` addresses the world. Any recipient MAY redistribute
the complete current signed publication, including a tombstone, to anyone.
There is no per-reader permission check. Each node chooses which public
records to retain and relay. A principal can participate without publishing
anything in `:id`.

Private contacts, personal labels and cached resolution results belong
outside `:id`. Publishing a reference does not grant access to its target.

The principal chooses which information to publish together. A single
signature covers the complete record, including its timestamp. A receiver
MUST select one complete signed version. It MUST NOT combine fields from
different versions and present the result as the principal's publication.

For example, a principal changes its display name and removes its last
advertised node in the same update. Combining the new name with the old
node would produce a record the principal never signed. A reader that
has yet to receive the update may still see the old name and node together.

The signature covers any references in the record. A reference to a mutable
path lets the target change independently. To commit to a particular version
of external content, include its content hash in the signed record.

### Withdrawal and tombstones

A principal withdraws a field by omitting it from a newer signed record.
Once a relay accepts the replacement, it MUST stop advertising the
superseded version and MUST remove the withdrawn claims from discovery
results derived from that publication. It SHOULD discard obsolete copies
held solely for discovery.

In the [proposed publication format](#principal-publications), a signed
record containing only `:timestamp` and optionally `:expiry` is a
**tombstone**. It withdraws the entire publication immediately. A receiver
keeps the tombstone in the owner's slot and can relay it to other replicas.
Discovery results omit the withdrawn publication. The principal can publish
again with a later timestamp.

When a peer offers an otherwise valid publication older than the tombstone
held for the same principal, the receiver SHOULD push the signed tombstone
back to that peer. This helps a returning peer stop spreading a withdrawn
publication even when the receiver's state has not changed.

Use a separate optimistic [CAD036](../036_lattice_node/index.md) value
push at the principal's slot. Forward the original signed tombstone
unchanged. The peer applies the usual validation and merge rules. The
sender SHOULD limit repeated pushes to the same peer and may skip the
push if the route is unavailable or congested. Equal timestamps do not
trigger this recommendation.

A node chooses how long to retain a tombstone. While retained it prevents
an earlier record from winning the merge. A previously offline replica
could reintroduce a still-valid older record if the node forgets the
winning version too soon. [Publication expiry](#publication-expiry)
limits this risk. Simply deleting the local slot conveys no withdrawal
to other nodes.

Withdrawal changes what the principal publishes. It cannot erase copies
already acquired by others. Older cells may remain accessible by hash
in a serving store. Another principal's independently signed statements
and a reader's private notes have their own owners. Revoking a signing
key is a separate operation governed by [CAD038](../038_lattice_auth/index.md).

### Current representation

The owner of each `:id` slot is the subject of the record. A principal
can publish a display name (`:name`, a String) and other information
(`:metadata`, a Hash Map). Both fields are optional. Neither a name nor
a metadata alias proves control of another identifier.

The current format also carries `:timestamp` and `:nodes`. The latter is
a Vector of node keys named by the principal. An empty Vector means the
principal lists no nodes. A reader MUST NOT infer a node association
from the principal's key alone. Changing or withdrawing all node
associations leaves the principal's identity intact.

Several identities can name the same node. Looking up the identities that
name a node can only report the claims a reader has retained. The result
may omit principals the node serves and include claims the node disputes.
Acting on a principal's behalf requires separate authority.

### Shared identity records or local lookup

Node discovery can work using `[:p2p :nodes]` alone. A reader that already
knows a principal's identifier can save it privately and cache information
from the relevant DID resolver or application. A local label expresses the
reader's choice. Cached statements retain their original provenance and
may need refreshing, especially after a key change.

Discovery of an unknown principal needs a first reference. It could come
from a directory, an explicit introduction or a shared `:id` region. For
example, two nodes that only know the same hub can learn of principals
whose public identity records the hub relays.

One option for `:id` is best-effort discovery by sampling. On a small network
each node could keep all valid records. As the population
grows, each node could retain a different bounded sample of principals
and pass on their signed records. Randomness would affect which principals
a node encounters. The signature checks and version ordering for a given
principal would stay the same. Absence from a sample says nothing about
existence, availability or withdrawal.

A privately saved reference to a principal would survive eviction of its
public record. The reader's choice to save that reference remains private.

## Replication

A node can start with one reachable seed. It can send its own signed
advertisement, query the seed's published `:p2p` region and learn other
nodes from the response. Any node can serve the public records it retains.
A seed has no special authority over those records.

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

The following proposals are for review. Implementations cannot yet rely on
them for interoperability.

### Contact points and node operators

Each statement belongs in the record of the party making it.

| Statement | Who signs it | What a reader learns |
| --- | --- | --- |
| Try contacting P through H | P, in its identity publication | H is an optional point of presence for P. |
| N may receive messages for P | P, in its identity publication | P permits N to read messages on P's behalf. A shared venue can serve many principals. |
| Node N declares O as an operator | N, in its node record | N names O as an operator. O may independently confirm that role. |
| Try reaching node N through H | N, in its existing `:pops` field | H is a possible intermediary on the way to N. |

P can change venues without an update from either venue. N can change
relay without an update from P. N can also change its declared operators
without changing whom it serves. None of these statements grants access
or authorises N to sign for P.

#### Delivery and receipt

A principal's [point of presence](#points-of-presence) would have the same
meaning as a node's. A community hub could help establish contact without
ever handling the message. If it also offers relay service, it could help
with best-effort delivery. Neither role permits it to read the content.

Receipt requires a separate designation by P. For example, an employee
may authorise a company venue to read messages on their behalf. The sender
can still restrict a particular message to the employee alone.

A private point message addressed to N can be read by N. If N only
provides delivery, protect the content for P or an authorised recipient
before handing it to N. Route selection and retries must preserve that
choice of recipient. Intermediaries may still observe routing information.

Neither designation commits a node to store, retry or deliver a message.
A handoff to a hub gives no evidence that P received the message. The
receipt role describes permission to read, without implying an
acknowledgement or authority to act for P.

The fields for principal PoPs, receipt and node operators remain open. Readers
cannot assume that the current `:nodes` list designates recipients or
establishes who operates a node.

### Principal publications

Each verifiable principal could publish one signed Hash Map with Keyword
keys. Conventional fields sit directly alongside `:timestamp` in the
signed map.

| Field | Representation | Meaning |
| --- | --- | --- |
| `:timestamp` | Integer in the signed 64-bit range | Required. Orders complete publications by this principal. |
| `:expiry` | Integer in the signed 64-bit range | Proposed deadline in milliseconds since the Unix epoch. |
| `:name` | String | Display name chosen by the principal. |
| `:description` | String | A description the principal supplies about itself. |
| `:nodes` | Vector of node keys | Nodes named by the principal. An absent or empty vector lists none. |
| `:metadata` | Hash Map | Additional descriptive information. |

A principal can add other named fields with arbitrary cell values.
Conventions for services and links remain open.

Receivers check the signature, ownership, record structure and timestamp
before merging. Consumers check the type and meaning of each field they
use. A reader can ignore unknown fields. A relay that forwards the record
must preserve the complete signed map, including fields it does not
understand. Each node can decline to retain oversized or unwanted records.

### Publication expiry

An active principal SHOULD include a signed `:expiry` later than its
`:timestamp` and renew before the deadline if it wants to remain
discoverable. The principal chooses a lifetime that allows time for its
next update to propagate. Renewal requires a new signed version with a
later timestamp. Receiving or forwarding a copy never extends its lifetime.

Select the winning version by `:timestamp` first. As in
[CAD037](../037_kv_database/index.md), check expiry against the reader's
clock. At or after `:expiry`, omit the publication from discovery and stop
advertising it as current, even if no new message arrives. Never fall
back to an older version. Expiry affects the publication only. The
principal's identity and privately saved references survive.

Each replacement SHOULD set its expiry at least as late as every earlier
version it supersedes. This includes an immediate withdrawal, where the
deadline indicates how long the tombstone should suppress earlier records.
For example, if a record expires on Friday, a withdrawal issued on Tuesday
can carry Friday's deadline. A reader that receives it stops displaying
the record on Tuesday. A reader that misses it still drops the record on
Friday. A principal willing to wait until Friday can simply stop renewing.

Once all earlier versions have expired, a replica can forget the winning
version without reviving those publications. A shorter replacement lifetime
or an earlier record without an expiry defeats that guarantee. Whether
every live publication must carry an expiry remains open. A node may
always limit its own retention independently.

### DID owners

If the shared region is retained, it could support both direct keys and
DIDs as owners. A receiver would check a DID owner's signing authority
under [CAD043](../043_did/index.md) and CAD038 using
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

### Discovering Convex consensus peers

A client looking for a Convex peer needs to know which network the peer
claims to serve and how to try a client request. The peer may run in a
different process from the lattice node that publishes its advertisement.
It can also have no inbound listener and never exchange lattice messages.

The proposed lookup uses the **full network ID** (the 32-byte genesis
State hash defined in [CAD054](../054_convex_region/index.md)) and the
**peer public key**. A reader could request one peer or browse one
network without replicating its Orders. The same key can serve different
networks. Each network needs an independent publication history.

#### Who made the statement

| Evidence | What the reader can attribute |
| --- | --- |
| Peer K signs an advertisement for network G | K made the claim about G and its client endpoints. Any lattice node can relay the original envelope unchanged. |
| Directory publisher D signs a listing for G and K | D reports an observation or makes a recommendation. Only D attests to the listing, even if D obtained a status response from K. |
| Lattice node H supplies either record | H supplied a copy. The route to H establishes no route to K. |

For example, a directory could report a publicly advertised Protonet
endpoint for a peer that runs no lattice software. A reader keeps the
publisher and observation time with that listing. An independent signature
from the peer would be separate evidence. A later listing by D cannot
replace or revive K's own advertisement.

#### Publication and withdrawal

Publication is opt-in. Starting a peer, enabling a listener and reading
local status are separate from publishing a service. Temporary test peers,
loopback listeners and private endpoints stay out of public discovery.
Publishers select public endpoints explicitly and identify the protocol
each serves. For example, a native Convex endpoint and an HTTPS API can
have different addresses. Neither enters the lattice transport list.

The peer would sign the purpose, network ID, peer key, publication time
and complete set of endpoints together. A receiver checks the signature,
the signed purpose and identifiers against the requested record, and the
fields before applying [whole-record ordering](../045_lattice_apps/index.md).
The reader rejects a claim replayed under a different network and keeps
endpoints from a single signed version. Directory readers verify the
publisher's signature and retain the original signed listing separately.

A newer signed withdrawal removes that signer's claim immediately.
Retaining the withdrawal suppresses older versions. Each publisher
controls its own statements. A reader should identify stale observations
as such and keep local observation times separate from publication times.
Expiry and retention rules need review. A peer with no advertised endpoint
may still participate in consensus. Silence alone conveys no withdrawal.

#### Using a candidate

The client chooses the expected network independently. A name such as
Protonet, a hostname, a reported finality point or a matching genesis
claim cannot establish membership. Authenticate the live endpoint for
the protocol in use. Check registration and stake against independently
authenticated network state when required. A valid advertisement grants
no authority and triggers no automatic connection.

The proposal places advertisements under P2P discovery, separate from
the `:convex` region that carries each network's signed Orders. A reader
can match the two by network ID and peer key. Each publication has its
own signature and merge rule. Updating an Order never refreshes an
advertisement. Withdrawing an advertisement leaves the Order intact.
The same key can also sign a lattice node record in `[:p2p :nodes]`.
Each role is optional and requires its own evidence.

The exact discovery path, field names, encoding of a withdrawal and
representation of a voluntary listing with no inbound endpoint remain open.

## Implementation status

The P2P application on the development branch validates foreign node
advertisements and bounds retention of unpinned node records. It checks
the owner, signature, timestamp and conventional fields before merging
a direct-key identity publication. It also accepts a signed timestamp
alone as a withdrawal. The identity collection has no corresponding
retention limit. Publication expiry remains a proposal.
