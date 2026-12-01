package com.learning.mocksap.message;

import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.helper.ConversationAccessService;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.message.dto.request.SendMessageRequest;
import com.learning.mocksap.message.dto.response.MessageCreated;
import com.learning.mocksap.message.dto.response.MessageDto;
import com.learning.mocksap.message.dto.response.MessageHistoryResponse;
import com.learning.mocksap.message.dto.response.MessageResponse;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Casos de uso de envío, historial y lectura de mensajes.
 * Aquí se coordinarán reglas, permisos y operaciones de persistencia.
 */
@Service
public class MessageService {

    private final ConversationAccessService conversationAccessService;
    private final MessageRepository messageRepository;
    private final ApplicationEventPublisher eventPublisher;

    public MessageService(ConversationAccessService conversationAccessService, MessageRepository messageRepository, ApplicationEventPublisher eventPublisher) {
        this.conversationAccessService = conversationAccessService;
        this.messageRepository = messageRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public MessageResponse sendMessage(UUID conversationId, UUID actorId, SendMessageRequest request) {
        ConversationMemberEntity membership = conversationAccessService.requireMembership(conversationId, actorId);
        MessageEntity message = new MessageEntity(
                membership.getConversation(), membership.getMember(), MessageType.TEXT, request.content());
        MessageEntity saved = messageRepository.save(message);
        MessageResponse response = MessageResponse.fromEntity(saved);

        eventPublisher.publishEvent(new MessageCreated(response));
        return response;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordSystemMessage(ConversationEntity conversation, String content) {
        MessageEntity saved = messageRepository.save(new MessageEntity(conversation, null, MessageType.SYSTEM, content));
        MessageResponse response = MessageResponse.fromEntity(saved);

        eventPublisher.publishEvent(new MessageCreated(response));
    }

    @Transactional(readOnly = true)
    public MessageHistoryResponse getHistory(
            UUID conversationId,
            UUID userId,
            UUID before,
            int limit
    ){
        conversationAccessService.requireMembership(conversationId, userId);
        Pageable pageable = PageRequest.of(0, limit + 1);

        List<MessageDto> rows;

        if(before == null){
            rows = messageRepository.findLatestHistory(conversationId, pageable);
        } else {
            MessageEntity reference = messageRepository.findByIdAndConversation_Id(before, conversationId)
                    .orElseThrow(() -> new ResourceNotFoundException("Mensaje de referencia no encontrado"));
            rows = messageRepository.findHistoryBefore(
                    conversationId,
                    reference.getCreatedAt(),
                    reference.getId(),
                    pageable
            );
        }

        boolean hasMore = rows.size() > limit;
        List<MessageDto> items = rows.stream()
                .limit(limit)
                .toList();

        UUID nextBefore = hasMore ?
                items.getLast().messageId()
                : null;
        return new MessageHistoryResponse(
                items,
                hasMore,
                nextBefore
        );
    }
}
