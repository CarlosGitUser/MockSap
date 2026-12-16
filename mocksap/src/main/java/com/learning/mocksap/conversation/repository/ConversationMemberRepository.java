package com.learning.mocksap.conversation.repository;

import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.type.ConversationRole;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationMemberRepository extends JpaRepository<ConversationMemberEntity, UUID> {
    Optional<ConversationMemberEntity> findByConversation_idAndMember_Id(
            UUID conversationId, UUID userId);

    interface Peer {
        UUID getUserId();
        Instant getLastSeenAt();
    }

    @Query("""
        select distinct peer.member.id as userId, peer.member.lastSeenAt as lastSeenAt
        from ConversationMemberEntity me
        join me.conversation.members peer
        where me.member.id = :userId and peer.member.id <> :userId
        """)
    List<Peer> findPeers(@Param("userId") UUID userId);

    boolean existsByConversation_IdAndMember_Id(UUID conversationId, UUID userId);

    @Query("""
    select m from ConversationMemberEntity m
    left join fetch m.member
    where m.conversation.id = :conversationId
    order by m.joinedAt desc
    """)
    List<ConversationMemberEntity> findByConversationIdWithUsers(@Param("conversationId") UUID id);

    long countByConversation_IdAndRole(UUID conversationId, ConversationRole role);
}
