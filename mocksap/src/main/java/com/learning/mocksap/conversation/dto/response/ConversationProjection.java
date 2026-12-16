package com.learning.mocksap.conversation.dto.response;

import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageType;
import com.learning.mocksap.user.dto.UserDto;
import java.time.Instant;
import java.util.UUID;

public interface ConversationProjection {
    UUID getId();
    ConversationType getType();
    String getName();
    String getAvatarUrl();
    String getDirectKey();
    UUID getCreatedById();
    String getCreatedByUsername();
    String getCreatedByDisplayName();
    String getCreatedByAvatarUrl();
    Instant getCreatedAt();
    UUID getOtherParticipantId();
    String getOtherParticipantUsername();
    String getOtherParticipantDisplayName();
    String getOtherParticipantAvatarUrl();
    UUID getMessageId();
    UUID getSenderId();
    String getSenderUsername();
    MessageType getMessageType();
    String getContent();
    Instant getMessageTime();
    String getFileName();
    long getUnreadCount();

    default ConversationDto toDto() {
        UserDto creator = getCreatedById() == null ? null : new UserDto(
                getCreatedById(), getCreatedByUsername(), getCreatedByDisplayName(), getCreatedByAvatarUrl());
        UserDto other = getOtherParticipantId() == null ? null : new UserDto(
                getOtherParticipantId(), getOtherParticipantUsername(), getOtherParticipantDisplayName(), getOtherParticipantAvatarUrl());
        LastMessage last = getMessageId() == null ? null : new LastMessage(
                getMessageId(), getSenderId(), getSenderUsername(), getMessageType(), getContent(), getMessageTime(), getFileName());
        return new ConversationDto(getId(), getType(), getName(), getAvatarUrl(), getDirectKey(),
                creator, getCreatedAt(), other, last, getUnreadCount());
    }
}
