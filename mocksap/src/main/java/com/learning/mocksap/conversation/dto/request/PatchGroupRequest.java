package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.Size;
import tools.jackson.databind.JsonNode;

public record PatchGroupRequest(
        @Size(min = 1, max = 64) String name,
        JsonNode avatarUrl
) {
    public PatchGroupRequest{
        name = name == null ? null : name.strip();
    }
}
