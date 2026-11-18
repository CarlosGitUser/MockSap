package com.learning.mocksap.message.dto.response;

import com.learning.mocksap.user.UserEntity;

import java.time.Instant;
import java.util.UUID;

public record MessageDto(
        UUID messageId,
        UUID senderId,
        String senderUsername,
        String content,
        Instant createdAt
) {
    public static MessageDto fromEntity(
            UUID messageId,
            UserEntity sender,
            String content,
            Instant createdAt
    ){
        UUID senderId = sender == null ? null : sender.getId();
        String username = sender == null ? null : sender.getUsername();
        return new MessageDto(messageId, senderId, username, content, createdAt);
    }
}
