package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record CreateGroupRequest(
        @NotBlank String name,
        String avatarUrl,
        @NotEmpty List<@NotBlank String> memberUsernames
) {
}
