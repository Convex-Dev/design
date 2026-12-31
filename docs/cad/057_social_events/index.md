---
sidebar_position: 57
---

# CAD057: Social events

**Early draft. No data definitions or structures have been finalised.**

This proposal explores how feeds, rooms and other collections could index
the same independently verifiable event. For example, a reply could link to
an earlier post and appear in both a room and its author's feed.

The proposed 24-byte event ID starts with a six-byte timestamp, followed
by the first 16 bytes of the signed event's hash and two classification
bytes. Their meaning remains open. An index ordered by this ID keeps time
ranges contiguous and sorts events from the same millisecond by hash
prefix. Events of one type can be scattered across the index.

**Design note.** The final 12 bits of the proposed ID determine the last
two Base64 characters. Choosing those bits could give event types
recognisable suffixes.
