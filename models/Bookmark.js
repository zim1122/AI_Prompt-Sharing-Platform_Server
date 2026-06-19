const mongoose = require('mongoose');

const bookmarkSchema = new mongoose.Schema({
  userId: { type: String, required: true }, // Firebase UID
  promptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prompt', required: true },
  createdAt: { type: Date, default: Date.now }
});

// Compound index to guarantee uniqueness of bookmark per user/prompt
bookmarkSchema.index({ userId: 1, promptId: 1 }, { unique: true });

module.exports = mongoose.model('Bookmark', bookmarkSchema);
