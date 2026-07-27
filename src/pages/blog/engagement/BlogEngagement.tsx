// BlogEngagement (Track C2) — the community layer mounted under the public
// post reader: interactive reactions row, comments, and a newsletter box.
//
// Composed as one unit so BlogPublicPage can wrap it in a single Suspense
// boundary (the 'blog-community' namespace is route-lazy; the boundary keeps
// the already-rendered article visible while this region hydrates).

import { useTranslation } from 'react-i18next';

import { NewsletterBox } from './NewsletterBox';
import { CommentsSection } from './CommentsSection';
import { ReactionsBar } from './ReactionsBar';

interface BlogEngagementProps {
  slug: string;
  likes: number;
  dislikes: number;
  commentCount?: number;
  /** Post uuid — enables the realtime comment channel (absent → polling only). */
  postId?: string | null;
  /** Bubbles the reader's reconciled like/dislike totals up to the page pill. */
  onReactionCountsChange?: (likes: number, dislikes: number) => void;
  /** Bubbles the reconciled comment total (headerCount) up to the page pill. */
  onCommentCountChange?: (count: number) => void;
}

export function BlogEngagement({
  slug,
  likes,
  dislikes,
  commentCount,
  postId,
  onReactionCountsChange,
  onCommentCountChange,
}: BlogEngagementProps) {
  // Touch the namespace here so the whole region suspends together (not once
  // per child) under the caller's Suspense boundary.
  useTranslation('blog-community');

  return (
    <>
      <div className="mx-auto mt-10 w-full max-w-[68ch] px-4">
        <ReactionsBar
          slug={slug}
          initialLikes={likes}
          initialDislikes={dislikes}
          onCountsChange={onReactionCountsChange}
        />
      </div>

      <CommentsSection
        slug={slug}
        totalCount={commentCount}
        postId={postId}
        onCommentCountChange={onCommentCountChange}
      />

      <div className="mx-auto mt-14 w-full max-w-[68ch] px-4">
        <NewsletterBox />
      </div>
    </>
  );
}

export default BlogEngagement;
