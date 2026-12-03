// Provides audit application services.

// Administrative mutations use this helper to record who changed which record.
async function logAdminChange(db, { actorId, action, table, recordId, details = {} }) {
  await db('audit_log').insert({
    actor_user_id: actorId,
    action_name: action,
    table_name: table,
    record_key: recordId === undefined || recordId === null ? null : String(recordId),
    details
  });
}

module.exports = { logAdminChange };
