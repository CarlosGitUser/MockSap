package com.learning.mocksap.message.dto.request;

import java.util.Optional;
import java.util.UUID;

public record GetMessageRequest(
        UUID id,
        Optional<UUID> msgId,
        int limit,
        UUID subject
) {

}
