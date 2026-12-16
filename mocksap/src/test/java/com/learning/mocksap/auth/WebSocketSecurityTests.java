package com.learning.mocksap.auth;

import com.learning.mocksap.config.SecurityConfig;
import com.learning.mocksap.config.WebSocketConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@SpringBootTest(classes = WebSocketSecurityTests.TestConfig.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "jwt.secret=c3RvbXAtdGVzdC1rZXktMzItYnl0ZXMtbWluaW11bS1sZW5ndGg=")
class WebSocketSecurityTests {

    @LocalServerPort private int port;
    @Autowired private JwtService jwtService;
    @Autowired private SimpMessagingTemplate messagingTemplate;

    @Test
    void deliversToThePrivateQueueUsingTheStompPrincipal() throws Exception {
        UUID userId = UUID.randomUUID();
        var client = new StompTestClient();
        try (var socket = openSocket(client)) {
            connect(socket, "Bearer " + jwtService.generateAccessToken(userId, "ana"));
            assertThat(client.receive()).startsWith("CONNECTED\n").contains("user-name:" + userId);

            send(socket, "SUBSCRIBE\nid:chat\ndestination:/user/queue/messages\n\n");

            await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
                messagingTemplate.convertAndSendToUser(userId.toString(), "/queue/messages", "Hola");
                assertThat(client.frames.poll(200, TimeUnit.MILLISECONDS))
                        .startsWith("MESSAGE\n").contains("subscription:chat").endsWith("\n\nHola\0");
            });
        }
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"Bearer invalid", "Basic credentials"})
    void rejectsConnectWithoutAValidBearerToken(String authorization) throws Exception {
        var client = new StompTestClient();
        try (var socket = openSocket(client)) {
            connect(socket, authorization);
            assertThat(client.receive()).startsWith("ERROR\n");
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "SUBSCRIBE\nid:peer\ndestination:/queue/presence\n\n",
            "SEND\ndestination:/user/queue/presence\n\n{}",
            "SUBSCRIBE\nid:chat\ndestination:/queue/messages\n\n",
            "SUBSCRIBE\nid:chat\ndestination:/user/queue/*\n\n",
            "SEND\ndestination:/user/queue/messages\n\nHola"
    })
    void rejectsFramesOutsideThePrivateSubscription(String frame) throws Exception {
        String token = jwtService.generateAccessToken(UUID.randomUUID(), "ana");
        var client = new StompTestClient();
        try (var socket = openSocket(client)) {
            connect(socket, "Bearer " + token);
            assertThat(client.receive()).startsWith("CONNECTED\n");

            send(socket, frame);
            assertThat(client.receive()).startsWith("ERROR\n");
        }
    }

    private WebSocketSession openSocket(StompTestClient client) throws Exception {
        var headers = new WebSocketHttpHeaders();
        headers.setOrigin("http://localhost:4200");
        headers.setSecWebSocketProtocol("v12.stomp");
        return new StandardWebSocketClient()
                .execute(client, headers, URI.create("ws://localhost:" + port + "/api/ws"))
                .get(5, TimeUnit.SECONDS);
    }

    private static void connect(WebSocketSession socket, String authorization) throws IOException {
        String headers = "CONNECT\naccept-version:1.2\nhost:localhost\n";
        if (authorization != null) {
            headers += "Authorization:" + authorization + "\n";
        }
        send(socket, headers + "\n");
    }

    private static void send(WebSocketSession socket, String frame) throws IOException {
        socket.sendMessage(new TextMessage(frame + "\0"));
    }

    private static final class StompTestClient extends TextWebSocketHandler {
        private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) {
            frames.add(message.getPayload());
        }

        private String receive() throws InterruptedException {
            return frames.poll(5, TimeUnit.SECONDS);
        }
    }

    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(excludeName = "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration")
    @Import({SecurityConfig.class, WebSocketConfig.class, JwtService.class,
            JwtStompInterceptor.class, SecurityErrorHandler.class})
    static class TestConfig { }
}
