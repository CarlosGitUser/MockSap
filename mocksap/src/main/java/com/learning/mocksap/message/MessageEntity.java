package com.learning.mocksap.message;

import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(indexes = @Index(
        name = "idx_message_conversation_created_at_id",
        columnList = "conversation_id, created_at DESC, id DESC"
))
@NoArgsConstructor
@Getter
public class MessageEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private ConversationEntity conversation;

    @ManyToOne
    @JoinColumn(name = "sender_id")
    private UserEntity sender;

    @Enumerated(EnumType.STRING)
    @Column(name = "type")
    private MessageType type;

    @Column(name = "content")
    private String content;

    @Column(name = "created_at", updatable = false, nullable = false)
    private Instant createdAt;

    @Column(name = "edited_at")
    @Setter
    private Instant editedAt;

    @Column(name = "deleted_at")
    @Setter
    private Instant deletedAt;

    public MessageEntity(
            ConversationEntity conversation,
            UserEntity sender,
            MessageType type,
            String content
    ){
        this.conversation = conversation;
        this.sender = sender;
        this.type = type;
        this.content = content == null ? "" : content;
        this.createdAt = Instant.now();
    }


}
