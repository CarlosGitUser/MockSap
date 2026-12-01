package com.learning.mocksap;

import com.learning.mocksap.common.GlobalExceptionHandler;
import com.learning.mocksap.common.helper.ConversationAccessService;
import com.learning.mocksap.conversation.ConversationController;
import com.learning.mocksap.conversation.ConversationService;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.conversation.repository.ConversationRepository;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageService;
import com.learning.mocksap.user.UserController;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import com.learning.mocksap.user.UserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AvatarPatchTests {

    private static final String ORIGINAL_AVATAR = "https://example.com/original.png";
    private static final String NEW_AVATAR = "https://example.com/new.png";
    private final UUID actorId = UUID.randomUUID();

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(actorId, "", List.of()));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void patchesUserAvatar() throws Exception {
        UserEntity user = new UserEntity();
        user.setUsername("ana");
        user.setDisplayName("Anterior");
        user.setAvatarUrl(ORIGINAL_AVATAR);

        UserRepository users = mock(UserRepository.class);
        when(users.findById(actorId)).thenReturn(Optional.of(user));
        UserService service = new UserService(users, mock(PasswordEncoder.class));

        verifyAvatarPatch(mockMvc(new UserController(service)), "/api/users/" + actorId,
                "displayName", user::getDisplayName, user::getAvatarUrl);
    }

    @Test
    void patchesGroupAvatar() throws Exception {
        UUID groupId = UUID.randomUUID();
        ConversationEntity group = new ConversationEntity();
        group.setType(ConversationType.GROUP);
        group.setName("Anterior");
        group.setAvatarUrl(ORIGINAL_AVATAR);
        ConversationMemberEntity membership = new ConversationMemberEntity(group, new UserEntity(), ConversationRole.ADMIN);

        ConversationRepository conversations = mock(ConversationRepository.class);
        ConversationMemberRepository members = mock(ConversationMemberRepository.class);
        when(conversations.findForMembershipUpdate(groupId, actorId)).thenReturn(Optional.of(group));
        when(members.findByConversation_idAndMember_Id(groupId, actorId)).thenReturn(Optional.of(membership));
        MessageService messages = mock(MessageService.class);
        ConversationService service = new ConversationService(mock(UserRepository.class), conversations,
                new ConversationAccessService(members), members, messages);

        verifyAvatarPatch(mockMvc(new ConversationController(service, messages)),
                "/api/conversations/" + groupId, "name", group::getName, group::getAvatarUrl);
    }

    private void verifyAvatarPatch(MockMvc mvc, String path, String nameField,
            Supplier<String> name, Supplier<String> avatarUrl) throws Exception {
        patchAvatar(mvc, path, "{\"%s\":\"  Actualizado  \"}".formatted(nameField))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$." + nameField).value("Actualizado"))
                .andExpect(jsonPath("$.avatarUrl").value(ORIGINAL_AVATAR));
        assertThat(name.get()).isEqualTo("Actualizado");
        assertThat(avatarUrl.get()).isEqualTo(ORIGINAL_AVATAR);

        patchAvatar(mvc, path, """
                {"avatarUrl":null}
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").value(nullValue()));
        assertThat(avatarUrl.get()).isNull();

        patchAvatar(mvc, path, "{\"avatarUrl\":\"  %s  \"}".formatted(NEW_AVATAR))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").value(NEW_AVATAR));
        assertThat(avatarUrl.get()).isEqualTo(NEW_AVATAR);
        assertThat(name.get()).isEqualTo("Actualizado");

        for (String invalidAvatar : List.of("\"\"", "\"   \"", "123", "\"" + "x".repeat(256) + "\"")) {
            patchAvatar(mvc, path, "{\"%s\":\"Otro nombre\",\"avatarUrl\":%s}".formatted(nameField, invalidAvatar))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message", containsString("avatarUrl")));
            assertThat(name.get()).isEqualTo("Actualizado");
            assertThat(avatarUrl.get()).isEqualTo(NEW_AVATAR);
        }
    }

    private MockMvc mockMvc(Object controller) {
        return MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();
    }

    private ResultActions patchAvatar(MockMvc mvc, String path, String body) throws Exception {
        return mvc.perform(patch(path).contextPath("/api").contentType(MediaType.APPLICATION_JSON).content(body));
    }
}
