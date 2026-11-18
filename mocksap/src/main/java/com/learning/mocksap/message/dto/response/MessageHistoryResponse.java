package com.learning.mocksap.message.dto.response;

import java.util.List;
import java.util.UUID;

public record MessageHistoryResponse(
        List<MessageDto> items,
        boolean hasMore,
        UUID nextBefore
) {
}
