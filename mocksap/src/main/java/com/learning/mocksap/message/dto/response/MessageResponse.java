package com.learning.mocksap.message.dto.response;

import com.learning.mocksap.message.MessageEntity;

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
	public static MessageResponse fromEntity(MessageEntity message){
		return new MessageResponse(
				message.getId(),
				message.getConversation().getId(),
				message.getSender() != null ? message.getSender().getId() : null,
				message.getContent(),
				message.getCreatedAt()
		);
	}
}
