/**
 * Review API service
 */
import { buildUrl, apiPost } from './apiConfig';

const ENDPOINTS = {
  GET_REVIEWS: buildUrl('getReviews'),
  POST_REVIEW: buildUrl('postReview'),
  UPDATE_REVIEW: buildUrl('updateReview'),
  DELETE_REVIEW: buildUrl('deleteReview'),
  REPORT_REVIEW: buildUrl('reportReview'),
};

// In-memory cache: { [itemId]: { data, timestamp } }
const reviewsCache = new Map();
const REVIEWS_CACHE_TTL = 2 * 60 * 1000; // 2 minutes

/**
 * Send a change to a review. Clears the cache afterwards too: a list fetched
 * while the change was being saved would still have the old version.
 */
const changeReview = async (url, payload) => {
  reviewsCache.clear();
  try {
    return await apiPost(url, payload);
  } finally {
    reviewsCache.clear();
  }
};

/**
 * Fetch reviews for an item.
 * Results are cached in memory for 2 minutes.
 * @param {string} itemId - Item ID
 * @param {string} [uid] - This device's uid, used only to mark its own entries
 * @returns {Promise<Array>} Array of reviews
 */
export const fetchReviews = async (itemId, uid) => {
  const cached = reviewsCache.get(itemId);
  if (cached && cached.uid === uid && Date.now() - cached.timestamp < REVIEWS_CACHE_TTL) {
    return cached.data;
  }
  // POST so this device's uid travels in the body, not the (logged) URL. The
  // backend uses it only to mark which entries are ours (isOwn).
  const data = await apiPost(ENDPOINTS.GET_REVIEWS, { item_id: itemId, uid });
  reviewsCache.set(itemId, { data, uid, timestamp: Date.now() });
  return data;
};

/**
 * Post a new review
 * @param {Object} reviewData - Review data {item_id, uid, content, date, time, user}
 * @returns {Promise<Object>} Created review
 */
export const postReview = async (reviewData) => {
  // Convert item_id to item_oid for backend
  const payload = { ...reviewData };
  if (payload.item_id && !payload.item_oid) {
    payload.item_oid = payload.item_id;
    delete payload.item_id;
  }
  return changeReview(ENDPOINTS.POST_REVIEW, payload);
};

/**
 * Update an existing review
 * @param {Object} reviewData - Review data {review_id, uid, content, date, time}
 * @returns {Promise<Object>} Updated review
 */
export const updateReview = async (reviewData) => {
  return changeReview(ENDPOINTS.UPDATE_REVIEW, reviewData);
};

/**
 * Delete a review
 * @param {string} reviewId - Review ID
 * @param {string} uid - User ID
 * @returns {Promise<Object>} Deletion result
 */
export const deleteReview = async (reviewId, uid) => {
  return changeReview(ENDPOINTS.DELETE_REVIEW, { review_id: reviewId, uid });
};

/**
 * Report a review
 * @param {string} reviewId - Review ID
 * @param {string} uid - User ID, so one person's reports count once
 * @returns {Promise<Object>} Report result
 */
export const reportReview = async (reviewId, uid) => {
  return apiPost(ENDPOINTS.REPORT_REVIEW, { review_id: reviewId, uid });
};
