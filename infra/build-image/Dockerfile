FROM node:20-bookworm-slim

# Non-root builder user (UID/GID 1000 matches worker's --user 1000:1000)
# Node image already ships user `node` with UID/GID 1000.
RUN corepack enable \
 && mkdir -p /workspace /tmp \
 && chown -R node:node /workspace /tmp

ENV CI=true \
    HOME=/tmp \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false

USER node
WORKDIR /workspace
