---
title: Peer Container
sidebar_position: 7
---

# Peer Container

Convex peers are packaged as a Docker image, [`convexlive/convex`](https://hub.docker.com/r/convexlive/convex).

![Docker Peer Container](peer-container.png)

To start a temporary test network, with its REST API on port 8080:

```bash
docker run --rm -p 8080:8080 --entrypoint java convexlive/convex -jar convex.jar local start
```

To run a peer that joins a network and keeps its key and data, follow the [Docker deployment](../../tutorial/peer-operations/docker-deployment.md) guide.

The container uses two ports:

- `8080` for the REST API
- `18888` for the Convex peer protocol, used by other peers and binary clients

The container serves plain HTTP. For HTTPS, which you should use for any public REST API, put a reverse proxy in front of it.

## Keys

Each peer needs a peer key, which is an Ed25519 key pair. The public key identifies the peer on the network, and the private key signs what it sends to other peers.

Don't add the peer's controller key to the container. That key controls the peer's stake, so anyone who compromised the container could take the stake too. Sign controller transactions on a separate machine.
