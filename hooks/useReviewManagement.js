import { useState, useRef } from 'react';
import { Alert } from 'react-native';
import { fetchReviews, postReview, updateReview, deleteReview } from '../services/api';
import { getCurrentUsername } from '../utils/userStorage';
import { REVIEW_COOLDOWN_MS } from '../constants/items';
import { isOwnEntry } from '../utils/ownership';
import { decodeHtmlEntities } from '../utils/htmlDecode';

export const useReviewManagement = (itemId, syncReviewCount) => {
  const [reviews, setReviews] = useState([]);
  const [newReview, setNewReview] = useState('');
  const [isPostingReview, setIsPostingReview] = useState(false);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [editingReviewKey, setEditingReviewKey] = useState(null);
  const [editingReviewText, setEditingReviewText] = useState('');

  // Throttle refs — prevent double-submit / rapid-fire
  const lastPostAtRef = useRef(0);
  const deletingRef = useRef(false);

  const getReviewKey = (review, index) => {
    if (review?._id?.$oid) return review._id.$oid;
    if (review?._id) return String(review._id);
    return String(index);
  };

  const getReviewId = (review) => {
    if (review?._id?.$oid) return review._id.$oid;
    if (review?._id) return String(review._id);
    return null;
  };

  const fetchReviewsAndLikes = async (currentUid) => {
    try {
      setIsLoadingReviews(true);
      
      const [reviewsResult] = await Promise.all([
        fetchReviews(itemId, currentUid),
      ]);

      const fetchedReviews = reviewsResult.reviews || [];

      fetchedReviews.sort((a, b) => {
        const aOwn = isOwnEntry(a, currentUid);
        const bOwn = isOwnEntry(b, currentUid);
        if (aOwn && !bOwn) return -1;
        if (bOwn && !aOwn) return 1;
        // Newest first by date+time
        const dateA = `${a?.date || ''}T${a?.time || ''}`;
        const dateB = `${b?.date || ''}T${b?.time || ''}`;
        return dateB.localeCompare(dateA);
      });

      setReviews(fetchedReviews);
    } catch (error) {
      console.error('Failed to fetch reviews', error);
      setReviews([]);
    } finally {
      setIsLoadingReviews(false);
    }
  };

  const handlePostReview = async (currentUid, item_oid) => {
    const reviewText = newReview.trim();
    if (!reviewText) return;

    if (!currentUid) {
      Alert.alert('Error', 'User not authenticated');
      return;
    }

    // Cooldown — prevent rapid double-submits
    const elapsed = Date.now() - lastPostAtRef.current;
    if (elapsed < REVIEW_COOLDOWN_MS) return;

    try {
      setIsPostingReview(true);
      lastPostAtRef.current = Date.now();
      const username = await getCurrentUsername();
      
      const payload = {
        item_id: String(itemId),
        user: username,
        content: reviewText,
        date: new Date().toISOString().slice(0, 10),
        time: new Date().toTimeString().slice(0, 8),
        uid: currentUid,
      };

      const result = await postReview(payload);
      const postedReview = result?.review || {
        _id: Date.now().toString(),
        user: username,
        content: reviewText,
        date: payload.date,
        time: payload.time,
        uid: currentUid,
      };
      setReviews((prev) => [postedReview, ...prev]);
      setNewReview('');
      // Sync +1 review count across all contexts
      if (syncReviewCount) syncReviewCount(1);
    } catch (error) {
      console.error('Failed to post review', error);
      Alert.alert('Error', 'Failed to post review. Please try again.');
    } finally {
      setIsPostingReview(false);
    }
  };

  const startEditingReview = (review, index) => {
    const key = getReviewKey(review, index);
    setEditingReviewKey(key);
    setEditingReviewText(decodeHtmlEntities(review?.content) || '');
  };

  const cancelEditingReview = () => {
    setEditingReviewKey(null);
    setEditingReviewText('');
  };

  const saveEditingReview = async (index, currentUid) => {
    const updatedText = editingReviewText.trim();
    if (!updatedText) return;

    const reviewToUpdate = reviews[index];
    const reviewId = getReviewId(reviewToUpdate);

    if (reviewId) {
      try {
        const payload = {
          review_id: reviewId,
          uid: currentUid,
          content: updatedText,
          date: new Date().toISOString().slice(0, 10),
          time: new Date().toTimeString().slice(0, 8),
        };

        const result = await updateReview(payload);
        const updatedReview = result?.review;

        setReviews((prev) =>
          prev.map((review, i) =>
            i === index ? { ...review, ...updatedReview } : review
          )
        );
      } catch (error) {
        console.error('Failed to update review', error);
        Alert.alert('Error', 'Failed to update review. Please try again.');
        return;
      }
    } else {
      setReviews((prev) =>
        prev.map((review, i) =>
          i === index ? { ...review, content: updatedText } : review
        )
      );
    }

    setEditingReviewKey(null);
    setEditingReviewText('');
  };

  const confirmDeleteReview = (review, index, currentUid) => {
    Alert.alert(
      'Delete Review',
      'Are you sure you want to delete your review? This action cannot be undone.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const reviewId = getReviewId(review);

            if (!reviewId) {
              console.error('Review ID missing');
              return;
            }
            if (!currentUid) {
              console.error('User ID missing');
              Alert.alert('Error', 'User not authenticated.');
              return;
            }

            // Guard against double-fire
            if (deletingRef.current) return;
            deletingRef.current = true;

            try {
              await deleteReview(reviewId, currentUid);
              setReviews((prev) => prev.filter((_, i) => i !== index));
              // Sync -1 review count across all contexts
              if (syncReviewCount) syncReviewCount(-1);
            } catch (error) {
              console.error('Failed to delete review', error);
              Alert.alert('Error', 'Failed to delete review. Please try again.');
            } finally {
              deletingRef.current = false;
            }
          },
        },
      ]
    );
  };

  const hasUserReview = (currentUid) => {
    return reviews.some((review) => isOwnEntry(review, currentUid));
  };

  return {
    reviews,
    setReviews,
    newReview,
    setNewReview,
    isPostingReview,
    isLoadingReviews,
    editingReviewKey,
    editingReviewText,
    setEditingReviewText,
    getReviewKey,
    getReviewId,
    fetchReviewsAndLikes,
    handlePostReview,
    startEditingReview,
    cancelEditingReview,
    saveEditingReview,
    confirmDeleteReview,
    hasUserReview,
  };
};
