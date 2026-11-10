package com.learning.mocksap.auth;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Base para la persistencia de sesiones y refresh tokens.
 * Se completará con Spring Data JPA al definir la entidad y configurar PostgreSQL.
 * Esta interfaz vacía todavía no registra un bean ni realiza operaciones de persistencia.
 */
@Repository
public interface RefreshTokenRepository extends JpaRepository<RefreshTokenEntity, UUID> {

    Optional<RefreshTokenEntity> findByTokenHash(String tokenHash);

    @Query("select t.user.id from RefreshTokenEntity t where t.tokenHash = :hash")
    Optional<UUID> findOwnerIdByTokenHash(@Param("hash") String hash);

    List<RefreshTokenEntity> findAllByUserIdAndFamilyIdAndRevokedAtIsNull(
            UUID userId, UUID familyId);
}
