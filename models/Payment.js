const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  transactionId: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  uid: { type: String, required: true },
  amount: { type: Number, required: true }, // e.g. 5.00
  subscriptionType: { type: String, default: 'premium' },
  date: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Payment', paymentSchema);
