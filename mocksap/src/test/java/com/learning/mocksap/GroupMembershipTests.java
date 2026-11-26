package com.learning.mocksap;

import com.learning.mocksap.auth.JwtService;
import com.learning.mocksap.common.exceptions.ApiException;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.conversation.ConversationService;
import com.learning.mocksap.conversation.dto.request.AddMemberRequest;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageType;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;

import static com.learning.mocksap.conversation.type.ConversationRole.ADMIN;
import static com.learning.mocksap.conversation.type.ConversationRole.MEMBER;
import static com.learning.mocksap.conversation.type.ConversationType.DIRECT;
import static com.learning.mocksap.conversation.type.ConversationType.GROUP;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "jwt.secret=" + MocksapApplicationTests.TEST_SECRET)
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
class GroupMembershipTests {

    private static final String CONTEXT_PATH = "/api";
    private static final String MEMBERS_PATH = CONTEXT_PATH + "/conversations/{id}/members";
    private static final String MEMBER_PATH = MEMBERS_PATH + "/{userId}";

    @Autowired private EntityManager entityManager;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private JwtService jwtService;
    @Autowired private ConversationService conversationService;
    @Autowired private ConversationMemberRepository members;

    private TransactionTemplate transactions;

    @BeforeEach
    void setUpTransactions() {
        transactions = new TransactionTemplate(transactionManager);
    }

    @Test
    void allowsSelfLeaveAndAdminRemoval() throws Exception {
        Fixture selfLeave = createConversation(GROUP, ADMIN, MEMBER);
        remove(selfLeave.conversationId(), selfLeave.otherId(), selfLeave.otherId())
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));
        assertRole(selfLeave, selfLeave.creatorId(), ADMIN);
        assertMissing(selfLeave, selfLeave.otherId());
        assertSystemMessage(selfLeave, "%s salió del grupo.".formatted(selfLeave.otherUsername()));

        Fixture expulsion = createConversation(GROUP, ADMIN, ADMIN);
        remove(expulsion.conversationId(), expulsion.otherId(), expulsion.creatorId())
                .andExpect(status().isNoContent());
        assertRole(expulsion, expulsion.creatorId(), ADMIN);
        assertMissing(expulsion, expulsion.otherId());
        assertSystemMessage(expulsion, "Se eliminó a %s del grupo.".formatted(expulsion.otherUsername()));
    }

    @Test
    void rejectsRemovalWhenActorHasNoAccess() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, MEMBER);
        remove(group.conversationId(), group.creatorId(), group.otherId()).andExpect(status().isForbidden());
        remove(group.conversationId(), group.otherId(), UUID.randomUUID())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Conversacion no encontrada"));
        assertRole(group, group.creatorId(), ADMIN);
        assertRole(group, group.otherId(), MEMBER);
        assertThat(systemMessageContents(group)).isEmpty();
    }

    @Test
    void returnsNotFoundForMissingTarget() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, MEMBER);
        remove(group.conversationId(), UUID.randomUUID(), group.creatorId())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("El usuario no es miembro de este grupo."));
    }

    @Test
    void rejectsMembershipChangesInDirectConversations() throws Exception {
        Fixture direct = createConversation(DIRECT, MEMBER, MEMBER);
        remove(direct.conversationId(), direct.creatorId(), direct.creatorId())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Esta operación solo se admite en grupos."));
        promote(direct, direct.otherId(), direct.creatorId()).andExpect(status().isForbidden());
        assertRole(direct, direct.creatorId(), MEMBER);
        assertRole(direct, direct.otherId(), MEMBER);
    }

    @Test
    void lastAdminCanLeaveAfterPromotingAnotherMember() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, MEMBER);
        remove(group.conversationId(), group.creatorId(), group.creatorId())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Designa a otro administrador antes de salir del grupo."));
        promote(group, group.otherId(), group.otherId()).andExpect(status().isForbidden());
        promote(group, group.otherId(), UUID.randomUUID()).andExpect(status().isNotFound());
        promote(group, UUID.randomUUID(), group.creatorId()).andExpect(status().isNotFound());
        assertRole(group, group.otherId(), MEMBER);

        promote(group, group.otherId(), group.creatorId()).andExpect(status().isNoContent());
        promote(group, group.otherId(), group.creatorId()).andExpect(status().isNoContent());
        assertRole(group, group.otherId(), ADMIN);
        remove(group.conversationId(), group.creatorId(), group.creatorId()).andExpect(status().isNoContent());
        assertMissing(group, group.creatorId());

        remove(group.conversationId(), group.otherId(), group.otherId())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Eres el único miembro del grupo. El grupo debe conservar un administrador."));
        assertRole(group, group.otherId(), ADMIN);
    }

    @Test
    void keepsAnAdministratorWhenTwoAdminsLeaveConcurrently() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, ADMIN);
        Throwable rejection = runConcurrentMembershipChanges(
                () -> conversationService.deleteGroupMember(group.conversationId(), group.creatorId(), group.creatorId()),
                () -> conversationService.deleteGroupMember(group.conversationId(), group.otherId(), group.otherId()));

        assertThat(rejection).isInstanceOfSatisfying(ApiException.class, error ->
                assertThat(error.getStatus()).isEqualTo(HttpStatus.CONFLICT));
        assertMissing(group, group.creatorId());
        assertRole(group, group.otherId(), ADMIN);
    }

    @Test
    void addsMemberAndRejectsDuplicateRequest() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, MEMBER);
        UserEntity invitee = transactions.execute(transaction -> createUser());
        String username = invitee.getUsername();

        add(group, "   ", group.creatorId()).andExpect(status().isBadRequest());
        add(group, " " + username.toUpperCase(Locale.ROOT) + " ", group.creatorId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(invitee.getId().toString()))
                .andExpect(jsonPath("$.username").value(username));
        add(group, username, group.creatorId())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("El usuario ya es miembro de este grupo."));
        assertRole(group, invitee.getId(), MEMBER);
        assertSystemMessage(group, "Se agregó a %s al grupo.".formatted(username));
    }

    @Test
    void rollsBackSystemMessagesWithMembershipChanges() {
        Fixture group = createConversation(GROUP, ADMIN, MEMBER);
        UserEntity invitee = transactions.execute(transaction -> createUser());

        transactions.executeWithoutResult(transaction -> {
            conversationService.addMember(group.creatorId(), group.conversationId(),
                    new AddMemberRequest(invitee.getUsername()));
            conversationService.deleteGroupMember(group.conversationId(), group.otherId(), group.creatorId());
            entityManager.flush();

            assertRole(group, invitee.getId(), MEMBER);
            assertMissing(group, group.otherId());
            assertThat(systemMessageContents(group)).hasSize(2);
            transaction.setRollbackOnly();
        });

        assertMissing(group, invitee.getId());
        assertRole(group, group.otherId(), MEMBER);
        assertThat(systemMessageContents(group)).isEmpty();
    }

    @Test
    void rejectsConcurrentDuplicateAddition() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, ADMIN);
        UserEntity invitee = transactions.execute(transaction -> createUser());
        AddMemberRequest request = new AddMemberRequest(invitee.getUsername());

        Throwable rejection = runConcurrentMembershipChanges(
                () -> conversationService.addMember(group.creatorId(), group.conversationId(), request),
                () -> conversationService.addMember(group.otherId(), group.conversationId(), request));

        assertThat(rejection).isInstanceOfSatisfying(ApiException.class, error -> {
            assertThat(error.getStatus()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(error).hasMessage("El usuario ya es miembro de este grupo.");
        });
        assertRole(group, invitee.getId(), MEMBER);
    }

    @Test
    void rejectsAdditionAfterAdminIsRemoved() throws Exception {
        Fixture group = createConversation(GROUP, ADMIN, ADMIN);
        UserEntity invitee = transactions.execute(transaction -> createUser());
        AddMemberRequest request = new AddMemberRequest(invitee.getUsername());

        Throwable rejection = runConcurrentMembershipChanges(
                () -> conversationService.deleteGroupMember(group.conversationId(), group.otherId(), group.creatorId()),
                () -> conversationService.addMember(group.otherId(), group.conversationId(), request));

        assertThat(rejection).isInstanceOfSatisfying(ResourceNotFoundException.class, error ->
                assertThat(error.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
        assertMissing(group, group.otherId());
        assertMissing(group, invitee.getId());
        assertRole(group, group.creatorId(), ADMIN);
    }

    private Throwable runConcurrentMembershipChanges(Runnable firstChange, Runnable secondChange) throws Exception {
        CompletableFuture<Integer> secondBackend = new CompletableFuture<>();

        try (var worker = Executors.newSingleThreadExecutor()) {
            Future<Throwable> secondResult = transactions.execute(firstTransaction -> {
                firstChange.run();
                int firstPid = backendPid();
                Future<Throwable> waitingChange = worker.submit(() -> catchThrowable(() ->
                        transactions.executeWithoutResult(secondTransaction -> {
                            secondBackend.complete(backendPid());
                            secondChange.run();
                        })));

                int secondPid = secondBackend.orTimeout(10, TimeUnit.SECONDS).join();
                assertWaitingForTransaction(firstPid, secondPid);
                return waitingChange;
            });

            return secondResult.get(10, TimeUnit.SECONDS);
        }
    }

    private int backendPid() {
        return jdbc.queryForObject("select pg_backend_pid()", Integer.class);
    }

    private void assertWaitingForTransaction(int blockingPid, int waitingPid) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            if (Boolean.TRUE.equals(jdbc.queryForObject(
                    "select ? = any (pg_blocking_pids(?))", Boolean.class, blockingPid, waitingPid))) {
                return;
            }
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
        }
        throw new AssertionError("The second membership change did not wait for the first transaction in PostgreSQL");
    }

    private ResultActions add(Fixture group, String username, UUID actorId) throws Exception {
        return mvc.perform(post(MEMBERS_PATH, group.conversationId())
                .contextPath(CONTEXT_PATH)
                .header(HttpHeaders.AUTHORIZATION, bearerToken(actorId))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"username": "%s"}
                        """.formatted(username)));
    }

    private ResultActions remove(UUID conversationId, UUID targetId, UUID actorId) throws Exception {
        return mvc.perform(delete(MEMBER_PATH, conversationId, targetId)
                .contextPath(CONTEXT_PATH)
                .header(HttpHeaders.AUTHORIZATION, bearerToken(actorId)));
    }

    private ResultActions promote(Fixture group, UUID targetId, UUID actorId) throws Exception {
        return mvc.perform(put(MEMBER_PATH + "/admin", group.conversationId(), targetId)
                .contextPath(CONTEXT_PATH)
                .header(HttpHeaders.AUTHORIZATION, bearerToken(actorId)));
    }

    private String bearerToken(UUID actorId) {
        return "Bearer " + jwtService.generateAccessToken(actorId, "group-membership-test");
    }

    private void assertSystemMessage(Fixture group, String expectedContent) throws Exception {
        assertThat(systemMessageContents(group)).containsExactly(expectedContent);
        mvc.perform(get(CONTEXT_PATH + "/conversations/{id}/messages", group.conversationId())
                        .contextPath(CONTEXT_PATH)
                        .header(HttpHeaders.AUTHORIZATION, bearerToken(group.creatorId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].content").value(expectedContent))
                .andExpect(jsonPath("$.items[0].senderId").value(nullValue()));
    }

    private List<String> systemMessageContents(Fixture group) {
        return jdbc.queryForList("""
                select content from message_entity where conversation_id = ? and type = ? and sender_id is null
                """, String.class, group.conversationId(), MessageType.SYSTEM.name());
    }

    private void assertRole(Fixture group, UUID userId, ConversationRole role) {
        assertThat(members.findByConversation_idAndMember_Id(group.conversationId(), userId)
                .map(ConversationMemberEntity::getRole)).contains(role);
    }

    private void assertMissing(Fixture group, UUID userId) {
        assertThat(members.findByConversation_idAndMember_Id(group.conversationId(), userId)).isEmpty();
    }

    private Fixture createConversation(ConversationType type, ConversationRole creatorRole, ConversationRole otherRole) {
        return transactions.execute(transaction -> {
            UserEntity creator = createUser();
            UserEntity other = createUser();
            ConversationEntity conversation = new ConversationEntity();
            conversation.setType(type);
            conversation.setName("Membership test");
            conversation.setCreatedBy(creator);
            conversation.addMember(creator, creatorRole);
            conversation.addMember(other, otherRole);
            entityManager.persist(conversation);
            return new Fixture(conversation.getId(), creator.getId(), other.getId(), other.getUsername());
        });
    }

    private UserEntity createUser() {
        UserEntity user = new UserEntity();
        user.setUsername("membership-" + UUID.randomUUID());
        user.setPassword("test-password-hash");
        entityManager.persist(user);
        return user;
    }

    private record Fixture(UUID conversationId, UUID creatorId, UUID otherId, String otherUsername) {}
}
