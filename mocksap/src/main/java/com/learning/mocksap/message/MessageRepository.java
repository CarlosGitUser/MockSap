package com.learning.mocksap.message;

import com.learning.mocksap.message.dto.response.MessageDto;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MessageRepository extends JpaRepository<MessageEntity, UUID> {
    @Query("""
    select new com.learning.mocksap.message.dto.response.MessageDto(
        m.id,
        s.id,
        s.username,
        m.content,
        m.createdAt,
        m.type
    )
    from MessageEntity m
    left join m.sender s
    where m.conversation.id = :conversationId
      and (
        m.createdAt < :cursorCreatedAt
        or (
          m.createdAt = :cursorCreatedAt
          and m.id < :cursorId
        )
      )
    order by m.createdAt desc, m.id desc
    """)
    List<MessageDto> findHistoryBefore(
            @Param("conversationId") UUID conversationId,
            @Param("cursorCreatedAt") Instant cursorCreatedAt,
            @Param("cursorId") UUID cursorId,
            Pageable pageable
    );

    @Query("""
    select new com.learning.mocksap.message.dto.response.MessageDto(
        m.id,
        s.id,
        s.username,
        m.content,
        m.createdAt,
        m.type
    )
    from MessageEntity m
    left join m.sender s
    where m.conversation.id = :conversationId
    order by m.createdAt desc, m.id desc
    """)
    List<MessageDto> findLatestHistory(
            @Param("conversationId") UUID conversationId,
            Pageable pageable
    );

    // Compare inside the UPDATE so concurrent requests cannot regress the marker.
    @Modifying(flushAutomatically = true)
    @Query(nativeQuery = true, value = """
        update conversation_member me set last_read_message_id = target.id
        from message_entity target
        where me.id = :membershipId and target.id = :messageId and target.conversation_id = me.conversation_id
          and (me.last_read_message_id is null or (target.created_at, target.id) >
              (select previous.created_at, previous.id from message_entity previous
               where previous.id = me.last_read_message_id))
        """)
    void advanceReadMarker(@Param("membershipId") UUID membershipId, @Param("messageId") UUID messageId);

    boolean existsByIdAndConversation_Id(UUID id, UUID conversationId);

    Optional<MessageEntity> findByIdAndConversation_Id(
            UUID id,
            UUID conversationID
    );

}
