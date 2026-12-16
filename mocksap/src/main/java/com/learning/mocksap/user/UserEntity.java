package com.learning.mocksap.user;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
@NoArgsConstructor
@Getter
@Setter
public class UserEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Setter(AccessLevel.NONE)
    private UUID id;

    @Column(name = "username", unique = true, nullable = false)
    String username;

    @Column(name = "display_name")
    String displayName;

    @Column(name = "password_hash", nullable = false)
    String password;

    @Column(name = "avatar_url")
    String avatarUrl;

    @Column(name = "last_seen_at", updatable = false)
    @Setter(AccessLevel.NONE)
    private Instant lastSeenAt;

    @Column(name = "created_at", updatable = false)
    @Setter(AccessLevel.NONE)
    @CreationTimestamp
    Instant createdAt;

}
