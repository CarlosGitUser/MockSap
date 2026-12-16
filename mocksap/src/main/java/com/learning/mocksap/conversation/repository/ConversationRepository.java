package com.learning.mocksap.conversation.repository;

import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.dto.response.ConversationProjection;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ConversationRepository extends JpaRepository<ConversationEntity, UUID> {
    Optional<ConversationEntity> findByDirectKey(String directKey);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
    select c from ConversationEntity c
    where c.id = :conversationId and exists (
        select m.id from ConversationMemberEntity m
        where m.conversation = c and m.member.id = :actorId
    )
    """)
    Optional<ConversationEntity> findForMembershipUpdate(
            @Param("conversationId") UUID conversationId, @Param("actorId") UUID actorId);

    // One snapshot for the preview and count. Match the history cursor for timestamp ties.
    @Query(nativeQuery = true, value = """
        select c.id, c.type, coalesce(c.name, '') as name, coalesce(c.avatar_url, '') as "avatarUrl",
               c.direct_key as "directKey", c.created_at as "createdAt",
               creator.id as "createdById", creator.username as "createdByUsername",
               creator.display_name as "createdByDisplayName", creator.avatar_url as "createdByAvatarUrl",
               peer.id as "otherParticipantId", peer.username as "otherParticipantUsername",
               peer.display_name as "otherParticipantDisplayName", peer.avatar_url as "otherParticipantAvatarUrl",
               latest.id as "messageId", latest.type as "messageType", latest.content,
               latest.created_at as "messageTime", latest.sender_id as "senderId", sender.username as "senderUsername",
               (select a.original_filename from attachment_entity a where a.message_id = latest.id
                order by a.created_at, a.id limit 1) as "fileName",
               (select count(*) from message_entity m
                where m.conversation_id = c.id and m.sender_id <> me.user_id and m.deleted_at is null
                  and m.created_at >= me.joined_at
                  and (marker.id is null or (m.created_at, m.id) > (marker.created_at, marker.id))) as "unreadCount"
        from conversation_member me
        join conversations c on c.id = me.conversation_id
        left join users creator on creator.id = c.created_by
        left join conversation_member other on c.type = 'DIRECT' and other.conversation_id = c.id
                                           and other.user_id <> me.user_id
        left join users peer on peer.id = other.user_id
        left join message_entity marker on marker.id = me.last_read_message_id and marker.conversation_id = c.id
        left join lateral (
            select m.id, m.type, m.content, m.created_at, m.sender_id from message_entity m
            where m.conversation_id = c.id and m.deleted_at is null
            order by m.created_at desc, m.id desc limit 1
        ) latest on true
        left join users sender on sender.id = latest.sender_id
        where me.user_id = :userId and (cast(:conversationId as uuid) is null or c.id = :conversationId)
        order by coalesce(latest.created_at, c.created_at) desc, c.id desc
        """)
    List<ConversationProjection> summaries(@Param("userId") UUID userId, @Param("conversationId") UUID conversationId);
}
