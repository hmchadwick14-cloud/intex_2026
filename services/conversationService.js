// Message threads between partners and staff, one per inquiry or project application.
// Uses submission_conversation, conversation_participant, conversation_message and message_recipient.

const MAX_MESSAGE_LENGTH = 5000;
const kinds = {
  inquiry: { table: 'inquiry', idColumn: 'inquiryid', conversationColumn: 'inquiryid' },
  application: { table: 'project_application', idColumn: 'applicationid', conversationColumn: 'applicationid' }
};

// Shared validation and lookup helpers constrain which submission threads can be addressed.
const isValidKind = kind => Object.prototype.hasOwnProperty.call(kinds, kind);
const isValidId = value => /^[1-9]\d*$/.test(String(value)) && Number(value) <= 2147483647;

function validateMessage(value) {
  const body = typeof value === 'string' ? value.trim() : '';
  if (!body) return { error: 'Enter a message.' };
  if (body.length > MAX_MESSAGE_LENGTH) return { error: `Keep messages under ${MAX_MESSAGE_LENGTH} characters.` };
  return { body };
}

// The submission and the partner account that owns it, or undefined if the submission does not exist.
function findSubmission(db, kind, id) {
  const { table, idColumn } = kinds[kind];
  return db(`${table} as s`).join('contact_profile as c', 'c.contact_id', 's.contact_id')
    .where(`s.${idColumn}`, id).first(`s.${idColumn} as id`, 'c.account_id as partnerAccountId');
}

async function canAccess(db, user, kind, id) {
  if (!user || !isValidKind(kind) || !isValidId(id)) return false;
  const submission = await findSubmission(db, kind, Number(id));
  if (!submission) return false;
  return user.isAdmin || submission.partnerAccountId === user.id;
}

// Thread readers shape the partner and staff inbox views.
async function listMessages(db, kind, id) {
  const { conversationColumn } = kinds[kind];
  const rows = await db('submission_conversation as sc')
    .join('conversation_message as m', 'm.conversationid', 'sc.conversationid')
    .join('user_account as u', 'u.accountid', 'm.senderaccountid')
    .leftJoin('staff_user as st', 'st.userid', 'm.senderaccountid')
    .where(`sc.${conversationColumn}`, id)
    .select('m.messageid', 'm.senderaccountid', 'm.messagebody', 'm.sentat',
      'u.userfirstname', 'u.userlastname', 'st.staffrole')
    .orderBy('m.sentat').orderBy('m.messageid');
  return rows.map(row => ({
    id: row.messageid,
    senderId: row.senderaccountid,
    senderName: `${row.userfirstname} ${row.userlastname}`.trim(),
    fromStaff: Boolean(row.staffrole),
    body: row.messagebody,
    sentAt: row.sentat
  }));
}

// Every inquiry and application the partner has submitted, newest first, as thread entries
// with message counts and how many messages the partner has not read yet.
async function listPartnerThreads(db, accountId) {
  const summary = column => [
    db.raw(`(SELECT count(*)::int FROM submission_conversation sc JOIN conversation_message m ON m.conversationid = sc.conversationid
      WHERE sc.${column} = s.${column}) AS message_count`),
    db.raw(`(SELECT count(*)::int FROM submission_conversation sc JOIN message_recipient r ON r.conversationid = sc.conversationid
      WHERE sc.${column} = s.${column} AND r.recipientaccountid = ? AND r.readat IS NULL) AS unread_count`, [accountId])
  ];
  const [inquiries, applications] = await Promise.all([
    db('inquiry as s').join('contact_profile as c', 'c.contact_id', 's.contact_id').where('c.account_id', accountId)
      .select('s.inquiryid as id', 's.inquirytype as type', 's.inquirystatus as status', 's.inquirydate as submitted_at', ...summary('inquiryid')),
    db('project_application as s').join('contact_profile as c', 'c.contact_id', 's.contact_id')
      .join('project as p', 'p.project_id', 's.university_project_id').where('c.account_id', accountId)
      .select('s.applicationid as id', 'p.name', 's.applicationstatus as status', 's.submittedat as submitted_at', ...summary('applicationid'))
  ]);
  const toThread = (kind, title) => row => ({
    key: `${kind}-${row.id}`, kind, id: row.id, title: title(row), status: row.status,
    submittedAt: row.submitted_at, messageCount: row.message_count, unreadCount: row.unread_count
  });
  return [
    ...inquiries.map(toThread('inquiry', row => `Inquiry: ${row.type}`)),
    ...applications.map(toThread('application', row => `Project: ${row.name}`))
  ].sort((a, b) => b.submittedAt - a.submittedAt);
}

// Staff view: every submission that has messages, partners waiting for a reply first, then most recent.
async function listStaffThreads(db) {
  const { rows } = await db.raw(`
    WITH last AS (
      SELECT DISTINCT ON (conversationid) conversationid, senderaccountid, sentat, messagebody
      FROM conversation_message ORDER BY conversationid, sentat DESC, messageid DESC
    ), counts AS (
      SELECT conversationid, count(*)::int AS message_count FROM conversation_message GROUP BY conversationid
    )
    SELECT sc.inquiryid, sc.applicationid, counts.message_count, last.sentat AS last_at, last.messagebody AS last_body,
      COALESCE(last.senderaccountid = c.account_id, false) AS awaiting_reply,
      c.first_name, c.last_name, i.inquirytype, p.name AS project_name,
      COALESCE(i.inquirystatus, a.applicationstatus) AS status
    FROM submission_conversation sc
    JOIN last ON last.conversationid = sc.conversationid
    JOIN counts ON counts.conversationid = sc.conversationid
    LEFT JOIN inquiry i ON i.inquiryid = sc.inquiryid
    LEFT JOIN project_application a ON a.applicationid = sc.applicationid
    LEFT JOIN project p ON p.project_id = a.university_project_id
    JOIN contact_profile c ON c.contact_id = COALESCE(i.contact_id, a.contact_id)
    ORDER BY awaiting_reply DESC, last.sentat DESC`);
  return rows.map(row => {
    const kind = row.inquiryid ? 'inquiry' : 'application';
    const id = row.inquiryid || row.applicationid;
    return {
      key: `${kind}-${id}`, kind, id,
      partnerName: `${row.first_name} ${row.last_name}`.trim(),
      title: kind === 'inquiry' ? `Inquiry: ${row.inquirytype}` : `Project: ${row.project_name}`,
      status: row.status, messageCount: row.message_count, lastAt: row.last_at,
      preview: row.last_body.length > 80 ? `${row.last_body.slice(0, 80)}…` : row.last_body,
      awaitingReply: row.awaiting_reply
    };
  });
}

// Heading details for one submission's thread on the staff Messages page.
async function getSubmissionSummary(db, kind, id) {
  const query = kind === 'inquiry'
    ? db('inquiry as s').where('s.inquiryid', id)
      .select('s.inquirytype as type', 's.inquirystatus as status', 's.inquirydate as submitted_at', db.raw('NULL AS project_name'))
    : db('project_application as s').join('project as p', 'p.project_id', 's.university_project_id').where('s.applicationid', id)
      .select('s.inquirytype as type', 's.applicationstatus as status', 's.submittedat as submitted_at', 'p.name as project_name');
  const row = await query.join('contact_profile as c', 'c.contact_id', 's.contact_id')
    .select('c.first_name', 'c.last_name', 'c.email', 'c.account_id').first();
  if (!row) return null;
  return {
    key: `${kind}-${id}`, kind, id,
    partnerName: `${row.first_name} ${row.last_name}`.trim(), email: row.email, hasAccount: Boolean(row.account_id),
    title: kind === 'inquiry' ? `Inquiry: ${row.type}` : `Project: ${row.project_name}`,
    status: row.status, submittedAt: row.submitted_at
  };
}

// How many threads have a partner waiting for a staff reply (the partner sent the last message).
async function countAwaitingThreads(db) {
  const { rows } = await db.raw(`
    SELECT count(*)::int AS count FROM (
      SELECT DISTINCT ON (m.conversationid) m.senderaccountid, c.account_id
      FROM conversation_message m
      JOIN submission_conversation sc ON sc.conversationid = m.conversationid
      LEFT JOIN inquiry i ON i.inquiryid = sc.inquiryid
      LEFT JOIN project_application a ON a.applicationid = sc.applicationid
      JOIN contact_profile c ON c.contact_id = COALESCE(i.contact_id, a.contact_id)
      ORDER BY m.conversationid, m.sentat DESC, m.messageid DESC
    ) last WHERE last.senderaccountid = last.account_id`);
  return rows[0].count;
}

// Message writes update the thread and its recipient read state together.
async function postMessage(db, { kind, id, sender, body }) {
  const { conversationColumn } = kinds[kind];
  return db.transaction(async trx => {
    const submission = await findSubmission(trx, kind, id);
    if (!submission) return null;
    await trx('submission_conversation').insert({ [conversationColumn]: id })
      .onConflict(conversationColumn).ignore();
    const { conversationid: conversationId } = await trx('submission_conversation')
      .where(conversationColumn, id).forUpdate().first('conversationid');

    const participants = [sender.id];
    if (submission.partnerAccountId) participants.push(submission.partnerAccountId);
    await trx('conversation_participant')
      .insert([...new Set(participants)].map(accountid => ({ conversationid: conversationId, accountid })))
      .onConflict(['conversationid', 'accountid']).ignore();

    const [message] = await trx('conversation_message').insert({
      conversationid: conversationId, senderaccountid: sender.id, messagebody: body
    }).returning(['messageid', 'sentat']);

    // Staff messages go to the partner. Partner messages go to every staff member in the thread.
    const recipients = await trx('conversation_participant')
      .where('conversationid', conversationId).whereNot('accountid', sender.id).pluck('accountid');
    if (recipients.length) {
      await trx('message_recipient').insert(recipients.map(recipientaccountid => ({
        messageid: message.messageid, recipientaccountid, conversationid: conversationId
      })));
    }
    return { id: message.messageid, sentAt: message.sentat };
  });
}

function markRead(db, accountId, { kind, id } = {}) {
  const query = db('message_recipient as r').where('r.recipientaccountid', accountId).whereNull('r.readat');
  if (kind) {
    query.whereIn('r.conversationid', db('submission_conversation')
      .where(kinds[kind].conversationColumn, id).select('conversationid'));
  }
  return query.update({ readat: db.fn.now() });
}

// For admin lists: how many messages each submission has and whether the partner wrote last.
function threadSummarySql(db, kind, alias) {
  const { conversationColumn, idColumn } = kinds[kind];
  return [
    db.raw(`(SELECT count(*)::int FROM submission_conversation sc JOIN conversation_message m ON m.conversationid = sc.conversationid
      WHERE sc.${conversationColumn} = ${alias}.${idColumn}) AS message_count`),
    db.raw(`COALESCE((SELECT m.senderaccountid = c.account_id FROM submission_conversation sc JOIN conversation_message m ON m.conversationid = sc.conversationid
      WHERE sc.${conversationColumn} = ${alias}.${idColumn} ORDER BY m.sentat DESC, m.messageid DESC LIMIT 1), false) AS awaiting_staff_reply`)
  ];
}

module.exports = {
  MAX_MESSAGE_LENGTH, isValidKind, isValidId, validateMessage, canAccess,
  listMessages, listPartnerThreads, listStaffThreads, countAwaitingThreads, getSubmissionSummary, postMessage, markRead, threadSummarySql
};
