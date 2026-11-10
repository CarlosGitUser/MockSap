package com.learning.mocksap.user;

import com.learning.mocksap.common.exceptions.UserAlreadyExistsException;
import com.learning.mocksap.user.dto.UserDto;
import com.learning.mocksap.user.dto.request.RegisterUserRequest;
import jakarta.validation.Valid;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

        if(userRepository.existsByUsername(request.username())){
            throw new UserAlreadyExistsException(
                    "El nombre de usuario " + request.username() + " ya existe"
            );
        }
        UserEntity user = new UserEntity();
        user.setUsername(request.username());
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setDisplayName(request.displayName());

        return UserDto.fromEntity(userRepository.save(user));
    }
}
