package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.user.dto.UserDto;

import java.time.Instant;
import java.util.UUID;

public record ConversationDto(
        UUID id,
        ConversationType type,
        String name,
        String avatarUrl,
        String directKey,
        UserDto createdBy,
        Instant createdAt,
        UserDto otherParticipant,
        LastMessage lastMessage,
        long unreadCount
) {}
