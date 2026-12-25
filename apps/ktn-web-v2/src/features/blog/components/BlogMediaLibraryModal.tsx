import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { KtnBlogMediaItem } from '@/types/ktn.types';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';

interface BlogMediaLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onSelect?: (item: KtnBlogMediaItem) => void;
}

export const BlogMediaLibraryModal: React.FC<BlogMediaLibraryModalProps> = ({
  open,
  onClose,
  onSelect,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<KtnBlogMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [q, setQ] = useState('');
  const [editingAltId, setEditingAltId] = useState<string | null>(null);
  const [editingAltValue, setEditingAltValue] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fetchMedia = async (query = q) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await ktnApi.listBlogMedia(query.trim() || undefined);
      setItems(Array.isArray(res?.media) ? res.media : []);
    } catch {
      setItems([]);
      setErrorMsg('Chưa tải được kho ảnh lúc này. Vui lòng thử lại sau ít phút.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void fetchMedia('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploading(true);
    setErrorMsg('');
    try {
      for (const f of Array.from(files)) {
        await ktnApi.uploadBlogImage(f, f.name.replace(/\.[^/.]+$/, ''));
      }
      await fetchMedia('');
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể tải ảnh lên.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveAlt = async (id: string) => {
    try {
      await ktnApi.updateBlogMedia(id, { altText: editingAltValue.trim() });
      setItems((prev) =>
        prev.map((m) => (m.id === id ? { ...m, altText: editingAltValue.trim() } : m))
      );
      setEditingAltId(null);
    } catch {
      setErrorMsg('Không thể cập nhật mô tả ảnh.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await ktnApi.deleteBlogMedia(id);
      setItems((prev) => prev.filter((m) => m.id !== id));
    } catch {
      setErrorMsg('Không thể xóa ảnh khỏi danh sách.');
    }
  };

  return (
    <div
      data-testid="blog-media-library-modal"
      className="fixed inset-0 z-[125] flex items-center justify-center bg-stone-900/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Kho ảnh trung tâm KTN"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div>
            <h2 className="text-base font-bold text-stone-900">Kho ảnh dùng chung</h2>
            <p className="text-xs text-stone-500">Tự động tối ưu dung lượng nhẹ (WebP) khi tải lên</p>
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

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-stone-200 bg-stone-50">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void fetchMedia(e.currentTarget.value);
              }}
              placeholder="Tìm tên ảnh hoặc mô tả..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-900 focus:outline-none focus:border-stone-400"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchMedia(q)}
              className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-700 cursor-pointer"
            >
              Tìm
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Tải ảnh mới
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.avif,.heic,.heif"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {errorMsg && (
            <p className="mb-3 text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">{errorMsg}</p>
          )}
          {loading ? (
            <div className="py-16 text-center text-xs text-stone-500 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-stone-400" />
              Đang tải kho ảnh...
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-xs text-stone-500 flex flex-col items-center gap-2">
              <ImageIcon className="w-8 h-8 text-stone-300" />
              Chưa có ảnh nào trong kho. Bấm "Tải ảnh mới" để thêm ảnh đầu tiên.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-stone-200 bg-white overflow-hidden flex flex-col"
                >
                  <div className="aspect-[16/10] bg-stone-100 overflow-hidden">
                    <img loading="lazy" decoding="async"
                      src={resolveUploadedMediaUrl(item.fileUrl)}
                      alt={item.altText || item.fileName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-stone-900 truncate" title={item.fileName}>
                        {item.fileName || 'Ảnh bài viết'}
                      </p>
                      {editingAltId === item.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={editingAltValue}
                            onChange={(e) => setEditingAltValue(e.target.value)}
                            placeholder="Mô tả ảnh (Alt SEO)"
                            className="flex-1 min-w-0 px-2 py-1 rounded border border-stone-300 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveAlt(item.id)}
                            className="p-1 rounded bg-stone-900 text-white cursor-pointer"
                            title="Lưu"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAltId(item.id);
                            setEditingAltValue(item.altText || '');
                          }}
                          className="text-left text-[11px] text-stone-500 hover:text-stone-900 truncate w-full cursor-pointer"
                        >
                          {item.altText ? item.altText : '+ Thêm mô tả ảnh (Alt)'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-stone-100">
                      {onSelect ? (
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(item);
                            onClose();
                          }}
                          className="flex-1 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Chọn ảnh
                        </button>
                      ) : (
                        <span className="text-[10px] text-stone-400">
                          {Math.max(1, Math.round((item.fileSize || 0) / 1024))} KB
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        title="Xóa ảnh khỏi kho"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
