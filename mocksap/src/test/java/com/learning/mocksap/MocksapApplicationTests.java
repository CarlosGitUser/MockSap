package com.learning.mocksap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.learning.mocksap.auth.JwtService;
import com.learning.mocksap.auth.RefreshTokenEntity;
import com.learning.mocksap.user.UserEntity;
import com.learning.mocksap.user.UserRepository;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import java.security.Principal;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "jwt.secret=" + MocksapApplicationTests.TEST_SECRET)
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
class MocksapApplicationTests {

	static final String TEST_SECRET = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
	private static final String CONTEXT_PATH = "/api/v1";

	@Autowired
	private JdbcTemplate jdbcTemplate;
	@Autowired
	private MockMvc mvc;
	@Autowired
	private JwtService jwtService;
	@Autowired
	private EntityManager entityManager;
	@Autowired
	private UserRepository userRepository;
	@Autowired
	private PasswordEncoder passwordEncoder;

	@Test
	void contextLoads() {
		assertThat(jdbcTemplate.queryForObject("SELECT 1", Integer.class)).isEqualTo(1);
	}

	@Test
	void healthIsPublic() throws Exception {
		mvc.perform(get(CONTEXT_PATH + "/actuator/health").contextPath(CONTEXT_PATH))
				.andExpect(status().isOk());
	}

	@Test
	void protectedEndpointRequiresToken() throws Exception {
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void validTokenAuthenticatesWithoutCreatingSession() throws Exception {
		UUID userId = UUID.randomUUID();
		String token = jwtService.generateAccessToken(userId, "learner");
		var result = mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH)
				.header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(content().string(userId.toString())).andReturn();
		assertThat(result.getRequest().getSession(false)).isNull();
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH))
				.andExpect(status().isUnauthorized());
	}

	@ParameterizedTest
	@ValueSource(strings = {"Bearer invalid", "Bearer ", "Bearer    ", "Basic credentials"})
	void invalidCredentialsReturn401(String header) throws Exception {
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH)
				.header("Authorization", header))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void expiredTokenReturns401() throws Exception {
		String token = Jwts.builder().subject(UUID.randomUUID().toString())
				.expiration(Date.from(Instant.now().minusSeconds(60)))
				.signWith(Keys.hmacShaKeyFor(Decoders.BASE64.decode(TEST_SECRET))).compact();
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH)
				.header("Authorization", "Bearer " + token))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void tokenSignedWithDifferentKeyReturns401() throws Exception {
		String token = Jwts.builder().subject(UUID.randomUUID().toString())
				.signWith(Jwts.SIG.HS256.key().build()).compact();
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH)
				.header("Authorization", "Bearer " + token))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void tokenWithoutSubjectReturns401() throws Exception {
		String token = Jwts.builder().claim("username", "learner")
				.signWith(Keys.hmacShaKeyFor(Decoders.BASE64.decode(TEST_SECRET))).compact();
		mvc.perform(get(CONTEXT_PATH + "/test/security").contextPath(CONTEXT_PATH)
				.header("Authorization", "Bearer " + token))
				.andExpect(status().isUnauthorized());
	}

	@Test
	@Transactional
	void registrationIsPublicAndPersistsEncodedPassword() throws Exception {
		mvc.perform(post(CONTEXT_PATH + "/auth/register").contextPath(CONTEXT_PATH)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"username":"security_test", "rawPassword":"test-user-password", "displayName":"Prueba"}
						"""))
				.andExpect(status().isOk());
		entityManager.flush();
		String password = jdbcTemplate.queryForObject(
				"SELECT password_hash FROM users WHERE username = ?", String.class, "security_test");
		assertThat(password).startsWith("{bcrypt}").isNotEqualTo("test-user-password");
		assertThat(passwordEncoder.matches("test-user-password", password)).isTrue();
	}

	@Test
	@Transactional
	void duplicateRegistrationReturns409() throws Exception {
		UserEntity user = new UserEntity();
		user.setUsername("existing_user");
		user.setPassword(passwordEncoder.encode("test-user-password"));
		userRepository.saveAndFlush(user);
		mvc.perform(post(CONTEXT_PATH + "/auth/register").contextPath(CONTEXT_PATH)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"username":"existing_user", "rawPassword":"test-user-password"}
						"""))
				.andExpect(status().isConflict());
	}

	@Test
	@Transactional
	void refreshTokenRevocationIsPersisted() {
		UserEntity user = new UserEntity();
		user.setUsername("refresh_test");
		user.setPassword(passwordEncoder.encode("test-user-password"));
		userRepository.save(user);
		RefreshTokenEntity token = new RefreshTokenEntity();
		token.setUser(user);
		token.setTokenHash("test-hash");
		token.setFamilyId(UUID.randomUUID());
		entityManager.persist(token);
		entityManager.flush();
		entityManager.clear();
		RefreshTokenEntity savedToken = entityManager.find(RefreshTokenEntity.class, token.getId());
		savedToken.setRevokedAt();
		entityManager.flush();
		entityManager.clear();
		assertThat(entityManager.find(RefreshTokenEntity.class, token.getId()).getRevokedAt()).isNotNull();
	}

	@Test
	void invalidRegistrationReturns400() throws Exception {
		mvc.perform(post(CONTEXT_PATH + "/auth/register").contextPath(CONTEXT_PATH)
				.contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest());
	}

	@RestController
	static class ProtectedTestController {
		@GetMapping("/test/security")
		String currentUser(Principal principal) {
			return principal == null ? "anonymous" : principal.getName();
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class PostgresConfiguration {

		@Bean
		ProtectedTestController protectedTestController() {
			return new ProtectedTestController();
		}

		@Bean
		@ServiceConnection
		PostgreSQLContainer postgres() {
			return new PostgreSQLContainer("postgres:16");
		}
	}

}
