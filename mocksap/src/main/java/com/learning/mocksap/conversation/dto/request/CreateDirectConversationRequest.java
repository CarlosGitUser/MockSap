package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.NotBlank;

public record CreateDirectConversationRequest(
        @NotBlank
        String username
) {
}
