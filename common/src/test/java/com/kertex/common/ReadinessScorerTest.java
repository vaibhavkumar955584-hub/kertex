package com.kertex.common;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ReadinessScorerTest {

    @Test
    void perfectProjectScores100GradeA() {
        ReadinessScore result = ReadinessScorer.score(List.of(), null, true, true);
        assertEquals(100, result.score());
        assertEquals("A", result.grade());
        assertTrue(result.deductions().isEmpty());
    }

    @Test
    void multipleDeductionsSumExactlyAndMapGrades() {
        List<PreDeployWarning> warnings = List.of(
                new PreDeployWarning("LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                        "Hardcoded localhost URL", "Found http://localhost:3000", "src/api.ts"),
                new PreDeployWarning("MULTIPLE_LOCKFILES", PreDeployWarning.Severity.WARNING,
                        "Multiple lockfiles found", "Both npm and pnpm lockfiles exist", ".")
        );
        ErrorDiagnosis diagnosis = new ErrorDiagnosis(
                "MISSING_BUILD_SCRIPT", "Missing build script", "No build script.", "Add build script.",
                null, null, null
        );

        // 100 - 15 (LOCALHOST_URL) - 5 (MULTIPLE_LOCKFILES) - 15 (MISSING_BUILD_SCRIPT) - 5 (AUTO_DEPLOY_OFF) = 60 -> D
        ReadinessScore result = ReadinessScorer.score(warnings, diagnosis, false, true);
        assertEquals(60, result.score());
        assertEquals("D", result.grade());
        assertEquals(4, result.deductions().size());
        int sumLost = result.deductions().stream().mapToInt(ReadinessScore.Deduction::pointsLost).sum();
        assertEquals(40, sumLost);
    }

    @Test
    void clampsScoreAtZeroWhenDeductionsExceed100() {
        List<PreDeployWarning> warnings = List.of(
                new PreDeployWarning("HARDCODED_SECRET", PreDeployWarning.Severity.CRITICAL,
                        "Secret committed", "Found API key", ".env"),
                new PreDeployWarning("COMMITTED_ENV", PreDeployWarning.Severity.CRITICAL,
                        ".env committed", "Remove .env", ".env"),
                new PreDeployWarning("IMPORT_CASE_MISMATCH", PreDeployWarning.Severity.WARNING,
                        "Import case mismatch", "App.tsx", "src/App.tsx"),
                new PreDeployWarning("NESTED_PACKAGE_JSON", PreDeployWarning.Severity.WARNING,
                        "Nested package.json", "web/package.json", "web/package.json")
        );
        ErrorDiagnosis diagnosis = new ErrorDiagnosis(
                "NEXT_EXPORT_MISSING", "Missing output export", "Needs export.", "Add output: 'export'.",
                null, null, null
        );

        ReadinessScore result = ReadinessScorer.score(warnings, diagnosis, false, false);
        assertEquals(0, result.score());
        assertEquals("F", result.grade());
        int sumLost = result.deductions().stream().mapToInt(ReadinessScore.Deduction::pointsLost).sum();
        assertTrue(sumLost > 100);
    }

    @Test
    void missingLockfileNotDoubleDeductedWhenWarningPresent() {
        List<PreDeployWarning> warnings = List.of(
                new PreDeployWarning("MISSING_LOCKFILE", PreDeployWarning.Severity.WARNING,
                        "No lockfile", "Add a lockfile", ".")
        );
        ReadinessScore result = ReadinessScorer.score(warnings, null, true, false);
        assertEquals(90, result.score());
        assertEquals("A", result.grade());
        assertEquals(1, result.deductions().size());
    }

    @Test
    void gradeBoundariesAreCorrect() {
        assertEquals("A", ReadinessScorer.gradeFor(100));
        assertEquals("A", ReadinessScorer.gradeFor(90));
        assertEquals("B", ReadinessScorer.gradeFor(89));
        assertEquals("B", ReadinessScorer.gradeFor(80));
        assertEquals("C", ReadinessScorer.gradeFor(79));
        assertEquals("C", ReadinessScorer.gradeFor(70));
        assertEquals("D", ReadinessScorer.gradeFor(69));
        assertEquals("D", ReadinessScorer.gradeFor(60));
        assertEquals("F", ReadinessScorer.gradeFor(59));
        assertEquals("F", ReadinessScorer.gradeFor(0));
    }
}
