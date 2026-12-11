export const GOOGLE_OAUTH_SCOPES = ["openid", "email", "profile"] as const;

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface GoogleAuthSession {
  user: GoogleUserProfile;
  accessToken: string;
  expiresAt: number;
  scope: string;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        prompt?: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (error: GisErrorResponse) => void;
      }) => GisTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

type AuthListener = (session: GoogleAuthSession | null) => void;

// Kept strictly in memory (never written to localStorage or sessionStorage).
let currentSession: GoogleAuthSession | null = null;
const listeners = new Set<AuthListener>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentSession);
  }
}

let testClientIdOverride: string | null = null;

export function getGoogleOAuthClientId(): string {
  if (testClientIdOverride !== null) return testClientIdOverride;
  const fromEnv =
    typeof import.meta !== "undefined" && import.meta.env?.VITE_GOOGLE_OAUTH_CLIENT_ID
      ? String(import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID).trim()
      : "";
  return fromEnv;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(getGoogleOAuthClientId());
}

export function getGoogleProjectId(): string {
  return "";
}

export function getGoogleAuthSession(): GoogleAuthSession | null {
  return currentSession;
}

export function subscribeGoogleAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isSessionTokenValid(session: GoogleAuthSession | null, bufferMs = 45_000): boolean {
  if (!session || !session.accessToken) return false;
  return session.expiresAt - Date.now() > bufferMs;
}

async function waitForGisOAuth2(
  timeoutMs = 6000
): Promise<NonNullable<NonNullable<GoogleIdentityGlobal["accounts"]>["oauth2"]>> {
  const getOAuth2 = () =>
    (window as unknown as { google?: GoogleIdentityGlobal }).google?.accounts?.oauth2;
  const existing = getOAuth2();
  if (existing) return existing;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    const loaded = getOAuth2();
    if (loaded) return loaded;
  }
  throw new Error("GOOGLE_GSI_UNAVAILABLE");
}

async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUserProfile> {
  const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    throw new Error(`USERINFO_HTTP_${res.status}`);
  }
  const data = (await res.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };
  return {
    sub: data.sub || "google-user",
    email: data.email || "",
    name: data.name || data.email || "Google User",
    picture: data.picture,
  };
}

export async function signInWithGoogle(options?: {
  prompt?: "" | "consent" | "select_account";
}): Promise<GoogleAuthSession> {
  const clientId = getGoogleOAuthClientId();
  if (!clientId) {
    throw new Error("GOOGLE_OAUTH_CLIENT_ID_MISSING");
  }

  const oauth2 = await waitForGisOAuth2();
  const promptMode = options?.prompt ?? "select_account";

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_OAUTH_SCOPES.join(" "),
      callback: (resp) => {
        if (settled) return;
        settled = true;
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || "GOOGLE_OAUTH_DENIED"));
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(err.message || err.type || "GOOGLE_OAUTH_POPUP_ERROR"));
      },
    });
    client.requestAccessToken({ prompt: promptMode });
  });

  const accessToken = String(tokenResp.access_token);
  const expiresInSec = Math.max(60, Number(tokenResp.expires_in) || 3600);
  const expiresAt = Date.now() + expiresInSec * 1000;
  const scope = tokenResp.scope || GOOGLE_OAUTH_SCOPES.join(" ");

  let user: GoogleUserProfile;
  try {
    user = await fetchGoogleUserProfile(accessToken);
  } catch {
    if (currentSession?.user) {
      user = currentSession.user;
    } else {
      user = {
        sub: "google-user",
        email: "",
        name: "Google Account",
      };
    }
  }

  currentSession = {
    user,
    accessToken,
    expiresAt,
    scope,
  };
  notifyListeners();
  return currentSession;
}

export async function ensureValidAccessToken(options?: {
  forceRefresh?: boolean;
  allowInteractivePrompt?: boolean;
}): Promise<string | null> {
  const forceRefresh = options?.forceRefresh ?? false;
  const allowInteractivePrompt = options?.allowInteractivePrompt ?? true;

  if (!currentSession && !allowInteractivePrompt) {
    return null;
  }
  if (!forceRefresh && isSessionTokenValid(currentSession)) {
    return currentSession!.accessToken;
  }

  if (currentSession) {
    try {
      const refreshed = await signInWithGoogle({ prompt: "" });
      return refreshed.accessToken;
    } catch {
      if (!allowInteractivePrompt) {
        return null;
      }
    }
  }

  if (allowInteractivePrompt) {
    const prompted = await signInWithGoogle({ prompt: "consent" });
    return prompted.accessToken;
  }

  return null;
}

export function signOutGoogle(): void {
  const token = currentSession?.accessToken;
  currentSession = null;
  notifyListeners();

  try {
    const oauth2 = (window as unknown as { google?: GoogleIdentityGlobal }).google?.accounts
      ?.oauth2;
    if (token && oauth2?.revoke) {
      oauth2.revoke(token, () => {
        // Token revoked
      });
    }
  } catch {
    // Ignore revoke failure during sign-out
  }
}

export function __setGoogleOAuthClientIdForTests(clientId: string | null): void {
  testClientIdOverride = clientId;
}

export function __resetGoogleAuthForTests(): void {
  currentSession = null;
  testClientIdOverride = null;
  listeners.clear();
}
