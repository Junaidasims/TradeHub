// geo.js — Helper functions for calculating and displaying distances.
// Used to show "2.1 km away" on listing cards and detail pages.
// No external library — just basic math.

// ---------------------------------------------------------
// calculateDistance — returns the distance in kilometres between two GPS points.
//
// Uses the Haversine formula, which calculates the straight-line distance
// between two points on the surface of the Earth (accounting for its curvature).
//
// Parameters:
//   lat1, lon1 — latitude and longitude of point 1 (the user's location)
//   lat2, lon2 — latitude and longitude of point 2 (the listing's location)
// ---------------------------------------------------------
export function calculateDistance(lat1, lon1, lat2, lon2) {
  // If any coordinate is missing, we can't calculate — return null
  if (!lat1 || !lon1 || !lat2 || !lon2) {
    return null;
  }

  const R = 6371; // Earth's radius in kilometres

  // Convert the difference in degrees to radians
  // (Math.sin and Math.cos need radians, not degrees)
  const dLat = degreesToRadians(lat2 - lat1);
  const dLon = degreesToRadians(lon2 - lon1);

  // Haversine formula
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(degreesToRadians(lat1)) * Math.cos(degreesToRadians(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const distanceInKm = R * c;
  return distanceInKm;
}

// Helper: converts degrees to radians
function degreesToRadians(degrees) {
  return degrees * (Math.PI / 180);
}

// ---------------------------------------------------------
// formatDistance — turns a raw kilometre number into a readable string.
//
// Examples:
//   0.35  → "350m away"
//   2.1   → "2.1 km away"
//   null  → "" (empty string — nothing to show)
// ---------------------------------------------------------
export function formatDistance(km) {
  if (km === null || km === undefined) {
    return '';
  }

  if (km < 1) {
    // Less than 1 km — show in metres
    const metres = Math.round(km * 1000);
    return metres + 'm away';
  }

  // 1 km or more — show in km with 1 decimal place
  return km.toFixed(1) + ' km away';
}
