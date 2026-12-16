package com.learning.mocksap.conversation.dto.request;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record MarkReadRequest(@NotNull UUID lastReadMessageId) {}
