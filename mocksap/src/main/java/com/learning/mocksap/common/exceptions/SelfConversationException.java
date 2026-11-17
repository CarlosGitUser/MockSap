package com.learning.mocksap.common.exceptions;

import org.springframework.http.HttpStatus;

public class SelfConversationException extends ApiException {
    public SelfConversationException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }
}
