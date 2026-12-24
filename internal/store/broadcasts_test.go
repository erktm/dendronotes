package store

import (
	"context"
	"strings"
	"testing"
)

func TestBroadcastQueue(t *testing.T) {
	s := open(t, t.TempDir())
	ctx := context.Background()
	b, err := s.QueueBroadcast(ctx, Broadcast{Subject: "Hi", Message: "x", To: BroadcastTo{Everyone: true}}, 0,
		[]OutMail{{Kind: "broadcast", To: "a@example.org", Subject: "Hi"}, {Kind: "broadcast", To: "b@example.org", Subject: "Hi"}})
	if err != nil || b.Recipients != 2 || b.Waiting != 2 || b.CreatedBy != nil || !b.To.Everyone {
		t.Fatalf("queued: %+v %v", b, err)
	}
	// A password link does not wait behind it.
	if _, err := s.EnqueueMail(ctx, OutMail{Kind: "reset", To: "c@example.org", Subject: "Reset"}); err != nil {
		t.Fatal(err)
	}
	due, err := s.DueMails(ctx, 10)
	if err != nil || len(due) != 3 || due[0].Kind != "reset" || due[1].To != "a@example.org" {
		t.Fatalf("order: %+v %v", due, err)
	}
	// One given up, one sent; an ordinary message counts for no broadcast.
	for _, id := range []int64{due[0].ID, due[1].ID, 1 << 40} {
		if err := s.MailDropped(ctx, id); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.MailDone(ctx, due[2].ID); err != nil {
		t.Fatal(err)
	}
	list, err := s.Broadcasts(ctx, 10)
	if err != nil || len(list) != 1 || list[0].Waiting != 0 || list[0].Failed != 1 || list[0].Recipients != 2 {
		t.Errorf("after: %+v %v", list, err)
	}
}

func TestCleanBroadcast(t *testing.T) {
	for _, c := range []struct {
		subject, message string
		ok               bool
	}{
		{" Hi ", "a\r\n\r\nb\tc", true},
		{"", "a", false},
		{"Hi", " \n ", false},
		{"Hi\nBcc: x", "a", false},
		{"Hi\tthere", "a", false},
		{"Hi", "a\x00b", false},
		{strings.Repeat("ü", MaxBroadcastSubjectRunes), strings.Repeat("ü", MaxBroadcastRunes), true},
		{strings.Repeat("a", MaxBroadcastSubjectRunes+1), "a", false},
		{"Hi", strings.Repeat("a", MaxBroadcastRunes+1), false},
	} {
		if _, _, ok := CleanBroadcast(c.subject, c.message); ok != c.ok {
			t.Errorf("%.20q %.20q: %v", c.subject, c.message, ok)
		}
	}
	if s, m, _ := CleanBroadcast(" Hi ", "a\r\nb "); s != "Hi" || m != "a\nb" {
		t.Errorf("got %q %q", s, m)
	}
}
