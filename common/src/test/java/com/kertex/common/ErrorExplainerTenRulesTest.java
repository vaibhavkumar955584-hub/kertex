package com.kertex.common;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ErrorExplainerTenRulesTest {

    @Test
    void detectsNextExportMissing() {
        String log = """
                > web@0.1.0 build
                > next export
                Error: The "next export" command has been removed in favor of "output: export" in next.config.js.
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "out");
        assertEquals("NEXT_EXPORT_MISSING", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(3, d.matchedLineNumber());
        assertNotNull(d.quickFixAction());
        assertEquals("output_dir", d.quickFixAction().settingKey());
        assertEquals("out", d.quickFixAction().suggestedValue());
    }

    @Test
    void detectsWrongOutputDirWithQuickFix() {
        String log = """
                vite v5.4.2 building for production...
                ✓ 42 modules transformed.
                dist/index.html   0.46 kB
                FOUND_OUTPUT_DIR=dist
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("OUTPUT_NOT_FOUND", log, "build");
        assertEquals("OUTPUT_NOT_FOUND", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertNotNull(d.quickFixAction());
        assertEquals("output_dir", d.quickFixAction().settingKey());
        assertEquals("dist", d.quickFixAction().suggestedValue());
    }

    @Test
    void detectsNestedOrMissingPackageJsonWithQuickFix() {
        String log = "[kertex] No package.json or index.html found in '.'.\n";
        ErrorDiagnosis d = ErrorExplainer.explain("MISSING_PACKAGE_JSON", log, "dist");
        assertEquals("MISSING_PACKAGE_JSON", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertNotNull(d.quickFixAction());
        assertEquals("root_dir", d.quickFixAction().settingKey());
        assertEquals("frontend", d.quickFixAction().suggestedValue());
    }

    @Test
    void detectsLinuxImportCaseMismatch() {
        String log = """
                vite v5.4.2 building for production...
                transforming...
                Could not resolve './components/Header' from src/App.jsx
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("IMPORT_CASE_OR_PATH_ERROR", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(3, d.matchedLineNumber());
        assertTrue(d.explanation().toLowerCase().contains("uppercase/lowercase"));
    }

    @Test
    void detectsMissingNpmPackage() {
        String log = """
                src/main.tsx:3:20
                Error: Cannot find module 'lucide-react'
                Require stack: /workspace/src/main.tsx
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("MISSING_DEPENDENCY", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(2, d.matchedLineNumber());
        assertTrue(d.suggestedFix().contains("npm install lucide-react"));
    }

    @Test
    void detectsMissingBuildScript() {
        String log = """
                npm error Missing script: "build"
                npm error
                npm error To see a list of scripts, run: npm run
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("MISSING_BUILD_SCRIPT", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(1, d.matchedLineNumber());
    }

    @Test
    void detectsTypeScriptOrSyntaxError() {
        String log = """
                > tsc -b && vite build
                src/pages/Home.tsx(14,7): error TS2322: Type 'string' is not assignable to type 'number'.
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("SYNTAX_OR_TYPE_ERROR", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(2, d.matchedLineNumber());
    }

    @Test
    void detectsMissingViteOrReactEnvVar() {
        String log = """
                Building client bundle...
                ReferenceError: VITE_API_URL is undefined
                Build failed.
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("MISSING_ENV_VAR", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(2, d.matchedLineNumber());
        assertTrue(d.title().contains("VITE_API_URL"));
    }

    @Test
    void detectsLockfileOutOfSync() {
        String log = """
                Scope: all 1 workspace projects
                ERR_PNPM_OUTDATED_LOCKFILE Cannot install with "frozen-lockfile"
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("LOCKFILE_OUT_OF_SYNC", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(2, d.matchedLineNumber());
    }

    @Test
    void detectsOutOfMemory() {
        String log = """
                transforming (1824) node_modules/echarts/index.js
                FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("BUILD_FAILED", log, "dist");
        assertEquals("OUT_OF_MEMORY", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertEquals(2, d.matchedLineNumber());
    }

    @Test
    void detectsTimedOutBuild() {
        String log = """
                > dev
                > vite
                [kertex] Build timed out after 600s
                """;
        ErrorDiagnosis d = ErrorExplainer.explain("TIMED_OUT", log, "dist");
        assertEquals("TIMED_OUT", d.code());
        assertNonEmptyExplanationAndFix(d);
        assertNotNull(d.matchedLineNumber());
    }

    private static void assertNonEmptyExplanationAndFix(ErrorDiagnosis d) {
        assertNotNull(d.explanation());
        assertFalse(d.explanation().isBlank());
        assertNotNull(d.suggestedFix());
        assertFalse(d.suggestedFix().isBlank());
    }
}
