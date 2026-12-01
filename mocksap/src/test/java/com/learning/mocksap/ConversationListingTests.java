package com.learning.mocksap;

import com.learning.mocksap.auth.JwtService;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.conversation.ConversationService;
import com.learning.mocksap.conversation.dto.request.CreateDirectConversationRequest;
import com.learning.mocksap.conversation.dto.response.State;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.EntityManager;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "jwt.secret=" + MocksapApplicationTests.TEST_SECRET)
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
@Transactional
class ConversationListingTests {

    @Autowired
    private EntityManager entityManager;
    @Autowired
    private ConversationService conversationService;
    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtService jwtService;

    @Test
    void returnsTheOtherParticipantForEachViewerAndPreservesTheCreator() throws Exception {
        UserEntity creator = createUser("Carlos");
        UserEntity recipient = createUser("Ana");
        creator.setAvatarUrl("https://example.com/carlos.png");
        recipient.setAvatarUrl("https://example.com/ana.png");
        ConversationEntity conversation = createConversation(ConversationType.DIRECT, creator, recipient);
        UUID conversationId = conversation.getId();
        UUID creatorId = creator.getId();
        UUID recipientId = recipient.getId();
        entityManager.clear();

        var creatorView = conversationService.getConversations(creatorId);
        assertThat(creatorView).hasSize(1);
        assertThat(creatorView.getFirst().id()).isEqualTo(conversationId);
        assertThat(creatorView.getFirst().otherParticipant().id()).isEqualTo(recipientId);
        assertThat(creatorView.getFirst().otherParticipant().username()).isEqualTo(recipient.getUsername());
        assertThat(creatorView.getFirst().otherParticipant().displayName()).isEqualTo("Ana");
        assertThat(creatorView.getFirst().createdBy().id()).isEqualTo(creatorId);
        assertThat(creatorView.getFirst().name()).isEmpty();
        assertThat(creatorView.getFirst().avatarUrl()).isEmpty();

        var recipientView = conversationService.getConversations(recipientId);
        assertThat(recipientView).hasSize(1);
        assertThat(recipientView.getFirst().otherParticipant().id()).isEqualTo(creatorId);
        assertThat(recipientView.getFirst().createdBy().id()).isEqualTo(creatorId);

        mvc.perform(get("/api/conversations").contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(creator)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].otherParticipant.id").value(recipientId.toString()))
                .andExpect(jsonPath("$[0].otherParticipant.username").value(recipient.getUsername()))
                .andExpect(jsonPath("$[0].otherParticipant.displayName").value("Ana"))
                .andExpect(jsonPath("$[0].otherParticipant.avatarUrl").value(recipient.getAvatarUrl()))
                .andExpect(jsonPath("$[0].createdBy.id").value(creatorId.toString()))
                .andExpect(jsonPath("$[0].createdBy.avatarUrl").value(creator.getAvatarUrl()));

        mvc.perform(get("/api/conversations").contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(recipient)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].otherParticipant.id").value(creatorId.toString()))
                .andExpect(jsonPath("$[0].otherParticipant.avatarUrl").value(creator.getAvatarUrl()));
    }

    @Test
    void returnsNullAvatarForParticipantWithoutOne() throws Exception {
        UserEntity viewer = createUser("Carlos");
        UserEntity withoutAvatar = createUser("Luis");
        createConversation(ConversationType.DIRECT, viewer, withoutAvatar);
        entityManager.clear();

        mvc.perform(get("/api/conversations").contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(viewer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].otherParticipant.id").value(withoutAvatar.getId().toString()))
                .andExpect(jsonPath("$[0].otherParticipant.avatarUrl").value(nullValue()));
    }

    @Test
    void returnsEachGroupOnceWithoutChoosingAnOtherParticipant() {
        UserEntity creator = createUser("Carlos");
        UserEntity second = createUser("Ana");
        UserEntity third = createUser("Luis");
        ConversationEntity group = createConversation(ConversationType.GROUP, creator, second, third);
        group.setName("Equipo");
        entityManager.flush();
        entityManager.clear();

        var conversations = conversationService.getConversations(creator.getId());

        assertThat(conversations).hasSize(1);
        assertThat(conversations.getFirst().name()).isEqualTo("Equipo");
        assertThat(conversations.getFirst().otherParticipant()).isNull();
    }

    @Test
    void excludesConversationsWhereTheViewerIsNotAMember() {
        UserEntity viewer = createUser("Carlos");
        UserEntity other = createUser("Ana");
        UserEntity outsider = createUser("Luis");
        ConversationEntity visible = createConversation(ConversationType.DIRECT, viewer, other);
        createConversation(ConversationType.DIRECT, other, outsider);
        createConversation(ConversationType.GROUP, other, outsider);
        entityManager.clear();

        assertThat(conversationService.getConversations(viewer.getId()))
                .extracting(conversation -> conversation.id())
                .containsExactly(visible.getId());
    }

    @Test
    void returnsAnEmptyListForANewUserAndRejectsAnUnknownUser() {
        UserEntity user = createUser("Carlos");
        entityManager.flush();

        assertThat(conversationService.getConversations(user.getId())).isEmpty();
        assertThatThrownBy(() -> conversationService.getConversations(UUID.randomUUID()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void includesTheOtherParticipantWhenCreatingOrReopeningADirectConversation() {
        UserEntity creator = createUser("Carlos");
        UserEntity recipient = createUser("Ana");
        entityManager.flush();

        var created = conversationService.getOrCreateDirect(
                creator.getId(), new CreateDirectConversationRequest(recipient.getUsername()));
        var reopened = conversationService.getOrCreateDirect(
                creator.getId(), new CreateDirectConversationRequest(recipient.getUsername()));
        var reverse = conversationService.getOrCreateDirect(
                recipient.getId(), new CreateDirectConversationRequest(creator.getUsername()));

        assertThat(created.state()).isEqualTo(State.CREATED);
        assertThat(reopened.state()).isEqualTo(State.OBTAINED);
        assertThat(reverse.state()).isEqualTo(State.OBTAINED);
        assertThat(created.conversation().otherParticipant().id()).isEqualTo(recipient.getId());
        assertThat(reopened.conversation().otherParticipant().id()).isEqualTo(recipient.getId());
        assertThat(reverse.conversation().otherParticipant().id()).isEqualTo(creator.getId());
        assertThat(reverse.conversation().createdBy().id()).isEqualTo(creator.getId());
        assertThat(reverse.conversation().id()).isEqualTo(created.conversation().id());
    }

    @Test
    void keepsAnExistingDirectConversationWithAMissingOtherMember() {
        UserEntity creator = createUser("Carlos");
        ConversationEntity conversation = createConversation(ConversationType.DIRECT, creator);
        entityManager.clear();

        var result = conversationService.getConversations(creator.getId());

        assertThat(result).hasSize(1);
        assertThat(result.getFirst().id()).isEqualTo(conversation.getId());
        assertThat(result.getFirst().otherParticipant()).isNull();
    }

    private UserEntity createUser(String displayName) {
        UserEntity user = new UserEntity();
        user.setUsername("conversation-" + UUID.randomUUID());
        user.setDisplayName(displayName);
        user.setPassword("test-password-hash");
        entityManager.persist(user);
        return user;
    }

    private ConversationEntity createConversation(ConversationType type, UserEntity creator, UserEntity... members) {
        ConversationEntity conversation = new ConversationEntity();
        conversation.setType(type);
        conversation.setCreatedBy(creator);
        conversation.addMember(creator, ConversationRole.MEMBER);
        for (UserEntity member : members) {
            conversation.addMember(member, ConversationRole.MEMBER);
        }
        entityManager.persist(conversation);
        entityManager.flush();
        return conversation;
    }

    private String tokenFor(UserEntity user) {
        return "Bearer " + jwtService.generateAccessToken(user.getId(), user.getUsername());
    }
}
