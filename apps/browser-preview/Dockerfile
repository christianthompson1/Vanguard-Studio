# Multi-stage Dockerfile for Vanguard Studio Browser Development Preview (Cloud Run)
# Stage 1 compiles the real Bevy 0.20.1 WebGL2 engine to wasm32-unknown-unknown
# Stage 2 bundles the Vite frontend + WASM artifact
# Stage 3 runs a minimal Node static server with application/wasm MIME support

FROM rust:1.97-bookworm AS wasm-builder
WORKDIR /app
RUN rustup target add wasm32-unknown-unknown
COPY . .
RUN cargo build -p vanguard-browser-wasm --release --target wasm32-unknown-unknown && \
    WASM_BINDGEN_VER=$(grep -A2 'name = "wasm-bindgen"' Cargo.lock | grep 'version =' | head -n1 | cut -d '"' -f2) && \
    cargo install wasm-bindgen-cli --version "$WASM_BINDGEN_VER" --locked && \
    mkdir -p apps/desktop/public/wasm && \
    wasm-bindgen --target web --out-dir apps/desktop/public/wasm --out-name vanguard_browser_wasm target/wasm32-unknown-unknown/release/vanguard_browser_wasm.wasm

FROM node:22-bookworm-slim AS web-builder
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/ packages/
COPY apps/desktop/ apps/desktop/
COPY scripts/ scripts/
COPY --from=wasm-builder /app/apps/desktop/public/wasm apps/desktop/public/wasm
RUN npm install && npm run build && node scripts/verify-browser-dist.mjs apps/desktop/dist

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY --from=web-builder /app/apps/desktop/dist ./apps/desktop/dist
COPY apps/browser-preview/server.mjs ./apps/browser-preview/server.mjs
EXPOSE 8080
CMD ["node", "apps/browser-preview/server.mjs"]
