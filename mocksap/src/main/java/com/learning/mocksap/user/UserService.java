package com.learning.mocksap.user;

import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.exceptions.UserAlreadyExistsException;
import com.learning.mocksap.user.dto.UserDto;
import com.learning.mocksap.user.dto.request.RegisterUserRequest;
import com.learning.mocksap.user.dto.request.SearchUserRequest;
import jakarta.validation.Valid;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * Casos de uso de consulta de usuarios y perfiles.
 * Aquí se coordinarán reglas, permisos y operaciones de persistencia.
 */
@Service
public class UserService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public UserService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public UserDto register(@Valid RegisterUserRequest request) {
        String username = request.username().toLowerCase(Locale.ROOT).trim();

        if(userRepository.existsByUsernameIgnoreCase(username)){
            throw new UserAlreadyExistsException(
                    "El nombre de usuario " + request.username() + " ya existe"
            );
        }
        UserEntity user = new UserEntity();
        user.setUsername(username);
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setDisplayName(request.displayName());

        return UserDto.fromEntity(userRepository.save(user));
    }

    @Transactional(readOnly = true)
    public Optional<UserDto> findProfile(UUID userId) {
        return userRepository.findById(userId).map(UserDto::fromEntity);
    }

    public List<UserDto> searchByPrefix(String prefix, int limit){
        if(prefix == null || prefix.isBlank()){
            return List.of();
        }
        List<UserEntity> users = userRepository.findByUsernameStartingWithIgnoreCase(prefix.trim());
        return users.stream().map(UserDto::fromEntity).toList();
    }

    public Optional<UserDto> searchById(UUID id){
        return userRepository.findById(id).map(UserDto::fromEntity);
    }
}
