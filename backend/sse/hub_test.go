package sse

import (
	"testing"
	"time"
)

func TestHub_SubscribePublishAndCloseAll(t *testing.T) {
	hub := NewHub()

	ch1, unsub1 := hub.Subscribe(10)
	ch2, unsub2 := hub.Subscribe(10)
	chOther, unsubOther := hub.Subscribe(20)
	defer unsubOther()

	if got := hub.ActiveConnections(); got != 3 {
		t.Fatalf("ActiveConnections = %d, want 3", got)
	}

	hub.PublishToUser(10, "notification", map[string]any{"title": "Hello"})

	for idx, ch := range []<-chan Event{ch1, ch2} {
		select {
		case ev := <-ch:
			if ev.Type != "notification" {
				t.Fatalf("subscriber %d got type %q, want notification", idx, ev.Type)
			}
		case <-time.After(time.Second):
			t.Fatalf("subscriber %d did not receive event", idx)
		}
	}

	select {
	case ev := <-chOther:
		t.Fatalf("user 20 should not receive user 10 event, got %+v", ev)
	default:
	}

	unsub1()
	unsub1() // idempotent
	if got := hub.ActiveConnections(); got != 2 {
		t.Fatalf("ActiveConnections after unsub1 = %d, want 2", got)
	}

	hub.CloseAll()
	if got := hub.ActiveConnections(); got != 0 {
		t.Fatalf("ActiveConnections after CloseAll = %d, want 0", got)
	}
	if _, ok := <-ch2; ok {
		t.Fatalf("expected ch2 closed after CloseAll")
	}
	unsub2()
}
