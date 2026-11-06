package com.learning.mocksap.auth.dto.request;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotNull  @NotEmpty @Size(min = 3, max = 32) String username,
        @NotNull @NotEmpty String displayName,
        @NotNull @NotEmpty @Size(min = 4) String rawPassword
) {
}
