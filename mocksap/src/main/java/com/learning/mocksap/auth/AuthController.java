package com.learning.mocksap.auth;

import com.learning.mocksap.auth.dto.request.LoginRequest;
import com.learning.mocksap.auth.dto.response.AuthResponse;
import com.learning.mocksap.auth.dto.response.LoginResponse;
import com.learning.mocksap.auth.dto.response.RefreshResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

/**
 * Entrada HTTP para inicio de sesión, renovación y cierre de sesión.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/auth")
public class AuthController {

	private final AuthService service;
	private final boolean secureCookie;

	public AuthController(AuthService service, @Value("${auth.cookie.secure}") boolean secureCookie) {
		this.service = service;
		this.secureCookie = secureCookie;
	}

	@PostMapping("/login")
	public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request){
		AuthResponse result = service.authenticate(request);

		ResponseCookie cookie = refreshCookie(result.rawRefreshToken(), Duration.ofDays(30));
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie.toString())
				.body(new LoginResponse(result.accessToken(), result.user()));
	}

	@PostMapping("/refresh")
	public ResponseEntity<RefreshResponse> refresh(
			@CookieValue(name = "refreshToken", required = false) String rawRefreshToken
	){
		AuthResponse result = service.refresh(rawRefreshToken).orElse(null);
		if (result == null) {
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
		}

		ResponseCookie cookie = refreshCookie(result.rawRefreshToken(), Duration.ofDays(30));
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie.toString())
				.body(new RefreshResponse(result.accessToken()));
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(
			@CookieValue(name = "refreshToken", required = false) String rawRefreshToken
	) {
		service.logout(rawRefreshToken);
		return ResponseEntity.noContent()
				.header(HttpHeaders.SET_COOKIE, refreshCookie("", Duration.ZERO).toString())
				.build();
	}

	private ResponseCookie refreshCookie(String value, Duration maxAge) {
		return ResponseCookie.from("refreshToken", value)
				.httpOnly(true)
				.secure(secureCookie)
				.path("/api/auth")
				.maxAge(maxAge)
				.sameSite("Strict")
				.build();
	}
}
