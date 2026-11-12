package com.learning.mocksap.message;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

/**
 * Base para la persistencia y consulta de mensajes.
 * Se completará con Spring Data JPA al definir la entidad y configurar PostgreSQL.
 * Esta interfaz vacía todavía no registra un bean ni realiza operaciones de persistencia.
 */
public interface MessageRepository extends JpaRepository<MessageEntity, UUID> {
}
