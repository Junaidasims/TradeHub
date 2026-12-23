"use client";

// ListingCard.jsx — The card shown for each item in the marketplace grid.
// Displays: image, category, condition, title, price, seller name, distance.
// Clicking the card navigates to the listing's detail page.

import { Heart, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import { useState } from "react";
import { calculateDistance, formatDistance } from "@/lib/geo";

export default function ListingCard({
  id,
  title,
  price,
  rentPrice,
  category,
  type,
  condition,
  image,
  status,
  rentedUntil,
  views,
  seller,
  itemLocation,  // The GPS location of the listing (from the database)
  userLocation   // The current user's GPS location (captured in the browser)
}) {
  const router = useRouter();
  const { user } = useAuth();

  // Track the status locally so we can update it without reloading the page
  const [currentStatus, setCurrentStatus] = useState(status);

  // The main type to show in the badge (e.g. "rent" or "sell")
  const displayType = Array.isArray(type) ? type[0] : (type || 'sell');

  // Check if the current user is the owner of this listing
  const isOwner = user && (seller?._id === user._id || seller === user._id);

  // Check if the listing has multiple types (e.g. both "sell" and "rent")
  const isMultiType = Array.isArray(type) && type.length > 1;

  const isRented  = currentStatus === 'rented';
  const isExpired = currentStatus === 'expired';

  // -------------------------------------------------------
  // Calculate how much time is left on the current rental
  // Returns a string like "Free in 2d 3h" or null
  // -------------------------------------------------------
  function getRemainingTime() {
    if (!rentedUntil) return null;

    const diff = new Date(rentedUntil) - new Date(); // milliseconds remaining
    if (diff <= 0) return null;

    const days    = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours   = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

    if (days > 0)  return 'Free in ' + days + 'd ' + hours + 'h';
    if (hours > 0) return 'Free in ' + hours + 'h ' + minutes + 'm';
    return 'Free in ' + minutes + 'm';
  }

  const timeLeft = getRemainingTime();

  // -------------------------------------------------------
  // Re-list an expired listing — only shown to the owner
  // -------------------------------------------------------
  async function handleRelist(e) {
    e.stopPropagation(); // Don't navigate to the listing page
    try {
      await api.patch('/listings/' + id + '/relist');
      setCurrentStatus('active');
    } catch (err) {
      console.error('Relist failed:', err);
    }
  }

  return (
    <div
      className="card-neo card-shine flex flex-col h-full group cursor-pointer"
      onClick={function () { router.push('/listing/' + id); }}
    >
      {/* Image area */}
      <div className="aspect-[4/3] rounded-xl bg-gray-100 dark:bg-slate-800 mb-4 relative overflow-hidden shadow-sm">
        {image ? (
          <img
            src={image}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          // Fallback emoji icon if no image
          <div className="absolute inset-0 flex items-center justify-center text-4xl group-hover:scale-110 transition-transform duration-500 bg-gray-100 dark:bg-slate-800 opacity-50">
            {category === "Books" ? "📚" : category === "Electronics" ? "💻" : "📦"}
          </div>
        )}

        {/* Type badge (e.g. "rent" or "sell") in the top-left corner */}
        <div className="absolute top-3 left-3 flex gap-2">
          <span className={cn(
            "px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md text-white shadow-sm backdrop-blur-md",
            displayType?.toLowerCase() === "rent" ? "bg-accent-teal/90" : "bg-orange-500/90"
          )}>
            {displayType}
          </span>
          {/* Show "+1" badge if the listing has more than one type */}
          {isMultiType && (
            <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-gray-900/90 text-white shadow-sm backdrop-blur-md">
              + {type.length - 1}
            </span>
          )}
        </div>

        {/* "RENTED" banner with time remaining */}
        {isRented && (
          <div className="absolute inset-x-0 bottom-0 bg-gray-900/90 backdrop-blur-sm text-white py-2 text-center font-bold uppercase text-[10px] tracking-widest animate-pulse">
            {timeLeft || 'RENTED'}
          </div>
        )}

        {/* "Re-list Now" overlay for expired items (owner only) */}
        {isExpired && isOwner && (
          <div className="absolute inset-0 bg-gray-900/70 backdrop-blur-sm flex flex-col items-center justify-center p-4">
            <span className="text-white font-bold uppercase mb-4 tracking-tight">Rental Ended</span>
            <button
              onClick={handleRelist}
              className="btn-neo-primary px-4 py-2 text-xs font-bold shadow-md hover:scale-105"
            >
              Re-list Now
            </button>
          </div>
        )}
      </div>

      {/* Text content */}
      <div className="flex-1">
        <div className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">
          {category} &bull; {condition}
        </div>
        <h3 className="text-lg font-bold mb-2 leading-tight text-gray-900 dark:text-white group-hover:text-accent-teal dark:group-hover:text-accent-cyan transition-colors line-clamp-2">
          {title}
        </h3>
      </div>

      {/* Price, views, wishlist button, seller name, distance */}
      <div className="mt-4 flex flex-col pt-4 border-t border-gray-100 dark:border-darkBorder">
        <div className="flex items-end justify-between mb-2">
          {/* Price section */}
          <div className="flex flex-col gap-1">
            {type?.includes('sell') && (
              <span className="text-lg font-bold tracking-tight text-gray-900 dark:text-white leading-none">
                ₹{price.toLocaleString()}
                <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase ml-1">Sell</span>
              </span>
            )}
            {type?.includes('rent') && (
              <span className="text-lg font-bold tracking-tight text-accent-teal leading-none">
                ₹{(rentPrice || price).toLocaleString()}
                <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase ml-1">Rent/Day</span>
              </span>
            )}
            {!type?.includes('sell') && !type?.includes('rent') && (
              <span className="text-lg font-bold tracking-tight text-gray-900 dark:text-white">
                Trade Only
              </span>
            )}
          </div>

          {/* Views count and wishlist heart button */}
          <div className="flex gap-2 items-center">
            <span className="text-xs font-medium text-gray-400 dark:text-gray-500 flex items-center gap-1">
              <span className="text-[10px]">👁</span> {views || 0}
            </span>
            <button
              onClick={function (e) { e.stopPropagation(); }}
              className="w-8 h-8 rounded-full border border-gray-200 dark:border-darkBorder flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 dark:hover:border-red-500/30 transition-colors shadow-sm"
            >
              <Heart size={14} />
            </button>
          </div>
        </div>

        {/* Seller name and distance */}
        {seller && (
          <div className="mt-1 flex items-center justify-between">
            <div className="text-[10px] font-medium text-gray-400 dark:text-gray-500 truncate max-w-[60%]">
              By {seller.name || 'Unknown'}
            </div>

            {/* Show distance only if we have both the listing's location and the user's location */}
            {itemLocation?.coordinates && userLocation && (
              <div className="flex items-center gap-1 text-[10px] font-bold text-accent-teal uppercase italic">
                <MapPin size={10} />
                {formatDistance(calculateDistance(
                  userLocation.lat,
                  userLocation.lng,
                  itemLocation.coordinates[1], // latitude (index 1 in GeoJSON)
                  itemLocation.coordinates[0]  // longitude (index 0 in GeoJSON)
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
