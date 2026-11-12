package com.learning.mocksap.message.dto.request;

import jakarta.validation.constraints.NotBlank;

/**
 * Cuerpo JSON del futuro envío de texto.
 * conversationId vendrá de la URL y senderId de la identidad autenticada.
 * Se añadirá validación de contenido obligatorio al implementar el endpoint.
 */
public record SendMessageRequest(
        @NotBlank String content) {
}
