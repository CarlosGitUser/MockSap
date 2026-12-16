package com.learning.mocksap;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.io.TempDir;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

import static org.assertj.core.api.Assertions.assertThat;

/** Run the public client checks against an isolated database without starting Angular. */
@EnabledIfSystemProperty(named = "smoke", matches = "true")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"jwt.secret=" + MocksapApplicationTests.TEST_SECRET, "attachment.path=target/smoke-attachments"})
@Import(MocksapApplicationTests.PostgresConfiguration.class)
class SmokeTests {
    @LocalServerPort int port;
    @TempDir Path logs;

    @Test
    void verifyHttpAndStompThroughTheNodeClient() throws Exception {
        var client = new ProcessBuilder("node", "scripts/check-api.mjs")
                .directory(Path.of("../frontend").toFile()).redirectErrorStream(true);
        client.environment().put("MOCKSAP_PORT", Integer.toString(port));
        run(client);
        client.command().add("--realtime");
        run(client);
    }

    private void run(ProcessBuilder client) throws Exception {
        var log = logs.resolve("client.log");
        Process process = client.redirectOutput(log.toFile()).start();
        try {
            assertThat(process.waitFor(60, TimeUnit.SECONDS)).isTrue();
            String output = Files.readString(log);
            System.out.print(output);
            assertThat(process.exitValue()).as("Node smoke check").isZero();
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
