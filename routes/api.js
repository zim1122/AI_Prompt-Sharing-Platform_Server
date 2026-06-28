const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Prompt = require('../models/Prompt');
const Bookmark = require('../models/Bookmark');
const Review = require('../models/Review');
const Report = require('../models/Report');
const Payment = require('../models/Payment');
const jwt = require('jsonwebtoken');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');
const { verifyToken, verifyAdmin, verifyCreatorOrAdmin } = require('../middleware/auth');

// ==========================================
// AUTHENTICATION ENDPOINTS
// ==========================================

// Register or Login User
router.post('/auth/register-or-login', async (req, res) => {
  const { uid, name, email, photoURL } = req.body;
  if (!uid || !email) {
    return res.status(400).json({ message: 'UID and Email are required.' });
  }

  try {
    let user = await User.findOne({ $or: [{ uid }, { email }] });
    
    // Assign admin role if it matches a specific testing email or first user
    let assignedRole = 'user';
    if (email === 'admin@promptly.com' || (await User.countDocuments()) === 0) {
      assignedRole = 'admin';
    }

    if (!user) {
      user = new User({
        uid,
        name: name || email.split('@')[0],
        email,
        photoURL: photoURL || '',
        role: assignedRole,
        subscription: 'free'
      });
      try {
        await user.save();
      } catch (err) {
        if (err.code === 11000) {
          // Concurrent request already inserted the user
          user = await User.findOne({ $or: [{ uid }, { email }] });
        } else {
          throw err;
        }
      }
    } else {
      // Update info if it changed
      let changed = false;
      if (user.uid !== uid) {
        user.uid = uid;
        changed = true;
      }
      if (name && name !== user.name) {
        user.name = name;
        changed = true;
      }
      if (photoURL && photoURL !== user.photoURL) {
        user.photoURL = photoURL;
        changed = true;
      }
      if (changed) {
        await user.save();
      }
    }

    // Sign JWT
    const token = jwt.sign(
      { uid: user.uid, email: user.email, role: user.role, subscription: user.subscription },
      process.env.JWT_SECRET || 'super_secret_jwt_key_1234567890',
      { expiresIn: '7d' }
    );

    res.status(200).json({
      token,
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL,
        role: user.role,
        subscription: user.subscription
      }
    });
  } catch (error) {
    console.error('Error in auth:', error);
    res.status(500).json({ message: 'Server error during authentication.' });
  }
});

// ==========================================
// USER ENDPOINTS (ADMIN & PROFILE)
// ==========================================

// Get Current User Profile with created prompts count
router.get('/users/profile', verifyToken, async (req, res) => {
  try {
    const user = await User.findOne({ uid: req.user.uid });
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const totalPrompts = await Prompt.countDocuments({ 'creator.uid': req.user.uid });
    res.status(200).json({ user, totalPrompts });
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving profile.' });
  }
});

// Update Own Profile (name, photoURL)
router.patch('/users/profile', verifyToken, async (req, res) => {
  const { name, photoURL } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ message: 'Display name is required.' });
  }

  try {
    const user = await User.findOneAndUpdate(
      { uid: req.user.uid },
      { name: name.trim(), photoURL: (photoURL || '').trim() },
      { new: true }
    );
    if (!user) return res.status(404).json({ message: 'User not found.' });

    // Return a fresh token with updated name
    const token = jwt.sign(
      { uid: user.uid, email: user.email, role: user.role, subscription: user.subscription },
      process.env.JWT_SECRET || 'super_secret_jwt_key_1234567890',
      { expiresIn: '7d' }
    );

    res.status(200).json({
      message: 'Profile updated successfully.',
      token,
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL,
        role: user.role,
        subscription: user.subscription
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error updating profile.' });
  }
});


router.get('/users/all', verifyAdmin, async (req, res) => {
  try {
    const users = await User.find({}).sort({ createdAt: -1 });
    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching users.' });
  }
});

// Admin: Change role of user
router.patch('/users/:uid/role', verifyAdmin, async (req, res) => {
  const { role } = req.body;
  if (!['user', 'creator', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role.' });
  }

  try {
    const user = await User.findOneAndUpdate({ uid: req.params.uid }, { role }, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.status(200).json({ message: 'User role updated successfully.', user });
  } catch (error) {
    res.status(500).json({ message: 'Error updating role.' });
  }
});

// Admin: Delete a user
router.delete('/users/:uid', verifyAdmin, async (req, res) => {
  try {
    const user = await User.findOneAndDelete({ uid: req.params.uid });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.status(200).json({ message: 'User deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting user.' });
  }
});

// ==========================================
// PROMPT ENDPOINTS (CRUD & FILTERS)
// ==========================================

// Add a new Prompt
router.post('/prompts', verifyToken, async (req, res) => {
  const { title, description, content, category, aiTool, tags, difficulty, thumbnailUrl, visibility } = req.body;

  if (!title || !description || !content || !category || !aiTool) {
    return res.status(400).json({ message: 'Required fields are missing.' });
  }

  try {
    // Check free user limit (maximum 3 prompts)
    const user = await User.findOne({ uid: req.user.uid });
    if (user.role === 'user' && user.subscription === 'free') {
      const userPromptCount = await Prompt.countDocuments({ 'creator.uid': req.user.uid });
      if (userPromptCount >= 3) {
        return res.status(403).json({
          message: 'Free users can add only 3 prompts. Upgrade to Premium to add unlimited prompts.'
        });
      }
    }

    const newPrompt = new Prompt({
      title,
      description,
      content,
      category,
      aiTool,
      tags: tags || [],
      difficulty: difficulty || 'Beginner',
      thumbnailUrl: thumbnailUrl || '',
      visibility: visibility || 'public',
      status: 'pending', // Admins must approve all prompts
      creator: {
        uid: user.uid,
        name: user.name,
        email: user.email
      }
    });

    await newPrompt.save();
    res.status(201).json({ message: 'Prompt submitted successfully. Pending admin review.', prompt: newPrompt });
  } catch (error) {
    console.error('Error adding prompt:', error);
    res.status(500).json({ message: 'Server error while submitting prompt.' });
  }
});

// Get Public & Approved Prompts (Public route with query parameters)
router.get('/prompts', async (req, res) => {
  try {
    const { search, category, aiTool, difficulty, sort, page = 1, limit = 6 } = req.query;

    const query = { status: 'approved', visibility: 'public' };

    // Search functionality (title, tags, aiTool)
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { aiTool: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } }
      ];
    }

    // Filters
    if (category) query.category = category;
    if (aiTool) query.aiTool = aiTool;
    if (difficulty) query.difficulty = difficulty;

    // Build Aggregation to include rating calculation
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skipNum = (pageNum - 1) * limitNum;

    // Sorting
    let sortObj = {};
    if (sort === 'Most Copied') {
      sortObj = { copyCount: -1 };
    } else if (sort === 'Latest') {
      sortObj = { createdAt: -1 };
    } else if (sort === 'Most Popular') {
      // Sort by rating will be handled after lookup or using a simple average rating
      // Let's use simple match and paginate first, and we can sort in the aggregate pipeline
    } else {
      sortObj = { createdAt: -1 };
    }

    const aggregationPipeline = [
      { $match: query },
      {
        $lookup: {
          from: 'reviews',
          localField: '_id',
          foreignField: 'promptId',
          as: 'reviews'
        }
      },
      {
        $addFields: {
          avgRating: { $ifNull: [{ $avg: '$reviews.rating' }, 0] },
          reviewCount: { $size: '$reviews' }
        }
      }
    ];

    if (sort === 'Most Popular') {
      aggregationPipeline.push({ $sort: { avgRating: -1, copyCount: -1 } });
    } else {
      aggregationPipeline.push({ $sort: sortObj });
    }

    // Count before paginating
    const countPipeline = [...aggregationPipeline, { $count: 'total' }];
    const countRes = await Prompt.aggregate(countPipeline);
    const totalPrompts = countRes.length > 0 ? countRes[0].total : 0;

    // Apply pagination
    aggregationPipeline.push({ $skip: skipNum }, { $limit: limitNum });
    const prompts = await Prompt.aggregate(aggregationPipeline);

    res.status(200).json({
      prompts,
      totalPages: Math.ceil(totalPrompts / limitNum),
      currentPage: pageNum,
      totalPrompts
    });
  } catch (error) {
    console.error('Error fetching prompts:', error);
    res.status(500).json({ message: 'Error retrieving prompts.' });
  }
});

// Get Featured Prompts (Public route, returns 6 items using limit)
router.get('/prompts/featured', async (req, res) => {
  try {
    const featured = await Prompt.aggregate([
      { $match: { status: 'approved', visibility: 'public' } },
      {
        $lookup: {
          from: 'reviews',
          localField: '_id',
          foreignField: 'promptId',
          as: 'reviews'
        }
      },
      {
        $addFields: {
          avgRating: { $ifNull: [{ $avg: '$reviews.rating' }, 0] }
        }
      },
      { $sort: { avgRating: -1, copyCount: -1 } },
      { $limit: 6 }
    ]);
    res.status(200).json(featured);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving featured prompts.' });
  }
});

// Get Prompts of Logged-in Creator (Private Route)
router.get('/prompts/creator', verifyToken, async (req, res) => {
  try {
    const prompts = await Prompt.find({ 'creator.uid': req.user.uid }).sort({ createdAt: -1 });
    res.status(200).json(prompts);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving creator prompts.' });
  }
});

// Admin: Get all prompts queue
router.get('/prompts/admin-queue', verifyAdmin, async (req, res) => {
  try {
    const prompts = await Prompt.find({}).sort({ createdAt: -1 });
    res.status(200).json(prompts);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving administrative queue.' });
  }
});

// Get Single Prompt Details
router.get('/prompts/:id', async (req, res) => {
  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    // Calculate rating details
    const reviews = await Review.find({ promptId: prompt._id }).sort({ createdAt: -1 });
    const avgRating = reviews.length > 0 ? (reviews.reduce((acc, curr) => acc + curr.rating, 0) / reviews.length).toFixed(1) : 0;

    // Handle Public vs Private prompt visibility
    if (prompt.visibility === 'public') {
      return res.status(200).json({ prompt, reviews, avgRating, hasAccess: true });
    }

    // Private Prompt checks
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // Not logged in -> lock prompt content
      const lockedPrompt = prompt.toObject();
      lockedPrompt.content = ''; // Clear actual content
      return res.status(200).json({ prompt: lockedPrompt, reviews: [], avgRating, hasAccess: false });
    }

    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'super_secret_jwt_key_1234567890');
      const currentUser = await User.findOne({ uid: decoded.uid });

      // Owner, Admin, or Premium users get full access
      if (
        currentUser.role === 'admin' ||
        prompt.creator.uid === currentUser.uid ||
        currentUser.subscription === 'premium'
      ) {
        return res.status(200).json({ prompt, reviews, avgRating, hasAccess: true });
      } else {
        // Locked for normal user
        const lockedPrompt = prompt.toObject();
        lockedPrompt.content = '';
        return res.status(200).json({ prompt: lockedPrompt, reviews: [], avgRating, hasAccess: false });
      }
    } catch (e) {
      // Invalid token -> lock
      const lockedPrompt = prompt.toObject();
      lockedPrompt.content = '';
      return res.status(200).json({ prompt: lockedPrompt, reviews: [], avgRating, hasAccess: false });
    }
  } catch (error) {
    console.error('Error fetching prompt:', error);
    res.status(500).json({ message: 'Error retrieving prompt details.' });
  }
});

// Update Prompt (Owner only)
router.put('/prompts/:id', verifyToken, async (req, res) => {
  const { title, description, content, category, aiTool, tags, difficulty, thumbnailUrl, visibility } = req.body;

  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    if (prompt.creator.uid !== req.user.uid && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized modification.' });
    }

    prompt.title = title || prompt.title;
    prompt.description = description || prompt.description;
    prompt.content = content || prompt.content;
    prompt.category = category || prompt.category;
    prompt.aiTool = aiTool || prompt.aiTool;
    prompt.tags = tags || prompt.tags;
    prompt.difficulty = difficulty || prompt.difficulty;
    prompt.thumbnailUrl = thumbnailUrl || prompt.thumbnailUrl;
    prompt.visibility = visibility || prompt.visibility;
    
    // Status changes back to pending for approval after modifications
    if (req.user.role !== 'admin') {
      prompt.status = 'pending';
    }

    await prompt.save();
    res.status(200).json({ message: 'Prompt updated and sent for review.', prompt });
  } catch (error) {
    res.status(500).json({ message: 'Error updating prompt.' });
  }
});

// Delete Prompt
router.delete('/prompts/:id', verifyToken, async (req, res) => {
  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    if (prompt.creator.uid !== req.user.uid && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Unauthorized deletion.' });
    }

    await Prompt.findByIdAndDelete(req.params.id);
    // Delete bookmarks and reviews associated with this prompt
    await Bookmark.deleteMany({ promptId: req.params.id });
    await Review.deleteMany({ promptId: req.params.id });
    await Report.deleteMany({ promptId: req.params.id });

    res.status(200).json({ message: 'Prompt deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting prompt.' });
  }
});

// Admin: Approve/Reject prompt
router.patch('/prompts/:id/status', verifyAdmin, async (req, res) => {
  const { status, rejectionFeedback } = req.body;
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Invalid status update.' });
  }

  try {
    const update = { status };
    if (status === 'rejected') {
      if (!rejectionFeedback) {
        return res.status(400).json({ message: 'Rejection feedback is required.' });
      }
      update.rejectionFeedback = rejectionFeedback;
    } else {
      update.rejectionFeedback = '';
    }

    const prompt = await Prompt.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    res.status(200).json({ message: `Prompt status updated to ${status}.`, prompt });
  } catch (error) {
    res.status(500).json({ message: 'Error processing prompt status.' });
  }
});

// Admin: Toggle Feature Prompt status
router.patch('/prompts/:id/feature', verifyAdmin, async (req, res) => {
  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    prompt.isFeatured = !prompt.isFeatured;
    await prompt.save();

    res.status(200).json({ message: `Prompt is now ${prompt.isFeatured ? '' : 'un'}featured.`, prompt });
  } catch (error) {
    res.status(500).json({ message: 'Error setting feature flag.' });
  }
});

// ==========================================
// INTERACTION ENDPOINTS
// ==========================================

// Toggle Bookmark Status (Add / Remove)
router.post('/prompts/:id/bookmark', verifyToken, async (req, res) => {
  const promptId = req.params.id;
  const userId = req.user.uid;

  try {
    const existing = await Bookmark.findOne({ userId, promptId });

    if (existing) {
      await Bookmark.deleteOne({ _id: existing._id });
      return res.status(200).json({ bookmarked: false, message: 'Bookmark removed successfully.' });
    } else {
      const newBookmark = new Bookmark({ userId, promptId });
      await newBookmark.save();
      return res.status(200).json({ bookmarked: true, message: 'Prompt bookmarked successfully.' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Error toggling bookmark.' });
  }
});

// Get Current User's Saved Bookmarked Prompts
router.get('/prompts/user/bookmarks', verifyToken, async (req, res) => {
  try {
    const bookmarks = await Bookmark.find({ userId: req.user.uid }).populate('promptId');
    // Filter out potential null promptIds if a prompt was deleted
    const activeBookmarks = bookmarks.filter(b => b.promptId !== null).map(b => b.promptId);
    res.status(200).json(activeBookmarks);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching bookmarks.' });
  }
});

// Increment Prompt Copy Count
router.post('/prompts/:id/copy', verifyToken, async (req, res) => {
  try {
    const prompt = await Prompt.findByIdAndUpdate(
      req.params.id,
      { $inc: { copyCount: 1 } },
      { new: true }
    );
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });
    res.status(200).json({ message: 'Copy count increased.', copyCount: prompt.copyCount });
  } catch (error) {
    res.status(500).json({ message: 'Error updating copy count.' });
  }
});

// Write Prompt Review
router.post('/prompts/:id/review', verifyToken, async (req, res) => {
  const { rating, comment } = req.body;
  if (!rating || !comment) {
    return res.status(400).json({ message: 'Rating and comment are required.' });
  }

  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ message: 'Prompt not found.' });

    // Review eligibility check:
    // User must be able to view prompt. For private prompts, must be admin, creator, or premium.
    if (prompt.visibility === 'private') {
      const userObj = await User.findOne({ uid: req.user.uid });
      if (
        userObj.role !== 'admin' &&
        prompt.creator.uid !== userObj.uid &&
        userObj.subscription !== 'premium'
      ) {
        return res.status(403).json({ message: 'Unlock Premium to review this private prompt.' });
      }
    }

    const userObj = await User.findOne({ uid: req.user.uid });

    const review = new Review({
      promptId: prompt._id,
      reviewerName: userObj.name,
      reviewerEmail: userObj.email,
      rating,
      comment
    });

    await review.save();
    res.status(201).json({ message: 'Review submitted successfully.', review });
  } catch (error) {
    res.status(500).json({ message: 'Error submitting review.' });
  }
});

// Get User's Submitted Reviews (My Reviews dashboard)
router.get('/reviews/my-reviews', verifyToken, async (req, res) => {
  try {
    const reviews = await Review.find({ reviewerEmail: req.user.email }).populate('promptId');
    res.status(200).json(reviews);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving reviews.' });
  }
});

// Submit Report for Moderation
router.post('/prompts/:id/report', verifyToken, async (req, res) => {
  const { reason, description } = req.body;
  if (!reason) return res.status(400).json({ message: 'Reason for reporting is required.' });

  try {
    const report = new Report({
      promptId: req.params.id,
      reporterUid: req.user.uid,
      reason,
      description: description || ''
    });

    await report.save();
    res.status(201).json({ message: 'Prompt reported successfully.', report });
  } catch (error) {
    res.status(500).json({ message: 'Error reporting prompt.' });
  }
});

// Admin: Get reported prompts
router.get('/reports', verifyAdmin, async (req, res) => {
  try {
    const reports = await Report.find({}).populate('promptId').sort({ createdAt: -1 });
    res.status(200).json(reports);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving reports.' });
  }
});

// Admin: Moderate report
router.patch('/reports/:id', verifyAdmin, async (req, res) => {
  const { action } = req.body; // e.g. dismiss, remove_prompt
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found.' });

    if (action === 'dismiss') {
      report.status = 'dismissed';
      await report.save();
      return res.status(200).json({ message: 'Report dismissed.' });
    } else if (action === 'remove_prompt') {
      report.status = 'resolved';
      await report.save();
      await Prompt.findByIdAndDelete(report.promptId);
      await Bookmark.deleteMany({ promptId: report.promptId });
      await Review.deleteMany({ promptId: report.promptId });
      return res.status(200).json({ message: 'Prompt removed from marketplace.' });
    } else {
      return res.status(400).json({ message: 'Invalid moderation action.' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Error moderating report.' });
  }
});

// ==========================================
// STRIPE PAYMENTS ENDPOINTS
// ==========================================

// Create Payment Intent for Premium Access ($5.00 USD)
router.post('/payments/create-intent', verifyToken, async (req, res) => {
  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: 500, // $5.00 in cents
      currency: 'usd',
      metadata: { uid: req.user.uid, email: req.user.email },
      automatic_payment_methods: { enabled: true }
    });

    res.status(200).json({ clientSecret: paymentIntent.client_secret });
  } catch (error) {
    console.error('Stripe Intent Error:', error);
    res.status(500).json({ message: 'Stripe PaymentIntent creation failed.' });
  }
});

// Confirm Successful Payment and Elevate User to Premium
router.post('/payments/confirm', verifyToken, async (req, res) => {
  const { transactionId } = req.body;
  if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required.' });

  try {
    // Check if transaction was already processed
    let existingPayment = await Payment.findOne({ transactionId });
    if (existingPayment) {
      return res.status(400).json({ message: 'Payment transaction already recorded.' });
    }

    // Save payment details
    const payment = new Payment({
      transactionId,
      email: req.user.email,
      uid: req.user.uid,
      amount: 5.00,
      subscriptionType: 'premium'
    });
    await payment.save();

    // Elevate user subscription status to Premium
    const user = await User.findOneAndUpdate(
      { uid: req.user.uid },
      { subscription: 'premium' },
      { new: true }
    );

    res.status(200).json({
      message: 'Subscription updated to Premium. Enjoy unrestricted access!',
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL,
        role: user.role,
        subscription: user.subscription
      }
    });
  } catch (error) {
    console.error('Error confirming payment:', error);
    res.status(500).json({ message: 'Server error processing payment confirmation.' });
  }
});

// Admin: Get all payment transactions
router.get('/payments', verifyAdmin, async (req, res) => {
  try {
    const payments = await Payment.find({}).sort({ date: -1 });
    res.status(200).json(payments);
  } catch (error) {
    res.status(500).json({ message: 'Error retrieving payments.' });
  }
});

// ==========================================
// ANALYTICS & AGGREGATION ENDPOINTS
// ==========================================

// Creator: Dashboard Analytics
router.get('/analytics/creator', verifyToken, async (req, res) => {
  try {
    const uid = req.user.uid;

    // 1. Total Prompts
    const totalPrompts = await Prompt.countDocuments({ 'creator.uid': uid });

    // 2. Total Copies (Aggregated copyCount)
    const promptCopies = await Prompt.aggregate([
      { $match: { 'creator.uid': uid } },
      { $group: { _id: null, totalCopies: { $sum: '$copyCount' } } }
    ]);
    const totalCopies = promptCopies.length > 0 ? promptCopies[0].totalCopies : 0;

    // 3. Total Bookmarks
    const promptsObjIds = await Prompt.find({ 'creator.uid': uid }).select('_id');
    const ids = promptsObjIds.map(p => p._id);
    const totalBookmarks = await Bookmark.countDocuments({ promptId: { $in: ids } });

    // 4. Prompt Growth Chart Data (by month/date)
    const growthData = await Prompt.aggregate([
      { $match: { 'creator.uid': uid } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
          copies: { $sum: '$copyCount' }
        }
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          date: '$_id',
          count: 1,
          copies: 1,
          _id: 0
        }
      }
    ]);

    res.status(200).json({
      totalPrompts,
      totalCopies,
      totalBookmarks,
      growthData
    });
  } catch (error) {
    console.error('Error generating creator analytics:', error);
    res.status(500).json({ message: 'Analytics aggregation failed.' });
  }
});

// Admin: System Analytics
router.get('/analytics/admin', verifyAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments({});
    const totalPrompts = await Prompt.countDocuments({});
    const totalReviews = await Review.countDocuments({});
    
    const copyAgg = await Prompt.aggregate([
      { $group: { _id: null, total: { $sum: '$copyCount' } } }
    ]);
    const totalCopies = copyAgg.length > 0 ? copyAgg[0].total : 0;

    // Growth Data Aggregations
    // 1. User Growth
    const userGrowth = await User.aggregate([
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', count: 1, _id: 0 } }
    ]);

    // 2. Prompt Growth
    const promptGrowth = await Prompt.aggregate([
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', count: 1, _id: 0 } }
    ]);

    // 3. Revenue Analytics
    const revenueData = await Payment.aggregate([
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, amount: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', amount: 1, _id: 0 } }
    ]);

    // 4. Copy Activity (by prompt creation date for trends, since copy timestamps aren't saved)
    const copyActivity = await Prompt.aggregate([
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, copies: { $sum: '$copyCount' } } },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', copies: 1, _id: 0 } }
    ]);

    res.status(200).json({
      totalUsers,
      totalPrompts,
      totalReviews,
      totalCopies,
      userGrowth,
      promptGrowth,
      revenueData,
      copyActivity
    });
  } catch (error) {
    res.status(500).json({ message: 'Admin analytics failed.' });
  }
});

// Public: Get Top Creators (MongoDB Aggregation)
router.get('/creators/top', async (req, res) => {
  try {
    const topCreators = await Prompt.aggregate([
      { $match: { status: 'approved' } },
      {
        $group: {
          _id: '$creator.uid',
          promptCount: { $sum: 1 },
          totalCopies: { $sum: '$copyCount' },
          creatorName: { $first: '$creator.name' },
          creatorEmail: { $first: '$creator.email' }
        }
      },
      { $sort: { totalCopies: -1, promptCount: -1 } },
      { $limit: 5 },
      // Lookup profile photos from User model
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: 'uid',
          as: 'userInfo'
        }
      },
      {
        $project: {
          uid: '$_id',
          name: '$creatorName',
          email: '$creatorEmail',
          promptCount: 1,
          totalCopies: 1,
          photoURL: { $arrayElemAt: ['$userInfo.photoURL', 0] },
          role: { $arrayElemAt: ['$userInfo.role', 0] },
          _id: 0
        }
      }
    ]);

    res.status(200).json(topCreators);
  } catch (error) {
    console.error('Error fetching top creators:', error);
    res.status(500).json({ message: 'Error retrieving top creators.' });
  }
});

module.exports = router;
