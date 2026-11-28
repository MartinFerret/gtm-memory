import type pg from 'pg';

export interface AuditEvent {
  at: Date;
  actor: 'human' | 'system' | 'advisor';
  event: string;
  entityType: string;
  entityId: string | null;
  detail?: Record<string, unknown>;
}

/** Appends one line to the audit log. The table rejects updates. */
export async function audit(db: Pick<pg.Pool, 'query'>, e: AuditEvent): Promise<void> {
  await db.query(
    'insert into audit_log (at, actor, event, entity_type, entity_id, detail) values ($1, $2, $3, $4, $5, $6)',
    [e.at, e.actor, e.event, e.entityType, e.entityId, JSON.stringify(e.detail ?? {})],
  );
}
