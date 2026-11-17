package com.learning.mocksap.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterUserRequest(
        @NotBlank(message = "El usuario es obligatorio")
        @Size(min = 3, max = 64, message = "El usuario debe tener entre 3 y 64 caracteres")
        String username,
        @NotBlank(message = "La contraseña es obligatoria")
        @Size(min = 4, message = "La contraseña debe tener al menos 4 caracteres")
        String password,
        @NotBlank(message = "El nombre para mostrar es obligatorio")
        String displayName
        ) {
}
