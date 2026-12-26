package com.kertex.common;

import java.util.List;

/**
 * Deterministic 0–100 pre-deploy readiness score with explicit point deductions.
 */
public record ReadinessScore(
        int score,
        String grade,
        List<Deduction> deductions
) {
    public ReadinessScore {
        deductions = deductions == null ? List.of() : List.copyOf(deductions);
    }

    public record Deduction(
            String code,
            int pointsLost,
            String reason,
            String fixHint
    ) {}
}
