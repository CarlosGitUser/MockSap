package com.learning.mocksap.auth;

import io.jsonwebtoken.JwtException;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

@Component
public class JwtStompInterceptor implements ChannelInterceptor {

    private static final String MESSAGE_DESTINATION = "/user/queue/messages";
    private static final String PRESENCE_DESTINATION = "/user/queue/presence";

    private final JwtService jwtService;

    public JwtStompInterceptor(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        var accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }

        switch (accessor.getCommand()) {
            case CONNECT, STOMP -> authenticate(accessor);
            case SUBSCRIBE -> authorizeSubscription(accessor);
            case UNSUBSCRIBE, DISCONNECT -> { }
            default -> throw new AccessDeniedException("Comando STOMP no permitido");
        }
        return message;
    }

    private void authenticate(StompHeaderAccessor accessor) {
        String authorization = accessor.getFirstNativeHeader("Authorization");
        accessor.removeNativeHeader("Authorization");
        if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new BadCredentialsException("Se requiere un access token en CONNECT");
        }

        try {
            String token = authorization.substring(7).trim();
            UUID userId = JwtService.requireUserId(jwtService.parse(token));
            accessor.setUser(UsernamePasswordAuthenticationToken.authenticated(userId, null, List.of()));
        } catch (JwtException | IllegalArgumentException invalidToken) {
            throw new BadCredentialsException("Access token inválido");
        }
    }

    private void authorizeSubscription(StompHeaderAccessor accessor) {
        if (!(accessor.getUser() instanceof Authentication authentication)
                || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof UUID)
                || !(MESSAGE_DESTINATION.equals(accessor.getDestination())
                    || PRESENCE_DESTINATION.equals(accessor.getDestination()))) {
            throw new AccessDeniedException("Suscripción STOMP no permitida");
        }
    }
}
