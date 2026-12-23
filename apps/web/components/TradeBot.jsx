"use client";

// TradeBot.jsx — The floating AI chatbot in the bottom-right corner.
// Only shows for logged-in users.
// Sends messages to the backend /api/ai/chat endpoint,
// which knows all active listings and responds as "TradeHub Buddy".

import { useState, useEffect, useRef } from 'react';
import { Bot, X, Send, Minus, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';

export default function TradeBot() {
  const { user } = useAuth();

  // State variables
  const [isOpen, setIsOpen] = useState(false);         // Is the chat window visible?
  const [isMinimized, setIsMinimized] = useState(false); // Is it minimized to just the header?
  const [input, setInput] = useState('');               // Current text in the input box
  const [isLoading, setIsLoading] = useState(false);    // Waiting for AI response?

  // Chat history — starts with a greeting from the bot
  const [messages, setMessages] = useState([
    { role: 'assistant', text: "👋 Hey there! I'm TradeHub Buddy. Looking for something specific or need help with a rental?" }
  ]);

  // A ref to the scrollable messages div — used to auto-scroll to the bottom
  const scrollRef = useRef(null);

  // Auto-scroll to the bottom whenever messages change
  useEffect(function () {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  // -------------------------------------------------------
  // Handle sending a message
  // -------------------------------------------------------
  async function handleSend(e) {
    e.preventDefault();

    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');

    // Add the user's message to the chat
    setMessages(function (prev) {
      return [...prev, { role: 'user', text: userMessage }];
    });
    setIsLoading(true);

    try {
      // Build chat history to give the AI context (last 5 messages)
      // The AI expects the history in a specific format with 'parts'
      const history = messages.slice(-5).map(function (m) {
        return {
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }]
        };
      });

      // Send the message to the backend AI route
      const res = await api.post('/ai/chat', {
        message: userMessage,
        history: history
      });

      // Add the bot's reply to the chat
      setMessages(function (prev) {
        return [...prev, { role: 'assistant', text: res.data.text }];
      });

    } catch (err) {
      console.error('[TradeBot] Error:', err);

      // Show a friendly error message in the chat
      const errorMsg = err.response?.data?.msg
        || err.response?.data?.message
        || err.message
        || "Ouch! My brain had a hiccup. Can you try that again?";

      setMessages(function (prev) {
        return [...prev, { role: 'assistant', text: errorMsg }];
      });
    } finally {
      setIsLoading(false);
    }
  }

  // -------------------------------------------------------
  // Parse markdown links in AI responses and turn them into
  // clickable <Link> components.
  // e.g. "[HP Laptop](/listing/abc123)" becomes a real link
  // -------------------------------------------------------
  function renderMessage(text) {
    // Split the text by markdown link patterns like [Title](/path)
    const parts = text.split(/(\[.*?\]\(.*?\))/);

    return parts.map(function (part, i) {
      // Check if this part matches the [text](url) pattern
      const match = part.match(/\[(.*?)\]\((.*?)\)/);
      if (match) {
        // It's a link — render it as a clickable link
        return (
          <Link key={i} href={match[2]} className="text-teal-500 font-bold underline hover:text-teal-400">
            {match[1]}
          </Link>
        );
      }
      // Not a link — render as plain text
      return part;
    });
  }

  // Don't show the bot at all if the user is not logged in
  if (!user) return null;

  return (
    <div className="fixed bottom-6 right-6 z-[999] flex flex-col items-end">

      {/* Chat window — only shown when isOpen is true */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className={`mb-4 w-[350px] sm:w-[400px] overflow-hidden rounded-3xl shadow-2xl border border-white/20 glass-morphism flex flex-col transition-all duration-300 ${isMinimized ? 'h-[60px]' : 'h-[500px]'}`}
          >
            {/* Chat header */}
            <div className="p-4 bg-gradient-to-r from-teal-500 to-cyan-500 flex items-center justify-between text-white shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                  <Bot size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-sm leading-none">TradeHub Buddy</h3>
                  <span className="text-[10px] opacity-80 flex items-center gap-1 mt-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    AI Assistant Online
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={function () { setIsMinimized(!isMinimized); }} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors">
                  <Minus size={16} />
                </button>
                <button onClick={function () { setIsOpen(false); }} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors">
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Messages area and input — hidden when minimized */}
            {!isMinimized && (
              <>
                {/* Messages list */}
                <div
                  ref={scrollRef}
                  className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50 dark:bg-slate-900/50 custom-scrollbar"
                >
                  {messages.map(function (msg, i) {
                    return (
                      <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm font-medium shadow-sm ${
                          msg.role === 'user'
                            ? 'bg-teal-500 text-white rounded-br-none'
                            : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-100 dark:border-slate-700 rounded-bl-none'
                        }`}>
                          {renderMessage(msg.text)}
                        </div>
                      </div>
                    );
                  })}

                  {/* Loading dots animation while waiting for AI response */}
                  {isLoading && (
                    <div className="flex justify-start">
                      <div className="bg-white dark:bg-slate-800 px-4 py-3 rounded-2xl rounded-bl-none border border-slate-100 dark:border-slate-700 shadow-sm flex gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce" />
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce [animation-delay:0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce [animation-delay:0.4s]" />
                      </div>
                    </div>
                  )}
                </div>

                {/* Message input */}
                <form onSubmit={handleSend} className="p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex gap-2">
                  <input
                    type="text"
                    value={input}
                    onChange={function (e) { setInput(e.target.value); }}
                    placeholder="Ask Buddy anything..."
                    className="flex-1 bg-slate-100 dark:bg-slate-800 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-teal-500/50 transition-all outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || isLoading}
                    className="w-10 h-10 bg-teal-500 hover:bg-teal-600 disabled:opacity-50 text-white rounded-xl flex items-center justify-center transition-all shadow-lg shadow-teal-500/20 active:scale-95"
                  >
                    <Send size={18} />
                  </button>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating bot button — click to open the chat */}
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={function () {
          setIsOpen(true);
          setIsMinimized(false);
        }}
        className={`w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 text-white flex items-center justify-center shadow-2xl relative overflow-hidden group ${isOpen ? 'opacity-0 scale-0 pointer-events-none' : 'opacity-100 scale-100'}`}
      >
        <div className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity" />
        <Bot size={28} className="relative z-10" />
        {/* Pulsing green dot to grab attention */}
        <div className="absolute -top-1 -right-1">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-teal-500"></span>
          </span>
        </div>
      </motion.button>
    </div>
  );
}
