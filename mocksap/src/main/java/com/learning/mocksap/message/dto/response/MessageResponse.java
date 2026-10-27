package com.learning.mocksap.message.dto.response;

import java.time.Instant;
import java.util.UUID;

/** Respuesta para mensajes de texto; se ampliará al implementar adjuntos y mensajes de sistema. */
public record MessageResponse(
		UUID id,
		UUID conversationId,
		UUID senderId,
		String content,
		Instant createdAt
) {
}
