---
sidebar_position: 4
---

# Docker deployment

Run Convex from the [`convexlive/convex`](https://hub.docker.com/r/convexlive/convex) image: a throwaway test network in one command, or a peer that keeps its keys and data in a volume.

You need Docker with Compose v2 (the `docker compose` command). The image is built for `linux/amd64`.

:::note Image versions
Docker images are published separately from Convex releases, so `latest` can be older than the [latest release](https://github.com/Convex-Dev/convex/releases). See the [available tags](https://hub.docker.com/r/convexlive/convex/tags), and check what you have with:

```bash
docker run --rm --entrypoint java convexlive/convex -jar convex.jar --version
```
:::

## Run a local test network

```bash
docker run --rm --name convex-local -p 8080:8080 --entrypoint java convexlive/convex -jar convex.jar local start
```

This starts three peers in one container, with the REST API on port 8080. In another terminal:

```bash
curl http://localhost:8080/api/v1/query -H "Content-Type: application/json" -d '{"source":"(+ 1 2)"}'
```

The response includes `"value": 3`. Press Ctrl+C, or run `docker stop convex-local`, to stop the network. Nothing is saved.

The `--entrypoint` option is needed because the image runs `convex peer start` by default, and that command needs a peer key. Without one, the container exits with `No peers configured in Etch store`.

## Run a peer

These steps run a peer that joins an existing network and keeps its key and data when the container is replaced.

### 1. Create the Compose file

Save this as `compose.yml`:

```yaml
services:
  peer:
    image: convexlive/convex:latest
    command: --peer-key ${PEER_KEY} --host peer.convex.live --url ${PEER_URL} --no-tray -n
    ports:
      - "18888:18888"            # peer protocol
      - "127.0.0.1:8080:8080"    # REST API, this machine only
    environment:
      CONVEX_KEYSTORE: /etc/convex/keystore/keystore.pfx
      CONVEX_ETCH_FILE: /etc/convex/keystore/etch.db
      CONVEX_KEY_PASSWORD: ${PEER_KEY_PASSWORD}
      CONVEX_PEER_KEY_PASSWORD: ${PEER_KEY_PASSWORD}
      JAVA_TOOL_OPTIONS: -Xmx4g
    volumes:
      - convex-data:/etc/convex/keystore
    restart: unless-stopped

volumes:
  convex-data:
    name: convex-data
```

The `command` line holds options for `convex peer start`. `--host` names a peer of the network to join. The volume is mounted at `/etc/convex/keystore` because the container's non-root user can write there.

Next to it, save a file called `.env`, and keep it private:

```bash
PEER_KEY=
PEER_URL=<your-peer.example.com>:18888
PEER_KEY_PASSWORD=<a-strong-password>
```

### 2. Generate the peer key

```bash
docker compose run --rm --entrypoint "java -jar convex.jar" peer key generate --type random -n
```

This prints `Generated key pair with public key:` and the new key. Set `PEER_KEY` in `.env` to that key, starting with `0x`. The private key stays in the volume, encrypted with your password.

Keep the key of the account that controls the peer's stake somewhere else. The container doesn't need it, and anyone who breaks into the container could take it.

### 3. Start the peer

```bash
docker compose up -d
docker compose logs -f peer
```

Wait for `Peer started`, then check it:

```bash
curl http://localhost:8080/api/v1/status
```

`peer` should be your public key, and `genesis` should match the network you joined.

The peer follows the network without a stake. To take part in consensus, stake it as described in [Peer staking](./staking.md), using the same public key and URL.

:::caution Match the network's version
A Convex release can change how transactions execute, so a peer must run a version compatible with the rest of its network. Check the image version above and the [changelog](https://github.com/Convex-Dev/convex/blob/master/CHANGELOG.md) before you stake a peer. For a real network, name an exact tag in `compose.yml` instead of `latest`.
:::

## Back up and upgrade

Stop the peer first, so that the copy is consistent:

```bash
docker compose down
docker run --rm -v convex-data:/data -v "${PWD}:/backup" alpine tar czf /backup/convex-data.tgz -C /data .
```

The archive contains the encrypted peer key as well as the peer's data, so store it safely. To upgrade, change the image tag if you use one, then:

```bash
docker compose pull
docker compose up -d
```

`docker compose down` keeps the volume. `docker compose down -v` deletes it, including the peer key.

## Troubleshooting

| Message or symptom | Cause |
|---|---|
| `No peers configured in Etch store` | No `--peer-key` was given. For a test network, use the `local start` command above. |
| `Peer key not found in keystore` | `PEER_KEY` doesn't match a key in the volume. List them with `docker compose run --rm --entrypoint "java -jar convex.jar" peer key list`. |
| `port is already allocated` | Something else uses the port. Change the first number, for example `-p 8081:8080`. |

## Next steps

- [Peer staking](./staking.md): stake and register your peer
- [Security](./security.md): protect the host and the peer key
- [Troubleshooting](./troubleshooting.md): diagnose a running peer
