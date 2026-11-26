package com.learning.mocksap.conversation;

import com.learning.mocksap.common.exceptions.ApiException;
import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.common.exceptions.SelfConversationException;
import com.learning.mocksap.common.helper.ConversationAccessService;
import com.learning.mocksap.common.helper.ConversationUtilities;
import com.learning.mocksap.conversation.dto.request.AddMemberRequest;
import com.learning.mocksap.conversation.dto.request.CreateDirectConversationRequest;
import com.learning.mocksap.conversation.dto.request.CreateGroupRequest;
import com.learning.mocksap.conversation.dto.request.PatchGroupRequest;
import com.learning.mocksap.conversation.dto.response.*;
import com.learning.mocksap.conversation.entity.ConversationEntity;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.conversation.repository.ConversationRepository;
import com.learning.mocksap.conversation.type.ConversationRole;
import com.learning.mocksap.conversation.type.ConversationType;
import com.learning.mocksap.message.MessageEntity;
import com.learning.mocksap.message.MessageRepository;
import com.learning.mocksap.message.MessageType;
import com.learning.mocksap.message.dto.request.SendMessageRequest;
import com.learning.mocksap.message.dto.response.MessageResponse;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import com.learning.mocksap.user.dto.UserDto;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Casos de uso de conversaciones directas, grupos y membresías.
 * Aquí se coordinarán reglas, permisos y operaciones de persistencia.
 */
@Service
public class ConversationService {
    private final UserRepository userRepository;
    private final ConversationRepository conversationRepository;
    private final ConversationAccessService conversationAccessService;
    private final MessageRepository messageRepository;
    private final ConversationMemberRepository conversationMemberRepository;

    public ConversationService(UserRepository userRepository, ConversationRepository conversationRepository, ConversationAccessService conversationAccessService, MessageRepository messageRepository, ConversationMemberRepository conversationMemberRepository) {
        this.userRepository = userRepository;
        this.conversationRepository = conversationRepository;
        this.conversationAccessService = conversationAccessService;
        this.messageRepository = messageRepository;
        this.conversationMemberRepository = conversationMemberRepository;
    }

    @Transactional
    public DirectConversationResult getOrCreateDirect(UUID actorId, CreateDirectConversationRequest request) {

        UserEntity userA = userRepository.findById(actorId)
                .orElseThrow(() -> new ResourceNotFoundException("404", "Usuario con id " + actorId.toString() + " no encontrado"));
        UserEntity userB = userRepository.findByUsername(request.username().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResourceNotFoundException("404", "Usuario con username " + request.username() + " no encontrado"));
        if(userA.getId().equals(userB.getId())){
            throw new SelfConversationException("No se puede crear una conversacion con sigo mismo");
        }
        String directKey = ConversationUtilities.orderUuids(userA.getId(), userB.getId());
        Optional<ConversationEntity> conversation = conversationRepository.findByDirectKey(directKey);

        if(conversation.isPresent()){
            return new DirectConversationResult(ConversationDto.fromEntity(conversation.get(), userB), State.OBTAINED);
        }

        ConversationEntity newConversation = new ConversationEntity();
        newConversation.setCreatedBy(userA);
        newConversation.setDirectKey(directKey);
        newConversation.setType(ConversationType.DIRECT);

        newConversation.addMember(userA, ConversationRole.MEMBER);
        newConversation.addMember(userB, ConversationRole.MEMBER);
        ConversationEntity theConversation = conversationRepository.save(newConversation);

        return new DirectConversationResult(ConversationDto.fromEntity(theConversation, userB), State.CREATED);
    }

    @Transactional(readOnly = true)
    public List<ConversationDto> getConversations(UUID userId) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("404", "Usuario no encontrado"));
        List<ConversationProjection> conversations = conversationRepository.findAllByMemberId(user.getId());
        return conversations.stream().map(ConversationProjection::toDto).toList();
    }

    @Transactional
    public MessageResponse sendMessage(UUID conversationId, UUID actorId, SendMessageRequest messageRequest) {
        ConversationMemberEntity membership =
                conversationAccessService.requireMembership(conversationId, actorId);
        MessageEntity message = new MessageEntity(membership.getConversation(), membership.getMember(), MessageType.TEXT, messageRequest.content());
        MessageEntity saved = messageRepository.save(message);

        return MessageResponse.fromEntity(saved);
    }

    public GroupDetailsDto getConversationDetails(UUID id, UUID userId) {
        ConversationMemberEntity membership = conversationAccessService.requireMembership(id, userId);
        ConversationEntity conversation = membership.getConversation();
        List<ConversationMemberEntity> members = conversationMemberRepository.findByConversationIdWithUsers(id);
        List<MemberDto> memberDtos = members.stream()
                .map(MemberDto::toDto)
                .toList();
        return new GroupDetailsDto(
                conversation.getName(),
                conversation.getAvatarUrl(),
                memberDtos
        );
    }

    @Transactional
    public CreateGroupResponse createGroup(UUID userId, CreateGroupRequest request) {
        UserEntity creator = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("404", "Usuario no encontrado"));

        List<UserEntity> invitees = resolveInvitees(request.memberUsernames(), creator);

        ConversationEntity conversation = new ConversationEntity();
        conversation.setName(request.name().trim());
        conversation.setType(ConversationType.GROUP);
        conversation.setAvatarUrl(request.avatarUrl());
        conversation.setCreatedBy(creator);

        conversation.addMember(creator, ConversationRole.ADMIN);

        for(UserEntity invitedUser : invitees){
            conversation.addMember(invitedUser, ConversationRole.MEMBER);
        }

        ConversationEntity saved = conversationRepository.save(conversation);
        List<MemberDto> membersDto = saved.getMembers()
                .stream()
                .map(MemberDto::toDto)
                .toList();
        return new CreateGroupResponse(
                saved.getId(),
                saved.getName(),
                saved.getAvatarUrl(),
                membersDto
        );
    }


    private List<UserEntity> resolveInvitees(List<String> memberUsernames, UserEntity creator){
        List<String> usernames = memberUsernames
                .stream()
                .map(s -> s.toLowerCase(Locale.ROOT).trim())
                .distinct()
                .filter(u -> !u.equalsIgnoreCase(creator.getUsername()))
                .toList();

        if(usernames.isEmpty()){
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invita al menos a un usuario distinto al creador");
        }

        List<UserEntity> users = userRepository.findAllByUsernameIn(usernames);

        Map<String, UserEntity> usersByUsername = users.stream()
                .collect(Collectors.toMap(UserEntity::getUsername, Function.identity()));

        List<String> missingUsernames = usernames.stream()
                .filter(username -> !usersByUsername.containsKey(username))
                .toList();

        if(!missingUsernames.isEmpty()){
            throw new ResourceNotFoundException(
                    "Usuarios no encontrados: " + String.join(", ", missingUsernames)
            );
        }
        return usernames.stream().map(usersByUsername::get).toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deleteGroupMember(UUID conversationId, UUID targetUserId, UUID actorId) {
        ConversationEntity conversation = lockConversationForMember(conversationId, actorId);
        boolean selfLeave = actorId.equals(targetUserId);
        ConversationMemberEntity actorMembership = selfLeave
                ? conversationAccessService.requireMembership(conversationId, actorId)
                : conversationAccessService.requireAdmin(conversationId, actorId);
        requireGroup(conversation);

        ConversationMemberEntity targetMembership = selfLeave
                ? actorMembership
                : requireTargetMember(conversationId, targetUserId);
        if (targetMembership.getRole() == ConversationRole.ADMIN
                && conversationMemberRepository.countByConversation_IdAndRole(conversationId, ConversationRole.ADMIN) <= 1) {
            String message = conversation.getMembers().size() == 1
                    ? "Eres el único miembro del grupo. El grupo debe conservar un administrador."
                    : "Designa a otro administrador antes de salir del grupo.";
            throw new ApiException(HttpStatus.CONFLICT, message);
        }

        conversation.removeMember(targetMembership);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void promoteGroupMember(UUID conversationId, UUID targetUserId, UUID actorId) {
        ConversationEntity conversation = lockConversationForMember(conversationId, actorId);
        conversationAccessService.requireAdmin(conversationId, actorId);
        requireGroup(conversation);
        requireTargetMember(conversationId, targetUserId).promoteToAdmin();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public UserDto addMember(UUID actorId, UUID conversationId, AddMemberRequest request) {
        ConversationEntity conversation = lockConversationForMember(conversationId, actorId);
        conversationAccessService.requireAdmin(conversationId, actorId);
        requireGroup(conversation);

        String username = request.username().trim().toLowerCase(Locale.ROOT);
        UserEntity newMember = userRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Usuario no encontrado."));
        if (conversationMemberRepository.existsByConversation_IdAndMember_Id(conversationId, newMember.getId())) {
            throw new ApiException(HttpStatus.CONFLICT, "El usuario ya es miembro de este grupo.");
        }

        conversation.addMember(newMember, ConversationRole.MEMBER);
        return UserDto.fromEntity(newMember);
    }

    private ConversationEntity lockConversationForMember(UUID conversationId, UUID actorId) {
        return conversationRepository.findForMembershipUpdate(conversationId, actorId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversacion no encontrada"));
    }

    private void requireGroup(ConversationEntity conversation) {
        if (conversation.getType() != ConversationType.GROUP) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Esta operación solo se admite en grupos.");
        }
    }

    private ConversationMemberEntity requireTargetMember(UUID conversationId, UUID targetUserId) {
        return conversationMemberRepository.findByConversation_idAndMember_Id(conversationId, targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("El usuario no es miembro de este grupo."));
    }

    @Transactional
    public PatchGroupResponse updateGroup(UUID id, UUID subject, PatchGroupRequest request) {
        ConversationEntity conversation = lockConversationForMember(id, subject);
        conversationAccessService.requireAdmin(id, subject);
        requireGroup(conversation);

        if(request.name() != null){
            if(request.name().trim().isBlank()){
                throw new IllegalArgumentException("El nombre no es valido");
            }
            conversation.setName(request.name().trim());
        }
        String avatarUrl = request.avatarUrl() != null ? request.avatarUrl().trim() : null;
        conversation.setAvatarUrl(avatarUrl);

        return new PatchGroupResponse(conversation.getName() ,conversation.getAvatarUrl());
    }
}
