package com.learning.mocksap.auth;

import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "refresh_token")
@NoArgsConstructor
@Getter
public class RefreshTokenEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    @Setter
    private UserEntity user;

    @Column(name = "token_hash", nullable = false)
    @Setter
    private String tokenHash;

    @Column(name = "family_id", nullable = false)
    @Setter
    private UUID familyId;

    @Column(name = "expires_at", updatable = false, nullable = false)
    Instant expiresAt;

    @Column(name = "revoked_at", updatable = false)
    Instant revokedAt;

    @Column(name = "created_at", updatable = false, nullable = false)
    Instant createdAt;

    @PrePersist
    public void onCreate(){
        createdAt = Instant.now();
        expiresAt = Instant.now().plus(Duration.ofDays(30));
    }

    public void setRevokedAt(){
        revokedAt = Instant.now();
    }

}
