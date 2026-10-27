package com.learning.mocksap.message;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Entrada HTTP para envío, historial y lectura de mensajes.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/api/conversations/{conversationId}/messages")
public class MessageController {

	private final MessageService service;

	public MessageController(MessageService service) {
		this.service = service;
	}
}
