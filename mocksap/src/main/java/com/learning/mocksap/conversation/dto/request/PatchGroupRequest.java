package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.Size;

public record PatchGroupRequest(
        @Size(min = 1, max = 64) String name,
        @Size(max = 255) String avatarUrl
) {
}
