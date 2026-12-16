package com.learning.mocksap.attachment;

import com.learning.mocksap.message.MessageEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigInteger;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(indexes = @Index(name = "idx_attachment_message", columnList = "message_id"))
@NoArgsConstructor
@Getter
public class AttachmentEntity {

    @GeneratedValue(strategy = GenerationType.UUID)
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "message_id", nullable = false)
    private MessageEntity message;

    @Column(name = "original_filename")
    private String fileName;

    @Column(name = "content_type")
    private String contentType;

    @Column(name = "size_bytes")
    private BigInteger sizeBytes;

    @Column(name = "storage_key")
    private String storageKey;

    @Column(name = "created_at")
    private Instant createdAt;

    public AttachmentEntity(
            MessageEntity message,
            String fileName,
            String contentType,
            BigInteger sizeBytes,
            String storageKey

    ){
        this.message = message;
        this.fileName = fileName;
        this.contentType = contentType;
        this.sizeBytes = sizeBytes;
        this.storageKey = storageKey;
        this.createdAt = Instant.now();
    }
}
