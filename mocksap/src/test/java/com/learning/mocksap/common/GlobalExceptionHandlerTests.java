package com.learning.mocksap.common;

import com.learning.mocksap.common.exceptions.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Min;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GlobalExceptionHandlerTests {

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new ErrorController())
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @ParameterizedTest
    @CsvSource({
            "token,401,Token inválido",
            "missing,404,Usuario no encontrado",
            "self,400,No puedes crear una conversación contigo mismo",
            "duplicate,409,El usuario ya existe",
            "custom,422,La operación no está disponible",
            "credentials,401,Credenciales inválidas o sesión expirada.",
            "denied,403,No tienes permiso para realizar esta acción.",
            "argument,400,Los datos de la solicitud no son válidos.",
            "response-status,403,No perteneces a esta conversación"
    })
    void translatesExceptionsWithMatchingHttpAndBodyStatus(String kind, int expectedStatus,
            String expectedMessage) throws Exception {
        mvc.perform(get("/errors/{kind}", kind))
                .andExpect(status().is(expectedStatus))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(expectedStatus))
                .andExpect(jsonPath("$.message").value(expectedMessage));
    }

    @Test
    void validationReportsTheFieldWithoutEchoingItsValue() throws Exception {
        mvc.perform(post("/payload").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: name: El nombre es obligatorio"));
    }

    @Test
    void malformedJsonHasASafeMessage() throws Exception {
        mvc.perform(post("/payload").contentType(MediaType.APPLICATION_JSON).content("{internal-secret"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Los datos de la solicitud no son válidos."))
                .andExpect(content().string(not(containsString("internal-secret"))));
    }

    @Test
    void methodNotAllowedPreservesAllowHeader() throws Exception {
        mvc.perform(put("/payload"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", containsString("POST")))
                .andExpect(jsonPath("$.status").value(405))
                .andExpect(jsonPath("$.message").value("El método HTTP no está permitido para este recurso."));
    }

    @Test
    void unsupportedContentTypeKeeps415() throws Exception {
        mvc.perform(post("/payload").contentType(MediaType.TEXT_PLAIN).content("name"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.status").value(415));
    }

    @Test
    void typeMismatchKeeps400() throws Exception {
        mvc.perform(get("/number").param("value", "not-a-number"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void methodParameterConstraintIdentifiesTheParameter() throws Exception {
        mvc.perform(get("/number").param("value", "-1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: value: Debe ser mayor o igual a cero"));
    }

    @Test
    void constraintViolationHasAFieldMessage() throws Exception {
        mvc.perform(get("/constraint"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: name: El nombre es obligatorio"));
    }

    @Test
    void invalidReturnValueRemainsASafeServerError() throws Exception {
        mvc.perform(get("/invalid-return"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.message").value("Ocurrió un error interno. Intenta nuevamente más tarde."));
    }

    @Test
    void missingRouteKeeps404() throws Exception {
        mvc.perform(get("/missing-route"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @ParameterizedTest
    @CsvSource({"unexpected", "server-status"})
    void serverErrorsNeverExposeInternalMessages(String kind) throws Exception {
        mvc.perform(get("/errors/{kind}", kind))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.message").value("Ocurrió un error interno. Intenta nuevamente más tarde."))
                .andExpect(content().string(not(containsString("internal-secret"))));
    }

    @Test
    void baseExceptionRequiresAnErrorStatusAndPublicMessage() {
        assertThatThrownBy(() -> new ApiException(HttpStatus.OK, "Error"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ApiException(null, "Error"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ApiException(HttpStatus.BAD_REQUEST, " "))
                .isInstanceOf(IllegalArgumentException.class);
        var missing = new ResourceNotFoundException("USER_NOT_FOUND", "Usuario no encontrado");
        assertThat(missing.getCode()).isEqualTo("USER_NOT_FOUND");
        assertThat(missing.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    record Payload(@NotBlank(message = "El nombre es obligatorio") String name) { }

    static class OperationUnavailableException extends ApiException {
        OperationUnavailableException() {
            super(HttpStatus.valueOf(422), "La operación no está disponible");
        }
    }

    @RestController
    static class ErrorController {
        @GetMapping("/errors/{kind}")
        void fail(@PathVariable String kind) {
            throw switch (kind) {
                case "token" -> new InvalidTokenException("Token inválido");
                case "missing" -> new ResourceNotFoundException("Usuario no encontrado");
                case "self" -> new SelfConversationException("No puedes crear una conversación contigo mismo");
                case "duplicate" -> new UserAlreadyExistsException("El usuario ya existe");
                case "custom" -> new OperationUnavailableException();
                case "credentials" -> new BadCredentialsException("internal-secret");
                case "denied" -> new AccessDeniedException("internal-secret");
                case "argument" -> new IllegalArgumentException("internal-secret");
                case "response-status" -> new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "No perteneces a esta conversación");
                case "server-status" -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                        "internal-secret");
                default -> new IllegalStateException("internal-secret");
            };
        }

        @PostMapping("/payload")
        Payload validate(@Valid @RequestBody Payload payload) {
            return payload;
        }

        @GetMapping("/number")
        int number(@RequestParam @Min(value = 0, message = "Debe ser mayor o igual a cero") int value) {
            return value;
        }

        @GetMapping("/constraint")
        void constraint() {
            try (var factory = Validation.buildDefaultValidatorFactory()) {
                throw new ConstraintViolationException(factory.getValidator().validate(new Payload("")));
            }
        }

        @GetMapping("/invalid-return")
        @NotBlank(message = "internal-secret")
        String invalidReturn() { return ""; }
    }
}
