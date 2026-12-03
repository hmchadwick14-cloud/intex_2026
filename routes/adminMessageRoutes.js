// Defines HTTP endpoints for administrative  partner messages.

const express = require('express');
const { createInquiryRateLimiter } = require('../services/inquiryRateLimiter');
const conversations = require('../services/conversationService');
const { logAdminChange } = require('../services/auditService');

// Staff side of messaging: the /admin/messages page and its reply form. Mounted behind requireAdmin.
// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();
  const messageLimiter = createInquiryRateLimiter({ maxRequests: 60 });

  const parseThread = value => {
    const match = typeof value === 'string' && value.match(/^(inquiry|application)-(\d+)$/);
    return match && conversations.isValidId(match[2]) ? { kind: match[1], id: Number(match[2]) } : null;
  };

  router.get('/', async (req, res) => {
    const threads = await conversations.listStaffThreads(db);
    // A thread can be opened from an inquiry or application card even before anyone has written.
    const requested = parseThread(req.query.thread);
    let selected = requested ? await conversations.getSubmissionSummary(db, requested.kind, requested.id) : null;
    const requestedMissing = Boolean(req.query.thread) && !selected;
    if (!selected && threads[0]) selected = await conversations.getSubmissionSummary(db, threads[0].kind, threads[0].id);
    let messages = [];
    if (selected) {
      messages = await conversations.listMessages(db, selected.kind, selected.id);
      await conversations.markRead(db, req.user.id, { kind: selected.kind, id: selected.id });
    }
    const notice = req.session.messageNotice || null;
    delete req.session.messageNotice;
    res.render('admin-messages', {
      threads, selected, messages, notice, requestedMissing,
      maxMessageLength: conversations.MAX_MESSAGE_LENGTH
    });
  });

  router.post('/', messageLimiter, async (req, res) => {
    const target = parseThread(`${req.body.kind}-${req.body.id}`);
    if (!target || !await conversations.getSubmissionSummary(db, target.kind, target.id)) {
      req.session.messageNotice = { error: true, text: 'That submission could not be found.' };
      return res.redirect('/admin/messages');
    }
    const { body, error } = conversations.validateMessage(req.body.message);
    if (error) {
      req.session.messageNotice = { thread: `${target.kind}-${target.id}`, error: true, text: error };
    } else {
      await conversations.postMessage(db, { ...target, sender: req.user, body });
      await logAdminChange(db, { actorId: req.user.id, action: 'send_message', table: 'conversation_message',
        details: { kind: target.kind, submissionId: target.id } });
      req.session.messageNotice = { thread: `${target.kind}-${target.id}`, error: false, text: 'Reply sent. The partner will see it under Messages in Your inquiries.' };
    }
    res.redirect(`/admin/messages?thread=${target.kind}-${target.id}`);
  });

  return router;
};
