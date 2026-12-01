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
    return { status, changed: true };
  });
}

module.exports = { changeInquiryStatus };
