package com.learning.mocksap.user;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.transaction.annotation.Transactional;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<UserEntity, UUID> {
    @Transactional
    @Modifying
    @Query("""
        update UserEntity u set u.lastSeenAt = :time
        where u.id = :id and (u.lastSeenAt is null or u.lastSeenAt < :time)
        """)
    void recordLastSeen(@Param("id") UUID id, @Param("time") Instant time);

    boolean existsByUsernameIgnoreCase(String username);
    Optional<UserEntity> findByUsername(String username);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from UserEntity u where u.id = :id")
    Optional<UserEntity> findByIdForUpdate(@Param("id") UUID id);

    List<UserEntity> findByUsernameStartingWithIgnoreCaseOrderByUsernameAsc(String prefix, Pageable page);
    List<UserEntity> findAllByUsernameIn(Collection<String> usernames);
}
