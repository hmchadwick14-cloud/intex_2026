// Provides inquirystatus application services.

const { logAdminChange } = require('./auditService');

// Status changes persist the new state and its audit history as one operation.
async function changeInquiryStatus(db, inquiryId, status, actorId) {
  return db.transaction(async trx => {
    const inquiry = await trx('inquiry').where('inquiryid', inquiryId)
      .select('inquirystatus').forUpdate().first();
    if (!inquiry) return null;
    if (inquiry.inquirystatus === status) return { status, changed: false };

    await trx('inquiry').where('inquiryid', inquiryId).update({ inquirystatus: status });
    await trx('inquiry_status_history').insert({
      inquiry_id: inquiryId,
      old_status: inquiry.inquirystatus,
      new_status: status,
      changed_by_user_id: actorId
    });
    await logAdminChange(trx, { actorId, action: 'change_status', table: 'inquiry', recordId: inquiryId,
      details: { from: inquiry.inquirystatus, to: status } });
    return { status, changed: true };
  });
}

module.exports = { changeInquiryStatus };
