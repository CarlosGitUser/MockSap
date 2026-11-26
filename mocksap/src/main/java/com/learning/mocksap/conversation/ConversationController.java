package com.learning.mocksap.conversation;

import com.learning.mocksap.conversation.dto.request.AddMemberRequest;
import com.learning.mocksap.conversation.dto.request.CreateDirectConversationRequest;
import com.learning.mocksap.conversation.dto.request.CreateGroupRequest;
import com.learning.mocksap.conversation.dto.request.PatchGroupRequest;
import com.learning.mocksap.conversation.dto.response.*;
import com.learning.mocksap.message.MessageService;
import com.learning.mocksap.message.dto.request.SendMessageRequest;
import com.learning.mocksap.message.dto.response.MessageHistoryResponse;
import com.learning.mocksap.message.dto.response.MessageResponse;
import com.learning.mocksap.user.dto.UserDto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Entrada HTTP para conversaciones directas, grupos y membresías.
 * Añadir métodos que reciban DTO request, deleguen al servicio y devuelvan DTO response.
 */
@RestController
@RequestMapping("/conversations")
@Validated
public class ConversationController {

	private final ConversationService service;
	private final MessageService messageService;

	public ConversationController(ConversationService service, MessageService messageService) {
		this.service = service;
		this.messageService = messageService;
	}


	@GetMapping
	public ResponseEntity<List<ConversationDto>> getConversations(@AuthenticationPrincipal UUID userId){
		List<ConversationDto> conversations = service.getConversations(userId);
		return ResponseEntity.ok(conversations);
	}

	@GetMapping("/{id}")
	public ResponseEntity<GroupDetailsDto> getConversationDetails(
			@PathVariable UUID id,
			@AuthenticationPrincipal UUID userId
	){
		GroupDetailsDto details = service.getConversationDetails(id, userId);
		return ResponseEntity.ok(details);
	}

	@GetMapping("/{id}/messages")
	public ResponseEntity<MessageHistoryResponse> getMessages(
			@PathVariable("id") UUID id,
			@RequestParam(name = "before", required = false) UUID msgId,
			@RequestParam(name = "limit", required = false, defaultValue = "30")@Min(1) @Max(100) int limit,
			@AuthenticationPrincipal UUID subject
	){
		MessageHistoryResponse response = messageService.getHistory(id, subject, msgId, limit);
		return ResponseEntity.ok(response);
	}

	@PostMapping("/direct")
	public ResponseEntity<ConversationDto> createDirect(@AuthenticationPrincipal UUID userId, @Valid @RequestBody CreateDirectConversationRequest request){
		DirectConversationResult result = service.getOrCreateDirect(userId, request);
		return result.state() == State.CREATED ?
				ResponseEntity.status(HttpStatus.CREATED).body(result.conversation())
				: ResponseEntity.ok(result.conversation());
	}

	@PostMapping("/group")
	public ResponseEntity<CreateGroupResponse> createGroup(
			 @AuthenticationPrincipal UUID userId,
			 @Valid @RequestBody CreateGroupRequest request
	){
		CreateGroupResponse response = service.createGroup(userId, request);
		return ResponseEntity.status(HttpStatus.CREATED).body(response);
	}

	@PostMapping("/{id}/messages")
	public ResponseEntity<MessageResponse> sendMessage(@PathVariable String id, @Valid @RequestBody SendMessageRequest message, @AuthenticationPrincipal UUID actorId){
		UUID conversationId;
		try{
			conversationId = UUID.fromString(id);
		}catch (IllegalArgumentException e){
			return ResponseEntity.status(HttpStatus.BAD_REQUEST).build();
		}

		MessageResponse response = messageService.sendMessage(conversationId, actorId, message);
		return ResponseEntity.status(HttpStatus.CREATED).body(response);
	}

	@PostMapping("/{id}/members")
	public ResponseEntity<UserDto> addMember(
			@AuthenticationPrincipal UUID actorId,
			@PathVariable("id") UUID conversationId,
			@Valid @RequestBody AddMemberRequest request
			){
		UserDto response = service.addMember(actorId, conversationId, request);
		return ResponseEntity.ok(response);
	}

    @DeleteMapping("/{id}/members/{userId}")
    public ResponseEntity<Void> deleteMember(
            @AuthenticationPrincipal UUID actorId,
            @PathVariable("id") UUID conversationId,
            @PathVariable("userId") UUID targetUserId
    ) {
        service.deleteGroupMember(conversationId, targetUserId, actorId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{id}/members/{userId}/admin")
    public ResponseEntity<Void> promoteMember(
            @AuthenticationPrincipal UUID actorId,
            @PathVariable("id") UUID conversationId,
            @PathVariable("userId") UUID targetUserId
    ) {
        service.promoteGroupMember(conversationId, targetUserId, actorId);
        return ResponseEntity.noContent().build();
    }

	@PatchMapping("/{id}")
	public ResponseEntity<PatchGroupResponse> updateGroup(
			@PathVariable UUID id,
			@AuthenticationPrincipal UUID subject,
			@Valid @RequestBody PatchGroupRequest request
			){
		PatchGroupResponse response = service.updateGroup(id, subject, request);
		return ResponseEntity.ok(response);
	}


}
