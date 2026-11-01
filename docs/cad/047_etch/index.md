# CAD047: Etch Storage Format

## Overview

Etch is the embedded, append-only, content-addressable store that persists Convex cells: the immutable Merkle-tree nodes that make up CVM state, lattice data and every other value in the system. Once a value is written for a key it is never changed, so a cached copy can never go stale.

This CAD specifies the **on-disk file format**, versions 1, 2 and 3. Store management is specified separately: the store abstraction and persistence status in [CAD048](../048_stores/index.md), garbage collection and migration in [CAD049](../049_etch_gc/index.md).

Keys are fixed 32-byte identifiers, normally the SHA3-256 [Value ID](../003_encoding/index.md) of the cell being stored. Values are the canonical cell [encodings](../003_encoding/index.md). Etch is indifferent to the meaning of keys, but assumes they are pseudo-random hashes so that data distributes evenly across the index.

All three versions share one **body**: the data records, index blocks and pointer encoding. They differ only in the header and where the body starts:

| Version | Header | Root index at | Adds |
|---------|--------|---------------|------|
| 1 | 44 bytes | byte 44 | — |
| 2 | 64 bytes | byte 64 | An 8-byte-aligned root index and child index blocks |
| 3 | Two 4096-byte copies | byte 8192 (`0x2000`) | Self-checking headers, a clean or dirty state, optional encryption |

## Motivation

A decentralised system persists enormous quantities of immutable, content-addressed data. A store purpose-built for that workload can make strong simplifying assumptions that a general-purpose database cannot:

- **Immutability removes invalidation**: because a key's value can never change, there is no cache-coherence problem and no need to update stored content in place.
- **Hash keys index cleanly**: pseudo-random 32-byte keys distribute uniformly, so a radix tree over the key bytes gives shallow, balanced lookups without rebalancing.
- **Lazy loading**: cells reference their children by Value ID, so a reader can traverse and load only the parts of a structure it needs.
- **Single file**: the whole store is one file, with data appended as it is written.

## Design principles

- **Write-once data**: a record's key, length and encoding are fixed once written.
- **Content addressing**: every key is a 32-byte identifier of the value it locates.
- **Append-only growth**: new records and index blocks are appended; existing content is not relocated.
- **Single writer, many readers**: one writer appends and updates pointers; readers follow pointers concurrently.
- **Few mutable bytes**: only index slots, record labels and header fields are rewritten in place (see [In-place updates](#in-place-updates)).

## Specification

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be interpreted as described in RFC 2119.

All multi-byte integers are **big-endian**. Offsets are absolute, unsigned byte positions within the file.

An implementation MAY support any subset of the versions. It MUST refuse to open a file whose version it does not support, and MUST NOT write to a file in a version other than the one in its header: a file changes version only by migration into a new file ([CAD049](../049_etch_gc/index.md)).

### Format probe

Every file begins with a 4-byte probe: the magic number `0xE7C6` (2 bytes) followed by the format version (2 bytes). In a version 3 file the second header copy, at offset `0x1000`, begins with the same probe.

A reader MUST determine the version as follows:

1. If the probe at offset 0 is `0xE7C6` with version 3, the file is version 3.
2. Otherwise, if the file extends to at least offset `0x1004` and the probe at `0x1000` is `0xE7C6` with version 3, the file is version 3 with a damaged first copy.
3. Otherwise, if the probe at offset 0 is `0xE7C6` with version 1 or 2, the file is that version.
4. Otherwise the file MUST be rejected: a magic number other than `0xE7C6` means the file is not an Etch file.

Rule 2 ensures that a damaged first copy cannot hide a valid second copy.

### File layout

A file consists of a header region, the **root index block** at a fixed offset, and then data records and child index blocks appended in any order as values are written:

| Version | Header region | Root index block |
|---------|---------------|------------------|
| 1 | bytes 0–43 | bytes 44 to 524,331 |
| 2 | bytes 0–63 | bytes 64 to 524,351 |
| 3 | header copy A at `0x0000`, copy B at `0x1000` | `0x2000` to `0x81FFF` |

The root index block has 65,536 slots of 8 bytes (524,288 bytes). It is created with the file and never moves.

In versions 2 and 3, every index block MUST start on an 8-byte boundary, so every slot is 8-byte aligned. In version 1 the root index block starts at byte 44, and child index blocks written by older implementations are not aligned, so a version 1 reader MUST NOT assume alignment. Data records are never aligned. Alignment padding carries no data, and readers MUST ignore it.

The **logical end** of the store is the database length (versions 1 and 2) or the selected header's `syncedFileEnd` (version 3). Bytes at or beyond the logical end are not part of the store. The physical file MAY be longer. A reader MUST treat a pointer whose target lies wholly or partly at or beyond the logical end as corruption.

### Version 1 and 2 header

| Offset | Size | Field | Description |
|--------|------|-------|-------------|
| 0 | 2 | Magic number | `0xE7C6` |
| 2 | 2 | Version | `1` or `2` |
| 4 | 8 | Database length | The logical end: the offset at which the next record or index block is appended |
| 12 | 32 | Root hash | Value ID of the root cell, or all zero when no root has been assigned |
| 44 | 20 | Reserved | Version 2 only: written as zero and ignored by readers |

An all-zero root hash means **no root has been assigned**. This is distinct from a stored nil root, which is recorded as the Value ID of nil.

On open, the writer resumes appending at the database length. The writer updates the database length and root hash in place, and makes them durable by forcing the file to storage. The header carries no check value and no record of an unfinished session. After a crash it may therefore be torn, or out of step with the body. A reader cannot detect this, beyond finding pointers that reach past the logical end.

### Version 3 header

The header occupies two **copies** of 4096 bytes each, at `0x0000` (copy A) and `0x1000` (copy B). They sit on separate 4 KiB pages, so one torn page cannot damage both. Each copy has this layout, with offsets relative to the start of the copy:

| Offset | Size | Field | Description |
|--------|------|-------|-------------|
| `0x000` | 2 | `magic` | `0xE7C6` |
| `0x002` | 2 | `fileVersion` | `3` |
| `0x004` | 2 | `cipherId` | File cipher ([Encryption](#encryption)); `0` means plaintext |
| `0x006` | 2 | `indexEncryption` | `0` plaintext index, `1` index encrypted with the file cipher |
| `0x008` | 8 | `generation` | Unsigned header-commit counter |
| `0x010` | 8 | `syncedFileEnd` | Logical end covered by this header |
| `0x018` | 8 | `indexStartOffset` | Always `0x2000` |
| `0x020` | 32 | `rootHash` | Value ID of the root cell, or all zero when no root has been assigned |
| `0x040` | 32 | `fileSalt` | Per-file random salt |
| `0x060` | 32 | `publicKeyHint` | Optional public key identifying the master key; all zero when unset |
| `0x080` | 8 | `closeState` | `0` `OPEN`, `1` `CLEAN_CLOSED` |
| `0x088` | 3928 | Reserved | Zero |
| `0xFE0` | 32 | `headerCheck` | Check value over bytes `0x000`–`0x087` |

The fields `cipherId`, `indexEncryption`, `indexStartOffset`, `fileSalt` and `publicKeyHint` are **immutable**: every copy ever written to a file has the same values. Changing any of them, or the master key, requires migration into a new file.

`headerCheck` covers exactly the 136-byte used prefix (`0x000` to `0x087`). For a plaintext file (`cipherId` 0) it is the SHA-256 digest of the prefix. For an encrypted file it is the HMAC-SHA-256 of the prefix under the header MAC key ([Key derivation](#key-derivation)), so it also verifies the key.

#### Valid copies

A copy is **valid** only if all of the following hold:

- it is exactly 4096 bytes, and begins with magic `0xE7C6` and version 3;
- `cipherId` is 0, 1 or 2;
- `indexEncryption` is 0 or 1, and is 0 when `cipherId` is 0;
- `indexStartOffset` is `0x2000`;
- `fileSalt` is not all zero;
- `syncedFileEnd` is at least `0x82000`, the end of the root index block;
- `closeState` is 0 or 1;
- every reserved byte is zero;
- `headerCheck` matches. An implementation SHOULD compare a keyed check in constant time.

A copy that fails any condition MUST be treated as absent.

#### Selecting a header

On open, a reader MUST validate both copies and then select one:

- If neither copy is valid, the open MUST fail. For an encrypted file this is also the result of a wrong key.
- If exactly one copy is valid, it is selected. The implementation SHOULD report the loss of redundancy.
- If both are valid, their immutable fields MUST agree, or the open MUST fail. The copy with the higher unsigned `generation` is selected. Two valid copies with the same generation MUST be byte-identical, or the open MUST fail.

The physical file MUST extend at least to the selected `syncedFileEnd`, or the open MUST fail. The selected `rootHash` is the file's **committed root**. An all-zero `rootHash` means no root has been assigned, as in versions 1 and 2. On a clean open the writer resumes appending at `syncedFileEnd`.

#### Committing a header

A **header commit** writes a complete new copy over the copy that was *not* selected, with `generation` one greater than the selected copy's, and then forces that copy to storage. A writer MUST NOT overwrite the selected copy. The writer MUST treat the new copy as selected only after the force succeeds, and MUST report a failed write or force. A copy whose force failed may still reach storage and be selected on a later open. The commit rules below make that safe.

A writer MUST NOT commit a header when the selected `generation` is 2<sup>64</sup>−1: such a file must be migrated before it can be written again.

#### Creation

To create a file, a writer MUST:

1. generate `fileSalt` from a cryptographically secure random source;
2. write the zeroed root index block (encrypted if `indexEncryption` is 1) and force it to storage;
3. write copy A with generation 0, then force it;
4. write copy B with generation 1, then force it.

Both copies are written with `closeState` `OPEN`, an all-zero `rootHash` and `syncedFileEnd` `0x82000`. A crash at any point during creation leaves either no valid copy or a valid copy that has [never been checkpointed](#clean-and-dirty-files).

### Clean and dirty files

Version 3 records whether the body can be trusted in `closeState`. This field is covered by `headerCheck`, so it changes only through a header commit.

- A file is **clean** when its selected header has `closeState` `CLEAN_CLOSED`. A clean header means the writer forced the body before committing that header, and made no change after it.
- A file is **dirty** when its selected header has `closeState` `OPEN`. Its index may not be consistent with its records.
- A dirty file has **never been checkpointed** when the selected `generation` is 0 or 1. Such a file is still in its creation state: it records no committed root, and no sync has ever covered its contents.

Versions 1 and 2 have no clean or dirty state.

A version 3 writer MUST maintain these states as follows:

1. **First change.** Before it first changes a clean file (appending a record or index block, writing a slot, updating a label, or changing the root), the writer MUST commit and force a header with `closeState` `OPEN`, the same `rootHash` and the same `syncedFileEnd`. It MUST NOT make the change until that force succeeds. Later changes need no further header commit.
2. **Sync.** A sync is the file's durability boundary. The writer excludes other writers and takes the root and append position at that moment. It then forces every change made to the body, and commits a header with that root, `syncedFileEnd` set to the append position, and `closeState` `CLEAN_CLOSED`. A sync of a clean file MAY do nothing.
3. **Close.** Closing a dirty file MUST perform a sync. If the sync fails, the file remains dirty.
4. **Read-only open.** Opening a file without changing it MUST NOT commit a header.

A change to the root becomes durable only at the next sync. Changes made after the last sync may survive a crash in any combination. The format does not guarantee rollback to the last sync, because index slots and labels are updated in place.

### Opening a dirty file

A normal open of a dirty version 3 file MUST fail. A dirty file MUST NOT become the base for further writes, because its index cannot be trusted.

An implementation MAY open a dirty file for read-only inspection or repair. Such an open MUST NOT modify the file. It MUST NOT commit a header, sync, truncate the file or adopt bytes beyond `syncedFileEnd`. It MUST treat every pointer, length and label as untrusted.

**Repair** reconstructs the store into a new file, leaving the source unchanged:

- A candidate record MUST be accepted only if it lies wholly within the physical file, its length is valid, its encoding is canonical [CAD003](../003_encoding/index.md), and its key equals the Value ID of its encoding.
- Source labels MUST be ignored: accepted records enter the new file with status *stored*.
- The new file's root MUST be set to the selected header's committed root, and only once every cell reachable from that root is present and valid. That tree is then recorded as *persisted*. Records found beyond `syncedFileEnd` MAY be copied, but MUST NOT supply a root.

### Keys and content addressing

Every key is exactly **32 bytes (256 bits)**. In normal use a key is the SHA3-256 Value ID of the stored cell's encoding, so a value is located by its own content hash. Etch does not interpret keys beyond using their bytes to navigate the index, and relies on their pseudo-random distribution for balance.

### Index blocks

The store is indexed by a **radix tree** over the key bytes. Each index block is a contiguous array of 8-byte **slots** (pointers). The number of slots, the radix, depends on the level in the tree, so that the most significant bytes fan out widely near the root and narrowly deeper down:

| Level | Slots | Key material used |
|-------|-------|-------------------|
| 0 | 65,536 | Bytes 0–1 (16 bits) |
| 1 | 256 | Byte 2 (8 bits) |
| 2–59 | 16 | Successive hex nibbles of bytes 3–31 (level 2 = high nibble of byte 3, level 3 = low nibble of byte 3, and so on) |

The root index block is level 0. To locate a key, a reader extracts the digit for the current level, reads that slot, and follows the pointer according to its type. The maximum depth is 60 levels, which exhausts all 32 key bytes.

### Slot and pointer encoding

Each slot is a big-endian **64-bit** value. A slot value of `0` means **empty**. Otherwise the top two bits give the pointer **type** and the low 62 bits give the absolute file offset of the target:

| Top 2 bits | Type | Target |
|------------|------|--------|
| `00` | Data pointer | A data record |
| `01` | Index pointer | A child index block (next level) |
| `10` | Chain start | A data record that begins a chained entry list |
| `11` | Chain continuation | A data record continuing a chained entry list |

A writer MUST write a record or index block completely before publishing a pointer to it, and MUST publish each pointer with a single 8-byte write. A reader therefore sees either the old slot value or the new one.

### Data records

A data record stores one cell:

| Size | Field | Description |
|------|-------|-------------|
| 32 | Key | The cell's Value ID |
| 1 | Flags | Persistence status and reference flags ([Record flags](#record-flags)) |
| 8 | Memory size | The cell's memory size ([CAD006](../006_memory/index.md)), or `0` if not recorded |
| 2 | Length | Length `N` of the encoding, a positive big-endian integer no greater than the CAD003 maximum of 16,383 |
| N | Encoding | The canonical [CAD003](../003_encoding/index.md) encoding of the cell |

The flags byte and the memory size together form the record's 9-byte **label**, the only part of a record that may change after it is written.

### Record flags

The flags byte holds the entry's persistence status ([CAD048](../048_stores/index.md)) in its low four bits, and four reference flags in its high bits:

| Bits | Mask | Meaning |
|------|------|---------|
| 0–3 | `0x0F` | Status: `1` stored, `3` persisted, `4` announced |
| 4 | `0x10` | The value is known to be embedded ([CAD003](../003_encoding/index.md)) |
| 5 | `0x20` | The value is known not to be embedded |
| 6 | `0x40` | The value has been checked and found valid, for example its signature |
| 7 | `0x80` | The value has been checked and found invalid, for example a bad signature |

A writer MUST record a status of at least *stored*, so status 0 (*unknown*) never appears in a record. Status values 2 and 5–15 are reserved, and a writer MUST NOT record them.

A reader that finds a reserved status MUST read the record's whole label as flags `0x01` (status *stored*, bits 4–7 clear) and memory size `0`. Such a label did not come from a conforming writer, so a reader relies on none of its claims. Status *stored* claims only that the record is present.

The memory size is `0` until the record first reaches *persisted* or higher. The writer then records the cell's memory size, and MUST NOT change it afterwards.

### Collision handling and chaining

When two distinct keys resolve to the same slot at some level, Etch first tries to store the newcomer in an **adjacent empty slot**, forming a short **chain**. The original slot is marked as a chain start (`10`), and each continuation is marked as a chain continuation (`11`). A lookup that lands on a chain start scans forward through the continuation slots, comparing keys.

When a chain cannot be extended because the neighbouring slots are occupied by unrelated data, it is **collapsed** into a new child index block at the next level. The colliding records are re-inserted one level deeper, and the slot becomes an index pointer (`01`). Deeper blocks are therefore created only when needed, and every chain scan stays short.

Each step keeps the index valid for readers:

- To start a chain, the writer appends the new record, changes the original slot to a chain start, and then publishes the continuation.
- To collapse a chain, the writer builds the complete child block, repoints the parent slot to it, and only then clears the old continuation slots. A reader that started from the old chain start MUST re-read that slot before reporting a key as missing.

### In-place updates

Once a record is written, its **key, length and encoding never change**. This is what makes the store content-addressable.

Only these bytes are rewritten in place:

- **Index slots**, as pointers are published, chains are built and chains are collapsed.
- **Record labels.** A label update MUST be a merge with the existing label as a reader reads it ([Record flags](#record-flags)): the new status is the higher of the existing and requested statuses, and each of bits 4–7 is the OR of the existing and requested bits. The writer writes the whole merged label, so a reserved label is replaced: its flags by the requested flags, and its memory size by `0` or, at *persisted* or higher, the cell's memory size. As a reader reads them, a status never decreases and a flag bit, once set, is never cleared. Because merges are monotonic and never touch the encoding, a reader always sees a consistent record.
- **The version 1 or 2 header**: the database length and root hash.
- **Version 3 header copies**, only through [header commits](#committing-a-header).

### Encryption

Version 3 can encrypt the body of a file. Versions 1 and 2 have no encryption.

The cipher is chosen by `cipherId`:

| `cipherId` | Cipher |
|------------|--------|
| `0` | None (plaintext) |
| `1` | AES-256 in counter mode |
| `2` | ChaCha20 ([RFC 8439](https://www.rfc-editor.org/rfc/rfc8439)) |

When `cipherId` is not 0, every byte of every data record (key, label, length and encoding) is encrypted. When `indexEncryption` is 1, every byte of every index block, including the root index block, is encrypted too. The header copies are always plaintext, so a reader can identify the format and the key needed before decrypting anything.

Encryption preserves offsets and lengths, and transforms each byte independently of its neighbours. A reader can therefore decrypt any range of the file, including a single slot, without decrypting what comes before it.

#### Master key

An encrypted file is opened with a 32-byte **master key** supplied by the application. How the application obtains it is outside this format. `publicKeyHint` MAY name a public key that helps the application find the right secret. It is never used in key derivation, and MUST NOT be trusted until the selected copy's `headerCheck` has verified.

An application that derives the master key from a 32-byte high-entropy secret, such as an Ed25519 seed, SHOULD use this derivation so that other implementations can open its files:

```text
masterKey = HKDF-SHA-256(salt = none, IKM = secret, info = "convex-etch-master-key-v1", L = 32)
```

A master key derived from a passphrase MUST first pass through a password-hardening function, because `headerCheck` allows offline guessing.

#### Key derivation

Two 32-byte file keys are derived from the master key with HKDF-SHA-256 ([RFC 5869](https://www.rfc-editor.org/rfc/rfc5869)), using `fileSalt` as the salt:

```text
fileCipherKey = HKDF-SHA-256(salt = fileSalt, IKM = masterKey, info = "convex-etch-v3-file-cipher", L = 32)
headerMacKey  = HKDF-SHA-256(salt = fileSalt, IKM = masterKey, info = "convex-etch-v3-header-mac",  L = 32)
```

The `info` strings are ASCII without a terminator. `fileCipherKey` encrypts both data and index. `headerMacKey` is used only for `headerCheck`.

#### Keystream

Each encrypted byte at absolute file offset `p` is XORed with keystream byte `K(p)`. With cipher block size `B`:

```text
locator = I2OSP(floor(p / B), 16)      // the block number as a 16-byte unsigned big-endian integer
K(p)    = byte (p mod B) of block(locator)
```

- **AES-256** (`B` = 16): `block(locator)` is the AES-256 encryption of `locator` under `fileCipherKey`.
- **ChaCha20** (`B` = 64): `block(locator)` is the output of the RFC 8439 ChaCha20 block function, with key `fileCipherKey`, nonce equal to bytes 0–11 of `locator`, and block counter equal to bytes 12–15 of `locator` read as an unsigned big-endian integer.

Each block number therefore has its own keystream block, and the ChaCha20 nonce advances every 2<sup>32</sup> blocks (256 GiB). Because version 3 slots are 8-byte aligned, a slot never crosses a block boundary.

#### File salts

A writer MUST NOT write a byte at an offset that already holds encrypted content under the same key and salt, except when rewriting an index slot or a label in place. Two files with the same salt and master key MUST NOT be written independently: their writes would reuse keystream. A byte-for-byte copy of a file keeps its salt, and so MUST NOT be written while the original is still in use. Every new file, including a garbage-collection target, migration destination or exported checkpoint, MUST get a fresh salt.

### Security considerations

- **Plaintext headers.** The SHA-256 `headerCheck` of a plaintext file detects tearing and accidental damage. It does not protect against deliberate modification.
- **No authentication of the body.** Encryption is an unauthenticated XOR overlay, so anyone who can write the file can flip chosen bits. A reader that checks each key against the hash of its encoding detects a changed value, but labels and index pointers are not protected. An implementation that relies on stored status or signature flags trusts the file's integrity.
- **Index and label confidentiality.** A plaintext index reveals the file's offsets and tree shape. An encrypted index hides them from a single copy only. Slots and labels are rewritten at fixed offsets with the same keystream, so two copies of the file reveal the XOR of old and new values, and a slot known to be empty reveals its keystream.
- **Rollback.** The format cannot detect replacement of a file with an older copy of itself. That requires trusted state outside the file.
- **Linkability.** A non-zero `publicKeyHint` makes every copy of the file linkable to that key. Applications that need privacy SHOULD leave it zero.

## Reference implementation

The reference implementation is in the `convex.etch` package of the Convex `convex-core` module (Java). `Etch` reads and writes the file format, and `EtchStore` binds it to the [CAD048](../048_stores/index.md) store abstraction. `EtchConfig` selects the version and cipher of new files. `EtchV3Header` implements the version 3 header, and `EtchKeyDerivation` the key derivations. `EtchRebuilder` repairs dirty files, and `EtchVerifier` validates a file offline.

The reference implementation does not yet follow the rule for reserved status values in [Record flags](#record-flags): it compares a recorded status as a plain number and merges labels byte for byte.

The design of version 3, including the rationale for its durability and encryption choices, is described in `convex-core/docs/ETCHv3.md` in the Convex repository. Class-level detail is in the Javadoc.

## See also

- [CAD002: CVM Values](../002_values/index.md) — Cells and references stored by Etch
- [CAD003: Encoding Format](../003_encoding/index.md) — Value IDs and the cell encodings stored in data records
- [CAD006: Memory Accounting](../006_memory/index.md) — The memory size recorded in each data record
- [CAD048: Lattice Stores](../048_stores/index.md) — The store abstraction and persistence status
- [CAD049: Etch Garbage Collection](../049_etch_gc/index.md) — Collection, migration and recovery of Etch files
- [CAD052: Encryption](../052_encryption/index.md) — Message-level encryption, distinct from this storage overlay
