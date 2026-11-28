# Cross-compiles the Paramyth host for the TrimUI Brick (aarch64, Knulli, glibc 2.40).
# bookworm's glibc is 2.36, older than the Brick's, so the binary runs there and
# links the device's own libSDL2 (which is what picks up the mali driver).
FROM debian:bookworm-slim
RUN dpkg --add-architecture arm64 && apt-get update && apt-get install -y --no-install-recommends \
      gcc-aarch64-linux-gnu make cmake git ca-certificates libsdl2-dev:arm64 zlib1g-dev:arm64 \
      python3 python3-pil fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
