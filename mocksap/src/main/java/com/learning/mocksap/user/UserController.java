package com.learning.mocksap.user;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Entrada HTTP para consulta de usuarios y perfiles.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/api/users")
public class UserController {

	private final UserService service;

	public UserController(UserService service) {
		this.service = service;
	}
}
