-- Rollback Migration 0002
DROP INDEX IF EXISTS idx_refresh_tokens_expires;
DROP INDEX IF EXISTS idx_refresh_tokens_user_session;
DROP INDEX IF EXISTS idx_password_reset_tokens_user_exp;
