package com.learning.mocksap.message.dto.response;

import com.learning.mocksap.attachment.dto.response.AttachmentResponse;
import com.learning.mocksap.message.MessageEntity;
import com.learning.mocksap.message.MessageType;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record MessageResponse(UUID id, UUID conversationId, UUID senderId, String senderUsername, String content,
                              Instant createdAt, MessageType type, List<AttachmentResponse> attachments) {
    public static MessageResponse fromEntity(MessageEntity message) {
        return fromEntity(message, List.of());
    }

    public static MessageResponse fromEntity(MessageEntity message, List<AttachmentResponse> attachments) {
        return new MessageResponse(message.getId(), message.getConversation().getId(),
                message.getSender() != null ? message.getSender().getId() : null,
                message.getSender() != null ? message.getSender().getUsername() : null,
                message.getContent(), message.getCreatedAt(), message.getType(), attachments);
    }
}
