const mongoose = require('mongoose');

const promptSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
  content: { type: String, required: true },
  category: { type: String, required: true },
  aiTool: { type: String, required: true }, // e.g. ChatGPT, Gemini, Claude, Midjourney
  tags: [{ type: String }],
  difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Pro'], default: 'Beginner' },
  thumbnailUrl: { type: String, default: '' },
  visibility: { type: String, enum: ['public', 'private'], default: 'public' },
  copyCount: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  rejectionFeedback: { type: String, default: '' },
  isFeatured: { type: Boolean, default: false },
  creator: {
    uid: { type: String, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true }
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Prompt', promptSchema);
