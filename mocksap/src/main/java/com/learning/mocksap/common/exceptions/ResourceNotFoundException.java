package com.learning.mocksap.common.exceptions;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

@ResponseStatus(HttpStatus.NOT_FOUND)
public class ResourceNotFoundException extends RuntimeException {
    private final String code;
    public ResourceNotFoundException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode(){
        return code;
    }
}
