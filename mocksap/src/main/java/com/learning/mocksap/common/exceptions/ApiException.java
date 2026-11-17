package com.learning.mocksap.common.exceptions;

import org.springframework.http.HttpStatus;
import org.springframework.util.Assert;

/** Error de negocio cuyo mensaje es público y puede devolverse al cliente. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;

    public ApiException(HttpStatus status, String message) {
        super(message);
        Assert.notNull(status, "El estado HTTP es obligatorio");
        Assert.isTrue(status.isError(), "El estado HTTP debe ser un error 4xx o 5xx");
        Assert.hasText(message, "El mensaje público es obligatorio");
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
