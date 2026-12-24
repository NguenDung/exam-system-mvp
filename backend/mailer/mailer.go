package mailer

import (
	"context"
	"fmt"
	"log/slog"
	"net/smtp"
	"strings"
	"sync"
	"time"

	"exam-system-mvp/config"
)

// OutboxMessage captures outbound mail metadata (and body in dev/test outbox mode).
type OutboxMessage struct {
	To      string
	Subject string
	Body    string
	SentAt  time.Time
}

// Mailer delivers transactional emails (password reset OTPs, welcome credentials).
type Mailer interface {
	Send(ctx context.Context, to, subject, textBody string) error
	Mode() string
	RecentOutbox(email string) []OutboxMessage
}

type smtpMailer struct {
	cfg    config.SMTPConfig
	mu     sync.Mutex
	outbox []OutboxMessage
}

// New constructs a real SMTP Mailer when SMTP_HOST is set, or a safe in-memory outbox Mailer otherwise.
func New(cfg config.SMTPConfig) Mailer {
	return &smtpMailer{
		cfg:    cfg,
		outbox: make([]OutboxMessage, 0, 16),
	}
}

func (m *smtpMailer) Mode() string {
	if strings.TrimSpace(m.cfg.Host) != "" {
		return "smtp"
	}
	return "outbox"
}

func (m *smtpMailer) Send(ctx context.Context, to, subject, textBody string) error {
	recipient := strings.TrimSpace(to)
	if recipient == "" {
		return fmt.Errorf("recipient email is empty")
	}

	m.mu.Lock()
	if len(m.outbox) >= 100 {
		m.outbox = m.outbox[1:]
	}
	m.outbox = append(m.outbox, OutboxMessage{
		To:      strings.ToLower(recipient),
		Subject: subject,
		Body:    textBody,
		SentAt:  time.Now(),
	})
	m.mu.Unlock()

	if strings.TrimSpace(m.cfg.Host) == "" {
		slog.InfoContext(ctx, "Email captured in dev/demo outbox (SMTP_HOST not configured)",
			slog.String("component", "mailer"),
			slog.String("event", "mail.outbox.captured"),
			slog.String("recipient", recipient),
			slog.String("subject", subject),
		)
		return nil
	}

	addr := fmt.Sprintf("%s:%d", m.cfg.Host, m.cfg.Port)
	from := strings.TrimSpace(m.cfg.From)
	if from == "" {
		from = "no-reply@cmcu.edu.vn"
	}
	msg := strings.Join([]string{
		"From: " + from,
		"To: " + recipient,
		"Subject: " + subject,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		textBody,
	}, "\r\n")

	var auth smtp.Auth
	if strings.TrimSpace(m.cfg.Username) != "" {
		auth = smtp.PlainAuth("", m.cfg.Username, m.cfg.Password, m.cfg.Host)
	}
	if err := smtp.SendMail(addr, auth, extractEmailAddr(from), []string{recipient}, []byte(msg)); err != nil {
		slog.ErrorContext(ctx, "Failed to send SMTP email",
			slog.String("component", "mailer"),
			slog.String("event", "mail.smtp.error"),
			slog.String("recipient", recipient),
			slog.Any("error", err),
		)
		return err
	}
	slog.InfoContext(ctx, "SMTP email sent",
		slog.String("component", "mailer"),
		slog.String("event", "mail.smtp.sent"),
		slog.String("recipient", recipient),
		slog.String("subject", subject),
	)
	return nil
}

func (m *smtpMailer) RecentOutbox(email string) []OutboxMessage {
	needle := strings.ToLower(strings.TrimSpace(email))
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]OutboxMessage, 0, len(m.outbox))
	for i := len(m.outbox) - 1; i >= 0; i-- {
		if needle == "" || m.outbox[i].To == needle {
			out = append(out, m.outbox[i])
		}
	}
	return out
}

func extractEmailAddr(fromHeader string) string {
	if start := strings.IndexByte(fromHeader, '<'); start >= 0 {
		if end := strings.IndexByte(fromHeader[start:], '>'); end > 1 {
			return strings.TrimSpace(fromHeader[start+1 : start+end])
		}
	}
	return strings.TrimSpace(fromHeader)
}
