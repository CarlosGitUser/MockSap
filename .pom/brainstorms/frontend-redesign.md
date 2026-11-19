# Dirección visual de MockSap
date: 2026-11-19
status: decided

## Problem

MockSap ya permite buscar usuarios, abrir conversaciones, consultar el historial y enviar mensajes. En el chat actual, la búsqueda y los mensajes se leen como formularios independientes y todas las burbujas tienen el mismo color y alineación. El rediseño debe facilitar el recorrido por esas funciones y darle al proyecto una identidad que se reconozca en una captura de portafolio.

## Options considered

- **Índigo y lavanda.** Superficies claras, acciones índigo, burbujas propias lavanda y un motivo de ondas reservado para el estado inicial. La paleta requiere cuidar el contraste de los textos secundarios.
- **Azul tinta.** Neutros fríos, azul intenso en las acciones y un panel lateral de tono más profundo. El acento es fácil de identificar y el conjunto tiende a verse más sobrio.

## Chosen approach

Usar índigo y lavanda como propuesta inicial, con colores semánticos de CSS que puedas cambiar después en un archivo. En escritorio, una lista lateral convive con el chat activo. En móvil, se pasa de la lista al chat y se vuelve con una acción visible. Esa estructura toma como referencia el flujo familiar de WhatsApp. MockSap tendrá sus propias superficies, ritmo tipográfico, avatares de iniciales y un motivo de ondas dibujado con CSS.

## Non-goals

- Nuevos flujos de mensajería, datos de presencia o lectura, adjuntos, modo oscuro o cambios en los contratos de la API.
- Reproducir la apariencia, el icono o los recursos visuales de WhatsApp.

## Open questions

- Ninguna para redactar el plan. La paleta es una decisión inicial y reversible.

## Context found

- `frontend/src/styles.css` contiene estilos globales verdes y la configuración base de Tailwind.
- `frontend/src/app/features/chat/chat-page.ts` reúne búsqueda, conversaciones, historial y composición en una plantilla.
- `frontend/src/app/features/auth/auth-pages.ts` presenta acceso, registro y cuenta.
