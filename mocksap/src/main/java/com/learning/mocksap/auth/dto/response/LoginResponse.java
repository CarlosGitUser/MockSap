package com.learning.mocksap.auth.dto.response;

import com.learning.mocksap.user.dto.UserDto;

public record LoginResponse(String accessToken, UserDto user) {
}
