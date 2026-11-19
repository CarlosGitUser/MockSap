package com.learning.mocksap.conversation.dto.response;

import java.util.List;

public record GroupDetailsDto(
        String groupName,
        String avatarUrl,
        List<MemberDto> members
) {
}
