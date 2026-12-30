-- Used only by the local fake provider. No address, body or capability is recorded.
CREATE TABLE archive.mock_receipts (
  job uuid PRIMARY KEY REFERENCES archive.cards(id) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
GRANT USAGE ON SCHEMA archive TO archive_preview;
GRANT SELECT, INSERT, UPDATE, DELETE ON archive.cards, archive.limits TO archive_preview;
GRANT INSERT, SELECT ON archive.mock_receipts TO archive_preview;
