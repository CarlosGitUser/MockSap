package com.learning.mocksap.presence;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class PresenceController {
    private final PresenceService presence;

    @GetMapping("/presence")
    public ResponseEntity<List<Presence>> list(@AuthenticationPrincipal UUID userId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(presence.list(userId));
    }
}
