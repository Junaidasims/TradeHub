"use client";

// create/page.jsx — The "Post a New Listing" page.
// Features:
//   - Fill in item details (title, description, category, condition, type, price)
//   - AI button: fills in the description automatically
//   - Drag-and-drop image upload (up to 5 images)
//   - GPS capture to record the item's location
//   - Submits the listing to the backend

import { useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { Upload, X, ImagePlus, Loader2, Check, Sparkles, AlertCircle } from 'lucide-react';

const CATEGORIES = ['Electronics', 'Books', 'Furniture', 'Clothing', 'Sports', 'Other'];
const CONDITIONS = ['New', 'Like New', 'Good', 'Fair'];

export default function CreateListingPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(false); // Submitting the form?

  // All form field values stored in one object
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'Electronics',
    condition: 'Good',
    type: [],           // Array — a listing can be ['sell', 'rent'] at the same time
    price: '',
    rentPrice: '',
    rentPeriod: 'daily',
    tradePreference: '',
    lat: 0,
    lng: 0,
    address: ''
  });

  // Image upload state — each entry has: { url, preview, uploading, error }
  const [uploadedImages, setUploadedImages] = useState([]);
  const [isDragging, setIsDragging] = useState(false);  // Is user dragging a file over the drop zone?
  const fileInputRef = useRef(null);                    // Reference to the hidden <input type="file">

  // AI description state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuccess, setAiSuccess] = useState(false);
  const [aiError, setAiError] = useState('');

  // -------------------------------------------------------
  // AI description generator
  // Calls the backend which uses Groq AI to write a 2-sentence description
  // -------------------------------------------------------
  async function generateWithAI() {
    if (!form.title || !form.category) {
      setAiError('Please fill in the title and category first.');
      return;
    }

    setAiLoading(true);
    setAiError('');
    setAiSuccess(false);

    try {
      const res = await api.post('/ai/write-description', {
        title: form.title,
        category: form.category,
        condition: form.condition
      });

      if (res.data?.description) {
        setForm(function (prev) {
          return { ...prev, description: res.data.description };
        });
        setAiSuccess(true);
        // Clear the success state after 4 seconds
        setTimeout(function () { setAiSuccess(false); }, 4000);
      }
    } catch (err) {
      setAiError(err.response?.data?.msg || 'AI failed. Try again.');
    } finally {
      setAiLoading(false);
    }
  }

  // -------------------------------------------------------
  // Toggle a listing type (sell / rent / trade)
  // If already selected, remove it. If not, add it.
  // -------------------------------------------------------
  function toggleType(t) {
    setForm(function (prev) {
      if (prev.type.includes(t)) {
        return { ...prev, type: prev.type.filter(function (x) { return x !== t; }) };
      } else {
        return { ...prev, type: [...prev.type, t] };
      }
    });
  }

  // -------------------------------------------------------
  // Upload a single image file to the backend
  // Updates the image entry at the given index with the returned URL
  // -------------------------------------------------------
  async function uploadFile(file, index) {
    const data = new FormData();
    data.append('image', file);

    try {
      const res = await api.post('/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setUploadedImages(function (prev) {
        const updated = [...prev];
        updated[index] = { ...updated[index], url: res.data.url, uploading: false, error: null };
        return updated;
      });
    } catch (err) {
      setUploadedImages(function (prev) {
        const updated = [...prev];
        updated[index] = { ...updated[index], uploading: false, error: 'Upload failed' };
        return updated;
      });
    }
  }

  // -------------------------------------------------------
  // Process an array of files (from drag-drop or file picker)
  // Adds image previews immediately, then uploads in background
  // -------------------------------------------------------
  const processFiles = useCallback(function (files) {
    const imageFiles = Array.from(files).filter(function (f) {
      return f.type.startsWith('image/');
    });

    if (imageFiles.length === 0) return;

    // Don't exceed 5 images total
    const remaining = 5 - uploadedImages.length;
    const toProcess = imageFiles.slice(0, remaining);
    const startIndex = uploadedImages.length;

    // Create preview entries immediately so the user sees something
    const newEntries = toProcess.map(function (file) {
      return {
        preview: URL.createObjectURL(file), // Local preview URL
        url: null,      // Will be set after upload completes
        uploading: true,
        error: null
      };
    });

    setUploadedImages(function (prev) { return [...prev, ...newEntries]; });

    // Upload each file to the backend
    toProcess.forEach(function (file, i) {
      uploadFile(file, startIndex + i);
    });
  }, [uploadedImages]);

  function handleFileInput(e) {
    processFiles(e.target.files);
    e.target.value = ''; // Reset so the same file can be re-selected
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    processFiles(e.dataTransfer.files);
  }

  function removeImage(index) {
    setUploadedImages(function (prev) {
      const updated = [...prev];
      // Revoke the local preview URL to free memory
      if (updated[index].preview) {
        URL.revokeObjectURL(updated[index].preview);
      }
      updated.splice(index, 1);
      return updated;
    });
  }

  // -------------------------------------------------------
  // GPS location capture
  // Asks the browser for the user's coordinates, then uses
  // OpenStreetMap's Nominatim to convert them to an address
  // -------------------------------------------------------
  function handleLocation() {
    navigator.geolocation.getCurrentPosition(async function (pos) {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      setForm(function (prev) { return { ...prev, lat, lng }; });

      // Reverse geocode: convert coordinates to a readable address
      try {
        const res = await fetch(
          'https://nominatim.openstreetmap.org/reverse?lat=' + lat + '&lon=' + lng + '&format=json'
        );
        const data = await res.json();
        if (data && data.display_name) {
          setForm(function (prev) { return { ...prev, address: data.display_name }; });
        }
      } catch (err) {
        console.error('Reverse geocoding failed:', err);
      }
    });
  }

  // Check if any images are still uploading
  const anyUploading = uploadedImages.some(function (img) { return img.uploading; });

  // -------------------------------------------------------
  // Form submission — sends the listing to the backend
  // -------------------------------------------------------
  async function handleSubmit(e) {
    e.preventDefault();

    if (!user) {
      router.push('/login');
      return;
    }

    if (form.type.length === 0) {
      alert('Select at least one listing type (Sell, Rent, or Trade)');
      return;
    }

    if (anyUploading) {
      alert('Please wait for all images to finish uploading.');
      return;
    }

    setLoading(true);

    try {
      // Only include images that uploaded successfully
      const successfulUrls = uploadedImages
        .filter(function (img) { return img.url; })
        .map(function (img) { return img.url; });

      const payload = {
        ...form,
        price: Number(form.price) || 0,
        rentPrice: Number(form.rentPrice) || 0,
        images: successfulUrls,
        lat: form.lat,
        lng: form.lng,
        address: form.address
      };

      const res = await api.post('/listings', payload);

      // Navigate to the new listing's page
      router.push('/listing/' + res.data._id);
    } catch (err) {
      alert(err.response?.data?.msg || 'Failed to create listing');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-cream dark:bg-darkBg transition-colors duration-200 pb-20">
      <Navbar />
      <div className="container mx-auto px-4 py-12 max-w-3xl">

        {/* Page header */}
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold tracking-tight text-gray-900 dark:text-white mb-2">Create New Listing</h1>
          <p className="text-gray-500 dark:text-gray-400 font-medium">Turn your unused items into cash or trades.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">

          {/* AI Description Section */}
          <div className="card-neo bg-gradient-to-br from-indigo-600 to-purple-600 p-8 shadow-xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl group-hover:scale-110 transition-transform duration-700"></div>
            <div className="relative z-10 flex flex-col md:flex-row items-center gap-6">
              <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shrink-0">
                <Sparkles size={32} />
              </div>
              <div className="flex-1 text-center md:text-left">
                <h2 className="text-xl font-bold text-white mb-1">AI Smart Listing</h2>
                <p className="text-indigo-100 text-sm font-medium mb-4">Fill in your title and category, then let AI write the description for you!</p>
                <button
                  type="button"
                  onClick={generateWithAI}
                  disabled={aiLoading || !form.title || !form.category}
                  className="px-8 py-3 bg-white text-indigo-600 rounded-2xl font-bold text-sm shadow-lg hover:shadow-xl hover:scale-[1.02] active:scale-100 transition-all disabled:opacity-50 flex items-center gap-2 mx-auto md:mx-0"
                >
                  {aiLoading ? (
                    <><Loader2 size={18} className="animate-spin" /> Writing Description...</>
                  ) : aiSuccess ? (
                    <><Check size={18} /> Description Generated!</>
                  ) : (
                    <>Generate Details with AI</>
                  )}
                </button>
              </div>
            </div>
            {aiError && (
              <div className="mt-4 flex items-center gap-2 text-red-100 bg-red-500/20 px-4 py-2 rounded-xl text-xs font-bold border border-red-500/30">
                <AlertCircle size={14} /> {aiError}
              </div>
            )}
          </div>

          {/* Main form card */}
          <div className="card-neo bg-white dark:bg-darkCard p-8 md:p-10 shadow-sm space-y-8 border border-gray-100 dark:border-darkBorder">

            {/* Title */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Listing Title</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={function (e) { setForm({ ...form, title: e.target.value }); }}
                className="input-neo w-full px-6 py-4 text-lg font-bold"
                placeholder="e.g. MacBook Pro 2021"
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Item Description</label>
              <textarea
                rows={4}
                value={form.description}
                onChange={function (e) { setForm({ ...form, description: e.target.value }); }}
                className="input-neo w-full px-6 py-4 resize-none font-medium"
                placeholder="Describe the condition, key features, and why you're selling it..."
              />
            </div>

            {/* Category and Condition */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Category</label>
                <select
                  value={form.category}
                  onChange={function (e) { setForm({ ...form, category: e.target.value }); }}
                  className="input-neo w-full px-6 py-4 bg-white dark:bg-slate-800 font-semibold appearance-none"
                >
                  {CATEGORIES.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Condition</label>
                <select
                  value={form.condition}
                  onChange={function (e) { setForm({ ...form, condition: e.target.value }); }}
                  className="input-neo w-full px-6 py-4 bg-white dark:bg-slate-800 font-semibold appearance-none"
                >
                  {CONDITIONS.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
                </select>
              </div>
            </div>

            {/* Listing Type — Sell / Rent / Trade */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Listing Type (Select Multiple)</label>
              <div className="flex gap-3 p-1.5 bg-gray-50 dark:bg-slate-800/50 rounded-2xl">
                {['sell', 'rent', 'trade'].map(function (t) {
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={function () { toggleType(t); }}
                      className={`flex-1 py-3.5 font-bold uppercase text-[11px] tracking-wider rounded-xl transition-all
                        ${form.type.includes(t)
                          ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm'
                          : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Price fields — only shown if sell or rent is selected */}
            {(form.type.includes('sell') || form.type.includes('rent')) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 bg-gray-50 dark:bg-slate-800/30 rounded-3xl border border-gray-100 dark:border-darkBorder">
                {form.type.includes('sell') && (
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 text-gray-400 dark:text-gray-500">Sale Price (₹)</label>
                    <input
                      type="number"
                      required
                      value={form.price}
                      onChange={function (e) { setForm({ ...form, price: e.target.value }); }}
                      className="input-neo w-full px-6 py-3 font-bold text-xl"
                      placeholder="0"
                    />
                  </div>
                )}
                {form.type.includes('rent') && (
                  <div className="flex-1 space-y-4">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 text-gray-400 dark:text-gray-500">Rent Price (₹)</label>
                      <input
                        type="number"
                        required
                        value={form.rentPrice}
                        onChange={function (e) { setForm({ ...form, rentPrice: e.target.value }); }}
                        className="input-neo w-full px-6 py-3 font-bold text-xl"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 text-gray-400 dark:text-gray-500">Per Period</label>
                      <select
                        value={form.rentPeriod}
                        onChange={function (e) { setForm({ ...form, rentPeriod: e.target.value }); }}
                        className="input-neo w-full px-6 bg-white dark:bg-slate-800 font-semibold"
                      >
                        <option value="daily">Per Day</option>
                        <option value="weekly">Per Week</option>
                        <option value="monthly">Per Month</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Trade preference — only shown if "trade" is selected */}
            {form.type.includes('trade') && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">What are you looking for?</label>
                <input
                  type="text"
                  value={form.tradePreference}
                  onChange={function (e) { setForm({ ...form, tradePreference: e.target.value }); }}
                  className="input-neo w-full px-6 py-4 font-semibold"
                  placeholder="e.g. iPad Pro, Calculus Textbook, etc."
                />
              </div>
            )}

            {/* Location capture */}
            <div className="p-6 bg-gray-50 dark:bg-slate-800/30 rounded-3xl border border-gray-100 dark:border-darkBorder">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Item Location</h3>
                  <p className="text-[10px] text-gray-500 font-medium">Capture address for distance calculation</p>
                </div>
                <button
                  type="button"
                  onClick={handleLocation}
                  className={`px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all
                    ${form.lat !== 0 ? 'bg-accent-teal text-white shadow-lg shadow-accent-teal/20' : 'bg-gray-200 dark:bg-slate-700 text-gray-500'}`}
                >
                  {form.lat !== 0 ? <><Check size={12} className="inline mr-1" /> Captured</> : 'Capture GPS'}
                </button>
              </div>
              {form.address && (
                <textarea
                  value={form.address}
                  onChange={function (e) { setForm({ ...form, address: e.target.value }); }}
                  className="input-neo w-full px-4 py-3 text-xs font-medium bg-white dark:bg-slate-800 resize-none"
                  rows={2}
                />
              )}
            </div>

            {/* Image upload drop zone */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-widest mb-3 text-gray-400 dark:text-gray-500">Photos (Up to 5)</label>

              <div
                onDragOver={function (e) { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={function () { setIsDragging(false); }}
                onDrop={handleDrop}
                onClick={function () {
                  if (uploadedImages.length < 5) fileInputRef.current?.click();
                }}
                className={`relative border-2 border-dashed rounded-[2rem] transition-all cursor-pointer p-8 flex flex-col items-center justify-center
                  ${isDragging
                    ? 'border-accent-teal bg-accent-teal/5'
                    : 'border-gray-200 dark:border-darkBorder bg-gray-50 dark:bg-slate-800/30 hover:bg-gray-100 dark:hover:bg-slate-800/50'}`}
              >
                {/* Hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleFileInput}
                />

                {uploadedImages.length === 0 ? (
                  /* Empty state — show upload prompt */
                  <div className="text-center">
                    <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-800 shadow-sm border border-gray-100 dark:border-darkBorder flex items-center justify-center text-accent-teal mx-auto mb-4">
                      <ImagePlus size={32} />
                    </div>
                    <p className="font-bold text-gray-900 dark:text-white">Drag photos here</p>
                    <p className="text-xs text-gray-400 font-medium mt-1">PNG, JPG, or WEBP up to 8MB</p>
                  </div>
                ) : (
                  /* Image grid */
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-4 w-full">
                    {uploadedImages.map(function (img, idx) {
                      return (
                        <div key={idx} className="relative aspect-square rounded-2xl overflow-hidden border border-gray-200 dark:border-darkBorder bg-white shadow-sm">
                          <img src={img.preview} alt="" className="w-full h-full object-cover" />

                          {/* Uploading spinner overlay */}
                          {img.uploading && (
                            <div className="absolute inset-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm flex items-center justify-center">
                              <Loader2 size={24} className="text-accent-teal animate-spin" />
                            </div>
                          )}

                          {/* Error overlay */}
                          {img.error && (
                            <div className="absolute inset-0 bg-red-500/90 backdrop-blur-sm flex items-center justify-center">
                              <span className="text-white text-[10px] font-bold">RETRY</span>
                            </div>
                          )}

                          {/* Remove button */}
                          <button
                            type="button"
                            onClick={function (e) { e.stopPropagation(); removeImage(idx); }}
                            className="absolute top-1.5 right-1.5 bg-gray-900/80 text-white rounded-full p-1 hover:bg-red-500 transition-colors shadow-lg"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })}

                    {/* Add more button */}
                    {uploadedImages.length < 5 && (
                      <div className="aspect-square rounded-2xl border-2 border-dashed border-gray-200 dark:border-darkBorder flex items-center justify-center text-gray-400 hover:text-accent-teal hover:border-accent-teal transition-all">
                        <Upload size={20} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading || anyUploading}
              className="w-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 py-5 rounded-[1.5rem] font-bold text-lg flex items-center justify-center gap-3 shadow-2xl hover:scale-[1.01] active:scale-100 disabled:opacity-50 transition-all"
            >
              {anyUploading ? (
                <><Loader2 size={24} className="animate-spin" /> Uploading Photos...</>
              ) : loading ? (
                <><Loader2 size={24} className="animate-spin" /> Posting Your Listing...</>
              ) : (
                <><Upload size={24} /> Create Marketplace Listing</>
              )}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
