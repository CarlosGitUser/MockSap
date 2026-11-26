package com.learning.mocksap.user.dto.request;

import jakarta.validation.constraints.Size;

public record PatchUserRequest (
        @Size(min = 3, max = 64, message = "El nombre debe ser entre 3 y 64 caracteres") String displayName,
        @Size(max = 255, message = "El tamaño maximo del avatar es 255 caracteres") String avatarUrl
) {

    public PatchUserRequest{
        displayName = displayName == null ? null : displayName.strip();
        avatarUrl = avatarUrl == null ? null : avatarUrl.strip();
    }
}
