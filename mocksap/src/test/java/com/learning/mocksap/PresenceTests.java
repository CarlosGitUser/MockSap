package com.learning.mocksap;

import com.learning.mocksap.auth.JwtService;
import com.learning.mocksap.conversation.ConversationService;
import com.learning.mocksap.conversation.dto.request.CreateDirectConversationRequest;
import com.learning.mocksap.conversation.dto.request.CreateGroupRequest;
import java.util.List;
import com.learning.mocksap.presence.PresenceService;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import java.net.URI;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "jwt.secret=" + MocksapApplicationTests.TEST_SECRET)
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
class PresenceTests {
    @LocalServerPort int port;
    @Autowired UserRepository users;
    @Autowired JwtService jwt;
    @Autowired ConversationService conversations;
    @Autowired PresenceService presence;
    @Autowired SimpUserRegistry registry;
    @Autowired MockMvc mvc;

    @Test
    void onlySharedPeersSeeTheFirstConnectionAndLastDisconnect() throws Exception {
        var viewer = user();
        var friend = user();
        var outsider = user();
        conversations.getOrCreateDirect(viewer.getId(), new CreateDirectConversationRequest(friend.getUsername()));
        mvc.perform(get("/api/presence").contextPath("/api")).andExpect(status().isUnauthorized());
        var events = new Frames();
        var unrelated = new Frames();
        try (var observer = connect(viewer, events); var stranger = connect(outsider, unrelated)) {
            subscribe(viewer, observer);
            subscribe(outsider, stranger);
            try (var first = connect(friend, new Frames())) {
                assertThat(events.next()).contains(friend.getId().toString(), "\"online\":true");
                mvc.perform(get("/api/presence").contextPath("/api").header("Authorization", token(viewer)))
                        .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                        .andExpect(jsonPath("$[0].userId").value(friend.getId().toString()))
                        .andExpect(jsonPath("$[0].online").value(true));
                try (var second = connect(friend, new Frames())) {
                    await().until(() -> sessions(friend) == 2);
                }
                await().until(() -> sessions(friend) == 1);
                assertThat(presence.list(viewer.getId()).getFirst().online()).isTrue();
            }
            assertThat(events.next()).contains(friend.getId().toString(), "\"online\":false");
            var offline = presence.list(viewer.getId()).getFirst();
            assertThat(offline.online()).isFalse();
            assertThat(offline.lastSeenAt()).isNotNull();
            assertThat(presence.list(outsider.getId())).isEmpty();
            assertThat(unrelated.queue.poll(200, TimeUnit.MILLISECONDS)).isNull();
        }
    }

    @Test
    void removesFormerGroupPeersUnlessTheyStillShareAnotherConversation() {
        var owner = user();
        var friend = user();
        var member = user();
        conversations.getOrCreateDirect(owner.getId(), new CreateDirectConversationRequest(friend.getUsername()));
        var group = conversations.createGroup(owner.getId(), new CreateGroupRequest(
                "Grupo", null, List.of(friend.getUsername(), member.getUsername())));
        assertThat(presence.list(owner.getId())).hasSize(2);
        conversations.deleteGroupMember(group.groupId(), friend.getId(), owner.getId());
        assertThat(presence.list(owner.getId())).hasSize(2);
        assertThat(presence.list(member.getId())).singleElement()
                .satisfies(peer -> assertThat(peer.userId()).isEqualTo(owner.getId()));
        conversations.deleteGroupMember(group.groupId(), member.getId(), owner.getId());
        assertThat(presence.list(member.getId())).isEmpty();
    }

    private int sessions(UserEntity user) {
        var connected = registry.getUser(user.getId().toString());
        return connected == null ? 0 : connected.getSessions().size();
    }

    private UserEntity user() {
        var user = new UserEntity();
        user.setUsername("presence-" + UUID.randomUUID());
        user.setPassword("test-hash");
        return users.save(user);
    }

    private String token(UserEntity user) {
        return "Bearer " + jwt.generateAccessToken(user.getId(), user.getUsername());
    }

    private WebSocketSession connect(UserEntity user, Frames frames) throws Exception {
        var headers = new WebSocketHttpHeaders();
        headers.setOrigin("http://localhost:4200");
        headers.setSecWebSocketProtocol("v12.stomp");
        var socket = new StandardWebSocketClient()
                .execute(frames, headers, URI.create("ws://localhost:" + port + "/api/ws"))
                .get(5, TimeUnit.SECONDS);
        socket.sendMessage(new TextMessage("CONNECT\naccept-version:1.2\nhost:localhost\nAuthorization:"
                + token(user) + "\n\n\0"));
        assertThat(frames.next()).startsWith("CONNECTED");
        return socket;
    }

    private void subscribe(UserEntity viewer, WebSocketSession socket) throws Exception {
        socket.sendMessage(new TextMessage("SUBSCRIBE\nid:presence\ndestination:/user/queue/presence\n\n\0"));
        await().atMost(Duration.ofSeconds(5)).until(() -> !registry.findSubscriptions(subscription ->
                subscription.getSession().getUser().getName().equals(viewer.getId().toString())).isEmpty());
    }

    private static class Frames extends TextWebSocketHandler {
        final LinkedBlockingQueue<String> queue = new LinkedBlockingQueue<>();

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) {
            queue.add(message.getPayload());
        }

        String next() throws InterruptedException {
            return queue.poll(5, TimeUnit.SECONDS);
        }
    }
}
