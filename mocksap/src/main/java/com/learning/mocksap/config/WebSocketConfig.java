package com.learning.mocksap.config;

import com.learning.mocksap.auth.JwtStompInterceptor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.util.List;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;
import org.springframework.scheduling.TaskScheduler;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final List<String> allowedOrigins;
    private final JwtStompInterceptor jwtStompInterceptor;
    private final TaskScheduler scheduler;

    public WebSocketConfig(@Value("${auth.cors.allowed-origins}") List<String> allowedOrigins,
                           JwtStompInterceptor jwtStompInterceptor,
                           @Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler scheduler) {
        this.scheduler = scheduler;
        this.allowedOrigins = allowedOrigins;
        this.jwtStompInterceptor = jwtStompInterceptor;
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws")
                .setAllowedOrigins(allowedOrigins.toArray(String[]::new));
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        // Update Spring's session registry before notifying presence listeners.
        registry.setUserRegistryOrder(-1);
        registry.setPreservePublishOrder(true);
        registry.enableSimpleBroker("/queue")
                .setTaskScheduler(scheduler)
                .setHeartbeatValue(new long[]{10_000, 10_000});
        registry.setUserDestinationPrefix("/user");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(jwtStompInterceptor);
    }
}
