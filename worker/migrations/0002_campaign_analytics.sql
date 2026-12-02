ALTER TABLE events ADD COLUMN campaign_id TEXT;
ALTER TABLE events ADD COLUMN setup_id TEXT;
ALTER TABLE events ADD COLUMN term INTEGER;
ALTER TABLE events ADD COLUMN election_type TEXT;
ALTER TABLE events ADD COLUMN event_id TEXT;
CREATE UNIQUE INDEX idx_events_event_id ON events(event_id);
CREATE INDEX idx_events_campaign_term ON events(campaign_id, term, event);
CREATE INDEX idx_events_setup ON events(setup_id, event);
CREATE TABLE analytics_probe (id INTEGER PRIMARY KEY, checked_at INTEGER NOT NULL);
