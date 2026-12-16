package com.learning.mocksap.attachment;

import com.learning.mocksap.attachment.dto.response.AttachmentResponse;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.helper.ConversationAccessService;
import com.learning.mocksap.message.MessageEntity;
import com.learning.mocksap.message.MessageService;
import com.learning.mocksap.message.dto.response.MessageCreated;
import com.learning.mocksap.message.dto.response.MessageResponse;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigInteger;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.unit.DataSize;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class AttachmentService {
    private final FileStorage storage;
    private final ConversationAccessService conversationAccessService;
    private final MessageService messageService;
    private final AttachmentRepository attachmentRepository;
    private final ApplicationEventPublisher events;

    @Value("${spring.servlet.multipart.max-file-size}")
    private DataSize maxSize;

    public record Download(String fileName, Resource resource) {}

    @Transactional(readOnly = true)
    public Download download(UUID id, UUID actorId) {
        var attachment = attachmentRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Adjunto no encontrado"));
        conversationAccessService.requireMembership(attachment.getMessage().getConversation().getId(), actorId);
        return new Download(attachment.getFileName(), storage.load(attachment.getStorageKey()));
    }

    @Transactional
    public MessageResponse upload(UUID conversationId, UUID actorId, MultipartFile file, String content) {
        if (file.isEmpty() || (content != null && content.length() > 255)) {
            throw new IllegalArgumentException("Archivo vacío o descripción demasiado larga");
        }
        if (file.getSize() > maxSize.toBytes()) {
            throw new MaxUploadSizeExceededException(maxSize.toBytes());
        }

        String name = file.getOriginalFilename();
        if (name != null) {
            name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
                    .replaceAll("[\\p{Cntrl}]", "").strip();
        }
        if (name == null || name.isBlank() || name.equals(".") || name.equals("..")) {
            name = "archivo";
        }
        if (name.length() > 255 || (file.getContentType() != null && file.getContentType().length() > 255)) {
            throw new IllegalArgumentException("Metadatos demasiado largos");
        }

        MessageEntity message = messageService.createMessageAttachment(conversationId, actorId, content);
        String key;
        try (var input = file.getInputStream()) {
            key = storage.store(input, file.getContentType());
            // The file is outside the database transaction, including failures at commit.
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status == STATUS_ROLLED_BACK) storage.delete(key);
                }
            });
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el archivo recibido", e);
        }

        var attachment = attachmentRepository.save(new AttachmentEntity(message, name,
                file.getContentType(), BigInteger.valueOf(file.getSize()), key));
        var response = MessageResponse.fromEntity(message, List.of(AttachmentResponse.fromEntity(attachment)));
        events.publishEvent(new MessageCreated(response));
        return response;
    }
}
