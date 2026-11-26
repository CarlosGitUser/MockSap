package com.learning.mocksap.common.helper;

import com.learning.mocksap.common.exceptions.ApiException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;

public final class AvatarUrlPatch {

    private AvatarUrlPatch() {
    }

    public static String parse(JsonNode avatarUrl) {
        if (avatarUrl == null || avatarUrl.isNull()) {
            return null;
        }
        if (!avatarUrl.isString()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "avatarUrl debe ser texto o null.");
        }

        String value = avatarUrl.asString().strip();
        if (value.isEmpty() || value.length() > 255) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "avatarUrl debe tener entre 1 y 255 caracteres.");
        }
        return value;
    }
}
