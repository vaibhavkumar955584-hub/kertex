# Multi-stage Caddy build with configurable DNS provider plugin for wildcard TLS
# Override DNS_PROVIDER at build time (e.g. --build-arg DNS_PROVIDER=route53)
ARG CADDY_VERSION=2.8

FROM caddy:${CADDY_VERSION}-builder AS builder
ARG DNS_PROVIDER=cloudflare

RUN xcaddy build \
    --with github.com/caddy-dns/${DNS_PROVIDER}

FROM caddy:${CADDY_VERSION}-alpine
COPY --from=builder /usr/bin/caddy /usr/bin/caddy

EXPOSE 80 443
