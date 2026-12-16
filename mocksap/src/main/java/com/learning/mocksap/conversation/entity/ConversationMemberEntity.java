package com.learning.mocksap.conversation.entity;

import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "conversation_member",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_conversation_member_conversation_user",
                columnNames = {"conversation_id", "user_id"}
        )
)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ConversationMemberEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private ConversationEntity conversation;

    @ManyToOne(optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private UserEntity member;

    @Column(name = "role", nullable = false)
    @Enumerated(EnumType.STRING)
    private ConversationRole role;

    @Column(name = "joined_at", nullable = false)
    private Instant joinedAt;

    @Column(name = "last_read_message_id", updatable = false)
    private UUID lastReadMessage;

    public ConversationMemberEntity(
            ConversationEntity conversation, UserEntity member, ConversationRole role) {
        this.conversation = Objects.requireNonNull(conversation);
        this.member = Objects.requireNonNull(member);
        this.role = Objects.requireNonNull(role);
        this.joinedAt = Instant.now();
    }

    public void promoteToAdmin() {
        this.role = ConversationRole.ADMIN;
    }

    void unlinkConversation(){
        this.conversation = null;
    }
}
