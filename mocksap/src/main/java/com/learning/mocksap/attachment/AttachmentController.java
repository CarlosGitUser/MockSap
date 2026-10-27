package com.learning.mocksap.attachment;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Entrada HTTP para carga y descarga de adjuntos con comprobación de membresía.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/api/attachments")
public class AttachmentController {

	private final AttachmentService service;

	public AttachmentController(AttachmentService service) {
		this.service = service;
	}
}
