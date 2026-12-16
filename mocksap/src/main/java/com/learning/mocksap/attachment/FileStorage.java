package com.learning.mocksap.attachment;


import org.springframework.core.io.Resource;

import java.io.InputStream;

public interface FileStorage {
    String store(InputStream data, String contentType);
    Resource load(String storageKey);
    void delete(String storageKey);
}
