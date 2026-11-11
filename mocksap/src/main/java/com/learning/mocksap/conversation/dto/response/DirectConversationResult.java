package com.learning.mocksap.conversation.dto.response;

public record DirectConversationResult(
        ConversationDto conversation,
        State state
) {
}
