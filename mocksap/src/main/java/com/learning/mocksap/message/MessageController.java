package com.learning.mocksap.message;

import com.learning.mocksap.conversation.dto.request.MarkReadRequest;
import com.learning.mocksap.message.dto.request.SendMessageRequest;
import com.learning.mocksap.message.dto.response.MessageHistoryResponse;
import com.learning.mocksap.message.dto.response.MessageResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/conversations/{id}")
public class MessageController {
    private final MessageService service;

    @GetMapping("/messages")
    public MessageHistoryResponse history(@PathVariable UUID id, @AuthenticationPrincipal UUID actorId,
                                          @RequestParam(required = false) UUID before,
                                          @RequestParam(defaultValue = "30") @Min(1) @Max(100) int limit) {
        return service.getHistory(id, actorId, before, limit);
    }

    @PostMapping("/messages")
    @ResponseStatus(HttpStatus.CREATED)
    public MessageResponse send(@PathVariable UUID id, @AuthenticationPrincipal UUID actorId,
                                @Valid @RequestBody SendMessageRequest request) {
        return service.sendMessage(id, actorId, request);
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@PathVariable UUID id, @AuthenticationPrincipal UUID actorId,
                         @Valid @RequestBody MarkReadRequest request) {
        service.markRead(id, actorId, request.lastReadMessageId());
    }
}
