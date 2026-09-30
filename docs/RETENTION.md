# Retention and storage cleanup

The backend checks retention at startup and once a day. Daily AI metrics keep 30 days; dated usage ledgers keep 7 days. Configure positive integer `AI_METRICS_RETENTION_DAYS` and `AI_USAGE_RETENTION_DAYS` values in `server/.env`. Current-day allowances, unknown legacy quota records, owned canon and symlinks are preserved. Keep the backend data directory on persistent storage.

After a successful continuity scan publishes its complete results, the desktop keeps at least the five newest `.consistency-backup-*` folders and every backup less than 30 days old. Failed scans do not trigger cleanup. Unrelated directories and the current `.consistency` folder are preserved.

## Cloud preview

Cloud content objects are immutable and shared by hash within a project namespace. Cleanup is an administrator command, using an exported recovery key to read the encrypted committed manifest. It targets only unreferenced content objects older than 30 days; current references, recent objects, unknown ages, legacy layouts and other project/account namespaces are excluded.

From `server/`, use the exact account ID and cloud folder name:

```bash
node scripts/backup-retention.cjs --owner USER_ID --project CLOUD_FOLDER --recovery /private/account.recovery-key.json --days 30
```

The default is a preview and lists candidates without deleting anything. The recovery export must match the selected account. Keep it private; this command never prints its key or decrypted manuscript.

## Applying a reviewed preview

Stop all upload writers for the selected namespace and disable issuance of new presigned upload URLs. Wait at least 15 minutes for previously issued URLs to expire, and ensure all in-flight uploads have finished or been stopped. Prefer enforcing a bucket write restriction during maintenance. Review the preview again, then explicitly apply:

```bash
node scripts/backup-retention.cjs --owner USER_ID --project CLOUD_FOLDER --recovery /private/account.recovery-key.json --days 30 --apply --writers-paused
```

`--writers-paused` is the operator's attestation, not an automatic distributed lock. The command checks the original manifest ETag before every deletion, but object deletion has no manifest compare-and-swap transaction. Concurrent writes can therefore invalidate cleanup safety. Keep writers stopped until completion; abort and investigate if a manifest check fails. This session did not run cleanup against live data.
