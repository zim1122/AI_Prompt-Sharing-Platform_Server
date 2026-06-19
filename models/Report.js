const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  promptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prompt', required: true },
  reporterUid: { type: String, required: true },
  reason: { type: String, required: true }, // e.g. Inappropriate Content, Spam, Copyright Violation
  description: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'dismissed', 'resolved'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Report', reportSchema);
