# feat: auth-phase
brainstorm: none
status: done

## Goal
Complete the backend and Angular authentication acceptance criteria in SPEC.md and commit each milestone.

## Touches
- mocksap/src/main/java/com/learning/mocksap/auth/AuthController.java — logout and shared cookie policy
- mocksap/src/main/java/com/learning/mocksap/auth/AuthService.java — revoke the refresh family
- mocksap/src/main/java/com/learning/mocksap/config/SecurityConfig.java — credentialed CORS
- mocksap/src/main/java/com/learning/mocksap/user/UserController.java — authenticated profile
- mocksap/src/main/java/com/learning/mocksap/user/UserService.java — profile lookup and registration normalization
- mocksap/src/main/resources/application.properties — environment-based auth settings
- mocksap/src/test/java/com/learning/mocksap/MocksapApplicationTests.java — HTTP contract checks
- frontend (new) — Angular authentication and protected route
- mocksap/DESARROLLO.md — local instructions

## Steps
- [x] 1. Complete backend auth endpoints — done when: `mvn -f mocksap/pom.xml test`
- [x] 2. Complete Angular auth — done when: `npm --prefix frontend run build`
- [x] 3. Full verification — done when: `mvn -f mocksap/pom.xml test && npm --prefix frontend test -- --watch=false && npm --prefix frontend run build`

## Notes
- Keep the existing schema and per-user lock for logout and refresh.
- Angular dependencies require npm registry access.
- Verified with 19 backend tests, 3 Angular tests and a local Edge smoke test against an isolated PostgreSQL container.

## Review
reviewed: 2026-11-10
### Changed
- Require a logout test that presents the revoked token after the response.
- Require credentialed browser requests and a shared refresh operation in the Angular client.
### Unresolved
- None.
