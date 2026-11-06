package com.learning.mocksap.auth.dto.response;

import com.learning.mocksap.user.dto.UserDto;

public record AuthResponse(String accessToken, String rawRefreshToken, UserDto user) {
}
