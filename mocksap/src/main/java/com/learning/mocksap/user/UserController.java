package com.learning.mocksap.user;

import com.learning.mocksap.user.dto.UserDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Entrada HTTP para consulta de usuarios y perfiles.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
public class UserController {

	private final UserService service;

	public UserController(UserService service) {
		this.service = service;
	}

	@GetMapping("/users/me")
	public ResponseEntity<UserDto> currentUser(@AuthenticationPrincipal String subject) {
		UUID userId;
		try {
			userId = UUID.fromString(subject);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
		}

		return service.findProfile(userId)
				.map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED).build());
	}

	@GetMapping("/users")
	public ResponseEntity<List<UserDto>> search(
			@RequestParam(required = false) String search,
			@RequestParam(required = false, defaultValue = "10") int limit){

		List<UserDto> users = service.searchByPrefix(search, limit);
		return ResponseEntity.ok(users);
	}

	
}
