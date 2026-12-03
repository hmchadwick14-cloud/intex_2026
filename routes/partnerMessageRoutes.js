// Defines HTTP endpoints for partner partner messages.

const express = require('express');
const { createInquiryRateLimiter } = require('../services/inquiryRateLimiter');
const conversations = require('../services/conversationService');

// Partner side of messaging: the /partner/messages page and its reply form.
// Mounted behind requireUser. Partners only ever see threads on their own submissions,
// even when the signed-in account is also an admin.
// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = db => {
  const router = express.Router();
  const messageLimiter = createInquiryRateLimiter({ maxRequests: 30 });

  router.get('/', async (req, res) => {
    const threads = await conversations.listPartnerThreads(db, req.user.id);
    const requested = typeof req.query.thread === 'string' ? req.query.thread : '';
    const selected = threads.find(thread => thread.key === requested) ||
      threads.find(thread => thread.unreadCount) || threads[0] || null;
    let messages = [];
    if (selected) {
      messages = await conversations.listMessages(db, selected.kind, selected.id);
      // Show "New" on messages that were unread when the page loaded, then mark them read.
      const unreadIds = new Set(await db('message_recipient as r')
        .join('submission_conversation as sc', 'sc.conversationid', 'r.conversationid')
        .where(`sc.${selected.kind === 'inquiry' ? 'inquiryid' : 'applicationid'}`, selected.id)
        .where('r.recipientaccountid', req.user.id).whereNull('r.readat').pluck('r.messageid'));
      messages = messages.map(message => ({ ...message, unread: unreadIds.has(message.id) }));
      await conversations.markRead(db, req.user.id, { kind: selected.kind, id: selected.id });
      selected.unreadCount = 0;
    }
    const notice = req.session.messageNotice || null;
    delete req.session.messageNotice;
    res.render('partner-messages', {
      threads, selected, messages, notice, maxMessageLength: conversations.MAX_MESSAGE_LENGTH
    });
  });

  router.post('/', messageLimiter, async (req, res) => {
    const kind = String(req.body.kind || '');
    const id = String(req.body.id || '');
    if (!conversations.isValidKind(kind) || !conversations.isValidId(id) ||
        !await conversations.canAccess(db, { ...req.user, isAdmin: false }, kind, id)) {
      req.session.messageNotice = { error: true, text: 'That submission could not be found.' };
      return res.redirect('/partner/messages');
    }
    const { body, error } = conversations.validateMessage(req.body.message);
    if (error) {
      req.session.messageNotice = { error: true, text: error };
    } else {
      await conversations.postMessage(db, { kind, id: Number(id), sender: req.user, body });
      req.session.messageNotice = { error: false, text: 'Message sent.' };
    }
    res.redirect(`/partner/messages?thread=${kind}-${id}`);
  });

  return router;
};
