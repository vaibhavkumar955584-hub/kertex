package com.kertex.worker;

import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class WorkerUnitTest {

    @TempDir
    Path tempDir;

    @Test
    void frameworkDetectorDetectsViteAndMultipleLockfiles() throws IOException {
        Path repo = tempDir.resolve("vite-repo");
        Files.createDirectories(repo);
        Files.writeString(repo.resolve("package.json"), """
                {"name":"demo","devDependencies":{"vite":"^5.0.0"}}
                """);
        Files.writeString(repo.resolve("pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
        Files.writeString(repo.resolve("package-lock.json"), "{}\n");

        DetectedProject p = FrameworkDetector.detect(repo, null, null, null);
        assertEquals(FrameworkType.VITE, p.framework());
        assertEquals(PackageManager.PNPM, p.packageManager());
        assertEquals("dist", p.outputDir());
        assertEquals("pnpm run build", p.buildCommand());
        assertTrue(p.warnings().stream().anyMatch(w -> "MULTIPLE_LOCKFILES".equals(w.code())));
    }

    @Test
    void frameworkDetectorDetectsCraAngularAstroNextExportAndPlainHtml() throws IOException {
        Path cra = tempDir.resolve("cra");
        Files.createDirectories(cra);
        Files.writeString(cra.resolve("package.json"), "{\"dependencies\":{\"react-scripts\":\"5.0.1\"}}");
        assertEquals(FrameworkType.CRA, FrameworkDetector.detect(cra, null, null, null).framework());
        assertEquals("build", FrameworkDetector.detect(cra, null, null, null).outputDir());

        Path angular = tempDir.resolve("angular");
        Files.createDirectories(angular);
        Files.writeString(angular.resolve("package.json"), "{\"dependencies\":{\"@angular/core\":\"^18.0.0\"}}");
        Files.writeString(angular.resolve("angular.json"), "{\"projects\":{\"web-app\":{}}}");
        DetectedProject ng = FrameworkDetector.detect(angular, null, null, null);
        assertEquals(FrameworkType.ANGULAR, ng.framework());
        assertEquals("dist/web-app/browser", ng.outputDir());

        Path astro = tempDir.resolve("astro");
        Files.createDirectories(astro);
        Files.writeString(astro.resolve("package.json"), "{\"dependencies\":{\"astro\":\"^4.0.0\"}}");
        assertEquals(FrameworkType.ASTRO, FrameworkDetector.detect(astro, null, null, null).framework());

        Path next = tempDir.resolve("next");
        Files.createDirectories(next);
        Files.writeString(next.resolve("package.json"), "{\"dependencies\":{\"next\":\"14.2.0\"}}");
        Files.writeString(next.resolve("next.config.mjs"), "export default { output: 'export' };");
        DetectedProject nx = FrameworkDetector.detect(next, null, null, null);
        assertEquals(FrameworkType.NEXT_EXPORT, nx.framework());
        assertEquals("out", nx.outputDir());

        Path plain = tempDir.resolve("plain");
        Files.createDirectories(plain);
        Files.writeString(plain.resolve("index.html"), "<h1>Hello</h1>");
        DetectedProject pl = FrameworkDetector.detect(plain, null, null, null);
        assertEquals(FrameworkType.PLAIN_HTML, pl.framework());
        assertNull(pl.buildCommand());
    }

    @Test
    void frameworkDetectorRejectsTraversalRootDir() {
        assertThrows(IllegalArgumentException.class,
                () -> FrameworkDetector.detect(tempDir, "../outside", null, null));
    }

    @Test
    void tarArchiverRejectsPathTraversalAndSymlinks() throws IOException {
        Path traversalTar = tempDir.resolve("traversal.tar");
        try (OutputStream fos = Files.newOutputStream(traversalTar);
             TarArchiveOutputStream tos = new TarArchiveOutputStream(fos)) {
            byte[] data = "evil".getBytes(StandardCharsets.UTF_8);
            TarArchiveEntry entry = new TarArchiveEntry("../escape.txt");
            entry.setSize(data.length);
            tos.putArchiveEntry(entry);
            tos.write(data);
            tos.closeArchiveEntry();
        }
        assertThrows(SecurityException.class,
                () -> TarArchiver.extractSafely(traversalTar, tempDir.resolve("dest1"), 100, 1024 * 1024));

        Path symlinkTar = tempDir.resolve("symlink.tar");
        try (OutputStream fos = Files.newOutputStream(symlinkTar);
             TarArchiveOutputStream tos = new TarArchiveOutputStream(fos)) {
            TarArchiveEntry entry = new TarArchiveEntry("etc-passwd", TarArchiveEntry.LF_SYMLINK);
            entry.setLinkName("/etc/passwd");
            tos.putArchiveEntry(entry);
            tos.closeArchiveEntry();
        }
        assertThrows(SecurityException.class,
                () -> TarArchiver.extractSafely(symlinkTar, tempDir.resolve("dest2"), 100, 1024 * 1024));
    }

    @Test
    void atomicPublisherPublishesAndSwapsCurrentRelease() throws IOException {
        Path sitesRoot = tempDir.resolve("sites");
        AtomicPublisher publisher = new AtomicPublisher(sitesRoot);

        Path v1 = tempDir.resolve("build-v1");
        Files.createDirectories(v1);
        Files.writeString(v1.resolve("index.html"), "<h1>Version 1</h1>");
        AtomicPublisher.PublishResult r1 = publisher.publishFromDirectory("demo-vite", "dep-1", v1);
        assertEquals("<h1>Version 1</h1>", Files.readString(r1.liveLink().resolve("index.html")));

        Path v2 = tempDir.resolve("build-v2");
        Files.createDirectories(v2);
        Files.writeString(v2.resolve("index.html"), "<h1>Version 2</h1>");
        AtomicPublisher.PublishResult r2 = publisher.publishFromDirectory("demo-vite", "dep-2", v2);
        assertEquals("<h1>Version 2</h1>", Files.readString(r2.liveLink().resolve("index.html")));
        assertTrue(Files.exists(sitesRoot.resolve("_releases/dep-1/index.html")));
        assertTrue(Files.exists(sitesRoot.resolve("_releases/dep-2/index.html")));
    }

    @Test
    void tarArchiverExcludesGitAndNodeModules() throws IOException {
        Path src = tempDir.resolve("src");
        Files.createDirectories(src.resolve(".git"));
        Files.createDirectories(src.resolve("node_modules/pkg"));
        Files.createDirectories(src.resolve("public"));
        Files.writeString(src.resolve(".git/config"), "secret");
        Files.writeString(src.resolve("node_modules/pkg/index.js"), "ignored");
        Files.writeString(src.resolve("public/index.html"), "<h1>ok</h1>");

        Path tar = tempDir.resolve("src.tar");
        TarArchiver.packDirectory(src, tar);

        Path out = tempDir.resolve("unpacked");
        TarArchiver.extractSafely(tar, out, 100, 1024 * 1024);

        assertTrue(Files.exists(out.resolve("public/index.html")));
        assertFalse(Files.exists(out.resolve(".git")));
        assertFalse(Files.exists(out.resolve("node_modules")));
    }
}
