package com.learning.mocksap.attachment.dto.response;

import com.learning.mocksap.attachment.AttachmentEntity;
import java.math.BigInteger;
import java.util.UUID;

public record AttachmentResponse(UUID id, String fileName, String contentType, BigInteger sizeBytes) {
    public static AttachmentResponse fromEntity(AttachmentEntity attachment) {
        return new AttachmentResponse(attachment.getId(), attachment.getFileName(),
                attachment.getContentType(), attachment.getSizeBytes());
    }
}
