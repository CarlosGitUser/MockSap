package com.learning.mocksap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import jakarta.servlet.http.Cookie;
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
import org.springframework.http.HttpHeaders;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "jwt.secret=" + MocksapApplicationTests.TEST_SECRET)
@AutoConfigureMockMvc
@Import(MocksapApplicationTests.PostgresConfiguration.class)
class MocksapApplicationTests {

	static final String TEST_SECRET = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
	private static final String CONTEXT_PATH = "/api";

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
						{"username":"Security_Test", "password":"test-user-password", "displayName":"Prueba"}
						"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.username").value("security_test"))
				.andExpect(jsonPath("$.displayName").value("Prueba"))
				.andExpect(jsonPath("$.password").doesNotExist());
		entityManager.flush();
		String password = jdbcTemplate.queryForObject(
				"SELECT password_hash FROM users WHERE username = ?", String.class, "security_test");
		assertThat(password).startsWith("{bcrypt}").isNotEqualTo("test-user-password");
		assertThat(passwordEncoder.matches("test-user-password", password)).isTrue();

		String loginBody = mvc.perform(post(CONTEXT_PATH + "/auth/login").contextPath(CONTEXT_PATH)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"username":"Security_Test", "password":"test-user-password"}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").isNotEmpty())
				.andExpect(jsonPath("$.user.username").value("security_test"))
				.andExpect(jsonPath("$.rawRefreshToken").doesNotExist())
				.andExpect(cookie().httpOnly("refreshToken", true))
				.andExpect(cookie().path("refreshToken", "/api/auth"))
				.andReturn().getResponse().getContentAsString();

		String accessToken = com.jayway.jsonpath.JsonPath.read(loginBody, "$.accessToken");
		mvc.perform(get(CONTEXT_PATH + "/users/me").contextPath(CONTEXT_PATH)
				.header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").isNotEmpty())
				.andExpect(jsonPath("$.username").value("security_test"));
		mvc.perform(get(CONTEXT_PATH + "/users/me").contextPath(CONTEXT_PATH))
				.andExpect(status().isUnauthorized());
	}

	@Test
	@Transactional
	void returnsSavedAvatarInCurrentProfileAndUserSearch() throws Exception {
		UserEntity owner = new UserEntity();
		owner.setUsername("avatar_owner");
		owner.setDisplayName("Avatar owner");
		owner.setPassword("test-password-hash");
		userRepository.save(owner);

		UserEntity viewer = new UserEntity();
		viewer.setUsername("avatar_viewer");
		viewer.setDisplayName("Avatar viewer");
		viewer.setPassword("test-password-hash");
		userRepository.save(viewer);

		String avatarUrl = "https://example.com/avatar.png";
		String ownerToken = "Bearer " + jwtService.generateAccessToken(owner.getId(), owner.getUsername());
		String viewerToken = "Bearer " + jwtService.generateAccessToken(viewer.getId(), viewer.getUsername());

		mvc.perform(patch(CONTEXT_PATH + "/users/{id}", owner.getId()).contextPath(CONTEXT_PATH)
				.header(HttpHeaders.AUTHORIZATION, ownerToken)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"avatarUrl\":\"%s\"}".formatted(avatarUrl)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.avatarUrl").value(avatarUrl));
		entityManager.flush();
		entityManager.clear();

		mvc.perform(get(CONTEXT_PATH + "/users/me").contextPath(CONTEXT_PATH)
				.header(HttpHeaders.AUTHORIZATION, ownerToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(owner.getId().toString()))
				.andExpect(jsonPath("$.avatarUrl").value(avatarUrl));

		mvc.perform(get(CONTEXT_PATH + "/users").contextPath(CONTEXT_PATH)
				.param("search", "avatar_ow")
				.header(HttpHeaders.AUTHORIZATION, viewerToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].id").value(owner.getId().toString()))
				.andExpect(jsonPath("$[0].avatarUrl").value(avatarUrl));

		mvc.perform(get(CONTEXT_PATH + "/users/me").contextPath(CONTEXT_PATH)
				.header(HttpHeaders.AUTHORIZATION, viewerToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.avatarUrl").value(nullValue()));
	}

	@Test
	void angularOriginCanSendCredentialedAuthRequests() throws Exception {
		mvc.perform(options(CONTEXT_PATH + "/auth/login").contextPath(CONTEXT_PATH)
				.header(HttpHeaders.ORIGIN, "http://localhost:4200")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "content-type"))
				.andExpect(status().isOk())
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"))
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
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
						{"username":"existing_user", "password":"test-user-password", "displayName":"Prueba"}
						"""))
				.andExpect(status().isConflict());
	}

	@Test
	void refreshReuseRevokesOnlyItsFamily() throws Exception {
		Cookie original = loginForRefresh("refresh_reuse");
		Cookie otherFamily = loginForRefresh("refresh_reuse");

		mvc.perform(post(CONTEXT_PATH + "/auth/refresh").contextPath(CONTEXT_PATH))
				.andExpect(status().isUnauthorized());
		Cookie successor = refreshWith(original)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").isNotEmpty())
				.andExpect(jsonPath("$.user").doesNotExist())
				.andExpect(jsonPath("$.rawRefreshToken").doesNotExist())
				.andExpect(cookie().path("refreshToken", "/api/auth"))
				.andReturn().getResponse().getCookie("refreshToken");
		assertThat(successor.getValue()).isNotEqualTo(original.getValue());

		refreshWith(original).andExpect(status().isUnauthorized());
		refreshWith(successor).andExpect(status().isUnauthorized());
		refreshWith(otherFamily).andExpect(status().isOk());
	}

	@Test
	void logoutClearsCookieAndRevokesItsFamily() throws Exception {
		Cookie original = loginForRefresh("logout_user");
		Cookie otherFamily = loginForRefresh("logout_user");
		Cookie current = refreshWith(original).andExpect(status().isOk())
				.andReturn().getResponse().getCookie("refreshToken");

		mvc.perform(post(CONTEXT_PATH + "/auth/logout").contextPath(CONTEXT_PATH).cookie(original))
				.andExpect(status().isNoContent())
				.andExpect(cookie().maxAge("refreshToken", 0))
				.andExpect(cookie().secure("refreshToken", true))
				.andExpect(cookie().path("refreshToken", "/api/auth"));

		refreshWith(current).andExpect(status().isUnauthorized());
		refreshWith(otherFamily).andExpect(status().isOk());
		mvc.perform(post(CONTEXT_PATH + "/auth/logout").contextPath(CONTEXT_PATH))
				.andExpect(status().isNoContent());
	}

	@Test
	void concurrentRefreshIssuesOneSuccessor() throws Exception {
		Cookie original = loginForRefresh("refresh_concurrent");
		CountDownLatch ready = new CountDownLatch(2);
		CountDownLatch start = new CountDownLatch(1);

		try (var executor = Executors.newFixedThreadPool(2)) {
			var first = executor.submit(() -> {
				ready.countDown();
				assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
				return refreshWith(original).andReturn().getResponse();
			});
			var second = executor.submit(() -> {
				ready.countDown();
				assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
				return refreshWith(original).andReturn().getResponse();
			});
			assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
			start.countDown();

			var firstResponse = first.get(10, TimeUnit.SECONDS);
			var secondResponse = second.get(10, TimeUnit.SECONDS);
			assertThat(new int[]{firstResponse.getStatus(), secondResponse.getStatus()})
					.containsExactlyInAnyOrder(200, 401);
			var successful = firstResponse.getStatus() == 200 ? firstResponse : secondResponse;
			refreshWith(successful.getCookie("refreshToken")).andExpect(status().isUnauthorized());
		}
	}

	private Cookie loginForRefresh(String username) throws Exception {
		if (!userRepository.existsByUsernameIgnoreCase(username)) {
			UserEntity user = new UserEntity();
			user.setUsername(username);
			user.setPassword(passwordEncoder.encode("test-user-password"));
			userRepository.save(user);
		}
		return mvc.perform(post(CONTEXT_PATH + "/auth/login").contextPath(CONTEXT_PATH)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"username":"%s", "password":"test-user-password"}
						""".formatted(username)))
				.andExpect(status().isOk())
				.andReturn().getResponse().getCookie("refreshToken");
	}

	private ResultActions refreshWith(Cookie token) throws Exception {
		return mvc.perform(post(CONTEXT_PATH + "/auth/refresh").contextPath(CONTEXT_PATH)
				.cookie(token));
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
