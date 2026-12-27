package com.kertex.cli;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.common.PreDeployWarning;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import picocli.CommandLine;
import picocli.CommandLine.ParseResult;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class KertexCliTest {

    @TempDir
    Path tempDir;

    @Test
    void parsesExplainWithAgentFlag() {
        KertexCli root = new KertexCli();
        ParseResult result = new CommandLine(root).parseArgs("--api-url", "https://kertex.example.com", "explain", "dpl_123", "--agent");

        assertEquals("https://kertex.example.com", root.apiUrl);
        assertTrue(result.hasSubcommand());
        ParseResult sub = result.subcommand();
        assertEquals("explain", sub.commandSpec().name());
        KertexCli.ExplainCommand cmd = (KertexCli.ExplainCommand) sub.commandSpec().userObject();
        assertEquals("dpl_123", cmd.deploymentId);
        assertTrue(cmd.agent);
    }

    @Test
    void parsesEnvAddSubcommand() {
        KertexCli root = new KertexCli();
        ParseResult result = new CommandLine(root).parseArgs("env", "add", "VITE_API_URL", "https://api.example.com", "--project", "proj-1");

        assertEquals("env", result.subcommand().commandSpec().name());
        ParseResult addResult = result.subcommand().subcommand();
        assertEquals("add", addResult.commandSpec().name());
        KertexCli.EnvAddCommand cmd = (KertexCli.EnvAddCommand) addResult.commandSpec().userObject();
        assertEquals("VITE_API_URL", cmd.key);
        assertEquals("https://api.example.com", cmd.value);
        assertEquals("proj-1", cmd.projectId);
    }

    @Test
    void parsesCoreSubcommands() {
        assertEquals("login", new CommandLine(new KertexCli()).parseArgs("login", "--name", "laptop").subcommand().commandSpec().name());
        assertEquals("link", new CommandLine(new KertexCli()).parseArgs("link", "proj-1", "--slug", "demo").subcommand().commandSpec().name());
        assertEquals("check", new CommandLine(new KertexCli()).parseArgs("check", "--strict").subcommand().commandSpec().name());
        assertEquals("deploy", new CommandLine(new KertexCli()).parseArgs("deploy", "--no-follow").subcommand().commandSpec().name());
        assertEquals("logs", new CommandLine(new KertexCli()).parseArgs("logs", "dpl_1").subcommand().commandSpec().name());
        assertEquals("ls", new CommandLine(new KertexCli()).parseArgs("ls").subcommand().commandSpec().name());
        assertEquals("rollback", new CommandLine(new KertexCli()).parseArgs("rollback", "dpl_0").subcommand().commandSpec().name());
        assertEquals("explain", new CommandLine(new KertexCli()).parseArgs("explain", "dpl_1").subcommand().commandSpec().name());
    }

    @Test
    void parsesDeployProdFlagAndDefaultsToPreview() {
        KertexCli prodRoot = new KertexCli();
        ParseResult prodResult = new CommandLine(prodRoot).parseArgs("deploy", "--prod", "--no-follow");
        KertexCli.DeployCommand prodCmd = (KertexCli.DeployCommand) prodResult.subcommand().commandSpec().userObject();
        assertTrue(prodCmd.prod);
        assertTrue(prodCmd.noFollow);

        KertexCli previewRoot = new KertexCli();
        ParseResult previewResult = new CommandLine(previewRoot).parseArgs("deploy");
        KertexCli.DeployCommand previewCmd = (KertexCli.DeployCommand) previewResult.subcommand().commandSpec().userObject();
        assertFalse(previewCmd.prod);
    }

    @Test
    void checkCommandExitCodesForCi() throws IOException {
        Path cleanDir = tempDir.resolve("clean app");
        Files.createDirectories(cleanDir.resolve("src"));
        Files.writeString(cleanDir.resolve("package.json"), "{\"name\":\"clean\"}");
        Files.writeString(cleanDir.resolve("package-lock.json"), "{}");
        Files.writeString(cleanDir.resolve("src/main.ts"), "export const ok = true;");

        int cleanExit = new CommandLine(new KertexCli()).execute("check", "--dir", cleanDir.toString());
        assertEquals(0, cleanExit);

        Path warnDir = tempDir.resolve("warn app");
        Files.createDirectories(warnDir.resolve("src"));
        Files.writeString(warnDir.resolve("package.json"), "{\"name\":\"warn\"}");
        Files.writeString(warnDir.resolve("src/api.ts"), "export const url = 'http://localhost:3000/api';");

        assertEquals(0, new CommandLine(new KertexCli()).execute("check", "--dir", warnDir.toString()));
        assertEquals(1, new CommandLine(new KertexCli()).execute("check", "--dir", warnDir.toString(), "--strict"));

        Path badDir = tempDir.resolve("bad app");
        Files.createDirectories(badDir);
        Files.writeString(badDir.resolve(".env"), "API_KEY=do_not_commit");
        Files.writeString(badDir.resolve("package.json"), "{\"name\":\"bad\"}");

        List<PreDeployWarning> badWarnings = LocalPreDeployChecker.scan(badDir);
        assertTrue(badWarnings.stream().anyMatch(w -> w.code().equals("COMMITTED_ENV_FILE")));
        assertEquals(1, new CommandLine(new KertexCli()).execute("check", "--dir", badDir.toString()));
    }

    @Test
    void checkCommandDetectsMissingDirectoryAndFormatsDiagnosis() throws Exception {
        Path missing = tempDir.resolve("does-not-exist");
        assertEquals(1, new CommandLine(new KertexCli()).execute("check", "--dir", missing.toString()));

        String json = """
                {
                  "errorCode": "OUTPUT_DIR_MISSING",
                  "title": "Build output directory not found",
                  "explanation": "Vite built to dist/, but project outputDir is set to build/.",
                  "suggestedFix": "Set outputDir to 'dist' in project settings."
                }
                """;
        String text = KertexCli.formatDiagnosisPlainText(new ObjectMapper().readTree(json));
        assertTrue(text.contains("OUTPUT_DIR_MISSING"));
        assertTrue(text.contains("Build output directory not found"));
        assertTrue(text.contains("Suggested fix: Set outputDir to 'dist'"));
    }

    @Test
    void projectLinkRoundTripsJson() throws IOException {
        ProjectLink link = new ProjectLink("11111111-1111-1111-1111-111111111111", "my-app", "https://kertex.example.com");
        link.write(tempDir);

        Optional<ProjectLink> loaded = ProjectLink.read(tempDir);
        assertTrue(loaded.isPresent());
        assertEquals(link, loaded.get());
    }
}
