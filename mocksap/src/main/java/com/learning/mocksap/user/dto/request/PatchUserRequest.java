package com.learning.mocksap.user.dto.request;

import jakarta.validation.constraints.Size;
import tools.jackson.databind.JsonNode;

public record PatchUserRequest (
        @Size(min = 3, max = 64, message = "El nombre debe ser entre 3 y 64 caracteres") String displayName,
        JsonNode avatarUrl
) {

    public PatchUserRequest{
        displayName = displayName == null ? null : displayName.strip();
    }
}
