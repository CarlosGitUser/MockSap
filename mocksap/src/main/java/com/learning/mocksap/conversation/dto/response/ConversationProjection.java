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
        String createdByAvatarUrl,
        Instant createdAt,
        UUID otherParticipantId,
        String otherParticipantUsername,
        String otherParticipantDisplayName,
        String otherParticipantAvatarUrl
) {
    public ConversationDto toDto() {
        UserDto creator = createdById == null ? null : new UserDto(
                createdById, createdByUsername, createdByDisplayName, createdByAvatarUrl);
        UserDto otherParticipant = otherParticipantId == null ? null : new UserDto(
                otherParticipantId, otherParticipantUsername, otherParticipantDisplayName, otherParticipantAvatarUrl);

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
