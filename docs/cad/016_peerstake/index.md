# CAD016: Peer Staking

## Overview

Staking is the process by which peers in the network and other participants lock up economic value (stake) to support the security of the network and earn economic rewards from participating in the CPoS consensus.

Peers must place a peer stake to participate in consensus. This is at risk if the Peer provably misbehaves, and may be lost through a process of Slashing, but is safe as long as the Peer continues to operate correctly and securely.

Other participants may also place a delegated stake on a peer they wish to vouch for. It is in the interests of large coin holders to support the security of the Network by placing stake on good peer operators that they trust, as well as to earn additional rewards on their holdings.

The total Stake of a seer determines its voting weight in the CPoS consensus algorithm.

## Meaning of Stake

Stake involves taking a risk and performing useful work for the network to earn rewards.

A peer operator that stakes on its own peer ("peer stake") is warranting that it has **fully secured its peer key used for operational participation in consensus**. The work they do is ensuring this peer is properly managed, secured and maintains network consensus correctly. It may lose its stake if this key is compromised (typically this would mean that the peer server is itself compromised). It may also lose its stake if the controller account is compromised.

Delegated stakers are warranting that they **trust the peer operator to maintain consensus and earn rewards while properly protecting the peer controller account**. The work they do is in evaluating peer operators and betting their coins that the peer operators performs their role honestly and effectively. Their delegated stake is not at risk if the peer itself is compromised or crashes, but *is* at risk if the controller account is compromised.

It should be observed that the most important thing from a security perspective is the private key used to control the peer controller account: all stake is at risk if this is lost. For this reason it is STRONGLY RECOMMENDED that important peer controller keys are kept secure in offline storage / air-gapped systems. This is a good incentive since the network as a whole could go offline if sufficient numbers of peers are simultaneously compromised.

## Rewards

Stakers are rewarded with a share of Convex Coins earned from:
- Transaction fees executed on the network affecting the CVM global stake
- Reward Pools build up over time set by the Convex Foundation

### Transaction fee handling

Transaction fees are accumulated for all transactions executed within a complete block submitted by a peer.

When a block of transactions is successfully executed:
- 50% are given to the peer and its stakers immediately
- The remainder is added to the common reward pool 

### Reward pool distribution

Rewards are delivered from the reward pools based on peer stake and active time elapsed.

Active time elapsed is calculated when a block is successfully executed in consensus for a given peer. Active time is calculated as:
- The difference between the timestamp of CVM state for this Block and the last such timestamp for the same peer
- Subject to a maximum of 6000ms * total coin supply / total peer stake

i.e. if the peer's total stake is 1% of the coin supply, it must submit a block at least once every ten minutes to maintain 100% active time. This mechanism is designed to ensure that peers must participate regularly and correctly in order to obtain full rewards.

### Proposed reward formula

> **Status: proposal.** This section is proposed for protocol version 1 and is not yet implemented. Current networks do not pay rewards from the reward pool: the pool accumulates. The values of `τ`, `T` and `k` are not yet fixed. When adopted, this section replaces the active time rule in "Reward pool distribution" above and the division of rewards in "Staking split" below.

When a block submitted by a peer is executed in consensus, the peer receives a reward from the reward pool:

```
reward = pool * e * τ * s / (T * (e * s + τ * S))
```

where:

- `pool` is the balance of the reward pool when the block is executed
- `e` is the active time elapsed: the difference between the timestamp of CVM state for this block and the last such timestamp for the same peer
- `s` is the reward stake of the peer, defined under "Reward stake" below
- `S` is the total reward stake of all peers
- `τ` is a time constant that sets how quickly a peer loses reward by waiting
- `T` is the release period of the reward pool, which MUST be greater than `τ`

The reward MUST be calculated in integer arithmetic and rounded down, so that every peer computes the same value.

A peer that submits blocks frequently receives `pool * (s / S) * (e / T)`: its share of total reward stake, applied to a pool that is released over the period `T`. A peer that waits longer receives a smaller proportion of that amount, given by its reward efficiency:

```
efficiency = 1 / (1 + (s / S) * e / τ)
```

Efficiency falls smoothly as `e` grows. There is no fixed window and no point at which the reward stops. Efficiency depends on stake share multiplied by time, so a peer that holds a larger share of the stake must submit blocks more often to keep the same efficiency. A single reward never exceeds `pool * τ / T`, so the pool cannot be overdrawn.

For example, with `τ` set to one hour:

| Time since last block | 1% of total reward stake | 10% | 50% |
| --- | --- | --- | --- |
| 10 minutes | 99.8% | 98.4% | 92.3% |
| 1 hour | 99.0% | 90.9% | 66.7% |
| 1 day | 80.6% | 29.4% | 7.7% |
| 1 week | 37.3% | 5.6% | 1.2% |

#### Constant cost per block

The calculation uses only the reward pool balance, the total reward stake, and the reward stake and timestamp of the peer that submitted the block. Its cost does not depend on the number of peers. To make this possible, the CVM state MUST hold the total reward stake of all peers as a single value, updated whenever the stake of any peer changes.

#### Incentives

Each block has a cost to the peer that submits it and to the network that processes it. The formula balances that cost against the reward, so that peers have a reason to participate regularly without submitting blocks only to claim rewards.

Suppose a block costs a peer `c`, and the pool releases value at a rate `F = pool / T`. A peer that chooses the interval between its blocks to maximise reward less block cost behaves as follows:

- Its best block rate is proportional to its share of stake, so peers with more stake submit a larger share of the blocks.
- The total rate of blocks submitted for rewards across all peers is `sqrt(F / (τ * c)) - 1 / τ`. This does not depend on the number of peers or on how stake is divided between them, and it grows only with the square root of the value released.
- Every peer reaches the same efficiency, `1 - sqrt(c / (F * τ))`.
- If `F * τ` is less than `c`, no peer gains by submitting a block only for the reward. On a quiet network a peer can wait, at a small cost in efficiency, until it has transactions to submit.

A longer `τ` reduces the number of blocks submitted for rewards.

#### Stake changes

A peer SHOULD NOT gain by changing its stake shortly before submitting a block. The proposed rule is that when the stake of a peer changes by a factor `f`, whether up or down, its active time elapsed is divided by `f` (taking `f` as greater than or equal to 1). A peer that doubles its stake keeps the reward it had accrued and gains nothing extra. A peer that halves its stake loses three quarters of it. Stable stakes are therefore rewarded.

#### Reward stake

Rewards are calculated on reward stake, which gives full weight to the stake a peer places on itself and a decreasing weight to delegated stake as it accumulates. For a peer with its own stake `P` and delegated stake `D`:

```
delegated reward stake = D * k * P / (D + k * P)
reward stake           = P + delegated reward stake
```

where `k` is a constant. The first unit of delegated stake counts in full. Each further unit counts for less, and the delegated reward stake never exceeds `k` times the stake of the peer itself. For example, with `k` set to 10:

| Delegated stake relative to the peer's own stake | Weight of each unit of delegated stake |
| --- | --- |
| Equal | 0.91 |
| 5 times | 0.67 |
| 10 times | 0.50 |
| 50 times | 0.17 |
| 100 times | 0.09 |

The reward stake of a peer is the value `s` in the reward formula. Each reward is divided in the same proportions: the peer receives `P / s` of it, and the delegated stakers share the remainder according to their relative stake.

This has three intended effects:

- A peer operator earns more by staking on the peer than by delegating the same coins to it, so a peer cannot hold a token stake of its own and rely on delegated stake for its rewards.
- A delegated staker earns more on a well run peer with little delegated stake than on one that already has a large amount, which spreads delegated stake across peers.
- A holder of a large stake eventually earns more by operating a peer than by adding further delegated stake to an existing one.

Reward stake applies to rewards only. Stake weight in consensus is unchanged: it remains the effective stake defined in [CAD051](../051_cpos/index.md), in which delegated stake counts in full.

#### Open questions

- The values of `τ`, `T` and `k`.
- Whether the stake change rule applies to the total stake of a peer or only to the peer's own stake. Any account can change its delegated stake on a peer, so a rule based on total stake lets a third party reduce the active time of a peer.
- How the active time elapsed is recorded. The existing peer timestamp is also used for stake decay, so the stake change rule needs a separate value.

### Staking split

When rewards are given to a peer, they are divided as follows:
- The total reward is divided over all Peers according to Peer Stake
- For each Peer:
  - 50% is allocated to the Peer itself (added to peer stake)
  - 50% is divided across delegated stakers on the peer (according to their relative stake)
  - If there are no delegated stakers, the full reward goes to the Peer

## Stake pools

It is possible to establish a stake pool where an actor places stake on behalf of others.

Examples:
- A public stake pool which issues a token that entitles stake pool members to a share of returns gained from peer rewards
- A private stake pool run by a large peer operator to manage stake across its own peers
- A charitable stake pool which distributes returns to good causes

Stake pools are made possible by peer staking and CVM actor code, but are outside the scope of CAD016. Innovation is encouraged in designing effective stake pool implementations.
  
## Effective stake decay

Peer stakes are temporarily discounted if the peer is inactive. This enables the network to progress even in the event of major peers going offline for an amount of time.

Stake decay occurs at the following rate by default:
- 3 minutes grace period with no decay
- A fall by a factor of `1/e` every 5 minutes thereafter

Stake decay does not effect the actual peer's stake, but does affect:
- The effectiveness and voting weight of the stake in consensus
- The ability of other network participants to evict the peer

## Slashing

Slashing is the penalisation of peers for bad behaviour. Any slashing will result in a deduction of stake, which will be transferred to the overall peer reward pool for properly behaving peers to collect in the future.

There will be **no stake slashing in Protonet**, although stake decay is active so inactive or misbehaving peers will become quickly irrelevant to consensus (and probably be evicted).

Slashing conditions for main network will be evaluated during Protonet phase. Questions to be considered:
- Under what conditions might slashing occur?
- Is delegated stake subject to slashing or not?

## Changing Peer Stake

Peer operators may add or remove peer stake from their owns peers with the following command:

```clojure
;; note: stake is denominated in coppers
(set-peer-stake 0x42272E789B7a3D57f8267c15c2d9B8BeD9b0E2035b3a8AE9A0eb9A024B7FADe5 10000000000000)
```

Removing all peer stake can be done by setting stake to `0`, though typically it is better to use the `evict-peer` command to remove the peer record entirely and get a memory refund.

## Changing Delegated Stake

Changing delegated stake on any peer can be done with the `set-stake` command:

```clojure
;; note: stake is denominated in coppers
(set-stake 0x42272E789B7a3D57f8267c15c2d9B8BeD9b0E2035b3a8AE9A0eb9A024B7FADe5 10000000000000)
```

## Peer Eviction

Peers can be evicted from the global state in two situations:
- The peer's effective stake is less than the minimum effective stake (currently 1000 Convex Gold)
- The peer controller can always evict its own peer(s)

```clojure
(evict-peer 0x42272E789B7a3D57f8267c15c2d9B8BeD9b0E2035b3a8AE9A0eb9A024B7FADe5)
```

When evicted:
- The peer's stake is returned to the controller account
- Any delegated stakes are returned to the staking accounts
- The peer record is removed from the Global State

There is an incentive to evict peers because deletion of the peer record will result in a memory refund to the account that performs the `evict-peer` operation. Anyone can do this for insufficiently staked peers and it reduces the CVM state size, so it is good for the ecosystem!
