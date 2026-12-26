package com.kertex.common;

public enum PackageManager {
    PNPM("pnpm-lock.yaml", "pnpm install --frozen-lockfile", "pnpm run build"),
    YARN("yarn.lock", "yarn install --frozen-lockfile", "yarn build"),
    NPM("package-lock.json", "npm ci", "npm run build");

    private final String lockfile;
    private final String installCommand;
    private final String defaultBuildCommand;

    PackageManager(String lockfile, String installCommand, String defaultBuildCommand) {
        this.lockfile = lockfile;
        this.installCommand = installCommand;
        this.defaultBuildCommand = defaultBuildCommand;
    }

    public String getLockfile() {
        return lockfile;
    }

    public String getInstallCommand() {
        return installCommand;
    }

    public String getDefaultBuildCommand() {
        return defaultBuildCommand;
    }

    public String getFallbackInstallCommand() {
        return switch (this) {
            case PNPM -> "pnpm install";
            case YARN -> "yarn install";
            case NPM -> "npm install";
        };
    }
}
