package com.kertex.worker;

import com.kertex.common.ErrorPromptExporter;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class PreDeployScannerTest {

    @TempDir
    Path tempDir;

    @Test
    void detectsCommittedEnvFileAndSecretPatternsWithoutLeakingValues() throws IOException {
        Path repo = tempDir.resolve("secrets-repo");
        Files.createDirectories(repo.resolve("src"));
        Files.writeString(repo.resolve("package.json"), "{\"name\":\"demo\"}");
        Files.writeString(repo.resolve("package-lock.json"), "{}");

        // Safe template should NOT trigger COMMITTED_ENV_FILE
        Files.writeString(repo.resolve(".env.example"), "VITE_API_URL=\n");

        // Real committed .env with OPENAI_API_KEY
        String fakeOpenAiKey = "sk-proj-1234567890abcdefghijklmnop";
        Files.writeString(repo.resolve(".env"), "OPENAI_API_KEY=" + fakeOpenAiKey + "\n");

        // Source file with AWS key and private key header
        String fakeAwsKey = "AKIAIOSFODNN7EXAMPLE";
        Files.writeString(repo.resolve("src/config.js"), "export const aws = '" + fakeAwsKey + "';\n");
        Files.writeString(repo.resolve("src/key.txt"), "-----BEGIN RSA PRIVATE KEY-----\nabc\n");

        List<PreDeployWarning> warnings = PreDeployScanner.scan(repo);

        assertTrue(warnings.stream().anyMatch(w ->
                "COMMITTED_ENV_FILE".equals(w.code())
                        && w.severity() == PreDeployWarning.Severity.CRITICAL
                        && ".env".equals(w.filePath())));
        assertFalse(warnings.stream().anyMatch(w ->
                "COMMITTED_ENV_FILE".equals(w.code()) && ".env.example".equals(w.filePath())));
        assertTrue(warnings.stream().anyMatch(w ->
                "SECRET_PATTERN_DETECTED".equals(w.code()) && ".env".equals(w.filePath())));
        assertTrue(warnings.stream().anyMatch(w ->
                "SECRET_PATTERN_DETECTED".equals(w.code()) && "src/config.js".equals(w.filePath())));
        assertTrue(warnings.stream().anyMatch(w ->
                "SECRET_PATTERN_DETECTED".equals(w.code()) && "src/key.txt".equals(w.filePath())));

        // Ensure raw secret values are never echoed into warning text
        for (PreDeployWarning w : warnings) {
            assertFalse(w.detail().contains(fakeOpenAiKey));
            assertFalse(w.detail().contains(fakeAwsKey));
        }
    }

    @Test
    void detectsHardcodedLocalhostUrlsInSrc() throws IOException {
        Path repo = tempDir.resolve("localhost-repo");
        Files.createDirectories(repo.resolve("src/api"));
        Files.writeString(repo.resolve("package.json"), "{\"name\":\"demo\"}");
        Files.writeString(repo.resolve("package-lock.json"), "{}");
        Files.writeString(repo.resolve("src/api/client.ts"),
                "export const base = 'http://localhost:3001/api';\n");
        Files.writeString(repo.resolve("src/api/loopback.js"),
                "fetch('http://127.0.0.1:8080/health');\n");
        // Outside src/ should not trigger the src/ localhost check
        Files.writeString(repo.resolve("vite.config.js"),
                "export default { server: { proxy: { '/api': 'http://localhost:4000' } } };\n");

        List<PreDeployWarning> warnings = PreDeployScanner.scan(repo);

        assertTrue(warnings.stream().anyMatch(w ->
                "HARDCODED_LOCALHOST_URL".equals(w.code()) && "src/api/client.ts".equals(w.filePath())));
        assertTrue(warnings.stream().anyMatch(w ->
                "HARDCODED_LOCALHOST_URL".equals(w.code()) && "src/api/loopback.js".equals(w.filePath())));
        assertFalse(warnings.stream().anyMatch(w ->
                "HARDCODED_LOCALHOST_URL".equals(w.code()) && "vite.config.js".equals(w.filePath())));
    }

    @Test
    void detectsImportPathCaseMismatch() throws IOException {
        Path repo = tempDir.resolve("case-repo");
        Files.createDirectories(repo.resolve("src/components"));
        Files.writeString(repo.resolve("package.json"), "{\"name\":\"demo\"}");
        Files.writeString(repo.resolve("package-lock.json"), "{}");
        Files.writeString(repo.resolve("src/components/foo.jsx"), "export default function Foo() { return null; }\n");
        Files.writeString(repo.resolve("src/components/Bar.jsx"), "export default function Bar() { return null; }\n");
        Files.writeString(repo.resolve("src/App.jsx"),
                "import Foo from './components/Foo';\n"
                        + "import Bar from './components/Bar';\n");

        List<PreDeployWarning> warnings = PreDeployScanner.scan(repo);

        List<PreDeployWarning> caseWarnings = warnings.stream()
                .filter(w -> "IMPORT_CASE_MISMATCH".equals(w.code()))
                .toList();
        assertEquals(1, caseWarnings.size());
        assertEquals("src/App.jsx", caseWarnings.get(0).filePath());
        assertTrue(caseWarnings.get(0).detail().contains("./components/Foo"));
        assertTrue(caseWarnings.get(0).detail().contains("foo.jsx"));
    }

    @Test
    void detectsNestedPackageJsonWhenRootHasNone() throws IOException {
        Path repo = tempDir.resolve("monorepo");
        Files.createDirectories(repo.resolve("frontend"));
        Files.createDirectories(repo.resolve("client"));
        Files.writeString(repo.resolve("README.md"), "# Monorepo\n");
        Files.writeString(repo.resolve("frontend/package.json"), "{\"name\":\"fe\"}");
        Files.writeString(repo.resolve("client/package.json"), "{\"name\":\"cl\"}");

        List<PreDeployWarning> warnings = PreDeployScanner.scan(repo);

        assertTrue(warnings.stream().anyMatch(w ->
                "NESTED_PACKAGE_JSON".equals(w.code()) && "frontend/package.json".equals(w.filePath())));
        assertTrue(warnings.stream().anyMatch(w ->
                "NESTED_PACKAGE_JSON".equals(w.code()) && "client/package.json".equals(w.filePath())));
        assertFalse(warnings.stream().anyMatch(w -> "MISSING_LOCKFILE".equals(w.code())));
    }

    @Test
    void detectsMissingLockfileAndExportsWarningsInErrorPrompt() throws IOException {
        Path repo = tempDir.resolve("nolock-repo");
        Files.createDirectories(repo);
        Files.writeString(repo.resolve("package.json"), "{\"name\":\"demo\"}");

        List<PreDeployWarning> warnings = PreDeployScanner.scan(repo);
        assertTrue(warnings.stream().anyMatch(w -> "MISSING_LOCKFILE".equals(w.code())));

        // Verify ErrorPromptExporter includes these warnings cleanly
        ErrorPromptExporter.Context ctx = new ErrorPromptExporter.Context(
                "demo", "main", "abc123", FrameworkType.VITE, PackageManager.NPM,
                ".", "npm run build", "dist", "20", null, "build failed", warnings, Map.of()
        );
        String md = ErrorPromptExporter.toMarkdownPrompt(ctx);
        assertTrue(md.contains("## Pre-Deploy Warnings"));
        assertTrue(md.contains("No lockfile found"));
    }
}
