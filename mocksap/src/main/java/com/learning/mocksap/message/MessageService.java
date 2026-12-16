package com.learning.mocksap.message;

import com.learning.mocksap.attachment.AttachmentRepository;
import com.learning.mocksap.attachment.dto.response.AttachmentResponse;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.helper.ConversationAccessService;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.message.dto.request.SendMessageRequest;
import com.learning.mocksap.message.dto.response.MessageCreated;
import com.learning.mocksap.message.dto.response.MessageDto;
import com.learning.mocksap.message.dto.response.MessageHistoryResponse;
import com.learning.mocksap.message.dto.response.MessageResponse;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MessageService {

    private final ConversationAccessService conversationAccessService;
    private final MessageRepository messageRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final AttachmentRepository attachmentRepository;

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

    @Transactional(propagation = Propagation.MANDATORY)
    public MessageEntity createMessageAttachment(UUID conversationId, UUID actorId, String content) {
        var membership = conversationAccessService.requireMembership(conversationId, actorId);
        return messageRepository.save(new MessageEntity(
                membership.getConversation(), membership.getMember(), MessageType.ATTACHMENT, content));
    }

    @Transactional
    public void markRead(UUID conversationId, UUID actorId, UUID messageId) {
        var member = conversationAccessService.requireMembership(conversationId, actorId);
        if (!messageRepository.existsByIdAndConversation_Id(messageId, conversationId)) {
            throw new ResourceNotFoundException("Mensaje no encontrado");
        }
        messageRepository.advanceReadMarker(member.getId(), messageId);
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

        List<UUID> ids = items.stream().filter(item -> item.type() == MessageType.ATTACHMENT)
                .map(MessageDto::messageId).toList();
        if (!ids.isEmpty()) {
            var files = attachmentRepository.findByMessage_IdInOrderByCreatedAtAsc(ids).stream()
                    .collect(Collectors.groupingBy(file -> file.getMessage().getId(),
                            Collectors.mapping(AttachmentResponse::fromEntity, Collectors.toList())));
            items = items.stream().map(item -> item.withAttachments(
                    files.getOrDefault(item.messageId(), List.of()))).toList();
        }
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
