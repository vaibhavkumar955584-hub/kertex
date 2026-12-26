# Multi-stage Dockerfile for Kertex Worker
# Build context must be repository root (.. from infra/).
#
# Uses the Docker CLI binary ONLY (no Docker daemon inside this container).
# Mount /var/run/docker.sock from the host ONLY on this service.
# Runs as root by default so it can talk to the host Docker socket regardless of
# host socket GID; to run non-root, pass --group-add <host-docker-gid>.

FROM maven:3.9-eclipse-temurin-17 AS builder
WORKDIR /build

COPY pom.xml ./
COPY common/pom.xml common/pom.xml
COPY api/pom.xml api/pom.xml
COPY worker/pom.xml worker/pom.xml
COPY cli/pom.xml cli/pom.xml

RUN mvn -pl worker -am -B dependency:go-offline || true

COPY common/src common/src
COPY worker/src worker/src

RUN mvn -pl worker -am -B package -DskipTests \
    && JAR="$(find worker/target -maxdepth 1 -type f -name 'kertex-worker-*.jar' ! -name 'original-*' ! -name '*-sources.jar' ! -name '*-javadoc.jar' | head -n 1)" \
    && test -n "$JAR" \
    && cp "$JAR" /build/app.jar

FROM eclipse-temurin:17-jre-alpine AS runtime
RUN apk add --no-cache docker-cli git ca-certificates \
    && mkdir -p /srv/sites /app

WORKDIR /app
COPY --from=builder /build/app.jar /app/app.jar

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
