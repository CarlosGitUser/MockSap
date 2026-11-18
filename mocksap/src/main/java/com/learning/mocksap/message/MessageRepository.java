package com.learning.mocksap.message;

import com.learning.mocksap.message.dto.response.MessageDto;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Base para la persistencia y consulta de mensajes.
 * Se completará con Spring Data JPA al definir la entidad y configurar PostgreSQL.
 * Esta interfaz vacía todavía no registra un bean ni realiza operaciones de persistencia.
 */
public interface MessageRepository extends JpaRepository<MessageEntity, UUID> {
    @Query("""
    select new com.learning.mocksap.message.dto.response.MessageDto(
        m.id,
        s.id,
        s.username,
        m.content,
        m.createdAt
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
        m.createdAt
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

    Optional<MessageEntity> findByIdAndConversation_Id(
            UUID id,
            UUID conversationID
    );

}
