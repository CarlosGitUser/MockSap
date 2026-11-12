package com.learning.mocksap.common.helper;

import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
public class ConversationUtilities {

    public static String orderUuids(UUID firstId, UUID secondId){
        if(firstId == null || secondId == null){
            throw new IllegalArgumentException("UUID no validos");
        }

        if(firstId.equals(secondId)){
            throw new IllegalArgumentException("No se puede crear una conversación 1:1 con el mismo usuario");
        }

        if(firstId.compareTo(secondId) < 0){
            return firstId + "-" + secondId;
        }else{
            return secondId + "-" + firstId;
        }
    }


}
