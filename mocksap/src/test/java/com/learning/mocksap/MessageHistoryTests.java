package com.learning.mocksap;

import com.learning.mocksap.auth.JwtService;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageService;
import com.learning.mocksap.message.MessageType;
import com.learning.mocksap.message.dto.response.MessageDto;
import com.learning.mocksap.user.UserEntity;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.context.event.ApplicationEvents;
import com.learning.mocksap.message.dto.response.MessageCreated;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"jwt.secret=" + MocksapApplicationTests.TEST_SECRET, "attachment.path=target/test-attachments",
        "spring.servlet.multipart.max-file-size=1KB"})
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
@Transactional
@RecordApplicationEvents
class MessageHistoryTests {
    @Autowired
    private ApplicationEvents events;

    @Autowired
    private EntityManager entityManager;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private MessageService messageService;
    @Autowired
    private MockMvc mvc;
    @Autowired
    private JwtService jwtService;

    @Test
    void pagesAcrossTimestampTiesAndConcurrentInsertsWithoutRepeatingMessages() {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);
        Instant sameTime = Instant.parse("2026-01-01T10:00:00Z");
        UUID first = insertMessage(conversation, user, 1, sameTime);
        UUID second = insertMessage(conversation, user, 2, sameTime);
        UUID third = insertMessage(conversation, user, 3, sameTime);
        UUID fourth = insertMessage(conversation, user, 4, sameTime);
        insertMessage(createConversation(user), user, 6, sameTime.plusSeconds(10));

        var latest = messageService.getHistory(conversation.getId(), user.getId(), null, 2);

        assertThat(latest.items()).extracting(MessageDto::messageId)
                .containsExactly(fourth, third);
        assertThat(latest.items()).extracting(MessageDto::senderUsername)
                .containsOnly(user.getUsername());
        assertThat(latest.items()).extracting(MessageDto::content)
                .containsExactly("message-4", "message-3");
        assertThat(latest.hasMore()).isTrue();
        assertThat(latest.nextBefore()).isEqualTo(third);

        insertMessage(conversation, user, 5, sameTime.plusSeconds(1));
        var older = messageService.getHistory(
                conversation.getId(), user.getId(), latest.nextBefore(), 2);

        assertThat(older.items()).extracting(MessageDto::messageId)
                .containsExactly(second, first);
        assertThat(older.hasMore()).isFalse();
        assertThat(older.nextBefore()).isNull();
    }

    @Test
    void keepsSystemMessagesWithoutASender() {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);
        UUID id = insertMessage(conversation, null, 1, Instant.parse("2026-01-01T10:00:00Z"));

        var history = messageService.getHistory(conversation.getId(), user.getId(), null, 30);

        assertThat(history.items()).containsExactly(
                new MessageDto(id, null, null, "message-1", Instant.parse("2026-01-01T10:00:00Z"), MessageType.SYSTEM));
        assertThat(history.hasMore()).isFalse();
        assertThat(history.nextBefore()).isNull();
    }

    @Test
    void returnsAnEmptyPageForAnEmptyConversationOrTheOldestCursor() {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);

        var empty = messageService.getHistory(conversation.getId(), user.getId(), null, 1);
        assertThat(empty.items()).isEmpty();
        assertThat(empty.hasMore()).isFalse();
        assertThat(empty.nextBefore()).isNull();

        UUID oldest = insertMessage(conversation, user, 1, Instant.parse("2026-01-01T10:00:00Z"));
        var exhausted = messageService.getHistory(conversation.getId(), user.getId(), oldest, 1);
        assertThat(exhausted.items()).isEmpty();
        assertThat(exhausted.hasMore()).isFalse();
        assertThat(exhausted.nextBefore()).isNull();
    }

    @Test
    void rejectsAnUnknownCursorAndACursorFromAnotherConversation() {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);
        UUID foreignCursor = insertMessage(
                createConversation(user), user, 1, Instant.parse("2026-01-01T10:00:00Z"));

        assertThatThrownBy(() -> messageService.getHistory(
                conversation.getId(), user.getId(), foreignCursor, 30))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> messageService.getHistory(
                conversation.getId(), user.getId(), UUID.randomUUID(), 30))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void rejectsRequestsFromANonMember() throws Exception {
        ConversationEntity conversation = createConversation(createUser());
        UserEntity outsider = createUser();

        mvc.perform(get("/api/conversations/{id}/messages", conversation.getId())
                        .contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(outsider)))
                .andExpect(status().isNotFound());
    }

    @Test
    void sendsTextAndReturnsThePersistedMessage() throws Exception {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);

        ResultActions response = mvc.perform(post("/api/conversations/{id}/messages", conversation.getId())
                        .contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"content":"Hola"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.conversationId").value(conversation.getId().toString()))
                .andExpect(jsonPath("$.senderId").value(user.getId().toString()))
                .andExpect(jsonPath("$.content").value("Hola"))
                .andExpect(jsonPath("$.createdAt").isString());

        entityManager.flush();
        UUID savedId = jdbcTemplate.queryForObject("""
                select id from message_entity
                where conversation_id = ? and sender_id = ? and type = ? and content = ?
                """, UUID.class, conversation.getId(), user.getId(), MessageType.TEXT.name(), "Hola");
        response.andExpect(jsonPath("$.id").value(savedId.toString()));
    }

    @Test
    void servesBothPagesThroughTheHttpEndpoint() throws Exception {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);
        Instant time = Instant.parse("2026-01-01T10:00:00Z");
        UUID oldest = insertMessage(conversation, user, 1, time);
        UUID newest = insertMessage(conversation, user, 2, time.plusSeconds(1));

        mvc.perform(get("/api/conversations/{id}/messages", conversation.getId())
                        .contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(user))
                        .param("limit", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].messageId").value(newest.toString()))
                .andExpect(jsonPath("$.items[0].senderUsername").value(user.getUsername()))
                .andExpect(jsonPath("$.hasMore").value(true))
                .andExpect(jsonPath("$.nextBefore").value(newest.toString()));

        mvc.perform(get("/api/conversations/{id}/messages", conversation.getId())
                        .contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(user))
                        .param("limit", "1")
                        .param("before", newest.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].messageId").value(oldest.toString()))
                .andExpect(jsonPath("$.hasMore").value(false))
                .andExpect(jsonPath("$.nextBefore").isEmpty());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, 101})
    void rejectsInvalidLimitsThroughTheHttpEndpoint(int limit) throws Exception {
        UserEntity user = createUser();
        ConversationEntity conversation = createConversation(user);

        mvc.perform(get("/api/conversations/{id}/messages", conversation.getId())
                        .contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(user))
                        .param("limit", Integer.toString(limit)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createsTheCompositeHistoryIndex() {
        String definition = jdbcTemplate.queryForObject("""
                select indexdef from pg_indexes
                where schemaname = current_schema()
                  and tablename = 'message_entity'
                  and indexname = 'idx_message_conversation_created_at_id'
                """, String.class);

        assertThat(definition).contains("(conversation_id, created_at DESC, id DESC)");
    }

    @Test
    void rejectsEmptyAndOversizedAttachments() throws Exception {
        var member = createUser();
        var conversation = createConversation(member);
        String url = "/api/conversations/" + conversation.getId() + "/attachments";
        mvc.perform(multipart(url).file("file", new byte[0]).contextPath("/api")
                .header(HttpHeaders.AUTHORIZATION, tokenFor(member)))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart(url).file("file", new byte[1025]).contextPath("/api")
                .header(HttpHeaders.AUTHORIZATION, tokenFor(member)))
                .andExpect(status().isPayloadTooLarge());
        assertThat(messageService.getHistory(conversation.getId(), member.getId(), null, 1).items()).isEmpty();
    }

    @Test
    void attachmentRoundTripAndAccessChecks() throws Exception {
        var member = createUser();
        var outsider = createUser();
        var conversation = createConversation(member);
        byte[] bytes = {0, 1, 2, -1};
        var file = new MockMultipartFile("file", "carpeta/guía.html", "text/html", bytes);
        String url = "/api/conversations/" + conversation.getId() + "/attachments";
        mvc.perform(multipart(url).file(file).contextPath("/api")
                .header(HttpHeaders.AUTHORIZATION, tokenFor(member)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("ATTACHMENT"))
                .andExpect(jsonPath("$.content").value(""))
                .andExpect(jsonPath("$.attachments[0].fileName").value("guía.html"))
                .andExpect(jsonPath("$.attachments[0].storageKey").doesNotExist());
        entityManager.flush();
        entityManager.clear();
        var item = messageService.getHistory(conversation.getId(), member.getId(), null, 1).items().getFirst();
        assertThat(item.type()).isEqualTo(MessageType.ATTACHMENT);
        var attachment = item.attachments().getFirst();
        assertThat(attachment.sizeBytes().longValue()).isEqualTo(bytes.length);
        assertThat(events.stream(MessageCreated.class).map(event -> event.message().attachments()))
                .containsExactly(item.attachments());
        String download = "/api/attachments/" + attachment.id();
        mvc.perform(get(download).contextPath("/api").header(HttpHeaders.AUTHORIZATION, tokenFor(member)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment;")))
                .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                .andExpect(content().bytes(bytes));
        mvc.perform(get(download).contextPath("/api").header(HttpHeaders.AUTHORIZATION, tokenFor(outsider)))
                .andExpect(status().isNotFound());
        mvc.perform(multipart(url).file(file).contextPath("/api")
                .header(HttpHeaders.AUTHORIZATION, tokenFor(outsider)))
                .andExpect(status().isNotFound());
    }

    @Test
    void rejectsTextBeyondTheDatabaseColumnLimitBeforeSaving() throws Exception {
        var member = createUser();
        var conversation = createConversation(member);
        mvc.perform(post("/api/conversations/{id}/messages", conversation.getId()).contextPath("/api")
                        .header(HttpHeaders.AUTHORIZATION, tokenFor(member))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + "a".repeat(256) + "\"}"))
                .andExpect(status().isBadRequest());
        assertThat(messageService.getHistory(conversation.getId(), member.getId(), null, 1).items()).isEmpty();
    }

    private UserEntity createUser() {
        UserEntity user = new UserEntity();
        user.setUsername("history-" + UUID.randomUUID());
        user.setPassword("test-password-hash");
        entityManager.persist(user);
        return user;
    }

    private ConversationEntity createConversation(UserEntity user) {
        ConversationEntity conversation = new ConversationEntity();
        conversation.setType(ConversationType.GROUP);
        conversation.setCreatedBy(user);
        conversation.addMember(user, ConversationRole.MEMBER);
        entityManager.persist(conversation);
        entityManager.flush();
        return conversation;
    }

    private UUID insertMessage(ConversationEntity conversation, UserEntity sender, int sequence, Instant time) {
        // Fixed UUIDs and timestamps make the database's tie ordering deterministic.
        UUID id = new UUID(0, sequence);
        jdbcTemplate.update("""
                insert into message_entity (id, conversation_id, sender_id, type, content, created_at)
                values (?, ?, ?, ?, ?, ?)
                """, id, conversation.getId(), sender == null ? null : sender.getId(),
                sender == null ? MessageType.SYSTEM.name() : MessageType.TEXT.name(),
                "message-" + sequence, java.sql.Timestamp.from(time));
        return id;
    }

    private String tokenFor(UserEntity user) {
        return "Bearer " + jwtService.generateAccessToken(user.getId(), user.getUsername());
    }
}
