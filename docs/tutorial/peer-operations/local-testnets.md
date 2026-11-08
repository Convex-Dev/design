---
sidebar_position: 6
---

# Local Testnets

Run a local Convex testnet for development and testing.

## Overview

Local testnets provide:
- **Fastest development** - No network latency
- **Full control** - Configure as needed
- **Free funds** - Create accounts at will
- **Privacy** - No external exposure
- **Offline work** - No internet required

## Options

Choose the method that best fits your workflow:

| Method | Best For | Setup Time | Complexity |
|--------|----------|------------|------------|
| **[JVM Direct](#jvm-direct)** | Unit tests, library integration | Instant | Low |
| **[Convex Desktop](#convex-desktop)** | Interactive development, GUI | 1 minute | Low |
| **[CLI](#cli-peer)** | Scripts, automation | 1 minute | Low |
| **[Docker](#docker-peer)** | Consistent environment, CI/CD | 2 minutes | Medium |

## JVM Direct

Launch a peer directly in your JVM process - fastest option for testing.

### Use Cases

- Unit tests
- Integration tests
- Library development
- Quick experiments

### Quick Start

**Java**:
```java
import convex.peer.API;
import convex.peer.Server;
import convex.api.Convex;
import convex.core.Result;
import convex.core.crypto.AKeyPair;
import convex.core.cvm.Address;

public class LocalTestnetExample {
    public static void main(String[] args) throws Exception {
        // Launch local peer
        Server server = API.launchPeer();

        try {
            // Connect as the peer's controller account, which holds the genesis coins
            Convex convex = Convex.connect(server, server.getPeerController(), server.getKeyPair());

            // Create a test account
            AKeyPair keyPair = AKeyPair.generate();
            Address address = convex.createAccountSync(keyPair.getAccountKey());

            // Fund it (no faucet needed, you control the peer!) and switch to it
            convex.transfer(address, 1_000_000_000L).get();
            convex.setAddress(address);
            convex.setKeyPair(keyPair);

            // Use for testing
            Result result = convex.transact("(def test-value 42)").get();
            System.out.println("Result: " + result.getValue());

        } finally {
            // Clean shutdown
            server.shutdown();
        }
    }
}
```

### JUnit Test Example

```java
import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.*;

import convex.api.Convex;
import convex.core.Result;
import convex.core.crypto.AKeyPair;
import convex.core.cvm.Address;
import convex.core.data.prim.CVMLong;
import convex.peer.API;
import convex.peer.Server;

class MyConvexTest {
    private static Server server;
    private Convex convex;

    @BeforeAll
    static void startPeer() throws Exception {
        server = API.launchPeer();
    }

    @BeforeEach
    void connect() throws Exception {
        // Connect as the controller first: creating an account is a signed transaction
        convex = Convex.connect(server, server.getPeerController(), server.getKeyPair());

        // Create a fresh, funded account for each test
        AKeyPair keyPair = AKeyPair.generate();
        Address address = convex.createAccountSync(keyPair.getAccountKey());
        convex.transfer(address, 1_000_000_000L).get();
        convex.setAddress(address);
        convex.setKeyPair(keyPair);
    }

    @Test
    void testTransaction() throws Exception {
        Result result = convex.transact("(+ 1 2 3)").get();
        // Results are CVM values: a CVMLong never equals a Java Long
        assertEquals(CVMLong.create(6), result.getValue());
    }

    @AfterEach
    void disconnect() throws Exception {
        convex.close();
    }

    @AfterAll
    static void stopPeer() throws Exception {
        server.shutdown();
    }
}
```

### Configuration

```java
import java.util.HashMap;

import convex.core.crypto.AKeyPair;
import convex.core.data.Keyword;
import convex.core.cvm.Keywords;
import convex.peer.API;
import convex.peer.Server;

// Peer configuration is a keyword map, not a builder
HashMap<Keyword, Object> config = new HashMap<>();
config.put(Keywords.KEYPAIR, AKeyPair.generate());
config.put(Keywords.PORT, 18888);

Server server = API.launchPeer(config);
```

### Advantages

- **Sub-millisecond latency** - Direct method calls
- **Full control** - Configure everything
- **Isolated** - Clean state per test
- **No external dependencies** - Pure Java

### Considerations

- Requires 2-4 GB RAM
- State is ephemeral (lost on shutdown)
- Single-peer network (no consensus testing)

## Convex Desktop

Run a local peer with a full GUI for interactive development.

### Use Cases

- Interactive REPL
- Visual account management
- Transaction debugging
- Learning Convex Lisp
- Smart contract development

### Installation

**Download**:
```bash
# Linux/Mac
wget https://github.com/Convex-Dev/convex/releases/download/@CONVEX_RELEASE_VERSION@/convex.jar

# Or build from source
git clone https://github.com/Convex-Dev/convex.git
cd convex && mvn install
```

### Launch Desktop

```bash
# Start GUI
java -jar convex.jar desktop

# With custom memory
java -Xmx4g -jar convex.jar desktop
```

### Features

**GUI Includes**:
- **Peer Control** - Start/stop local peer
- **Account Manager** - Create/manage accounts
- **REPL** - Interactive Convex Lisp console
- **Actor Deployer** - Deploy smart contracts
- **Network Explorer** - Browse accounts and state
- **Transaction Builder** - Build and submit transactions

### Quick Start Workflow

1. **Launch** Convex Desktop
2. **Start Peer** - Click "Start Local Peer"
3. **Create Account** - Tools → New Account
4. **Fund Account** - Request funds (automatic for local peer)
5. **Use REPL** - Interactive Convex Lisp console

### Example: Deploy Actor via Desktop

```clojure
;; In Desktop REPL

;; 1. Create account (if not already)
(create-account)

;; 2. Deploy actor
(deploy
  '(do
     (defn ^:callable greet [name]
       (str "Hello, " name "!"))))

;; 3. Call actor function
(call actor-address (greet "World"))
```

### Advantages

- **Visual interface** - See everything
- **REPL** - Instant feedback
- **State exploration** - Browse accounts
- **Learning-friendly** - Interactive environment

### Considerations

- GUI overhead (slower than headless)
- Not suitable for automation
- Requires display (no headless servers)

## CLI Peer

Run a local peer from the command line - ideal for scripts and automation.

### Use Cases

- Shell scripts
- Automation
- CI/CD pipelines
- Headless servers
- Background services

### Quick Start

```bash
# Start a temporary local test network (1 peer + REST API on 8080)
java -jar convex.jar local start --api-port 8080 &

# Wait for startup
sleep 5

# Use peer
curl http://localhost:8080/api/v1/query \
  -H "Content-Type: application/json" \
  -d '{"source":"(+ 1 2 3)"}'

# Stop peer (Ctrl-C in the foreground, or kill the background job)
kill %1
```

### Options

`convex local start` runs a temporary network — no config file needed. Useful flags:

| Flag | Purpose |
|------|---------|
| `--count` | Number of local peers to start (default 1) |
| `--api-port` | REST API port on the first peer (default 8080) |
| `--ports` | Explicit peer ports (otherwise free ports are chosen) |

The command prints the actual peer ports in use on startup.

### Automation Script

```bash
#!/bin/bash
# start-local-testnet.sh

CONVEX_JAR="convex.jar"
PID_FILE="peer.pid"

# Start a temporary local network
java -jar $CONVEX_JAR local start --api-port 8080 &
echo $! > $PID_FILE

# Wait for ready
echo "Waiting for peer to start..."
while ! curl -s http://localhost:8080/api/v1/status > /dev/null; do
  sleep 1
done

echo "✓ Local peer ready at http://localhost:8080"
```

```bash
#!/bin/bash
# stop-local-testnet.sh

PID_FILE="peer.pid"

if [ -f $PID_FILE ]; then
  kill $(cat $PID_FILE)
  rm $PID_FILE
  echo "✓ Peer stopped"
else
  echo "No peer PID file found"
fi
```

### Using in Scripts

```bash
# Start peer
./start-local-testnet.sh

# Run tests
./run-tests.sh

# Stop peer
./stop-local-testnet.sh
```

### CI/CD Integration

**GitHub Actions**:
```yaml
name: Test with Local Peer

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2

      - name: Set up Java
        uses: actions/setup-java@v2
        with:
          java-version: '21'

      - name: Start Local Peer
        run: |
          wget https://github.com/Convex-Dev/convex/releases/download/@CONVEX_RELEASE_VERSION@/convex.jar
          java -jar convex.jar local start --api-port 8080 &
          sleep 10

      - name: Run Tests
        run: mvn test

      - name: Stop Peer
        run: pkill -f convex.jar
```

### Advantages

- **Scriptable** - Automation-friendly
- **CI/CD** - Perfect for pipelines
- **Headless** - No GUI needed
- **Logging** - File-based logs

### Considerations

- Manual process management
- Requires cleanup handling
- No interactive features

## Docker Peer

Run a local peer in a Docker container for consistent, isolated environment.

### Use Cases

- Consistent development environment
- Multi-developer teams
- CI/CD pipelines
- Isolated testing
- Easy cleanup

### Quick Start

**Docker Run**:
```bash
# Start local peer
docker run -d \
  --name convex-local \
  -p 18888:18888 \
  -p 8080:8080 \
  -e LOCAL_MODE=true \
  convex/convex:latest peer start

# Check status
docker logs convex-local

# Use peer
curl http://localhost:8080/api/v1/status

# Stop and remove
docker stop convex-local
docker rm convex-local
```

### Docker Compose

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  convex-local:
    image: convex/convex:latest
    container_name: convex-local-testnet
    ports:
      - "18888:18888"
      - "8080:8080"
    environment:
      - LOCAL_MODE=true
      - JAVA_OPTS=-Xmx2g
      - LOG_LEVEL=info
    volumes:
      - convex-local-data:/app/data
    command: peer start

volumes:
  convex-local-data:
```

**Usage**:
```bash
# Start
docker-compose up -d

# View logs
docker-compose logs -f

# Stop
docker-compose down

# Stop and remove data
docker-compose down -v
```

### Makefile for Convenience

```makefile
.PHONY: start stop logs clean test

start:
	docker-compose up -d
	@echo "Waiting for peer to be ready..."
	@sleep 5
	@echo "✓ Local testnet ready at http://localhost:8080"

stop:
	docker-compose down

logs:
	docker-compose logs -f

clean:
	docker-compose down -v
	docker system prune -f

test: start
	./run-tests.sh
	$(MAKE) stop
```

**Usage**:
```bash
make start   # Start local testnet
make test    # Run tests
make stop    # Stop testnet
make clean   # Clean up everything
```

### CI/CD Integration

**GitHub Actions with Docker**:
```yaml
name: Test with Docker Peer

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      convex:
        image: convex/convex:latest
        ports:
          - 18888:18888
          - 8080:8080
        env:
          LOCAL_MODE: true

    steps:
      - uses: actions/checkout@v2

      - name: Wait for Peer
        run: |
          timeout 60 bash -c 'until curl -s http://localhost:8080/api/v1/status; do sleep 1; done'

      - name: Run Tests
        run: mvn test -Dconvex.peer.url=http://localhost:8080
```

### Advantages

- **Consistent environment** - Same everywhere
- **Isolated** - No host contamination
- **Easy cleanup** - `docker-compose down -v`
- **CI/CD friendly** - Standard tooling

### Considerations

- Docker overhead (slight performance impact)
- Requires Docker installed
- Volume management needed for persistence

## Comparison

### Performance

| Method | Startup Time | Latency | Throughput |
|--------|-------------|---------|------------|
| JVM Direct | Instant | Sub-ms | Highest |
| Convex Desktop | ~5 seconds | Sub-ms | High |
| CLI | ~3 seconds | Sub-ms | High |
| Docker | ~5 seconds | 1-2ms | Good |

### Best Practices

**Development**:
- Use **JVM Direct** for unit tests (fastest)
- Use **Desktop** for interactive development
- Use **CLI** for integration tests
- Use **Docker** for team consistency

**CI/CD**:
- Prefer **Docker** (consistent, isolated)
- Use **CLI** if Docker unavailable
- Avoid **Desktop** (GUI not needed)
- Consider **JVM Direct** for pure Java tests

**Learning**:
- Start with **Desktop** (visual, interactive)
- Move to **JVM Direct** as you progress
- Experiment with **CLI** for automation
- Try **Docker** for deployment practice

## Next Steps

### For Development
- **[Client SDKs](/docs/tutorial/client-sdks)** - Connect from your language
- **[Convex Lisp Guide](/docs/tutorial/convex-lisp)** - Learn the language
- **[Smart Contract Tutorial](/docs/tutorial/actors)** - Build actors

### For Production
- **[Networks Guide](/docs/tutorial/networks)** - Public networks
- **[Manual Deployment](manual-deployment)** - Production setup
- **[Docker Deployment](docker-deployment)** - Container deployment

## Resources

- **[GitHub Repository](https://github.com/Convex-Dev/convex)** - Source code
- **[Discord Community](https://discord.com/invite/xfYGq4CT7v)** - Get help
- **[REST API Reference](https://peer.convex.live/swagger)** - API reference
