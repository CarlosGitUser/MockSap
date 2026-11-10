package com.learning.mocksap.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterUserRequest(
        @NotNull @NotEmpty @Size(min = 3, max = 64)
        String username,
        @NotNull @NotEmpty @Size(min = 4)
        String password,
        @NotBlank
        String displayName
        ) {
}
