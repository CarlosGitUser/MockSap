package com.learning.mocksap.user.dto.request;

import jakarta.validation.constraints.NotEmpty;

public record SearchUserRequest(
        @NotEmpty
        String prefix) {
}
