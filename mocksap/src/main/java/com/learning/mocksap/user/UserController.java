package com.learning.mocksap.user;

import com.learning.mocksap.user.dto.UserDto;
import com.learning.mocksap.user.dto.request.PatchUserRequest;
import jakarta.validation.Valid;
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
@RequestMapping("/users")
public class UserController {

	private final UserService service;

	public UserController(UserService service) {
		this.service = service;
	}

	@GetMapping("/me")
	public ResponseEntity<UserDto> currentUser(@AuthenticationPrincipal UUID userId) {
		return service.findProfile(userId)
				.map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED).build());
	}

	@GetMapping()
	public ResponseEntity<List<UserDto>> searchByPrefix(
			@RequestParam(required = false) String search,
			@RequestParam(required = false, defaultValue = "10") int limit){

		List<UserDto> users = service.searchByPrefix(search, limit);
		return ResponseEntity.ok(users);
	}

	@GetMapping("/{id}")
	public ResponseEntity<UserDto> searchById(@PathVariable String id){
		UUID uuid;
		try {
            uuid = UUID.fromString(id);
        }catch (IllegalArgumentException e){
			return ResponseEntity.status(HttpStatus.BAD_REQUEST).build();
		}
		return service.searchById(uuid)
				.map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).build());
	}

	@PatchMapping("/{id}")
	public ResponseEntity<UserDto> updateUser(
			@Valid @RequestBody PatchUserRequest request,
			@AuthenticationPrincipal UUID subject,
			@PathVariable UUID id
			){
		UserDto response = service.updateUser(subject, id, request);
		return ResponseEntity.ok(response);
	}
}
