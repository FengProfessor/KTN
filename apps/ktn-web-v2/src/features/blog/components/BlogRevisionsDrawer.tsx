import React, { useEffect, useState } from 'react';
import { History, Loader2, RotateCcw, X } from 'lucide-react';
import type { KtnBlogPost, KtnBlogRevisionItem } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';

interface BlogRevisionsDrawerProps {
  open: boolean;
  postId?: string;
  onClose: () => void;
  onRestored: (post: KtnBlogPost) => void;
}

export const BlogRevisionsDrawer: React.FC<BlogRevisionsDrawerProps> = ({
  open,
  postId,
  onClose,
  onRestored,
}) => {
  const [revisions, setRevisions] = useState<KtnBlogRevisionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open || !postId) return;
    setLoading(true);
    setErrorMsg('');
    ktnApi
      .listBlogRevisions(postId)
      .then((res) => setRevisions(Array.isArray(res?.revisions) ? res.revisions : []))
      .catch(() => setErrorMsg('Không thể tải lịch sử chỉnh sửa.'))
      .finally(() => setLoading(false));
  }, [open, postId]);

  if (!open) return null;

  const handleRestore = async (rev: KtnBlogRevisionItem) => {
    if (!postId) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Khôi phục lại phiên bản v${rev.versionNum}? Hệ thống vẫn tự lưu bản hiện tại trước khi khôi phục.`)
    ) {
      return;
    }
    setRestoringId(rev.id);
    setErrorMsg('');
    try {
      const res = await ktnApi.restoreBlogRevision(postId, rev.id);
      if (res?.ok && res.post) {
        onRestored(res.post);
        onClose();
      }
    } catch {
      setErrorMsg('Không thể khôi phục phiên bản này.');
    } finally {
      setRestoringId('');
    }
  };

  return (
    <div
      data-testid="blog-revisions-drawer"
      className="fixed inset-0 z-[125] flex justify-end bg-stone-900/50"
      role="dialog"
      aria-modal="true"
      aria-label="Lịch sử phiên bản bài viết"
    >
      <div className="w-full max-w-md h-full bg-white border-l border-stone-200 flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-stone-700" />
            <h2 className="text-sm font-bold text-stone-900">Lịch sử lưu bài</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errorMsg}</p>
          )}
          {loading ? (
            <div className="py-12 text-center text-xs text-stone-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-stone-400" />
              Đang tải các bản đã lưu...
            </div>
          ) : revisions.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500">
              Chưa có bản lưu cũ nào. Mỗi khi bạn bấm Lưu hoặc Sửa bài, hệ thống tự động giữ lại bản trước đó.
            </div>
          ) : (
            revisions.map((rev) => (
              <div
                key={rev.id}
                className="p-3 rounded-xl border border-stone-200 bg-white space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-900">
                    Bản v{rev.versionNum} {rev.note ? `· ${rev.note}` : ''}
                  </span>
                  <span className="text-[11px] text-stone-500">
                    {rev.createdAt ? new Date(rev.createdAt).toLocaleString('vi-VN') : ''}
                  </span>
                </div>
                <p className="text-xs text-stone-700 truncate">{rev.title}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-stone-500">
                    {rev.savedBy || 'Ban biên tập'} · {rev.renderMode === 'scoped_html' ? 'HTML riêng' : 'Chuẩn KTN'}
                  </span>
                  <button
                    type="button"
                    disabled={restoringId === rev.id}
                    onClick={() => void handleRestore(rev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-100 text-[11px] font-bold text-stone-800 cursor-pointer disabled:opacity-50"
                  >
                    {restoringId === rev.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3 h-3" />
                    )}
                    Khôi phục
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
