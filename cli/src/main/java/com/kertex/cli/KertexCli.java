package com.kertex.cli;

import com.fasterxml.jackson.databind.JsonNode;
import picocli.CommandLine;
import picocli.CommandLine.Command;
import picocli.CommandLine.Option;
import picocli.CommandLine.Parameters;
import picocli.CommandLine.ParentCommand;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicBoolean;

@Command(
        name = "kertex",
        mixinStandardHelpOptions = true,
        version = "kertex 0.1.0",
        description = "Deploy your frontend, and if it fails, understand why.",
        subcommands = {
                KertexCli.LoginCommand.class,
                KertexCli.LinkCommand.class,
                KertexCli.DeployCommand.class,
                KertexCli.LogsCommand.class,
                KertexCli.LsCommand.class,
                KertexCli.RollbackCommand.class,
                KertexCli.EnvCommand.class,
                KertexCli.ExplainCommand.class
        }
)
public class KertexCli implements Runnable {

    private static final Set<String> TERMINAL_FAILURE_STATUSES = Set.of("FAILED", "CANCELLED", "TIMED_OUT");

    @Option(
            names = {"--api-url"},
            scope = CommandLine.ScopeType.INHERIT,
            description = "Kertex API base URL (default: KERTEX_API_URL or http://localhost:8080)"
    )
    String apiUrl;

    @Override
    public void run() {
        CommandLine.usage(this, System.out);
    }

    String resolveApiUrl() {
        if (apiUrl != null && !apiUrl.isBlank()) {
            return apiUrl;
        }
        String env = System.getenv("KERTEX_API_URL");
        if (env != null && !env.isBlank()) {
            return env;
        }
        Optional<ProjectLink> link = ProjectLink.read(Path.of("."));
        if (link.isPresent() && link.get().apiUrl() != null && !link.get().apiUrl().isBlank()) {
            return link.get().apiUrl();
        }
        return KertexApiClient.DEFAULT_API_URL;
    }

    KertexApiClient client() {
        return new KertexApiClient(resolveApiUrl(), new TokenStore());
    }

    String resolveProjectId(String explicitProject) {
        if (explicitProject != null && !explicitProject.isBlank()) {
            return explicitProject.trim();
        }
        ProjectLink link = ProjectLink.read(Path.of("."))
                .orElseThrow(() -> new IllegalStateException(
                        "No .kertex.json found in current directory. Run `kertex link <projectId>` first."));
        if (link.projectId() == null || link.projectId().isBlank()) {
            throw new IllegalStateException(".kertex.json is missing projectId. Re-run `kertex link`.");
        }
        return link.projectId();
    }

    private static int handleError(Exception e) {
        if (e instanceof KertexApiClient.ApiClientException apiEx) {
            System.err.println("Error [" + apiEx.errorCode() + "]: " + apiEx.getMessage());
        } else {
            System.err.println("Error: " + e.getMessage());
        }
        return 1;
    }

    @Command(name = "login", description = "Authenticate with Kertex using device-code flow")
    static class LoginCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Option(names = {"--name"}, defaultValue = "Kertex CLI", description = "Label for the issued CLI token")
        String tokenName;

        @Option(names = {"--poll-interval"}, defaultValue = "5", description = "Override poll interval in seconds")
        int pollIntervalOverride;

        @Override
        public Integer call() {
            try {
                KertexApiClient api = root.client();
                TokenStore store = new TokenStore();
                JsonNode device = api.startDeviceLogin();
                String deviceCode = device.path("deviceCode").asText();
                String userCode = device.path("userCode").asText();
                String verificationUri = device.path("verificationUri").asText();
                int intervalSeconds = pollIntervalOverride > 0
                        ? pollIntervalOverride
                        : Math.max(1, device.path("intervalSeconds").asInt(5));

                System.out.println("To authenticate, open: " + verificationUri);
                System.out.println("Enter verification code: " + userCode);
                System.out.println("Waiting for approval...");

                while (true) {
                    Thread.sleep(intervalSeconds * 1000L);
                    JsonNode poll = api.pollDeviceToken(deviceCode, tokenName);
                    String status = poll.path("status").asText("").toUpperCase(Locale.ROOT);
                    switch (status) {
                        case "PENDING" -> {
                            // Continue polling
                        }
                        case "APPROVED" -> {
                            String token = poll.path("token").asText();
                            store.saveToken(token);
                            System.out.println("Authenticated successfully. Token saved to " + store.tokenFile());
                            return 0;
                        }
                        case "DENIED" -> {
                            System.err.println("Login request was denied.");
                            return 1;
                        }
                        case "EXPIRED" -> {
                            System.err.println("Device code expired. Please run `kertex login` again.");
                            return 1;
                        }
                        default -> {
                            System.err.println("Unexpected login status: " + status);
                            return 1;
                        }
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                System.err.println("Login cancelled.");
                return 130;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    @Command(name = "link", description = "Link the current directory to a Kertex project")
    static class LinkCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Parameters(index = "0", arity = "0..1", description = "Project ID to link")
        String projectId;

        @Option(names = {"--slug"}, description = "Project slug to store in .kertex.json")
        String slug;

        @Option(names = {"--dir"}, defaultValue = ".", description = "Directory to write .kertex.json into")
        Path directory;

        @Override
        public Integer call() {
            try {
                String resolvedId = projectId;
                String resolvedSlug = slug;
                if (resolvedId == null || resolvedId.isBlank()) {
                    JsonNode projects = root.client().listProjects();
                    if (!projects.isArray() || projects.isEmpty()) {
                        System.err.println("No projects found. Create a project in the dashboard first.");
                        return 1;
                    }
                    System.out.println("Available projects:");
                    for (JsonNode p : projects) {
                        System.out.printf("  %s  (%s)%n", p.path("id").asText(), p.path("slug").asText());
                    }
                    System.out.println("Re-run: kertex link <projectId>");
                    return 1;
                }
                if (resolvedSlug == null || resolvedSlug.isBlank()) {
                    try {
                        JsonNode project = root.client().getProject(resolvedId);
                        resolvedSlug = project.path("slug").asText(resolvedId);
                    } catch (Exception ignored) {
                        resolvedSlug = resolvedId;
                    }
                }
                ProjectLink link = new ProjectLink(resolvedId.trim(), resolvedSlug.trim(), root.resolveApiUrl());
                link.write(directory);
                System.out.println("Linked " + directory.toAbsolutePath().normalize()
                        + " -> " + link.slug() + " (" + link.projectId() + ")");
                return 0;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    @Command(name = "deploy", description = "Package and deploy the current directory")
    static class DeployCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Option(names = {"--dir"}, defaultValue = ".", description = "Directory to deploy")
        Path sourceDir;

        @Option(names = {"--project"}, description = "Project ID (overrides .kertex.json)")
        String projectId;

        @Option(names = {"--no-follow"}, description = "Exit immediately after upload without streaming logs")
        boolean noFollow;

        @Override
        public Integer call() {
            Path tempZip = null;
            AtomicBoolean interruptedByUser = new AtomicBoolean(false);
            Thread shutdownHook = new Thread(() -> {
                interruptedByUser.set(true);
                System.out.println("\nStopped following logs. Deployment continues in the background.");
            });

            try {
                String resolvedProjectId = root.resolveProjectId(projectId);
                SafeZipper zipper = new SafeZipper();
                tempZip = Files.createTempFile("kertex-deploy-", ".zip");

                SafeZipper.ZipSummary summary = zipper.zipDirectory(sourceDir, tempZip);
                System.out.printf("Packaged %d files (%d bytes, %d symlinks skipped).%n",
                        summary.fileCount(), summary.totalBytes(), summary.skippedSymlinks());

                KertexApiClient api = root.client();
                JsonNode uploaded = api.uploadDeploymentZip(resolvedProjectId, tempZip);
                String deploymentId = uploaded.hasNonNull("deploymentId")
                        ? uploaded.get("deploymentId").asText()
                        : uploaded.path("id").asText();
                String status = uploaded.path("status").asText("QUEUED");
                String previewUrl = uploaded.path("previewUrl").asText("");

                System.out.println("Deployment queued: " + deploymentId + " (" + status + ")");
                if (!previewUrl.isBlank()) {
                    System.out.println("Preview URL: " + previewUrl);
                }
                if (noFollow || deploymentId.isBlank()) {
                    return 0;
                }

                Runtime.getRuntime().addShutdownHook(shutdownHook);
                try {
                    api.streamDeploymentLogs(deploymentId, interruptedByUser, System.out::println);
                } catch (InterruptedException e) {
                    interruptedByUser.set(true);
                    System.out.println("Stopped following logs. Deployment continues in the background.");
                    return 0;
                } finally {
                    try {
                        Runtime.getRuntime().removeShutdownHook(shutdownHook);
                    } catch (IllegalStateException ignored) {
                        // JVM is already shutting down
                    }
                }

                if (interruptedByUser.get()) {
                    return 0;
                }

                JsonNode finalDeployment = api.getDeployment(deploymentId);
                String finalStatus = finalDeployment.path("status").asText("").toUpperCase(Locale.ROOT);
                System.out.println("Final status: " + finalStatus);
                if (TERMINAL_FAILURE_STATUSES.contains(finalStatus)) {
                    System.err.println("Deployment failed. Run `kertex explain " + deploymentId + "` for diagnosis.");
                    return 1;
                }
                return 0;
            } catch (Exception e) {
                if (interruptedByUser.get()) {
                    return 0;
                }
                return handleError(e);
            } finally {
                if (tempZip != null) {
                    try {
                        Files.deleteIfExists(tempZip);
                    } catch (Exception ignored) {
                        // best-effort temp cleanup
                    }
                }
            }
        }
    }

    @Command(name = "logs", description = "Show or follow logs for a deployment")
    static class LogsCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Parameters(index = "0", description = "Deployment ID")
        String deploymentId;

        @Override
        public Integer call() {
            AtomicBoolean stopFlag = new AtomicBoolean(false);
            Thread shutdownHook = new Thread(() -> stopFlag.set(true));
            Runtime.getRuntime().addShutdownHook(shutdownHook);
            try {
                root.client().streamDeploymentLogs(deploymentId, stopFlag, System.out::println);
                return 0;
            } catch (InterruptedException e) {
                return 0;
            } catch (Exception e) {
                return stopFlag.get() ? 0 : handleError(e);
            } finally {
                try {
                    Runtime.getRuntime().removeShutdownHook(shutdownHook);
                } catch (IllegalStateException ignored) {
                    // JVM is already shutting down
                }
            }
        }
    }

    @Command(name = "ls", description = "List deployments for the linked project")
    static class LsCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Option(names = {"--project"}, description = "Project ID (overrides .kertex.json)")
        String projectId;

        @Override
        public Integer call() {
            try {
                String resolvedProjectId = root.resolveProjectId(projectId);
                JsonNode deployments = root.client().listDeployments(resolvedProjectId);
                if (!deployments.isArray() || deployments.isEmpty()) {
                    System.out.println("No deployments found.");
                    return 0;
                }
                for (JsonNode d : deployments) {
                    String id = d.path("id").asText();
                    String status = d.path("status").asText();
                    String branch = d.path("branch").asText("-");
                    String source = d.path("triggerSource").asText("-");
                    String created = d.path("createdAt").asText("-");
                    String currentMark = d.path("isCurrent").asBoolean(false) ? " [LIVE]" : "";
                    System.out.printf("%-36s  %-10s  %-10s  %-6s  %s%s%n",
                            id, status, branch, source, created, currentMark);
                }
                return 0;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    @Command(name = "rollback", description = "Roll back the live site to a previous deployment")
    static class RollbackCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Parameters(index = "0", description = "Target deployment ID")
        String deploymentId;

        @Override
        public Integer call() {
            try {
                JsonNode result = root.client().rollbackDeployment(deploymentId);
                System.out.println("Rolled back to deployment " + result.path("id").asText(deploymentId)
                        + " (pinned: " + result.path("isPinned").asBoolean(true) + ")");
                return 0;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    @Command(
            name = "env",
            description = "Manage project environment variables",
            subcommands = {EnvAddCommand.class}
    )
    static class EnvCommand implements Runnable {
        @ParentCommand
        KertexCli root;

        @Override
        public void run() {
            CommandLine.usage(this, System.out);
        }
    }

    @Command(name = "add", description = "Add or update an environment variable (write-only)")
    static class EnvAddCommand implements Callable<Integer> {
        @ParentCommand
        EnvCommand envParent;

        @Parameters(index = "0", description = "Environment variable key")
        String key;

        @Parameters(index = "1", description = "Environment variable value")
        String value;

        @Option(names = {"--project"}, description = "Project ID (overrides .kertex.json)")
        String projectId;

        @Override
        public Integer call() {
            try {
                String resolvedProjectId = envParent.root.resolveProjectId(projectId);
                envParent.root.client().putEnvVar(resolvedProjectId, key, value);
                System.out.println("Saved environment variable: " + key);
                return 0;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    @Command(name = "explain", description = "Explain why a deployment failed")
    static class ExplainCommand implements Callable<Integer> {
        @ParentCommand
        KertexCli root;

        @Parameters(index = "0", description = "Deployment ID")
        String deploymentId;

        @Option(names = {"--agent"}, description = "Print a ready-to-paste AI-agent fix prompt (Markdown)")
        boolean agent;

        @Option(names = {"--format"}, defaultValue = "md", description = "Report format: md or json")
        String format;

        @Override
        public Integer call() {
            try {
                String effectiveFormat = agent ? "md" : format;
                String report = root.client().fetchErrorReport(deploymentId, effectiveFormat);
                System.out.println(report);
                return 0;
            } catch (Exception e) {
                return handleError(e);
            }
        }
    }

    public static void main(String[] args) {
        int exitCode = new CommandLine(new KertexCli()).execute(args);
        System.exit(exitCode);
    }
}
