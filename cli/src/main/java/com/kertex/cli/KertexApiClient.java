package com.kertex.cli;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

public class KertexApiClient {

    public static final String DEFAULT_API_URL = "http://localhost:8080";
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final String baseUrl;
    private final TokenStore tokenStore;
    private final HttpClient httpClient;

    public KertexApiClient(String baseUrl, TokenStore tokenStore) {
        this.baseUrl = (baseUrl == null || baseUrl.isBlank() ? DEFAULT_API_URL : baseUrl).replaceAll("/+$", "");
        this.tokenStore = tokenStore;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
    }

    public String baseUrl() {
        return baseUrl;
    }

    public JsonNode startDeviceLogin() throws IOException, InterruptedException {
        return sendJson("POST", "/api/cli/device", null, false);
    }

    public JsonNode pollDeviceToken(String deviceCode, String name) throws IOException, InterruptedException {
        Map<String, String> body = Map.of(
                "deviceCode", deviceCode,
                "name", name == null || name.isBlank() ? "Kertex CLI" : name
        );
        return sendJson("POST", "/api/cli/token", body, false);
    }

    public JsonNode listProjects() throws IOException, InterruptedException {
        return sendJson("GET", "/api/projects", null, true);
    }

    public JsonNode getProject(String projectId) throws IOException, InterruptedException {
        return sendJson("GET", "/api/projects/" + encodeSegment(projectId), null, true);
    }

    public JsonNode listDeployments(String projectId) throws IOException, InterruptedException {
        return sendJson("GET", "/api/projects/" + encodeSegment(projectId) + "/deployments", null, true);
    }

    public JsonNode getDeployment(String deploymentId) throws IOException, InterruptedException {
        return sendJson("GET", "/api/deployments/" + encodeSegment(deploymentId), null, true);
    }

    public JsonNode rollbackDeployment(String deploymentId) throws IOException, InterruptedException {
        return sendJson("POST", "/api/deployments/" + encodeSegment(deploymentId) + "/rollback", null, true);
    }

    public JsonNode putEnvVar(String projectId, String key, String value) throws IOException, InterruptedException {
        Map<String, Object> body = Map.of("variables", Map.of(key, value));
        return sendJson("PUT", "/api/projects/" + encodeSegment(projectId) + "/env", body, true);
    }

    public String fetchErrorReport(String deploymentId, String format) throws IOException, InterruptedException {
        String normalizedFormat = "json".equalsIgnoreCase(format) ? "json" : "md";
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/deployments/" + encodeSegment(deploymentId) + "/error-report?format=" + normalizedFormat))
                .timeout(Duration.ofSeconds(30))
                .GET();
        attachAuth(builder);
        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        ensureOk(resp.statusCode(), resp.body());
        return resp.body();
    }

    public JsonNode uploadDeploymentZip(String projectId, Path zipFile) throws IOException, InterruptedException {
        return uploadDeploymentZip(projectId, zipFile, false);
    }

    public JsonNode uploadDeploymentZip(String projectId, Path zipFile, boolean prod) throws IOException, InterruptedException {
        String boundary = "----KertexBoundary" + UUID.randomUUID().toString().replace("-", "");
        byte[] body = buildMultipartBody(boundary, "file", zipFile.getFileName().toString(), zipFile);
        String query = prod ? "?prod=true" : "";

        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/projects/" + encodeSegment(projectId) + "/deployments/upload" + query))
                .timeout(Duration.ofMinutes(5))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body));
        attachAuth(builder);

        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        ensureOk(resp.statusCode(), resp.body());
        return MAPPER.readTree(resp.body());
    }

    public void streamDeploymentLogs(String deploymentId, AtomicBoolean stopFlag, Consumer<String> onLine)
            throws IOException, InterruptedException {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/deployments/" + encodeSegment(deploymentId) + "/logs/stream"))
                .header("Accept", "text/event-stream")
                .GET();
        attachAuth(builder);

        HttpResponse<InputStream> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            String errBody;
            try (InputStream in = resp.body()) {
                errBody = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            }
            ensureOk(resp.statusCode(), errBody);
        }

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
            String line;
            while (!stopFlag.get() && (line = reader.readLine()) != null) {
                if (line.startsWith("data:")) {
                    String data = line.substring(5).trim();
                    if (!data.isEmpty()) {
                        onLine.accept(data);
                    }
                }
            }
        }
    }

    private JsonNode sendJson(String method, String path, Object payload, boolean requireAuth)
            throws IOException, InterruptedException {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + path))
                .timeout(Duration.ofSeconds(30))
                .header("Accept", "application/json");

        if (requireAuth) {
            attachAuth(builder);
        }

        if (payload != null) {
            String json = MAPPER.writeValueAsString(payload);
            builder.header("Content-Type", "application/json");
            builder.method(method, HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8));
        } else if ("POST".equals(method) || "PUT".equals(method) || "PATCH".equals(method)) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        }

        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        ensureOk(resp.statusCode(), resp.body());
        if (resp.body() == null || resp.body().isBlank()) {
            return MAPPER.createObjectNode();
        }
        return MAPPER.readTree(resp.body());
    }

    private void attachAuth(HttpRequest.Builder builder) {
        String token = tokenStore.getToken()
                .orElseThrow(() -> new ApiClientException(401, "AUTH_REQUIRED",
                        "Not authenticated. Run `kertex login` or set KERTEX_TOKEN."));
        builder.header("Authorization", "Bearer " + token);
    }

    private void ensureOk(int statusCode, String body) {
        if (statusCode == 401) {
            boolean cleared = tokenStore.clearIfUnauthorized(401);
            String note = cleared ? " Saved token was revoked and has been cleared." : "";
            throw new ApiClientException(401, "UNAUTHORIZED",
                    "Authentication failed (HTTP 401)." + note + " Run `kertex login` to re-authenticate.");
        }
        if (statusCode < 200 || statusCode >= 300) {
            String code = "HTTP_" + statusCode;
            String message = body == null || body.isBlank() ? "Request failed with HTTP " + statusCode : body;
            try {
                JsonNode node = MAPPER.readTree(body);
                if (node.hasNonNull("code")) {
                    code = node.get("code").asText();
                }
                if (node.hasNonNull("message")) {
                    message = node.get("message").asText();
                }
            } catch (Exception ignored) {
                // Keep raw message if body is not JSON
            }
            throw new ApiClientException(statusCode, code, message);
        }
    }

    private static byte[] buildMultipartBody(String boundary, String fieldName, String fileName, Path file)
            throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        String header = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"" + fieldName + "\"; filename=\"" + fileName + "\"\r\n"
                + "Content-Type: application/zip\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        Files.copy(file, out);
        out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return out.toByteArray();
    }

    private static String encodeSegment(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    public static class ApiClientException extends RuntimeException {
        private final int statusCode;
        private final String errorCode;

        public ApiClientException(int statusCode, String errorCode, String message) {
            super(message);
            this.statusCode = statusCode;
            this.errorCode = errorCode;
        }

        public int statusCode() {
            return statusCode;
        }

        public String errorCode() {
            return errorCode;
        }
    }
}
