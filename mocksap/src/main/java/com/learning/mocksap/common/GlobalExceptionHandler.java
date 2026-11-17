package com.learning.mocksap.common;

import com.learning.mocksap.common.exceptions.ApiException;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import java.util.stream.Collectors;
import java.util.stream.Stream;

@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final String INTERNAL_ERROR_MESSAGE = "Ocurrió un error interno. Intenta nuevamente más tarde.";

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiErrorResponse> handleApiException(ApiException exception) {
        return error(exception.getStatus(), exception.getMessage());
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ApiErrorResponse> handleAuthentication(AuthenticationException exception) {
        return error(HttpStatus.UNAUTHORIZED, "Credenciales inválidas o sesión expirada.");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiErrorResponse> handleAccessDenied(AccessDeniedException exception) {
        return error(HttpStatus.FORBIDDEN, "No tienes permiso para realizar esta acción.");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiErrorResponse> handleInvalidRequest(Exception exception) {
        return error(HttpStatus.BAD_REQUEST, "Los datos de la solicitud no son válidos.");
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConstraintViolation(ConstraintViolationException exception) {
        String message = validationMessage(exception.getConstraintViolations().stream()
                .map(violation -> violation.getPropertyPath() + ": " + violation.getMessage()));
        return error(HttpStatus.BAD_REQUEST, message);
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException exception,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String message = validationMessage(Stream.concat(
                exception.getBindingResult().getFieldErrors().stream()
                        .map(error -> error.getField() + ": " + error.getDefaultMessage()),
                exception.getBindingResult().getGlobalErrors().stream()
                        .map(error -> error.getDefaultMessage())));
        return super.handleExceptionInternal(exception,
                new ApiErrorResponse(status.value(), message), headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(HandlerMethodValidationException exception,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        // Un valor de retorno inválido es un error del servidor, no del usuario.
        if (exception.isForReturnValue()) {
            return handleExceptionInternal(exception, null, headers, status, request);
        }
        String message = validationMessage(Stream.concat(
                exception.getParameterValidationResults().stream().flatMap(result -> {
                    String name = result.getMethodParameter().getParameterName();
                    String parameter = name != null ? name : "parámetro";
                    return result.getResolvableErrors().stream()
                            .map(error -> parameter + ": " + error.getDefaultMessage());
                }),
                exception.getCrossParameterValidationResults().stream().map(error -> error.getDefaultMessage())));
        return super.handleExceptionInternal(exception,
                new ApiErrorResponse(status.value(), message), headers, status, request);
    }

    private static String validationMessage(Stream<String> errors) {
        String details = errors.filter(message -> message != null && !message.isBlank())
                .distinct().sorted().collect(Collectors.joining("; "));
        return details.isBlank() ? "Los datos de la solicitud no son válidos." : "Validación fallida: " + details;
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleUnexpected(Exception exception) {
        log.error("Error inesperado al procesar la solicitud", exception);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, INTERNAL_ERROR_MESSAGE);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception exception, Object body,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String message = defaultMessage(status);
        if (status.is5xxServerError()) {
            log.error("Error al procesar la solicitud HTTP", exception);
        } else if (exception instanceof ResponseStatusException responseStatus
                && responseStatus.getReason() != null && !responseStatus.getReason().isBlank()) {
            message = responseStatus.getReason();
        }
        // Spring conserva los encabezados del error y evita escribir una respuesta ya enviada.
        return super.handleExceptionInternal(exception,
                new ApiErrorResponse(status.value(), message), headers, status, request);
    }

    private static ResponseEntity<ApiErrorResponse> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(new ApiErrorResponse(status.value(), message));
    }

    private static String defaultMessage(HttpStatusCode status) {
        if (status.is5xxServerError()) {
            return INTERNAL_ERROR_MESSAGE;
        }
        return switch (status.value()) {
            case 400 -> "Los datos de la solicitud no son válidos.";
            case 401 -> "Es necesario autenticarse para realizar esta acción.";
            case 403 -> "No tienes permiso para realizar esta acción.";
            case 404 -> "El recurso solicitado no existe.";
            case 405 -> "El método HTTP no está permitido para este recurso.";
            case 406 -> "El formato de respuesta solicitado no está disponible.";
            case 409 -> "La solicitud entra en conflicto con el estado actual del recurso.";
            case 413 -> "El contenido de la solicitud supera el tamaño permitido.";
            case 415 -> "El tipo de contenido de la solicitud no es compatible.";
            default -> "No se pudo procesar la solicitud.";
        };
    }
}
