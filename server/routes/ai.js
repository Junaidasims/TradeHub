// ai.js — All AI-powered routes using the Groq API.
// Routes:
//   POST /api/ai/smart-replies      — suggest 3 quick replies for a chat
//   POST /api/ai/chat               — TradeBot chatbot that knows active listings
//   POST /api/ai/write-description  — auto-write a listing description
//   POST /api/ai/negotiate-tip      — give the buyer one negotiation tip

const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Groq = require('groq-sdk');
const Listing = require('../models/Listing');

// Create a new Groq client using our API key from the .env file
function getGroqClient() {
  return new Groq({ apiKey: process.env.GROQ_API_KEY });
}

// Check if an error is a "rate limit" error (too many requests to the AI)
function isRateLimitError(errorMessage) {
  if (!errorMessage) return false;
  return errorMessage.includes('429') ||
         errorMessage.includes('quota') ||
         errorMessage.includes('rate_limit');
}

// The AI model we use — Qwen 3.8B hosted on Groq
const AI_MODEL = 'qwen/qwen3.8-27b';

// ---------------------------------------------------------
// POST /api/ai/smart-replies
// Body: { context: [ { sender, text }, ... ] }
// Returns 3 short suggested replies based on the conversation
// ---------------------------------------------------------
router.post('/smart-replies', auth, async (req, res) => {
  // Check that the AI key is configured
  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ msg: 'AI not configured.' });
  }

  const { context } = req.body;

  if (!context || !Array.isArray(context) || context.length === 0) {
    return res.status(400).json({ msg: 'Chat context is required.' });
  }

  // Turn the message array into a readable text transcript
  const transcript = context.map(function(m) {
    return m.sender + ': ' + m.text;
  }).join('\n');

  try {
    const groq = getGroqClient();

    const result = await groq.chat.completions.create({
      model: AI_MODEL,
      messages: [
        {
          role: 'system',
          content: 'Generate exactly 3 short natural marketplace chat replies. Return ONLY a JSON array of strings, no markdown, no thinking tags. Example: ["Sure!", "What\'s the condition?", "Can you do Rs.400?"]'
        },
        {
          role: 'user',
          content: 'Chat:\n' + transcript + '\n\nGenerate 3 replies for "Me":'
        }
      ],
      temperature: 0.7,
      max_tokens: 200
    });

    // Get the raw text the AI returned
    let rawText = result.choices[0]?.message?.content || '';

    // Clean up: remove markdown code fences and <think> tags the AI sometimes adds
    rawText = rawText.replace(/```json|```/g, '');
    rawText = rawText.replace(/<think>[\s\S]*?<\/think>/g, '');
    rawText = rawText.trim();

    // Parse the JSON array
    let replies;
    try {
      replies = JSON.parse(rawText);
      if (!Array.isArray(replies)) {
        throw new Error('Not an array');
      }
      // Keep only the first 3, make sure they are strings
      replies = replies.slice(0, 3).map(String);
    } catch (parseError) {
      return res.status(500).json({ msg: 'AI returned unexpected format.' });
    }

    res.json({ replies });
  } catch (err) {
    console.error('[AI] smart-replies:', err.message);
    if (isRateLimitError(err.message)) {
      return res.status(429).json({ msg: 'AI rate limited. Try again shortly.' });
    }
    res.status(500).json({ msg: 'Failed to generate replies.' });
  }
});

// ---------------------------------------------------------
// POST /api/ai/chat
// Body: { message, history }
// TradeBot — knows all active listings, helps students find items
// ---------------------------------------------------------
router.post('/chat', auth, async (req, res) => {
  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ msg: 'TradeBot is offline.' });
  }

  const { message, history } = req.body;

  if (!message) {
    return res.status(400).json({ msg: 'Message is required.' });
  }

  try {
    // Fetch the 30 most recent active listings to give the AI context
    const listings = await Listing.find({ status: 'active' })
      .sort({ createdAt: -1 })
      .limit(30)
      .select('title price rentPrice category type _id');

    // Build a text summary of all active listings
    let listingContext = 'No active listings right now.';
    if (listings.length > 0) {
      listingContext = listings.map(function(l) {
        let line = '- ' + l.title + ': Rs.' + l.price;
        if (l.type.includes('rent')) {
          line += ' (Rent Rs.' + l.rentPrice + '/day)';
        }
        line += ' [' + l.category + '] ID:' + l._id;
        return line;
      }).join('\n');
    }

    // Build the system prompt — tells the AI who it is and what it knows
    const systemPrompt =
      'You are "TradeHub Buddy", a friendly AI assistant for the TradeHub Campus Marketplace.\n' +
      'Help students find items, understand prices, and use the platform.\n\n' +
      'ACTIVE LISTINGS:\n' + listingContext + '\n\n' +
      'Guidelines:\n' +
      '- Keep replies short and friendly (2-3 sentences max).\n' +
      '- When mentioning an item, link it as: [Item Title](/listing/ID)\n' +
      '- If an item is not listed, suggest the nearest category.\n' +
      '- For platform questions about renting, trading or selling, explain briefly.';

    // Build the messages array for the AI
    const messages = [{ role: 'system', content: systemPrompt }];

    // Add the last 6 messages from chat history for context
    if (Array.isArray(history)) {
      const recentHistory = history.slice(-6);
      for (let i = 0; i < recentHistory.length; i++) {
        const h = recentHistory[i];
        const text = h.parts?.[0]?.text;
        if (text) {
          messages.push({
            role: h.role === 'user' ? 'user' : 'assistant',
            content: text
          });
        }
      }
    }

    // Add the current user message
    messages.push({ role: 'user', content: message });

    const groq = getGroqClient();

    const result = await groq.chat.completions.create({
      model: AI_MODEL,
      messages: messages,
      temperature: 0.7,
      max_tokens: 400
    });

    const replyText = result.choices[0]?.message?.content || "Sorry, I couldn't respond. Try again!";
    res.json({ text: replyText });
  } catch (err) {
    console.error('[TradeBot]:', err.message);
    if (isRateLimitError(err.message)) {
      return res.status(429).json({ msg: 'TradeBot is rate limited. Try again in a moment!' });
    }
    res.status(500).json({ msg: 'TradeBot ran into an issue. Try again!' });
  }
});

// ---------------------------------------------------------
// POST /api/ai/write-description
// Body: { title, category, condition }
// Returns: { description } — a 2-sentence item description
// ---------------------------------------------------------
router.post('/write-description', auth, async (req, res) => {
  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ msg: 'AI not configured.' });
  }

  const { title, category, condition } = req.body;

  if (!title || !category) {
    return res.status(400).json({ msg: 'Title and category are required.' });
  }

  try {
    const groq = getGroqClient();

    const result = await groq.chat.completions.create({
      model: AI_MODEL,
      messages: [
        {
          role: 'system',
          content: 'You write short, honest product descriptions for a campus marketplace. Be casual and student-friendly. No hype, no emojis. 2 sentences max.'
        },
        {
          role: 'user',
          content: 'Write a listing description for: "' + title + '" | Category: ' + category + ' | Condition: ' + (condition || 'Good')
        }
      ],
      temperature: 0.7,
      max_tokens: 120
    });

    let description = result.choices[0]?.message?.content || '';

    // Remove any <think> tags the AI might add
    description = description.replace(/<think>[\s\S]*?<\/think>/g, '');
    description = description.trim();

    res.json({ description });
  } catch (err) {
    console.error('[AI] write-description:', err.message);
    if (isRateLimitError(err.message)) {
      return res.status(429).json({ msg: 'AI rate limited. Try again shortly.' });
    }
    res.status(500).json({ msg: 'Failed to generate description.' });
  }
});

// ---------------------------------------------------------
// POST /api/ai/negotiate-tip
// Body: { itemTitle, listedPrice, context }
// Returns: { tip } — one negotiation tip for the buyer
// ---------------------------------------------------------
router.post('/negotiate-tip', auth, async (req, res) => {
  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ msg: 'AI not configured.' });
  }

  const { itemTitle, listedPrice, context } = req.body;

  if (!itemTitle) {
    return res.status(400).json({ msg: 'Item title is required.' });
  }

  // Build a text summary of recent chat messages
  let chatContext = 'No chat yet.';
  if (Array.isArray(context) && context.length > 0) {
    chatContext = context.map(function(m) {
      return m.sender + ': ' + m.text;
    }).join('\n');
  }

  try {
    const groq = getGroqClient();

    const result = await groq.chat.completions.create({
      model: AI_MODEL,
      messages: [
        {
          role: 'system',
          content: 'You are a negotiation coach for student marketplace deals. Give one short, actionable tip. Be direct and practical. 1-2 sentences only. No emojis.'
        },
        {
          role: 'user',
          content: 'Item: "' + itemTitle + '" listed at Rs.' + (listedPrice || 'unknown') + '\nRecent chat:\n' + chatContext + '\n\nGive me one smart negotiation tip as the buyer.'
        }
      ],
      temperature: 0.7,
      max_tokens: 100
    });

    let tip = result.choices[0]?.message?.content || '';

    // Remove <think> tags if present
    tip = tip.replace(/<think>[\s\S]*?<\/think>/g, '');
    tip = tip.trim();

    res.json({ tip });
  } catch (err) {
    console.error('[AI] negotiate-tip:', err.message);
    if (isRateLimitError(err.message)) {
      return res.status(429).json({ msg: 'AI rate limited. Try again shortly.' });
    }
    res.status(500).json({ msg: 'Failed to generate tip.' });
  }
});

module.exports = router;
