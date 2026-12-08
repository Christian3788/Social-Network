import { useState, type FormEvent } from 'react';
import { Heart, Image as ImageIcon, MessageSquare, Send, X } from 'lucide-react';
import { apiRequest, formatRelativeTime, isSafeMediaUrl } from '../lib/api';
import type { CommentItem, PostItem } from '../types';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: PostItem;
  onOpenProfile: (userId: string) => void;
  onPostUpdated: (updated: PostItem) => void;
  hidePrivacyLabel?: boolean;
}

const PRIVACY_LABELS: Record<string, string> = {
  public: 'Public',
  almost_private: 'Followers only',
  private: 'Selected followers',
};

export function PostCard({
  post,
  onOpenProfile,
  onPostUpdated,
  hidePrivacyLabel = false,
}: PostCardProps) {
  const [showComments, setShowComments] = useState(post.comments.length > 0 && post.comments.length <= 2);
  const [commentText, setCommentText] = useState('');
  const [commentImage, setCommentImage] = useState<File | null>(null);
  const [commentPreview, setCommentPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [imageBroken, setImageBroken] = useState(false);

  async function handleToggleLike() {
    try {
      const res = await apiRequest<{ liked_by_me: boolean; likes_count: number }>(
        `/api/posts/${post.id}/like`,
        { method: 'POST' }
      );
      onPostUpdated({
        ...post,
        liked_by_me: res.liked_by_me,
        likes_count: res.likes_count,
      });
    } catch {
      // ignore
    }
  }

  function handleSelectCommentImage(file: File | null) {
    setCommentImage(file);
    if (!file) {
      setCommentPreview('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCommentPreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!commentText.trim() && !commentImage) return;
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('content', commentText.trim());
      if (commentImage) fd.append('image', commentImage);

      const data = await apiRequest<{ comment: CommentItem }>(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        body: fd,
      });

      onPostUpdated({
        ...post,
        comments: [...post.comments, data.comment],
        comments_count: post.comments_count + 1,
      });
      setCommentText('');
      setCommentImage(null);
      setCommentPreview('');
      setShowComments(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
      <div className="p-5">
        {/* Author header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onOpenProfile(post.user_id)}
              className="shrink-0"
            >
              <Avatar
                src={post.avatar}
                firstName={post.first_name}
                lastName={post.last_name}
                size="md"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenProfile(post.user_id)}
                  className="font-display text-sm font-semibold text-neutral-950 hover:underline truncate"
                >
                  {post.first_name} {post.last_name}
                </button>
                {post.nickname && (
                  <span className="text-xs text-neutral-500 truncate">@{post.nickname}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-neutral-500 mt-0.5">
                <span className="font-mono tabular-nums">{formatRelativeTime(post.created_at)}</span>
                {!hidePrivacyLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{PRIVACY_LABELS[post.privacy] || 'Public'}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Post body */}
        {post.content && (
          <p className="mt-4 text-[15px] leading-relaxed text-neutral-800 whitespace-pre-wrap break-words">
            {post.content}
          </p>
        )}

        {/* Post image/GIF */}
        {isSafeMediaUrl(post.image) && !imageBroken && (
          <div className="mt-4 rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100">
            <img
              src={post.image}
              alt={`Attachment shared by ${post.first_name} ${post.last_name}`}
              referrerPolicy="no-referrer"
              onError={() => setImageBroken(true)}
              className="w-full max-h-[460px] object-cover"
            />
          </div>
        )}

        {/* Action row */}
        <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center gap-6">
          <button
            type="button"
            onClick={() => void handleToggleLike()}
            className={`flex items-center gap-1.5 text-sm font-medium transition-colors ${
              post.liked_by_me ? 'text-rose-600' : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Heart className={`w-4 h-4 ${post.liked_by_me ? 'fill-current' : ''}`} />
            <span className="font-mono text-xs tabular-nums">{post.likes_count}</span>
            <span className="text-xs">Like</span>
          </button>

          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className="flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-950 transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="font-mono text-xs tabular-nums">{post.comments_count}</span>
            <span className="text-xs">Comments</span>
          </button>
        </div>
      </div>

      {/* Comments panel */}
      {showComments && (
        <div className="bg-neutral-50/70 border-t border-neutral-200 px-5 py-4 space-y-4">
          {post.comments.length > 0 && (
            <div className="space-y-3.5">
              {post.comments.map((c) => (
                <div key={c.id} className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(c.user_id)}
                    className="shrink-0 mt-0.5"
                  >
                    <Avatar
                      src={c.avatar}
                      firstName={c.first_name}
                      lastName={c.last_name}
                      size="xs"
                    />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(c.user_id)}
                        className="text-xs font-semibold text-neutral-900 hover:underline"
                      >
                        {c.first_name} {c.last_name}
                      </button>
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                        {formatRelativeTime(c.created_at)}
                      </span>
                    </div>
                    {c.content && (
                      <p className="text-sm text-neutral-700 mt-0.5 break-words whitespace-pre-wrap">
                        {c.content}
                      </p>
                    )}
                    {isSafeMediaUrl(c.image) && (
                      <img
                        src={c.image}
                        alt={`Comment attachment by ${c.first_name}`}
                        referrerPolicy="no-referrer"
                        className="mt-2 max-h-52 rounded-lg border border-neutral-200 object-cover"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}

          <form onSubmit={handleAddComment} className="space-y-2">
            {commentPreview && (
              <div className="relative inline-block">
                <img
                  src={commentPreview}
                  alt="Comment upload preview"
                  className="h-20 rounded-md border border-neutral-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleSelectCommentImage(null)}
                  aria-label="Remove image"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-neutral-900 text-white flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
              <label
                title="Attach JPEG, PNG, or GIF"
                className="h-9 w-9 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <ImageIcon className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/gif"
                  className="hidden"
                  onChange={(e) => handleSelectCommentImage(e.target.files?.[0] || null)}
                />
              </label>
              <button
                type="submit"
                disabled={submitting || (!commentText.trim() && !commentImage)}
                aria-label="Send comment"
                className="h-9 px-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
