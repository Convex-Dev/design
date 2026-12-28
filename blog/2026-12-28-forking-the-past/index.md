---
slug: forking-the-past
title: "Forking the past"
authors: [convex]
tags: [convex, lattice, dlfs, java, data-structures]
description: "Rewind a space mission, fork its flight log and fly to Venus. A runnable Java example of whole-application history on the Convex Data Lattice."
---

We landed on the Moon with 90 units of fuel. By the time we reached Ceres we
had 35 left. Restore just the flight log and our last recorded stop is
the Moon. The fuel gauge still reads 35.

We'd quite like the other 55 back.

<!-- truncate -->

Convex **0.8.21-SNAPSHOT** includes an experimental `History` component.
You choose how much of your application to record. We chose the whole
mission. That gives us enough information to go back to the Moon and
fly to Venus while the original ship stays on Ceres.

## Fly the mission

You'll need JDK 21 or later and the [Convex source](https://github.com/Convex-Dev/convex)
with the [time machine example](https://github.com/Convex-Dev/convex/blob/60a9ba4ebbce9e68d4f77b2aa4e06f8b4a7d4318/convex-core/src/test/java/convex/lattice/app/TimeMachineExample.java).
We ran this at revision `60a9ba4eb`.
Everything runs in memory. Each run starts with a fresh ship.

Run `convex.lattice.app.TimeMachineExample` from the `convex-core` test
sources in your IDE, or use the Maven wrapper from the repository root.
On Windows, replace `./mvnw` with `.\mvnw.cmd`.

```sh
./mvnw -q -pl convex-core test-compile org.codehaus.mojo:exec-maven-plugin:3.6.3:java "-Dexec.classpathScope=test" "-Dexec.mainClass=convex.lattice.app.TimeMachineExample"
```

```text
               Day   Fuel   Saves   Root hash    /flight.txt
Launch           0    100       1   c9cb621cff   Earth
Landing          5     90       2   3ce4299756   Earth -> Moon
Landing         12     65       3   a94684fc74   Earth -> Moon -> Mars
Landing         20     35       4   4c5816ee3d   Earth -> Moon -> Mars -> Ceres

Rewind to day 7 and take a different route.
Last save        5     90       2   3ce4299756   Earth -> Moon
New route       21     70       3   6222ac16cb   Earth -> Moon -> Venus
Original        20     35       4   4c5816ee3d   Earth -> Moon -> Mars -> Ceres

Try another day and destination, e.g. 14 Europa
```

Look at the root hash on day 5. Its first ten digits, `3ce4299756`, turn
up again when we ask for day 7. There was no landing on day 7. The most
recent checkpoint by then was the Moon, and we recovered the exact application
value we had there. The test compares the full hashes.

## The flight log and the fuel gauge

The pilot keeps the route in `/flight.txt` in the
[Data Lattice File System (DLFS)](/docs/cad/dlfs). The fuel gauge is an
integer in the application. Both live under the same `:state` key.

A flight is one [lattice transaction](/docs/cad/lattice_apps). On a private
draft the mission sets the day, deducts the fuel and writes the file.
Then it appends the resulting state to `:history` and commits the draft.

You can see why that matters by trying to land on day 4 after landing
on day 5. The history checks the timestamp at the very end, when the draft
has already spent the fuel and changed the file. It refuses the checkpoint.
Back on the Moon, the tank still holds 90 units and the log still ends at
the Moon.

## One vector, two routes

There's a small puzzle here. On day 5 the application could already
look back at launch. To recreate the whole application on day 5, we need
to give it that ability too.

We could save the entire root at each landing. Each entry would then
contain a history whose entries contained earlier histories. Even with
shared data we'd add another level of nesting on every flight.

The mission keeps one flat vector. Here each place name stands for the
immutable state of the mission when it arrived.

```text
                   :state     :history
Original           Ceres      [Earth Moon Mars Ceres]
Rewind to day 7    Moon       [Earth Moon]
New route          Venus      [Earth Moon Venus]
```

Each state contains the directory tree. Unchanged parts of the tree can
be shared. The two routes also share the Earth and Moon states.

The key observation is that **the history we need is already the beginning
of the vector we have**. The mission calls `history.prefixAsOf(day)` to
get that prefix. A binary search finds the last checkpoint at or before
the requested day. If we land twice on the same day, both landings make
it into the prefix. Its last entry supplies `:state`. The prefix itself
supplies `:history`.

That's enough to reconstruct both fields of the original root. It also
explains why the hash came out the same.

## Take the other turn

The mission binds the reconstructed root to an immutable
[cursor](/docs/cad/cursors), a handle to a value. We can read the old
flight log through the usual file system operations. Calling
`mission.asOf(7).fork()` gives us a writable copy with its own timeline.
We can spend 20 units flying to Venus. Trying to sync those changes back
into the read-only Moon checkpoint fails.

The choice of what to put in the application matters. We can rewind
the fuel gauge because it's an integer in the lattice. If the flight
had fired a real thruster, we'd have a rather different problem.

## Read a file you deleted yesterday

For a smaller experiment, replace the body of `main` in
`TimeMachineExample.java` with this adaptation of the
[deleted file test](https://github.com/Convex-Dev/convex/blob/60a9ba4ebbce9e68d4f77b2aa4e06f8b4a7d4318/convex-core/src/test/java/convex/lattice/app/TimeMachineTest.java).

```java
var mission = launch();
var orders = Strings.create("Look for ice").toBlob();
mission.checkpoint(1, m -> m.files().resolve("orders.txt").setData(orders));
mission.checkpoint(2, m -> m.files().resolve("orders.txt").delete());

var yesterday = mission.asOf(1);
System.out.println(Strings.create(yesterday.files().resolve("orders.txt").data()));
System.out.println(mission.files().resolve("orders.txt").exists());
```

```text
Look for ice
false
```

The first line is yesterday's order. The second tells us the file is still
absent today. We can inspect the old orders without restoring them to the
directory the crew is using.

To try a different flight with the original example, add
`"-Dexec.args=14 Europa"` to the Maven command. This time you'll
set out from Mars. See if you can work out which root hash will repeat
before you run it.
