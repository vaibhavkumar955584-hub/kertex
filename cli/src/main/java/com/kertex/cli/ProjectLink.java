package com.kertex.cli;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ProjectLink(String projectId, String slug, String apiUrl) {

    public static final String LINK_FILE_NAME = ".kertex.json";
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public static Optional<ProjectLink> read(Path directory) {
        Path file = directory.resolve(LINK_FILE_NAME);
        if (!Files.isRegularFile(file)) {
            return Optional.empty();
        }
        try {
            return Optional.of(MAPPER.readValue(file.toFile(), ProjectLink.class));
        } catch (IOException e) {
            return Optional.empty();
        }
    }

    public void write(Path directory) throws IOException {
        Path file = directory.resolve(LINK_FILE_NAME);
        MAPPER.writerWithDefaultPrettyPrinter().writeValue(file.toFile(), this);
    }
}
