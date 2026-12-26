# Multi-stage Dockerfile for Kertex API (Spring Boot 3)
# Build context must be repository root (.. from infra/).

FROM maven:3.9-eclipse-temurin-17 AS builder
WORKDIR /build

COPY pom.xml ./
COPY common/pom.xml common/pom.xml
COPY api/pom.xml api/pom.xml
COPY worker/pom.xml worker/pom.xml
COPY cli/pom.xml cli/pom.xml

# Pre-fetch dependencies for better layer caching
RUN mvn -pl api -am -B dependency:go-offline || true

COPY common/src common/src
COPY api/src api/src

RUN mvn -pl api -am -B package -DskipTests \
    && cp api/target/kertex-api-*.jar /build/app.jar

FROM eclipse-temurin:17-jre-alpine AS runtime
RUN addgroup -S kertex && adduser -S -G kertex kertex \
    && apk add --no-cache netcat-openbsd wget

WORKDIR /app
COPY --from=builder --chown=kertex:kertex /build/app.jar /app/app.jar

USER kertex
EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
