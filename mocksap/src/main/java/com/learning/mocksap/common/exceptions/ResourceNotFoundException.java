package com.learning.mocksap.common.exceptions;

import org.springframework.http.HttpStatus;

public class ResourceNotFoundException extends ApiException {
    private final String code;

    public ResourceNotFoundException(String message) {
        this("404", message);
    }

    public ResourceNotFoundException(String code, String message) {
        super(HttpStatus.NOT_FOUND, message);
        this.code = code;
    }

    public String getCode(){
        return code;
    }
}
