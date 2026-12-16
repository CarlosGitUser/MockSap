package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.message.MessageType;
import java.time.Instant;
import java.util.UUID;

public record LastMessage(UUID id, UUID senderId, String senderUsername, MessageType type,
                          String content, Instant createdAt, String fileName) {}
