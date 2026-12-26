package com.kertex.worker;

import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorPromptExporter;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Worker entrypoint supporting both:
 * - Single-build CLI mode: {@code kertex-worker --repo <git-url> --slug <project-slug> ...}
 * - Daemon mode consuming Redis Streams: {@code --mode daemon} (or {@code KERTEX_MODE=daemon} / {@code REDIS_URL} set without {@code --repo})
 */
public final class WorkerMain {

    private WorkerMain() {}

    public static void main(String[] args) {
        Map<String, String> opts = parseArgs(args);
        String mode = opts.getOrDefault("mode", System.getenv().getOrDefault("KERTEX_MODE", ""));
        String repoUrl = opts.get("repo");
        String redisUrl = opts.getOrDefault("redis-url", System.getenv().getOrDefault("REDIS_URL", ""));

        boolean daemonMode = "daemon".equalsIgnoreCase(mode)
                || (repoUrl == null && !redisUrl.isBlank());

        if (daemonMode) {
            runDaemon(opts, redisUrl);
            return;
        }

        String slug = opts.get("slug");
        if (repoUrl == null || slug == null) {
            System.err.println("Usage: kertex-worker --repo <git-url> --slug <project-slug> [--ref main] [--sites-root _sites] [--image kertex-builder:latest]");
            System.err.println("   or: kertex-worker --mode daemon --redis-url redis://localhost:6379 [--sites-root _sites] [--image kertex-builder:latest]");
            System.exit(2);
        }

        String ref = opts.get("ref");
        Path sitesRoot = Path.of(opts.getOrDefault("sites-root", envOrDefault("KERTEX_SITES_ROOT", "_sites")));
        String image = opts.getOrDefault("image", envOrDefault("KERTEX_BUILD_IMAGE", "kertex-builder:latest"));
        String deploymentId = opts.getOrDefault("deployment-id", "dep-" + UUID.randomUUID().toString().substring(0, 8));

        BuildRequest req = new BuildRequest(
                deploymentId,
                slug,
                repoUrl,
                ref,
                opts.get("root-dir"),
                opts.get("build-cmd"),
                opts.get("output-dir"),
                opts.getOrDefault("node-version", "20"),
                Map.of()
        );

        DockerBuildRunner runner = new DockerBuildRunner(image, sitesRoot);
        BuildResult result = runner.run(req);

        System.out.println("========================================");
        System.out.println("Deployment : " + result.deploymentId());
        System.out.println("Slug       : " + result.slug());
        System.out.println("Status     : " + result.status());
        System.out.println("Framework  : " + (result.framework() != null ? result.framework().getDisplayName() : "Unknown"));
        System.out.println("Commit     : " + result.commitSha());
        if (result.liveLink() != null) {
            System.out.println("Live path  : " + result.liveLink());
            System.out.println("Local URL  : http://" + result.slug() + ".localhost:8088");
        }
        System.out.println("========================================");

        if (result.status() != DeploymentStatus.READY) {
            ErrorPromptExporter.Context ctx = new ErrorPromptExporter.Context(
                    result.slug(),
                    ref != null ? ref : "default",
                    result.commitSha(),
                    result.framework(),
                    result.packageManager(),
                    result.rootDir(),
                    result.buildCommand(),
                    result.outputDir(),
                    req.nodeVersion(),
                    result.diagnosis(),
                    result.log(),
                    result.warnings(),
                    req.envVars()
            );
            System.err.println("\n--- AI-AGENT FIX PROMPT ---\n");
            System.err.println(ErrorPromptExporter.toMarkdownPrompt(ctx));
            System.exit(1);
        }
    }

    private static void runDaemon(Map<String, String> opts, String redisUrl) {
        if (redisUrl == null || redisUrl.isBlank()) {
            System.err.println("REDIS_URL (or --redis-url) is required in daemon mode.");
            System.exit(2);
        }
        Path sitesRoot = Path.of(opts.getOrDefault("sites-root", envOrDefault("KERTEX_SITES_ROOT", "/srv/sites")));
        String image = opts.getOrDefault("image", envOrDefault("KERTEX_BUILD_IMAGE", "kertex-builder:latest"));
        String consumerName = opts.getOrDefault("consumer", envOrDefault("KERTEX_WORKER_ID", "worker-" + UUID.randomUUID().toString().substring(0, 8)));
        String configuredNetwork = opts.getOrDefault("build-network", System.getenv("KERTEX_BUILD_NETWORK"));
        String buildNetwork = (configuredNetwork == null || configuredNetwork.isBlank())
                ? "kertex-build-net"
                : configuredNetwork.trim();
        if (configuredNetwork == null || configuredNetwork.isBlank()) {
            System.out.println("[kertex-worker] KERTEX_BUILD_NETWORK unset in daemon mode; defaulting to isolated network '" + buildNetwork + "'.");
        } else {
            System.out.println("[kertex-worker] Using configured build network override '" + buildNetwork + "'.");
        }

        DockerBuildRunner runner = new DockerBuildRunner(image, sitesRoot, buildNetwork);
        try (RedisStreamTransport transport = new JedisStreamTransport(redisUrl)) {
            RedisStreamWorker worker = new RedisStreamWorker(transport, runner, consumerName);
            Runtime.getRuntime().addShutdownHook(new Thread(worker::stop, "kertex-worker-shutdown"));
            worker.runForever();
        }
    }

    private static String envOrDefault(String name, String fallback) {
        String val = System.getenv(name);
        return (val == null || val.isBlank()) ? fallback : val;
    }

    private static Map<String, String> parseArgs(String[] args) {
        Map<String, String> map = new HashMap<>();
        for (int i = 0; i < args.length; i++) {
            String arg = args[i];
            if (arg.startsWith("--") && i + 1 < args.length) {
                map.put(arg.substring(2), args[++i]);
            }
        }
        return map;
    }
}
