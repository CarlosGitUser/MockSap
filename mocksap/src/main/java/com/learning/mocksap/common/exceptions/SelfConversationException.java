package com.learning.mocksap.common.exceptions;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

@ResponseStatus(HttpStatus.BAD_REQUEST)
public class SelfConversationException extends RuntimeException {
    public SelfConversationException(String message) {
        super(message);
    }
}
