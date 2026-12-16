package com.learning.mocksap.presence;

import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.user.UserRepository;
import java.security.Principal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionConnectedEvent;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

@Service
@RequiredArgsConstructor
public class PresenceService {
    private final ConversationMemberRepository members;
    private final UserRepository users;
    private final SimpUserRegistry sessions;
    private final SimpMessagingTemplate broker;

    public List<Presence> list(UUID viewer) {
        return members.findPeers(viewer).stream().map(peer -> {
            boolean online = sessions.getUser(peer.getUserId().toString()) != null;
            return new Presence(peer.getUserId(), online, online ? null : peer.getLastSeenAt());
        }).toList();
    }

    @EventListener
    @Order(0)
    public void connected(SessionConnectedEvent event) {
        UUID id = authenticatedId(event.getUser());
        if (id == null) return;
        var user = sessions.getUser(id.toString());
        if (user != null && user.getSessions().size() == 1) {
            publish(new Presence(id, true, null));
        }
    }

    @EventListener
    @Order(0)
    public void disconnected(SessionDisconnectEvent event) {
        UUID id = authenticatedId(event.getUser());
        if (id == null || sessions.getUser(id.toString()) != null) return;
        Instant time = Instant.ofEpochMilli(event.getTimestamp());
        users.recordLastSeen(id, time);
        publish(new Presence(id, false, time));
    }

    private void publish(Presence change) {
        var peers = members.findPeers(change.userId());
        // A reconnect or disconnect may have occurred during database access.
        if ((sessions.getUser(change.userId().toString()) != null) != change.online()) return;
        for (var peer : peers) {
            String recipient = peer.getUserId().toString();
            if (sessions.getUser(recipient) != null) {
                broker.convertAndSendToUser(recipient, "/queue/presence", change);
            }
        }
    }

    private UUID authenticatedId(Principal principal) {
        return principal instanceof Authentication auth && auth.isAuthenticated()
                && auth.getPrincipal() instanceof UUID id ? id : null;
    }
}
