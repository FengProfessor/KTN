import React, { useEffect, useState } from 'react';
import { BookOpen, Sparkles, Copy, Check, X } from 'lucide-react';
import { AI_PROMPT_TEMPLATES } from '../blogConstants';
import { useUiStore } from '@/stores/useUiStore';

interface WriterGuideAndPromptsDrawerProps {
  open: boolean;
  initialTopic?: string;
  initialKeyword?: string;
  onSyncMeta?: (meta: { title?: string; focusKeyword?: string }) => void;
  onClose: () => void;
}

export const WriterGuideAndPromptsDrawer: React.FC<WriterGuideAndPromptsDrawerProps> = ({
  open,
  initialTopic = '',
  initialKeyword = '',
  onSyncMeta,
  onClose,
}) => {
  const addToast = useUiStore((s) => s.addToast);
  const [tab, setTab] = useState<'prompts' | 'guide'>('prompts');
  const [topic, setTopic] = useState(initialTopic);
  const [keyword, setKeyword] = useState(initialKeyword);
  const [audience, setAudience] = useState('Phụ huynh có con 5–15 tuổi');
  const [notes, setNotes] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialTopic) setTopic(initialTopic);
    if (initialKeyword) setKeyword(initialKeyword);
  }, [open, initialTopic, initialKeyword]);

  if (!open) return null;

  const handleCopyPrompt = async (id: string, promptText: string) => {
    if (onSyncMeta && (topic.trim() || keyword.trim())) {
      onSyncMeta({
        title: !initialTopic.trim() && topic.trim() ? topic.trim() : undefined,
        focusKeyword: !initialKeyword.trim() && keyword.trim() ? keyword.trim() : undefined,
      });
    }
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedId(id);
      addToast({
        title: 'Đã sao chép câu lệnh! Hãy dán sang ChatGPT/Gemini, rồi copy kết quả về nút "Dán bài có sẵn".',
        variant: 'success',
      });
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      addToast({ title: 'Hãy bôi đen đoạn câu lệnh bên dưới để sao chép nhé.', variant: 'warning' });
    }
  };

  return (
    <div
      data-testid="writer-guide-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn & Mẫu câu lệnh AI viết bài"
    >
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-gray-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-gray-900">
                Hướng dẫn viết bài &amp; Mẫu câu lệnh AI
              </h2>
              <p className="text-[11px] text-gray-500">
                Điền chủ đề, sao chép 1 chạm rồi dán bài về lại trang viết
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-gray-200 bg-white px-4 py-2">
          <button
            type="button"
            onClick={() => setTab('prompts')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
              tab === 'prompts'
                ? 'bg-gray-900 text-white'
                : 'border border-gray-200 bg-white text-gray-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Mẫu câu lệnh AI ({AI_PROMPT_TEMPLATES.length} mẫu)
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
              tab === 'guide'
                ? 'bg-gray-900 text-white'
                : 'border border-gray-200 bg-white text-gray-700'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Quy trình 5 bước dễ nhớ
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'prompts' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-gray-900">
                    Nhập nhanh 3–4 ô dưới đây — cả {AI_PROMPT_TEMPLATES.length} câu lệnh sẽ tự điền sẵn cho bạn:
                  </p>
                  {onSyncMeta && (topic.trim() || keyword.trim()) && (
                    <button
                      type="button"
                      data-testid="drawer-sync-meta-btn"
                      onClick={() => {
                        onSyncMeta({
                          title: topic.trim() || undefined,
                          focusKeyword: keyword.trim() || undefined,
                        });
                        addToast({ title: 'Đã cập nhật chủ đề & từ khóa vào bài viết.', variant: 'success' });
                      }}
                      className="text-[11px] font-bold text-red-700 underline hover:text-red-800"
                    >
                      Đưa sang bài viết
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Chủ đề (VD: Lộ trình học YCT cho bé 7 tuổi)"
                    className="min-h-[38px] rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="Từ khóa chính (VD: học tiếng trung YCT)"
                    className="min-h-[38px] rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    placeholder="Người đọc (VD: Phụ huynh tiểu học)"
                    className="min-h-[38px] rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ghi chú thực tế / câu chuyện lớp học hoặc bài Facebook gốc (không bắt buộc — giúp bài có chất thật của cô giáo)"
                    className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-xs text-gray-900 focus:border-gray-900 focus:outline-none sm:col-span-2"
                  />
                </div>
              </div>

              {AI_PROMPT_TEMPLATES.map((tpl) => {
                const text = tpl.buildPrompt({ topic, keyword, audience, notes });
                const isCopied = copiedId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold text-stone-900">{tpl.title}</h3>
                        <p className="mt-0.5 text-[11px] text-stone-600">{tpl.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyPrompt(tpl.id, text)}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                      >
                        {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {isCopied ? 'Đã sao chép' : 'Sao chép câu lệnh'}
                      </button>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-semibold text-stone-600 hover:text-stone-900">
                        Xem nội dung câu lệnh
                      </summary>
                      <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-sans text-[11.5px] leading-relaxed text-stone-800">
                        {text}
                      </pre>
                    </details>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 text-xs leading-relaxed text-stone-700">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <h3 className="font-extrabold text-stone-900">Bước 1: Chọn khung mẫu bài viết</h3>
                <p className="mt-1">
                  Khi bấm <strong>Viết bài mới</strong>, chọn ngay 1 trong 5 khung gợi ý sẵn (Bài tặng file 0đ, Lộ trình trẻ em, Từ vựng, Gia sư lớp 1–12, Chia sẻ câu chuyện) hoặc viết trực tiếp ngay.
                </p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <h3 className="font-extrabold text-stone-900">Bước 2: Soạn bài hoặc dùng nút "Dán bài"</h3>
                <p className="mt-1">
                  Khi viết bằng ChatGPT, Gemini, Word hoặc Google Docs, copy toàn bộ bài rồi bấm nút <strong>Dán bài</strong> trên đầu trang → bấm <strong>Điền vào bài</strong> để hệ thống tự điền Tiêu đề, Từ khóa, Mô tả Google, Tóm tắt nhanh, Góc chuyên gia và Hỏi – Đáp.
                </p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <h3 className="font-extrabold text-stone-900">Bước 3: Thêm ảnh bìa &amp; mô tả ảnh</h3>
                <p className="mt-1">
                  Ưu tiên ảnh thật của lớp học, giáo trình hoặc học viên (hình ngang, rõ nét). Luôn điền dòng <strong>Mô tả ảnh</strong> ngắn gọn để Google nhận diện đúng chủ đề bài viết.
                </p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <h3 className="font-extrabold text-stone-900">Bước 4: Rà mục "Kiểm tra bài" bên phải</h3>
                <p className="mt-1">
                  Nhìn bảng <strong>Kiểm tra bài</strong> — cố gắng đạt từ <strong>80/100</strong> trở lên (tiêu đề gọn, đủ 2 đề mục lớn, trên 600 từ, có liên kết về khóa học/tư vấn, và thêm 2–3 câu Hỏi – Đáp cuối bài).
                </p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <h3 className="font-extrabold text-stone-900">Bước 5: Xem trước &amp; Gửi duyệt</h3>
                <p className="mt-1">
                  Bấm nút <strong>Xem trước</strong> để ngắm thử bài trên điện thoại và máy tính. Khi ưng ý, bấm <strong>Gửi duyệt</strong> (hoặc <strong>Đăng bài</strong> nếu bạn là Quản lý).
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
