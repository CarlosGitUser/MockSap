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
import com.learning.mocksap.message.MessageEntity;
import com.learning.mocksap.message.MessageType;
import jakarta.persistence.EntityManager;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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

    @Test
    void countsOnlyIncomingMessagesPerMemberAndNeverMovesTheCursorBackwards() throws Exception {
        var ana = createUser("Ana");
        var bob = createUser("Bob");
        var third = createUser("Carlos");
        var group = createConversation(ConversationType.GROUP, ana, bob, third);
        var direct = createConversation(ConversationType.DIRECT, ana, bob);
        var first = new MessageEntity(group, bob, MessageType.TEXT, "Uno");
        var second = new MessageEntity(group, third, MessageType.TEXT, "Dos");
        var own = new MessageEntity(group, ana, MessageType.TEXT, "Tres");
        var system = new MessageEntity(group, null, MessageType.SYSTEM, "Aviso");
        entityManager.persist(first);
        entityManager.persist(second);
        entityManager.persist(own);
        entityManager.persist(system);
        entityManager.flush();
        entityManager.createNativeQuery("update message_entity set created_at = now() + interval '1 day' where conversation_id = ?1")
                .setParameter(1, group.getId()).executeUpdate();
        var ordered = java.util.stream.Stream.of(first, second, own, system)
                .sorted(java.util.Comparator.comparing(m -> m.getId().toString())).toList();
        var list = conversationService.getConversations(ana.getId());
        assertThat(list.getFirst().id()).isEqualTo(group.getId());
        assertThat(list.getFirst().lastMessage().id()).isEqualTo(ordered.getLast().getId());
        assertThat(list.getFirst().unreadCount()).isEqualTo(2);
        assertThat(list.getLast().lastMessage()).isNull();
        assertThat(list.getLast().unreadCount()).isZero();
        for (var target : java.util.List.of(ordered.getLast(), ordered.getFirst(), ordered.getLast())) {
            markRead(ana, group, target).andExpect(status().isNoContent());
        }
        assertThat(conversationService.getConversations(ana.getId()).getFirst().unreadCount()).isZero();
        assertThat(conversationService.getConversations(bob.getId()).getFirst().unreadCount()).isEqualTo(2);
        markRead(ana, direct, first).andExpect(status().isNotFound());
        markRead(third, direct, first).andExpect(status().isNotFound());
    }

    @Test
    void directPreviewAndPartialReadSurviveReopening() throws Exception {
        var sender = createUser("Carlos");
        var recipient = createUser("Ana");
        var request = new CreateDirectConversationRequest(sender.getUsername());
        var chatId = conversationService.getOrCreateDirect(recipient.getId(), request).conversation().id();
        var chat = entityManager.find(ConversationEntity.class, chatId);
        var first = new MessageEntity(chat, sender, MessageType.TEXT, "Primero");
        var next = new MessageEntity(chat, sender, MessageType.ATTACHMENT, "");
        entityManager.persist(first);
        entityManager.persist(next);
        entityManager.persist(new com.learning.mocksap.attachment.AttachmentEntity(next, "prueba.pdf",
                "application/pdf", java.math.BigInteger.TEN, UUID.randomUUID().toString()));
        entityManager.flush();
        entityManager.createNativeQuery("update message_entity set created_at = created_at + interval '1 second' where id = ?1")
                .setParameter(1, next.getId()).executeUpdate();
        markRead(recipient, chat, first).andExpect(status().isNoContent());
        var reopened = conversationService.getOrCreateDirect(recipient.getId(), request).conversation();
        assertThat(reopened.unreadCount()).isOne();
        assertThat(reopened.lastMessage().fileName()).isEqualTo("prueba.pdf");
        assertThat(reopened.lastMessage().senderUsername()).isEqualTo(sender.getUsername());
        assertThat(reopened.lastMessage().type()).isEqualTo(MessageType.ATTACHMENT);
        assertThat(conversationService.getConversations(sender.getId()).getFirst().unreadCount()).isZero();
        markRead(recipient, chat, next).andExpect(status().isNoContent());
        assertThat(conversationService.getConversations(recipient.getId()).getFirst().unreadCount()).isZero();
    }

    private org.springframework.test.web.servlet.ResultActions markRead(
            UserEntity member, ConversationEntity conversation, MessageEntity message) throws Exception {
        return mvc.perform(post("/api/conversations/{id}/read", conversation.getId())
                .contextPath("/api").header(HttpHeaders.AUTHORIZATION, tokenFor(member))
                .contentType("application/json")
                .content("{\"lastReadMessageId\":\"" + message.getId() + "\"}"));
    }

    @Test
    void boundsUserSearchAndOrdersMatchesByUsername() throws Exception {
        var viewer = createUser("Viewer");
        String prefix = "scope-" + UUID.randomUUID();
        createUser("B").setUsername(prefix + "b");
        createUser("A").setUsername(prefix + "a");
        entityManager.flush();
        mvc.perform(get("/api/users").contextPath("/api").header(HttpHeaders.AUTHORIZATION, tokenFor(viewer))
                        .param("search", prefix).param("limit", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].username").value(prefix + "a"));
        mvc.perform(get("/api/users").contextPath("/api").header(HttpHeaders.AUTHORIZATION, tokenFor(viewer))
                        .param("search", prefix).param("limit", "101"))
                .andExpect(status().isBadRequest());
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
