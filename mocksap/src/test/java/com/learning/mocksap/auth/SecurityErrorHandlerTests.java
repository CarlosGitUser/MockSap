package com.learning.mocksap.auth;

import com.learning.mocksap.config.SecurityConfig;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.MalformedJwtException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = SecurityErrorHandlerTests.ProtectedController.class,
        properties = "auth.cors.allowed-origins=http://localhost:4200")
@Import({SecurityConfig.class, SecurityErrorHandler.class, SecurityErrorHandlerTests.ProtectedController.class})
class SecurityErrorHandlerTests {
    private static final UUID USER_ID = UUID.fromString("12345678-abcd-4000-8000-123456789abc");

    @Autowired private MockMvc mvc;
    @Autowired private FilterChainProxy springSecurityFilterChain;
    @Autowired private SecurityErrorHandler errorHandler;
    @MockitoBean private JwtService jwtService;

    @BeforeEach
    void setUp() {
        when(jwtService.parse("valid")).thenReturn(Jwts.claims().subject(USER_ID.toString()).build());
        when(jwtService.parse("invalid")).thenThrow(new MalformedJwtException("internal-secret"));
        when(jwtService.parse("")).thenThrow(new IllegalArgumentException("internal-secret"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Basic credentials", "Bearer invalid", "Bearer ", "Bearer    "})
    void invalidCredentialsHaveAJson401(String header) throws Exception {
        mvc.perform(get("/test/security-errors").header("Authorization", header))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(content().string(not(containsString("internal-secret"))));
    }

    @Test
    void missingTokenHasAJson401() throws Exception {
        mvc.perform(get("/test/security-errors"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.message").value("Es necesario autenticarse para realizar esta acción."));
    }

    @Test
    void invalidTokenPreservesBearerChallenge() throws Exception {
        mvc.perform(get("/test/security-errors").header("Authorization", "Bearer invalid"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer error=\"invalid_token\""))
                .andExpect(jsonPath("$.message").value("El token de acceso es inválido o ha expirado."));
    }

    @ParameterizedTest
    @ValueSource(strings = {"test-user", "1-1-1-1-1"})
    void tokenWithInvalidSubjectHasAJson401(String subject) throws Exception {
        when(jwtService.parse("invalid-subject")).thenReturn(Jwts.claims().subject(subject).build());

        mvc.perform(get("/test/security-errors").header("Authorization", "Bearer invalid-subject"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer error=\"invalid_token\""))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void validTokenInjectsUuidPrincipal() throws Exception {
        mvc.perform(get("/test/security-errors").header("Authorization", "Bearer valid"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").value(USER_ID.toString()));
    }

    @Test
    void acceptsPatchPreflightFromAngularOrigin() throws Exception {
        mvc.perform(options("/api/users/{id}", USER_ID).contextPath("/api")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("PATCH")))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS,
                        allOf(containsString("authorization"), containsString("content-type"))));
    }

    @Test
    void rejectsPatchPreflightFromUnconfiguredOrigin() throws Exception {
        mvc.perform(options("/api/users/{id}", USER_ID).contextPath("/api")
                        .header(HttpHeaders.ORIGIN, "https://other.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void accessDeniedInFilterChainHasAJson403() throws Exception {
        // Simula una denegación fuera de MVC para probar ExceptionTranslationFilter y su handler.
        var chain = springSecurityFilterChain.getFilterChains().stream()
                .filter(candidate -> candidate.getFilters().stream().anyMatch(AuthorizationFilter.class::isInstance))
                .findFirst().orElseThrow();
        Filter deny = (request, response, next) -> { throw new AccessDeniedException("internal-secret"); };
        chain.getFilters().add(deny);
        try {
            mvc.perform(get("/test/security-errors").header("Authorization", "Bearer valid"))
                    .andExpect(status().isForbidden())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                    .andExpect(jsonPath("$.status").value(403))
                    .andExpect(jsonPath("$.message").value("No tienes permiso para realizar esta acción."))
                    .andExpect(content().string(not(containsString("internal-secret"))));
        } finally {
            chain.getFilters().remove(deny);
        }
    }

    @Test
    void committedResponseIsNotOverwritten() throws Exception {
        var response = new MockHttpServletResponse();
        response.getWriter().write("already sent");
        response.flushBuffer();
        errorHandler.handle(new MockHttpServletRequest(), response, new AccessDeniedException("secret"));
        assertThat(response.getContentAsString()).isEqualTo("already sent");
    }

    @RestController
    static class ProtectedController {
        @GetMapping("/test/security-errors")
        UUID currentUser(@AuthenticationPrincipal UUID userId) { return userId; }
    }
}
