package com.learning.mocksap.message;

import com.learning.mocksap.conversation.entity.ConversationMemberEntity;
import com.learning.mocksap.conversation.repository.ConversationMemberRepository;
import com.learning.mocksap.message.dto.response.MessageCreated;
import com.learning.mocksap.message.dto.response.MessageResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.List;

@Component
@RequiredArgsConstructor
public class MessageRealTimePublisher {

    private final ConversationMemberRepository memberRepository;
    private final SimpMessagingTemplate messagingTemplate;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(readOnly = true, propagation = Propagation.REQUIRES_NEW)
    public void publish(MessageCreated event){
        MessageResponse message = event.message();
        List<ConversationMemberEntity> members = memberRepository.findByConversationIdWithUsers(
                message.conversationId()
        );

        for(ConversationMemberEntity membership : members){
            String recipientId = membership.getMember().getId().toString();


            messagingTemplate.convertAndSendToUser(
                    recipientId,
                    "/queue/messages",
                    message
            );
        }
    }
}
