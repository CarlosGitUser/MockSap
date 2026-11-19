package com.learning.mocksap.conversation.dto.response;

import java.util.List;
import java.util.UUID;

public record CreateGroupResponse(
        UUID groupId,
        String name,
        String avatarUrl,
        List<MemberDto> members
) {
}
