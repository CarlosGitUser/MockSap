package com.learning.mocksap.message.dto.response;

import com.learning.mocksap.attachment.dto.response.AttachmentResponse;
import com.learning.mocksap.message.MessageType;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record MessageDto(UUID messageId, UUID senderId, String senderUsername, String content,
                         Instant createdAt, MessageType type, List<AttachmentResponse> attachments) {
    public MessageDto(UUID messageId, UUID senderId, String senderUsername, String content,
                      Instant createdAt, MessageType type) {
        this(messageId, senderId, senderUsername, content, createdAt, type, List.of());
    }

    public MessageDto withAttachments(List<AttachmentResponse> files) {
        return new MessageDto(messageId, senderId, senderUsername, content, createdAt, type, files);
    }
}
