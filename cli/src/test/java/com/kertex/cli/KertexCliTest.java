package com.kertex.cli;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import picocli.CommandLine;
import picocli.CommandLine.ParseResult;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
        assertEquals("deploy", new CommandLine(new KertexCli()).parseArgs("deploy", "--no-follow").subcommand().commandSpec().name());
        assertEquals("logs", new CommandLine(new KertexCli()).parseArgs("logs", "dpl_1").subcommand().commandSpec().name());
        assertEquals("ls", new CommandLine(new KertexCli()).parseArgs("ls").subcommand().commandSpec().name());
        assertEquals("rollback", new CommandLine(new KertexCli()).parseArgs("rollback", "dpl_0").subcommand().commandSpec().name());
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
