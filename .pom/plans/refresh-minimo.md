# fix: refresh-minimo
brainstorm: none
status: done

## Goal
Rotate refresh tokens once and commit family revocation on reuse using the current schema. Return the refresh response defined by SPEC.md.

## Touches
- mocksap/src/main/java/com/learning/mocksap/user/UserRepository.java — lock the token owner's row
- mocksap/src/main/java/com/learning/mocksap/auth/RefreshTokenRepository.java — project the owner ID before locking
- mocksap/src/main/java/com/learning/mocksap/auth/AuthService.java — validate and rotate under the lock
- mocksap/src/main/java/com/learning/mocksap/auth/AuthController.java — map rejected credentials to 401
- mocksap/src/main/java/com/learning/mocksap/auth/dto/response/RefreshResponse.java (new) — return only the access token
- mocksap/src/test/java/com/learning/mocksap/MocksapApplicationTests.java — verify committed reuse handling and concurrent rotation

## Steps
- [x] 1. Implement the refresh transaction and its HTTP outcome — done when: `mvn -f mocksap/pom.xml -Dtest=MocksapApplicationTests#refreshReuseRevokesOnlyItsFamily test`
- [x] 2. Verify concurrent use — done when: `mvn -f mocksap/pom.xml -Dtest=MocksapApplicationTests#concurrentRefreshIssuesOneSuccessor test`
- [x] 3. Full verification — done when: `mvn -f mocksap/pom.xml test`

## Notes
- Use PostgreSQL through the existing Testcontainers suite. The replay test must run outside a test-managed transaction to verify commits.
- Keep the current tables and cookie settings. No migration, configuration or feature flag is needed.

## Review
reviewed: 2026-11-10
### Changed
- Verify the transaction and its sole HTTP caller in the same step so the check exercises the complete behavior.
### Unresolved
- None.
