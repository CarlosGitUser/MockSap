package com.learning.mocksap.user.dto;

import com.learning.mocksap.user.UserEntity;

public record UserDto(
        String username,
        String displayName
) {
    public static UserDto fromEntity(UserEntity user){
        return new UserDto(user.getUsername(), user.getDisplayName());
    }
}
