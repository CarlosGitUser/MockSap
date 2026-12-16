package com.learning.mocksap.presence;

import java.time.Instant;
import java.util.UUID;

public record Presence(UUID userId, boolean online, Instant lastSeenAt) {}
