package com.learning.mocksap.common;

public record ApiErrorResponse(
        int status,
        String message
) {
}
