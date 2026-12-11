import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetGoogleAuthForTests,
  __setGoogleOAuthClientIdForTests,
  ensureValidAccessToken,
  getGoogleAuthSession,
  GOOGLE_OAUTH_SCOPES,
  isGoogleOAuthConfigured,
  signInWithGoogle,
  signOutGoogle,
} from "../src/services/googleAuth";

describe("Google OAuth Client (Option A Public Sign-In Scopes)", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    __resetGoogleAuthForTests();
  });

  afterEach(() => {
    __resetGoogleAuthForTests();
    (globalThis as { window?: unknown }).window = originalWindow;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("reports unconfigured and rejects Google sign-in cleanly when VITE_GOOGLE_OAUTH_CLIENT_ID is unset", async () => {
    expect(isGoogleOAuthConfigured()).toBe(false);
    await expect(signInWithGoogle()).rejects.toThrow("GOOGLE_OAUTH_CLIENT_ID_MISSING");
  });

  it("requests only non-sensitive openid/email/profile scopes and keeps session strictly in memory", async () => {
    __setGoogleOAuthClientIdForTests("test-client-id.apps.googleusercontent.com");
    expect(isGoogleOAuthConfigured()).toBe(true);

    const initTokenClientMock = vi.fn(
      (config: {
        client_id: string;
        scope: string;
        callback: (resp: { access_token: string; expires_in: number; scope: string }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({
            access_token: "ya29.test-access-token",
            expires_in: 3600,
            scope: config.scope,
          });
        },
      })
    );
    const revokeMock = vi.fn((_token: string, done?: () => void) => done?.());

    const storageSetSpy = vi.fn();
    (globalThis as unknown as { window: unknown }).window = {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: initTokenClientMock,
            revoke: revokeMock,
          },
        },
      },
      localStorage: { setItem: storageSetSpy },
      sessionStorage: { setItem: storageSetSpy },
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://www.googleapis.com/oauth2/v3/userinfo") {
        expect((init?.headers as Record<string, string>)?.Authorization).toBe(
          "Bearer ya29.test-access-token"
        );
        return new Response(
          JSON.stringify({
            sub: "1001",
            email: "student@example.com",
            name: "Ayesha Rahman",
            picture: "https://example.com/avatar.png",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const session = await signInWithGoogle();
    expect(initTokenClientMock).toHaveBeenCalledTimes(1);
    expect(GOOGLE_OAUTH_SCOPES).toEqual(["openid", "email", "profile"]);
    expect(initTokenClientMock.mock.calls[0][0].scope).toBe("openid email profile");
    expect(session.accessToken).toBe("ya29.test-access-token");
    expect(session.user.email).toBe("student@example.com");
    expect(getGoogleAuthSession()?.accessToken).toBe("ya29.test-access-token");
    expect(storageSetSpy).not.toHaveBeenCalled();

    signOutGoogle();
    expect(getGoogleAuthSession()).toBeNull();
    expect(revokeMock).toHaveBeenCalledWith("ya29.test-access-token", expect.any(Function));
  });

  it("refreshes an expired token cleanly when ensureValidAccessToken is called", async () => {
    __setGoogleOAuthClientIdForTests("test-client-id.apps.googleusercontent.com");
    let callCount = 0;
    const initTokenClientMock = vi.fn(
      (config: {
        scope: string;
        callback: (resp: { access_token: string; expires_in: number; scope: string }) => void;
      }) => ({
        requestAccessToken: () => {
          callCount += 1;
          config.callback({
            access_token: callCount === 1 ? "ya29.token-1" : "ya29.token-2",
            expires_in: 3600,
            scope: config.scope,
          });
        },
      })
    );

    (globalThis as unknown as { window: unknown }).window = {
      google: { accounts: { oauth2: { initTokenClient: initTokenClientMock } } },
    };
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ sub: "1", email: "a@b.com", name: "Student" }),
        { status: 200 }
      );
    }) as typeof fetch;

    await signInWithGoogle();
    const refreshed = await ensureValidAccessToken({ forceRefresh: true });
    expect(refreshed).toBe("ya29.token-2");
    expect(getGoogleAuthSession()?.accessToken).toBe("ya29.token-2");
  });
});
