/**
 * DTO de salida para access token y perfil público; el refresh token se entregará mediante cookie HttpOnly.
 * Exponer únicamente los campos que necesita el cliente, separados de las entidades persistentes.
 * Un mismo DTO de respuesta puede servir para varias operaciones si sus campos coinciden.
 */
package com.learning.mocksap.auth.dto.response;
