package com.learning.mocksap.auth;

import com.learning.mocksap.auth.dto.request.LoginRequest;
import com.learning.mocksap.auth.dto.request.RegisterRequest;
import com.learning.mocksap.auth.dto.response.AuthResponse;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.exceptions.UserAlreadyExistsException;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import com.learning.mocksap.user.dto.UserDto;
import jakarta.validation.Valid;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Casos de uso de registro, inicio de sesión, renovación y cierre de sesión.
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
    public void register(@Valid RegisterRequest request) {

        if(userRepository.existsByUsername(request.username())){
            throw new UserAlreadyExistsException("El nombre de usuario: " + request.username() + " ya existe");
        }

        UserEntity user = new UserEntity();
        user.setUsername(request.username());
        user.setDisplayName(request.displayName());
        user.setPassword(passwordEncoder.encode(request.rawPassword()));

        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse authenticate(@Valid LoginRequest login){
        UserEntity user = userRepository.findByUsername(login.username())
                .orElseThrow(() -> new BadCredentialsException("Credenciales invalidas"));

        if(!passwordEncoder.matches(login.password(), user.getPassword())){
            throw new BadCredentialsException("Usuario o contraseña incorrectos");
        }

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getUsername());

        String rawRefreshToken = UUID.randomUUID().toString();
        String hashedToken = passwordEncoder.encode(rawRefreshToken);

        RefreshTokenEntity token = new RefreshTokenEntity();
        token.setUser(user);
        token.setTokenHash(hashedToken);
        token.setFamilyId(UUID.randomUUID());
        tokenRepository.save(token);
        return new AuthResponse(accessToken, rawRefreshToken, UserDto.fromEntity(user));
    }
}
