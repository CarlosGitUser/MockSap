package com.learning.mocksap;

import com.learning.mocksap.attachment.LocalDiskFileStorage;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import java.io.ByteArrayInputStream;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.*;

class LocalDiskFileStorageTests {
    @Test
    void storesExactBytesAndDeletesIdempotently(@TempDir Path directory) throws Exception {
        var storage = new LocalDiskFileStorage(directory.toString());
        byte[] data = {0, 1, -1};
        String key = storage.store(new ByteArrayInputStream(data), null);
        assertThat(storage.load(key).getContentAsByteArray()).isEqualTo(data);
        storage.delete(key);
        storage.delete(key);
        assertThatThrownBy(() -> storage.load(key)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(directory).isEmptyDirectory();
    }

    @Test
    void rejectsPathsAndNonCanonicalKeys(@TempDir Path directory) {
        var storage = new LocalDiskFileStorage(directory.toString());
        for (String key : new String[]{"../file", directory.toString(), "1-1-1-1-1"}) {
            assertThatIllegalArgumentException().isThrownBy(() -> storage.load(key));
            assertThatIllegalArgumentException().isThrownBy(() -> storage.delete(key));
        }
    }
}
