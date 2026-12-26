package com.kertex.common;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class CommonTest {

    @Test
    void slugValidatorAcceptsValidAndRejectsReservedOrInvalid() {
        assertTrue(SlugValidator.isValid("my-vite-app"));
        assertTrue(SlugValidator.isValid("portfolio-2026"));
        assertTrue(SlugValidator.isValid("a"));

        assertFalse(SlugValidator.isValid("www"));
        assertFalse(SlugValidator.isValid("api"));
        assertFalse(SlugValidator.isValid("admin"));
        assertFalse(SlugValidator.isValid("MyApp"));
        assertFalse(SlugValidator.isValid("-leading"));
        assertFalse(SlugValidator.isValid("trailing-"));
        assertFalse(SlugValidator.isValid("../escape"));
        assertThrows(IllegalArgumentException.class, () -> SlugValidator.requireValid("api"));
    }

    @Test
    void errorExplainerMatchesImportCaseMismatch() {
        String log = """
                vite v5.4.0 building for production...
                ✓ 12 modules transformed.
                Could not resolve './components/navbar' from src/App.jsx
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("IMPORT_CASE_OR_PATH_ERROR", d.code());
        assertEquals(3, d.matchedLineNumber());
        assertTrue(d.explanation().toLowerCase().contains("windows/macos"));
    }

    @Test
    void errorExplainerMatchesMissingOutputAndSuggestsQuickFix() {
        String log = "Build finished.\nFOUND_OUTPUT_DIR=build";
        ErrorDiagnosis d = ErrorExplainer.explain("OUTPUT_NOT_FOUND", log, "dist");
        assertEquals("OUTPUT_NOT_FOUND", d.code());
        assertNotNull(d.quickFixAction());
        assertEquals("output_dir", d.quickFixAction().settingKey());
        assertEquals("build", d.quickFixAction().suggestedValue());
    }

    @Test
    void errorExplainerMatchesOutOfMemoryAndMissingScript() {
        ErrorDiagnosis oom = ErrorExplainer.explain("OUT_OF_MEMORY", "FATAL ERROR: JavaScript heap out of memory", "dist");
        assertEquals("OUT_OF_MEMORY", oom.code());

        ErrorDiagnosis script = ErrorExplainer.explain("BUILD_FAILED", "npm error Missing script: \"build\"", "dist");
        assertEquals("MISSING_BUILD_SCRIPT", script.code());
    }

    @Test
    void errorPromptExporterRedactsSecretsInMarkdownAndJson() {
        String secret = "super-secret-token-12345";
        ErrorDiagnosis diagnosis = ErrorExplainer.explain("BUILD_FAILED", "Error using " + secret, "dist");
        ErrorPromptExporter.Context ctx = new ErrorPromptExporter.Context(
                "demo-app",
                "main",
                "abc1234",
                FrameworkType.VITE,
                PackageManager.NPM,
                ".",
                "npm run build",
                "dist",
                "20",
                diagnosis,
                "Running build...\nError using " + secret + "\nFailed.",
                List.of(new PreDeployWarning("LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                        "Hardcoded localhost URL", "Found http://localhost:3000", "src/api.js")),
                Map.of("API_KEY", secret)
        );

        String md = ErrorPromptExporter.toMarkdownPrompt(ctx);
        assertFalse(md.contains(secret));
        assertTrue(md.contains("***REDACTED:API_KEY***"));
        assertTrue(md.contains("Help me fix this failed frontend deployment"));
        assertTrue(md.contains("Hardcoded localhost URL"));

        String json = ErrorPromptExporter.toJson(ctx);
        assertFalse(json.contains(secret));
        assertTrue(json.contains("\"secretsRedacted\" : true"));
    }
}
