package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.user.UserEntity;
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
        UserDto otherParticipant
) {

    public static ConversationDto fromEntity(ConversationEntity conversation, UserEntity otherParticipant){
        UserDto user = UserDto.fromEntity(conversation.getCreatedBy());
        return new ConversationDto(
                conversation.getId(),
                conversation.getType(),
                conversation.getName() == null ? "" : conversation.getName(),
                conversation.getAvatarUrl() == null ? "": conversation.getAvatarUrl(),
                conversation.getDirectKey(),
                user,
                conversation.getCreatedAt(),
                otherParticipant == null ? null : UserDto.fromEntity(otherParticipant)
        );
    }
}
