package com.kertex.common;

/**
 * Structured, plain-language diagnosis for a failed build.
 * Produced deterministically by {@link ErrorExplainer}.
 */
public record ErrorDiagnosis(
        String code,
        String title,
        String explanation,
        String suggestedFix,
        Integer matchedLineNumber,
        String matchedLine,
        QuickFixAction quickFixAction
) {
    public record QuickFixAction(
            String label,
            String settingKey,
            String suggestedValue
    ) {}
}
