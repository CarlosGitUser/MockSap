package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.user.UserEntity;

import java.time.Instant;
import java.util.UUID;

public record MemberDto(
        UUID userId,
        String username,
        String displayName,
        String avatarUrl,
        ConversationRole role,
        Instant joinedAt
) {
    public static MemberDto toDto(
            ConversationMemberEntity membership
    ){
        UserEntity user = membership.getMember();
        return new MemberDto(
                user.getId(),
                user.getUsername(),
                user.getDisplayName(),
                user.getAvatarUrl(),
                membership.getRole(),
                membership.getJoinedAt()
        );
    }
}
