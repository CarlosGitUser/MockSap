package com.learning.mocksap.conversation.repository;

import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.dto.response.ConversationProjection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Base para la persistencia y consulta de conversaciones.
 * Se completará con Spring Data JPA al definir la entidad y configurar PostgreSQL.
 * Esta interfaz vacía todavía no registra un bean ni realiza operaciones de persistencia.
 */
@Repository
public interface ConversationRepository extends JpaRepository<ConversationEntity, UUID> {
    Optional<ConversationEntity> findByDirectKey(String directKey);
    @Query("""
    select new com.learning.mocksap.conversation.dto.response.ConversationProjection(
        c.id,
        c.type,
        c.name,
        c.avatarUrl,
        c.directKey,
        creator.id,
        creator.username,
        creator.displayName,
        c.createdAt,
        otherUser.id,
        otherUser.username,
        otherUser.displayName
    )
    from ConversationEntity c
    join c.members membership
    left join c.createdBy creator
    left join c.members otherMembership
        on c.type = com.learning.mocksap.conversation.type.ConversationType.DIRECT
        and otherMembership.member.id <> :userId
    left join otherMembership.member otherUser
    where membership.member.id = :userId
    order by c.createdAt desc, c.id desc
    """)
    List<ConversationProjection> findAllByMemberId(@Param("userId") UUID userId);
}
