import { useEffect, useState, type FormEvent } from "react";
import type { LeadSubmitResult } from "../hooks/useLiveSession";
import type { AudienceMode, LeadPreviewPayload } from "../types/live";
import { hasVisibleText, stripInvisibleEdges } from "../utils/text";

const VN_PHONE_RE = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/;

interface LeadDrawerProps {
  isOpen: boolean;
  audienceMode: AudienceMode;
  onClose: () => void;
  onSubmitLead: (payload: LeadPreviewPayload) => Promise<LeadSubmitResult>;
}

export function LeadDrawer({ isOpen, audienceMode, onClose, onSubmitLead }: LeadDrawerProps) {
  const isAdult = audienceMode === "adult";
  const defaultAgeForAudience = isAdult ? "Người đi làm (1 kèm 1)" : "Tiểu học (7–11 tuổi)";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [childAge, setChildAge] = useState(defaultAgeForAudience);
  const [ageManuallyChanged, setAgeManuallyChanged] = useState(false);
  const [summary, setSummary] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!ageManuallyChanged) {
      setChildAge(defaultAgeForAudience);
    }
  }, [defaultAgeForAudience, ageManuallyChanged]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = stripInvisibleEdges(name);
    const cleanedPhone = phone.replace(/[\s.()\u2010-\u2015\u2212\u2043-]/g, "");
    if (!cleanedName || !hasVisibleText(cleanedName) || !VN_PHONE_RE.test(cleanedPhone)) {
      setFeedback({
        ok: false,
        text: "Số điện thoại Việt Nam không hợp lệ hoặc thiếu họ tên. Vui lòng nhập số di động Việt Nam (VD: 0912345678).",
      });
      return;
    }

    const cleanedSummary = stripInvisibleEdges(summary);
    setSubmitting(true);
    const result = await onSubmitLead({
      name: cleanedName,
      phone: cleanedPhone,
      childAge,
      source: isAdult ? "tiktok-live-adult" : "tiktok-live-parent",
      summary:
        (cleanedSummary && hasVisibleText(cleanedSummary) ? cleanedSummary : "") ||
        (isAdult ? "Tư vấn lộ trình tiếng Trung 1 kèm 1" : "Trải nghiệm 7 ngày & Webinar phụ huynh"),
    });
    setSubmitting(false);
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) {
      setName("");
      setPhone("");
      setSummary("");
      setAgeManuallyChanged(false);
      setChildAge(defaultAgeForAudience);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2">
      <div
        data-testid="lead-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Đăng ký học thử 7 ngày và Webinar"
        className="w-full max-w-[376px] max-h-[90dvh] overflow-y-auto rounded-2xl bg-ktn-paper text-ktn-ink border-2 border-ktn-crimson/30 shadow-2xl p-4"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-ktn-crimson/15">
          <h2 className="text-sm font-bold text-ktn-crimsonDark">
            {isAdult ? "Đăng ký lộ trình 1 kèm 1" : "Đăng ký trải nghiệm 7 ngày"}
          </h2>
          <button
            type="button"
            data-testid="lead-drawer-close"
            onClick={onClose}
            className="min-h-[38px] px-3 rounded-lg border border-ktn-ink/20 bg-white text-ktn-ink text-xs font-bold"
          >
            Đóng
          </button>
        </div>

        <p className="mt-2 text-xs text-ktn-muted leading-relaxed">
          {isAdult
            ? "Gửi thông tin trực tiếp trên trang web để nhận lịch học thử 1 kèm 1 phù hợp giờ đi làm."
            : "Gồm Pinyin, 214 Bộ thủ, 2–3 lần giáo viên chấm chữa trực tiếp và vé tham gia Webinar phụ huynh."}
        </p>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2.5">
          <div>
            <label htmlFor="lead-name" className="block text-xs font-semibold text-ktn-ink mb-1">
              Họ tên
            </label>
            <input
              id="lead-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAdult ? "VD: Trần Quang Hải" : "VD: Nguyễn Thu Hương"}
              className="w-full min-h-[40px] rounded-xl border border-ktn-ink/25 bg-white px-3 text-sm text-ktn-ink focus:outline-none focus:border-ktn-crimson"
            />
          </div>

          <div>
            <label htmlFor="lead-phone" className="block text-xs font-semibold text-ktn-ink mb-1">
              Số điện thoại
            </label>
            <input
              id="lead-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="VD: 0912345678"
              className="w-full min-h-[40px] rounded-xl border border-ktn-ink/25 bg-white px-3 text-sm text-ktn-ink focus:outline-none focus:border-ktn-crimson"
            />
          </div>

          <div>
            <label htmlFor="lead-age" className="block text-xs font-semibold text-ktn-ink mb-1">
              Nhóm học viên
            </label>
            <select
              id="lead-age"
              value={childAge}
              onChange={(e) => {
                setAgeManuallyChanged(true);
                setChildAge(e.target.value);
              }}
              className="w-full min-h-[40px] rounded-xl border border-ktn-ink/25 bg-white px-3 text-sm text-ktn-ink focus:outline-none focus:border-ktn-crimson"
            >
              <option value="Mầm non (5–6 tuổi)">Mầm non (5–6 tuổi)</option>
              <option value="Tiểu học (7–11 tuổi)">Tiểu học (7–11 tuổi)</option>
              <option value="Thiếu niên (12–18 tuổi)">Thiếu niên (12–18 tuổi)</option>
              <option value="Người đi làm (1 kèm 1)">Người đi làm (1 kèm 1)</option>
            </select>
          </div>

          <div>
            <label htmlFor="lead-summary" className="block text-xs font-semibold text-ktn-ink mb-1">
              Mục tiêu học
            </label>
            <input
              id="lead-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={isAdult ? "Giao tiếp công sở / Nhập hàng" : "Học thử 7 ngày & Webinar"}
              className="w-full min-h-[40px] rounded-xl border border-ktn-ink/25 bg-white px-3 text-sm text-ktn-ink focus:outline-none focus:border-ktn-crimson"
            />
          </div>

          <div
            data-testid="lead-feedback"
            aria-live="polite"
            className={`text-xs rounded-xl px-3 py-2 ${
              feedback
                ? feedback.ok
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-red-50 text-ktn-crimsonDark border border-red-200"
                : "bg-ktn-amberSoft text-ktn-ink border border-ktn-amber/30"
            }`}
          >
            {feedback
              ? feedback.text
              : "Tư vấn viên phản hồi qua trang web trong 5–15 phút (giờ làm việc)."}
          </div>

          <button
            type="submit"
            data-testid="lead-submit-btn"
            disabled={submitting}
            className="w-full min-h-[42px] rounded-xl bg-ktn-crimson hover:bg-ktn-crimsonDark disabled:opacity-60 text-white font-bold text-sm shadow"
          >
            {submitting ? "Đang gửi..." : "Xác nhận đăng ký"}
          </button>
        </form>
      </div>
    </div>
  );
}
