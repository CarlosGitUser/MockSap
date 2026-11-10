package com.learning.mocksap.auth;

import com.learning.mocksap.auth.dto.request.LoginRequest;
import com.learning.mocksap.auth.dto.response.AuthResponse;
import com.learning.mocksap.common.helper.TokenHasher;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import com.learning.mocksap.user.dto.UserDto;
import jakarta.validation.Valid;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * Casos de uso de inicio de sesión, renovación y cierre de sesión.
 * Aquí se coordinarán reglas, permisos y operaciones de persistencia.
 */
@Service
public class AuthService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RefreshTokenRepository tokenRepository;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder, JwtService jwtService, RefreshTokenRepository tokenRepository) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.tokenRepository = tokenRepository;
    }

    @Transactional
    public AuthResponse authenticate(@Valid LoginRequest login){
        UserEntity user = userRepository.findByUsername(login.username())
                .orElseThrow(() -> new BadCredentialsException("Usuario o contraseña incorrectos"));

        if(!passwordEncoder.matches(login.password(), user.getPassword())){
            throw new BadCredentialsException("Usuario o contraseña incorrectos");
        }

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getUsername());

        String rawRefreshToken = UUID.randomUUID().toString();
        String hashedToken = TokenHasher.hashToken(rawRefreshToken);

        RefreshTokenEntity token = new RefreshTokenEntity();
        token.setUser(user);
        token.setTokenHash(hashedToken);
        token.setFamilyId(UUID.randomUUID());
        tokenRepository.save(token);
        return new AuthResponse(accessToken, rawRefreshToken, UserDto.fromEntity(user));
    }

    @Transactional
    public Optional<AuthResponse> refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return Optional.empty();
        }

        String hash = TokenHasher.hashToken(rawRefreshToken);
        UUID userId = tokenRepository.findOwnerIdByTokenHash(hash).orElse(null);
        if (userId == null) {
            return Optional.empty();
        }

        // Lock the owner before loading the token so concurrent refreshes see the latest state.
        UserEntity user = userRepository.findByIdForUpdate(userId).orElse(null);
        if (user == null) {
            return Optional.empty();
        }

        RefreshTokenEntity token = tokenRepository.findByTokenHash(hash).orElse(null);
        if (token == null) {
            return Optional.empty();
        }

        if (token.getRevokedAt() != null) {
            tokenRepository.findAllByUserIdAndFamilyIdAndRevokedAtIsNull(
                    userId, token.getFamilyId()).forEach(RefreshTokenEntity::setRevokedAt);
            return Optional.empty();
        }
        if (!token.getExpiresAt().isAfter(Instant.now())) {
            return Optional.empty();
        }

        token.setRevokedAt();

        String newRawRefreshToken = UUID.randomUUID().toString();
        String hashedNewRefreshToken = TokenHasher.hashToken(newRawRefreshToken);

        RefreshTokenEntity newToken = new RefreshTokenEntity();
        newToken.setTokenHash(hashedNewRefreshToken);
        newToken.setFamilyId(token.getFamilyId());
        newToken.setUser(user);
        tokenRepository.save(newToken);

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getUsername());
        return Optional.of(new AuthResponse(accessToken, newRawRefreshToken, UserDto.fromEntity(user)));
    }
}
