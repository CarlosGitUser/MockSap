package com.learning.mocksap.conversation.entity;

import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageEntity;
import com.learning.mocksap.message.MessageType;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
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

    @OneToMany(mappedBy = "conversation", orphanRemoval = true, cascade = CascadeType.PERSIST)
    @Setter(AccessLevel.NONE)
    @OrderBy("joinedAt ASC")
    List<ConversationMemberEntity> members = new ArrayList<>();

    @Column(name = "created_at", updatable = false)
    @Setter(AccessLevel.NONE)
    private Instant createdAt;

    @OneToMany(mappedBy = "conversation", cascade = CascadeType.PERSIST)
    @Setter(AccessLevel.NONE)
    private List<MessageEntity> messages = new ArrayList<>();

    @PrePersist
    public void onCreate(){
        createdAt = Instant.now();
    }

    public List<ConversationMemberEntity> getMembers(){
        return Collections.unmodifiableList(members);
    }

    public List<MessageEntity> getMessages(){ return Collections.unmodifiableList(messages); }

    public void addMember(UserEntity user, ConversationRole role){
        members.add(new ConversationMemberEntity(this, user, role));
    }

    public void removeMember(ConversationMemberEntity membership){
        if(members.remove(membership)){
            membership.unlinkConversation();
        }
    }

    public void addMessage(UserEntity sender, MessageType type, String content){
        messages.add(new MessageEntity(this, sender, type, content));
    }
}
