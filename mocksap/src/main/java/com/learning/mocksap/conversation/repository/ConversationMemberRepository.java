package com.learning.mocksap.conversation.repository;

import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationMemberRepository extends JpaRepository<ConversationMemberEntity, UUID> {
    Optional<ConversationMemberEntity> findByConversation_idAndMember_Id(
            UUID conversationId, UUID userId);
}
