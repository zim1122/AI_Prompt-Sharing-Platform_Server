require('dotenv').config();
const mongoose = require('mongoose');
const Prompt = require('./models/Prompt');
const User = require('./models/User');

const seedPrompts = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/ai-prompt-marketplace');
    console.log('Connected to MongoDB.');

    // Find or create a dummy user
    let user = await User.findOne({ email: 'admin@promptly.com' });
    if (!user) {
      user = new User({
        uid: 'dummy-seed-uid',
        name: 'Promptly Admin',
        email: 'admin@promptly.com',
        role: 'admin',
        subscription: 'premium'
      });
      await user.save();
    }

    const promptsData = [
      {
        title: 'Master React Component Generator',
        description: 'A detailed prompt to generate fully functional, accessible, and responsive React components using Tailwind CSS and modern hooks.',
        content: 'Act as an expert React developer. Write a robust, reusable React functional component for a [INSERT COMPONENT NAME]. Use Tailwind CSS for styling. Ensure it includes proper prop types, error boundaries, and accessibility (ARIA) attributes.',
        category: 'Software Engineering',
        aiTool: 'Claude',
        tags: ['react', 'tailwind', 'frontend', 'coding'],
        difficulty: 'Intermediate',
        visibility: 'public',
        copyCount: 1250,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      },
      {
        title: 'Ultimate SEO Blog Post Writer',
        description: 'Generate highly optimized, engaging blog posts that rank on Google. Includes metadata, headings, and keyword placement.',
        content: 'Write a comprehensive 1500-word blog post about [TOPIC]. Optimize it for the target keyword "[KEYWORD]". Structure it with H2 and H3 tags, include a compelling introduction, actionable advice, and a strong call-to-action at the end.',
        category: 'Marketing',
        aiTool: 'ChatGPT',
        tags: ['seo', 'blogging', 'content creation'],
        difficulty: 'Beginner',
        visibility: 'public',
        copyCount: 980,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      },
      {
        title: 'Photorealistic Cinematic Portrait',
        description: 'Midjourney prompt for ultra-realistic, cinematic portrait photography with dramatic lighting.',
        content: 'cinematic portrait of a [SUBJECT], shot on 35mm lens, f/1.8, dramatic volumetric lighting, highly detailed, 8k resolution, photorealistic, cinematic color grading --ar 16:9 --v 6.0',
        category: 'Design & Art',
        aiTool: 'Midjourney',
        tags: ['photography', 'portrait', 'realistic'],
        difficulty: 'Intermediate',
        visibility: 'public',
        copyCount: 3200,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      },
      {
        title: 'Python Data Analysis Assistant',
        description: 'Quickly generate Pandas and NumPy code for complex data analysis and visualization tasks.',
        content: 'Act as a Senior Data Scientist. I have a dataset containing [DATASET DESCRIPTION]. Write Python code using Pandas and Matplotlib/Seaborn to clean the data, handle missing values, and generate insightful visualizations for [GOAL].',
        category: 'Data Science',
        aiTool: 'Gemini',
        tags: ['python', 'pandas', 'data analysis', 'coding'],
        difficulty: 'Pro',
        visibility: 'public',
        copyCount: 840,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      },
      {
        title: 'High-Converting Cold Email Sequence',
        description: 'A 3-part cold email sequence designed to get high open rates and responses from B2B prospects.',
        content: 'Write a 3-part cold email sequence for a B2B SaaS product called [PRODUCT NAME] that solves [PROBLEM] for [TARGET AUDIENCE]. \nEmail 1: Value-driven introduction.\nEmail 2: Case study/social proof.\nEmail 3: Short break-up email.',
        category: 'Sales',
        aiTool: 'ChatGPT',
        tags: ['email', 'b2b', 'sales', 'copywriting'],
        difficulty: 'Beginner',
        visibility: 'public',
        copyCount: 1540,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      },
      {
        title: 'Premium SaaS Landing Page Copy',
        description: 'Generate compelling, conversion-focused landing page copy with clear value propositions and strong CTAs.',
        content: 'Write landing page copy for [PRODUCT/SERVICE]. Include a catchy headline, a subheadline that explains the value proposition, 3 key benefits with bullet points, social proof placeholders, and a strong final Call to Action.',
        category: 'Copywriting',
        aiTool: 'Claude',
        tags: ['landing page', 'copywriting', 'conversion'],
        difficulty: 'Intermediate',
        visibility: 'private',
        copyCount: 500,
        status: 'approved',
        isFeatured: true,
        creator: { uid: user.uid, name: user.name, email: user.email }
      }
    ];

    await Prompt.insertMany(promptsData);
    console.log('Successfully seeded 6 prompts.');
    process.exit(0);
  } catch (error) {
    console.error('Seeding failed:', error);
    process.exit(1);
  }
};

seedPrompts();
