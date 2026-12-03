import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Loader2, Plus, Trash2, X } from 'lucide-react';
import type { KtnBlogPost, KtnBlogRedirectItem } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';

interface BlogRedirectsPanelProps {
  open: boolean;
  posts: KtnBlogPost[];
  onClose: () => void;
}

export const BlogRedirectsPanel: React.FC<BlogRedirectsPanelProps> = ({
  open,
  posts,
  onClose,
}) => {
  const [redirects, setRedirects] = useState<KtnBlogRedirectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [oldSlug, setOldSlug] = useState('');
  const [postId, setPostId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadRedirects = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await ktnApi.listBlogRedirects();
      setRedirects(Array.isArray(res?.redirects) ? res.redirects : []);
    } catch {
      setErrorMsg('Không thể tải danh sách chuyển hướng 301.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadRedirects();
      if (!postId && posts[0]?.id) setPostId(posts[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldSlug.trim() || !postId) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await ktnApi.saveBlogRedirect({
        oldSlug: oldSlug.trim().replace(/^\/?blog\//i, ''),
        postId,
      });
      setOldSlug('');
      await loadRedirects();
    } catch {
      setErrorMsg('Không thể lưu chuyển hướng 301.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (slugToDelete: string) => {
    try {
      await ktnApi.deleteBlogRedirect(slugToDelete);
      setRedirects((prev) => prev.filter((r) => r.oldSlug !== slugToDelete));
    } catch {
      setErrorMsg('Không thể xóa chuyển hướng.');
    }
  };

  return (
    <div
      data-testid="blog-redirects-panel"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-900/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Quản lý chuyển hướng link cũ 301"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-stone-700" />
            <div>
              <h2 className="text-base font-bold text-stone-900">Chuyển hướng link cũ (301 SEO)</h2>
              <p className="text-xs text-stone-500">Giữ thứ hạng Google khi bạn đổi đường dẫn hoặc gộp bài viết cũ</p>
            </div>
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

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <form onSubmit={handleAdd} className="p-3 rounded-xl border border-stone-200 bg-stone-50 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={oldSlug}
                onChange={(e) => setOldSlug(e.target.value)}
                placeholder="Đuôi URL cũ (vd: bai-viet-cu)"
                required
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              />
              <select
                value={postId}
                onChange={(e) => setPostId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              >
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    → {p.title} (/blog/{p.slug})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving || !postId}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Thêm chuyển hướng 301
            </button>
          </form>

          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errorMsg}</p>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-stone-500">Đang tải...</div>
          ) : redirects.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-500">Chưa có đường dẫn cũ nào cần chuyển hướng.</div>
          ) : (
            <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              {redirects.map((r) => (
                <div key={r.oldSlug} className="flex items-center justify-between gap-2 px-3 py-2.5 bg-white text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-stone-900">/blog/{r.oldSlug}</div>
                    <div className="text-[11px] text-stone-500 truncate">
                      Chuyển tới: {r.targetTitle || r.targetSlug || r.postId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(r.oldSlug)}
                    className="p-1.5 rounded text-stone-400 hover:text-red-700 cursor-pointer shrink-0"
                    title="Xóa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
