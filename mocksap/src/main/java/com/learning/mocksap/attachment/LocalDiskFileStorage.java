package com.learning.mocksap.attachment;

import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

@Service
public class LocalDiskFileStorage implements FileStorage {
    private final Path root;

    public LocalDiskFileStorage(@Value("${attachment.path}") String directory) {
        root = Path.of(directory).toAbsolutePath().normalize();
    }

    @Override
    public String store(InputStream data, String contentType) {
        String storageKey = UUID.randomUUID().toString();
        Path destination = root.resolve(storageKey);
        Path temporaryFile = null;

        try {
            Files.createDirectories(root);
            temporaryFile = Files.createTempFile(root, "upload-", ".tmp");

            Files.copy(data, temporaryFile, StandardCopyOption.REPLACE_EXISTING);
            Files.move(temporaryFile, destination);

            return storageKey;
        } catch (IOException error) {
            if (temporaryFile != null) {
                try {
                    Files.deleteIfExists(temporaryFile);
                } catch (IOException cleanupError) {
                    error.addSuppressed(cleanupError);
                }
            }
            throw new UncheckedIOException("No se pudo guardar el adjunto", error);
        }
    }

    @Override
    public Resource load(String storageKey) {
        Path file = resolveKey(storageKey);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || !Files.isReadable(file)) {
            throw new ResourceNotFoundException("Archivo no encontrado");
        }
        return new FileSystemResource(file);
    }

    private Path resolveKey(String storageKey) {
        if (storageKey == null || !UUID.fromString(storageKey).toString().equals(storageKey)) {
            throw new IllegalArgumentException("Clave de almacenamiento inválida");
        }
        return root.resolve(storageKey);
    }

    @Override
    public void delete(String storageKey) {
        try {
            Files.deleteIfExists(resolveKey(storageKey));
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo eliminar el adjunto", e);
        }
    }
}
