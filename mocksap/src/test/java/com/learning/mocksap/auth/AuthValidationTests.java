package com.learning.mocksap.auth;

import com.learning.mocksap.common.GlobalExceptionHandler;
import com.learning.mocksap.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AuthValidationTests {
    private AuthService authService;
    private UserService userService;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        authService = mock(AuthService.class);
        userService = mock(UserService.class);
        mvc = MockMvcBuilders.standaloneSetup(new AuthController(authService, userService, false))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"username\":null,\"password\":null}",
            "{\"username\":\"\",\"password\":\"\"}", "{\"username\":\"   \",\"password\":\"   \"}"})
    void invalidLoginIdentifiesBothFields(String body) throws Exception {
        mvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: password: La contraseña es obligatoria; username: El usuario es obligatorio"))
                .andExpect(jsonPath("$.errors").doesNotExist());
        verifyNoInteractions(authService, userService);
    }

    @Test
    void missingRegistrationFieldsHavePublicMessages() throws Exception {
        mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: displayName: El nombre para mostrar es obligatorio; password: La contraseña es obligatoria; username: El usuario es obligatorio"));
        verifyNoInteractions(authService, userService);
    }

    @Test
    void registrationReportsLengthsWithoutEchoingThePassword() throws Exception {
        mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"ab\",\"password\":\"xyz\",\"displayName\":\"Persona\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validación fallida: password: La contraseña debe tener al menos 4 caracteres; username: El usuario debe tener entre 3 y 64 caracteres"))
                .andExpect(content().string(not(containsString("xyz"))));
        verifyNoInteractions(authService, userService);
    }

    @Test
    void registrationRejectsWhitespaceOnlyFields() throws Exception {
        mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"    \",\"password\":\"    \",\"displayName\":\"    \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value(containsString("username: El usuario es obligatorio")))
                .andExpect(jsonPath("$.message").value(containsString("password: La contraseña es obligatoria")))
                .andExpect(jsonPath("$.message").value(containsString("displayName: El nombre para mostrar es obligatorio")));
        verifyNoInteractions(authService, userService);
    }

    @Test
    void registrationRejectsAnOverlongUsername() throws Exception {
        mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + "a".repeat(65) + "\",\"password\":\"test-user-password\",\"displayName\":\"Persona\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Validación fallida: username: El usuario debe tener entre 3 y 64 caracteres"));
        verifyNoInteractions(authService, userService);
    }
}
