package com.kertex.common;

public enum FrameworkType {
    VITE("Vite", "npm run build", "dist"),
    CRA("Create React App", "npm run build", "build"),
    ANGULAR("Angular", "npm run build", "dist"),
    ASTRO("Astro", "npm run build", "dist"),
    NEXT_EXPORT("Next.js (static export)", "npm run build", "out"),
    PLAIN_HTML("Plain HTML", null, ".");

    private final String displayName;
    private final String defaultBuildCommand;
    private final String defaultOutputDir;

    FrameworkType(String displayName, String defaultBuildCommand, String defaultOutputDir) {
        this.displayName = displayName;
        this.defaultBuildCommand = defaultBuildCommand;
        this.defaultOutputDir = defaultOutputDir;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getDefaultBuildCommand() {
        return defaultBuildCommand;
    }

    public String getDefaultOutputDir() {
        return defaultOutputDir;
    }
}
