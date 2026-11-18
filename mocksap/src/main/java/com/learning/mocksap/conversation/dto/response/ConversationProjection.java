package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.user.dto.UserDto;

import java.time.Instant;
import java.util.UUID;

public record ConversationProjection(
        UUID id,
        ConversationType type,
        String name,
        String avatarUrl,
        String directKey,
        UUID createdById,
        String createdByUsername,
        String createdByDisplayName,
        Instant createdAt,
        UUID otherParticipantId,
        String otherParticipantUsername,
        String otherParticipantDisplayName
) {
    public ConversationDto toDto() {
        UserDto creator = createdById == null ? null : new UserDto(
                createdById, createdByUsername, createdByDisplayName);
        UserDto otherParticipant = otherParticipantId == null ? null : new UserDto(
                otherParticipantId, otherParticipantUsername, otherParticipantDisplayName);

        return new ConversationDto(
                id,
                type,
                name == null ? "" : name,
                avatarUrl == null ? "" : avatarUrl,
                directKey,
                creator,
                createdAt,
                otherParticipant
        );
    }
}
