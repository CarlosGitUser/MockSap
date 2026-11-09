package com.learning.mocksap.auth;

import com.learning.mocksap.auth.dto.request.LoginRequest;
import com.learning.mocksap.auth.dto.request.RegisterRequest;
import com.learning.mocksap.auth.dto.response.AuthResponse;
import com.learning.mocksap.auth.dto.response.LoginResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

/**
 * Entrada HTTP para registro, inicio de sesión, renovación y cierre de sesión.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/auth")
public class AuthController {

	private final AuthService service;

	public AuthController(AuthService service) {
		this.service = service;
	}

	public ResponseEntity<Void> registerUser(@Valid @RequestBody RegisterRequest request){
		service.register(request);
		return ResponseEntity.ok().build();
	}

	@PostMapping("/login")
	public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request){
		AuthResponse result = service.authenticate(request);

		ResponseCookie cookie = ResponseCookie.from("refreshToken", result.rawRefreshToken())
				.httpOnly(true)
				.secure(false)
				.path("/api/v1/auth")
				.maxAge(Duration.ofDays(30))
				.sameSite("Strict")
				.build();
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie.toString())
				.body(new LoginResponse(result.accessToken(), result.user()));
	}

	@PostMapping("/refresh")
	public ResponseEntity<LoginResponse> refresh(
			@CookieValue(name = "refreshToken", required = true) String rawRefreshToken
	){
		AuthResponse result = service.refresh(rawRefreshToken);

		ResponseCookie cookie = ResponseCookie.from("refreshToken", result.rawRefreshToken())
				.httpOnly(true)
				.secure(false)
				.path("/api/v1/auth")
				.maxAge(Duration.ofDays(30))
				.sameSite("Strict")
				.build();
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie.toString())
				.body(new LoginResponse(result.accessToken(), result.user()));
	}
}
