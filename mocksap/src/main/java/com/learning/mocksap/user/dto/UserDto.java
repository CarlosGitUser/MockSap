package com.learning.mocksap.user.dto;

import com.learning.mocksap.user.UserEntity;
import java.util.UUID;

public record UserDto(
        UUID id,
        String username,
        String displayName,
        String avatarUrl
) {
    public static UserDto fromEntity(UserEntity user) {
        return new UserDto(user.getId(), user.getUsername(), user.getDisplayName(), user.getAvatarUrl());
    }
}
