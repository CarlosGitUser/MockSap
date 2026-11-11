package com.learning.mocksap.conversation.entity;

import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "conversations")
@NoArgsConstructor
@Getter
@Setter
public class ConversationEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Setter(AccessLevel.NONE)
    private UUID id;

    @Column(name = "type", nullable = false)
    @Enumerated(EnumType.STRING)
    private ConversationType type;

    private String name;

    @Column(name = "avatar_url")
    private String avatarUrl;

    @Column(name = "direct_key", unique = true)
    private String directKey;

    @ManyToOne
    @JoinColumn(name = "created_by")
    private UserEntity createdBy;

    @Column(name = "created_at", updatable = false)
    @Setter(AccessLevel.NONE)
    private Instant createdAt;

    @PrePersist
    public void onCreate(){
        createdAt = Instant.now();
    }
}
