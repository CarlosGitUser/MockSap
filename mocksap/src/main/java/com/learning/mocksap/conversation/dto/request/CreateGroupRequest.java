package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.*;

import java.util.List;

public record CreateGroupRequest(
        @NotBlank
        @Size(max = 64, message = "El nombre del grupo es muy largo")
        String name,
        @Size(max = 256, message = "El url del avatar es muy largo") String avatarUrl,
        @NotEmpty List
                <@NotBlank
                @Size(max = 64, message = "El nombre de usuario es muy largo")
                        String> memberUsernames
) {
}
