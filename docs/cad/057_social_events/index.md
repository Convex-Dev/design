---
sidebar_position: 57
---

# CAD057: Social events

**Early draft. No data definitions or structures have been finalised.**

This proposal explores how feeds, rooms and other collections could index
the same independently verifiable event. For example, a reply could link to
an earlier post and appear in both a room and its author's feed.

One candidate for a 24-byte event ID places a one-byte type tag after a
six-byte timestamp, followed by one reserved byte and the first 16 bytes
of the signed event's hash. An index ordered by this ID keeps time ranges
contiguous. Readers can check the type from the key, but events of one
type can be scattered across the index.
