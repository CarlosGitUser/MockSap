package com.learning.mocksap.common.helper;

import com.learning.mocksap.common.exceptions.ResourceNotFoundException;
import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.conversation.type.ConversationRole;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationAccessService {

    private final ConversationMemberRepository memberRepository;

    public ConversationMemberEntity requireMembership(UUID conversationId, UUID userId){
        return memberRepository.findByConversation_idAndMember_Id(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("404", "Conversacion no encontrada"));
    }

    public ConversationMemberEntity requireAdmin(UUID conversationId, UUID userId){
        ConversationMemberEntity member = requireMembership(conversationId, userId);
        if(member.getRole() != ConversationRole.ADMIN){
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Solo un administrador puede realizar esta operacion"
            );
        }
        return member;
    }
}
