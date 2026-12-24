-- Versioned Migration 0002: Auth Security (Password Reset OTPs & Rotating HttpOnly Refresh Tokens)
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_exp ON password_reset_tokens (user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_session ON refresh_tokens (user_id, session_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens (expires_at);
