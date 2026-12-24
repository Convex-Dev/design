# CAD043: Decentralised Identity

## Overview

This CAD specifies Decentralised Identity (DID) support for the Convex network, covering identity methods, on-chain representation, and interoperability with the wider DID ecosystem.

## DID Syntax

DIDs follow the [W3C DID Core syntax](https://www.w3.org/TR/did-core/#did-syntax). A DID is a URI, so DIDs are equal when they are equivalent under [RFC 3986 syntax-based normalisation](https://www.rfc-editor.org/rfc/rfc3986#section-6.2.2): hex digits in a percent-encoding compare case-insensitively (§6.2.2.1), and an encoded `idchar` equals the plain character (§6.2.2.2). An encoded reserved character is not the raw character ([§2.2](https://www.rfc-editor.org/rfc/rfc3986#section-2.2)), so `did:web:example.com%3A8080` and `did:web:example.com:8080` are different DIDs.

The normalised form writes percent-encodings with upper-case hex digits, decodes encoded `idchar`s, and percent-encodes as UTF-8 every other character outside `idchar` and `:`. `~` is unreserved in RFC 3986 but not an `idchar`, so its normalised form is `%7E`. Implementations compare DIDs in this form, and a DID used as a key, such as a lattice owner, MUST be written in it.

## DID Methods

### `did:convex`

The native Convex DID method. A `did:convex` identifier is either a numeric account address or a CNS name:

```
did:convex:13
did:convex:id.foo
did:convex:user.mike
```

The method-specific identifier is self-describing:

- **Purely numeric identifiers** (ASCII digits) resolve to account addresses (`did:convex:13` → account `#13`). These are **account DIDs**. The subject is the account itself, stable for the lifetime of the account, with key rotation under the account's own authority. The decimal spelling MUST have no leading zeroes except for `0`. Resolvers MUST reject non-canonical and out-of-range numbers without falling back to CNS.
- **All other identifiers** resolve as Convex Name System names (CAD014). These are **named DIDs**: human-readable identifiers managed through CNS records.

No prefix is needed to distinguish the two forms. This is unambiguous by construction: purely numeric top-level CNS names MUST NOT be created (a permanent governance invariant, stated in CAD014), so no valid CNS name can be mistaken for an account address.

The `id` root namespace is planned for named DIDs under [CAD014](../014_cns/index.md). Any CNS namespace can supply a DID subject. A name such as `0x0d` goes through CNS even though some account tools accept it as an address.

Convex models a single universal global state, so `did:convex` identifiers contain no network qualifier. Resolvers are configured to point at the appropriate network — by default the Convex main network. For testing, a resolver can be pointed at a testnet or local peer without changing the identifiers themselves.

Key properties:

- Cryptographic authentication via Ed25519 account keys
- On-chain resolution through the CVM
- Controller-based delegation and recovery
- Human-readable identifiers via the Convex Name System (CNS)

#### Resolution of named DIDs

A named DID is resolved by looking up its CNS record. The record's **value** determines the DID subject:

- An **account address** — the DID document is derived from that account (see DID Documents below), with the account DID listed in `alsoKnownAs` as the canonical stable identifier.
- A **scoped reference to a DID registry record** (e.g. `[<registry-actor> <id>]`) — the DID document is constructed from the on-chain registry record (see On-Chain Representation below), including any stored DID document content and authorised accounts.

Resolvers MUST return `deactivated` metadata where the underlying registry record is deactivated, and SHOULD fail resolution (not found) where the CNS name does not exist or its value is not resolvable to a DID subject.

Accepting a named DID means trusting the current binding of that name under the authority model of CAD014. A CNS node MAY compute the binding from its own state. Resolvers MUST use the same state snapshot for the whole lookup, including the CNS path, the registry binding and all account keys.

### `did:key`

Support for the `did:key` method, enabling self-certifying identifiers derived from public keys without requiring on-chain registration. `did:key` identifiers in the Convex ecosystem SHOULD use Ed25519 keys for maximum compatibility with Convex account authentication:

```
did:key:z6Mkf5rGMoatrSj1f4CyvuHBeXJELe9RPdzo2PKGNCKVtZxP
```

The Ed25519 public key in a `did:key` identifier can be used directly as a Convex account key, enabling direct bridging between off-chain `did:key` identities and on-chain accounts. Useful for:

- Ephemeral agent identities
- Off-chain verification prior to on-chain account creation
- Interoperability with external DID ecosystems

See the [did:key Method Specification](https://w3c-ccg.github.io/did-method-key/) for the full method definition.

### `did:web`

Clients in the Convex ecosystem SHOULD support the `did:web` method for resolving identities hosted at web domains. When a `did:web` identifier points to a Convex peer, it works equivalently to `did:convex` — the peer resolves the identity against on-chain state and returns a standard DID document. The path component carries the same self-describing identifier as `did:convex`:

```
did:web:peer.convex.live:13
did:web:peer.convex.live:id.foo
did:web:peer.convex.live:user.mike
```

This enables:

- Domain-anchored identities with human-readable names
- Resolution via standard HTTPS without specialised Convex tooling
- Equivalent semantics to `did:convex` when the host is a Convex peer
- Compatibility with the broader `did:web` ecosystem for non-Convex hosts

Convex peers SHOULD serve DID documents at the standard `did:web` resolution paths:

- `GET /.well-known/did.json` — the peer's own DID document, with the peer key as its verification method and no `alsoKnownAs`
- `GET /{identifier}/did.json` — DID document for an account or CNS name

Per the [did:web method specification](https://w3c-ccg.github.io/did-method-web/), colons in the method-specific identifier map to `/` in the resolution URL, and a non-default port MUST be percent-encoded (`did:web:example.com%3A8080:13`). Peers serving on non-default ports MUST construct document `id` values accordingly, so that the served `id` matches the DID being dereferenced.

#### Lattice nodes

A DID can name a [lattice node](../036_lattice_node/index.md). A node can
also serve principals with DIDs of their own. A node's DID document need
not list those principals. Resolving the node's DID establishes no authority
to act for them.

When a DID names a node, its document identifies eligible authentication
keys and can supply endpoints.

- **Node key**: the Ed25519 key of a verification method in this document, embedded in `authentication` or referenced from it, whose `controller` is the DID, of type `Multikey`, `Ed25519VerificationKey2020`, `JsonWebKey` or `JsonWebKey2020`. Several keys may qualify, as during a rotation. A node is admitted only once it proves one of them by the lattice challenge. `alsoKnownAs` is not used.
- **Endpoints**: the `serviceEndpoint` URLs of services whose `type` is, or includes, `ConvexLatticeNode`. Each is a transport URI of the node, such as `tls://host:port` or `tcp://host:port`, and they are alternatives. Map values and transports a client does not support are skipped. With no such service, the node is located by its key, through the node records a client holds.
- A document with duplicate service ids or duplicate verification method ids is refused.

```json
"service": [{
  "id": "did:web:files.example.com#lattice",
  "type": "ConvexLatticeNode",
  "serviceEndpoint": ["tls://files.example.com:19888", "tcp://files.example.com:19888"]
}]
```

## DID Documents

A Convex DID document follows the [W3C DID Core](https://www.w3.org/TR/did-core/) structure. For user accounts with an Ed25519 key, the document includes a verification method and authentication relationship:

```json
{
  "@context": ["https://www.w3.org/ns/did/v1", "https://w3id.org/security/multikey/v1"],
  "id": "did:web:peer.convex.live:13",
  "controller": "did:web:peer.convex.live:13",
  "verificationMethod": [{
    "id": "did:web:peer.convex.live:13#z6Mkf5rGMoatrSj1...",
    "type": "Multikey",
    "controller": "did:web:peer.convex.live:13",
    "publicKeyMultibase": "z6Mkf5rGMoatrSj1..."
  }],
  "authentication": ["did:web:peer.convex.live:13#z6Mkf5rGMoatrSj1..."],
  "alsoKnownAs": ["did:convex:13"]
}
```

The key is a [`Multikey`](https://www.w3.org/TR/cid-1.0/#Multikey) verification method: `publicKeyMultibase` is the multicodec header `0xed01` followed by the 32 key bytes, in base58-btc with the `z` prefix, and the method is identified by that encoding, as in `did:key` documents. The key's `did:key` is `did:key:` followed by the same encoding. The Multikey context is listed because the DID 1.0 context does not define `Multikey`.

### `alsoKnownAs`

Account documents MUST include an [`alsoKnownAs`](https://www.w3.org/TR/did-core/#also-known-as) property naming the canonical account DID (`did:convex:<address>`) the document resolves to. It is how a verifier pins the stable account behind a named DID, which can be repointed.

`alsoKnownAs` proves nothing by itself, so a verifier does not take keys from it: it takes the key from the verification method and confirms it with a proof. The key's `did:key` is not listed.

### Named DID documents

For a named DID (e.g. `did:convex:id.foo`):

- `id` is the named form (`did:convex:id.foo`, or the `did:web` equivalent)
- When the target is an account, `alsoKnownAs` MUST include its canonical account DID (e.g. `did:convex:13`). A registry record can have any number of authorised accounts. Membership alone establishes no alias.
- `controller` SHOULD reflect the party able to change the resolution — the CNS record controller — expressed as a `did:convex` account DID where the controller is a plain account. Where the controller is a complex trust monitor, `controller` MAY default to the document's own `id`.
- Where the CNS record resolves to a DID registry record, document content (services, additional verification methods) is drawn from the stored record, and resolution metadata includes `created`, `updated` and `deactivated` from the record.

### Actor Accounts

Actor accounts (smart contracts) do not have public keys. Their DID documents contain `id`, `controller`, and `alsoKnownAs` (with `did:convex`) but omit `verificationMethod` and `authentication`.

## On-Chain Representation

On-chain DID state uses two complementary mechanisms:

1. **Accounts** — every account is implicitly a DID subject (`did:convex:<address>`), with its DID document derived from account state (public key, controller). No registration is required.
2. **The DID registry actor** (`convex.did` in CNS) — an on-chain registry storing DID records for named identities that need more than account-derived documents: stored DID document content, authorised account sets, controller-based management and deactivation.

:::note Possible future enhancement: account document overlays
Account DIDs currently have no separately stored DID document. A resolver derives `did:convex:<address>` directly from account state.

A future revision may allow an account to attach optional document content, such as service endpoints or additional verification methods, through an account-keyed record in the same DID registry. The overlay would supplement the account-derived document rather than replace it: authorisation would follow the account's current control state, absence or removal of the overlay would fall back to the derived document, and the overlay could not replace the canonical identifier, account-derived keys or controller, or deactivate the account DID.

This enhancement is not part of the current resolution rules and is not yet implemented.
:::

A registry record logically contains:

- **document** — stored DID document content (or `nil` when deactivated)
- **controller** — trust monitor authorising updates (`:update`) and control transfer (`:control`)
- **created** / **updated** — timestamps maintained by the registry
- **authorised accounts** — a set of accounts entitled to act on behalf of the identity

Registry records implement the W3C required operations: Create, Read, Update and Deactivate. Deactivation is terminal: a deactivated DID MUST NOT be reactivated, and resolvers MUST report `deactivated: true` for it.

Registry records also function as trust monitors: a scoped reference `[<registry-actor> <id>]` is trusted for a subject when the subject is in the record's authorised account set and the record is active. This allows a DID to be used directly wherever a CAD022 trust monitor is expected.

Registry record identifiers are internal to their actor. A CNS node can store a scoped reference or compute one on demand. For example, with the registry mounted under `id`, `did:convex:id.123` can resolve to record 123. A computed node MUST retain the reference after deactivation so a resolver can distinguish a deactivated record from one that never existed. The registry actor address MUST match the current `convex.did` binding.

### Registry authentication

An active record grants off-chain authentication independently through two sources.

1. Each authorised account contributes its current Ed25519 account key, if present, as a Multikey under the resolved DID. The registry MUST accept only existing accounts as members. A keyless actor can still be a member for on-chain trust.
2. Stored document methods qualify under the same Ed25519 `authentication` rules as [node keys](#lattice-nodes). Listing a key for another purpose or naming an alias grants no authentication authority.

Resolvers MUST combine the sources and count a key only once for verification. Changing an account key or removing a member withdraws that account's grant at the next state. A separate document grant for the same key remains valid until withdrawn. Deactivation disables both sources. Document keys alone confer no on-chain membership. Neither the CNS controller nor the registry controller gains a signing grant through management authority.

The resolved DID and CNS controller take precedence over stored document values. For a peer's `did:web` presentation, references to the exact native subject's method fragments and method controllers follow the presented DID. Other subjects remain distinct. Duplicate method or service ids invalidate the result.

This enables:

- Decentralised resolution without external registries
- Atomic updates via CVM transactions
- Verifiable credential anchoring
- Integration with CAD019 assets and CAD014 CNS names

## Security Considerations

### Named DIDs are mutable aliases

Verifiers SHOULD assess the controllers and node owners along the CNS path. Even if a computed node never reassigns a record, a parent can replace the node. Where continuity of the underlying subject is required, verifiers MUST check the original account DID or the original registry actor and record ID against authenticated state on the intended network. Stored `alsoKnownAs` assertions cannot establish that continuity.

### Deactivation

Deactivation of a registry record is permanent. A name can subsequently point to another subject. Loss of a controller does not deactivate a DID, but renders it immutable in practice. Controllers SHOULD be recoverable trust monitors for long-lived identities.

### Controller validity

Registry operations MUST validate that a new controller is a plausible trust monitor (an existing account or scoped reference). In particular, setting a controller to a non-existent account address is dangerous: account addresses are allocated sequentially, so control would silently pass to whoever later creates that account.

:::note
This CAD is under development. The specification will be extended to cover authentication flows and verifiable credential anchoring. The DID registry implementation (`convex/lab/did.cvx`) validates new controllers, makes deactivation terminal and exposes the full registry record for resolver metadata (`read-record`).
:::

## References

- [W3C DID Core Specification](https://www.w3.org/TR/did-core/)
- [RFC 3986: Uniform Resource Identifier (URI): Generic Syntax](https://www.rfc-editor.org/rfc/rfc3986)
- [did:key Method](https://w3c-ccg.github.io/did-method-key/)
- [did:web Method](https://w3c-ccg.github.io/did-method-web/)
- [CAD004: Accounts](/docs/cad/accounts)
- [CAD014: Convex Name System](/docs/cad/cns)
- [CAD022: Trust Monitors](/docs/cad/trustmon)
