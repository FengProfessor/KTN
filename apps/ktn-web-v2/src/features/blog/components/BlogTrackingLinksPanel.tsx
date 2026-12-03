import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { KtnTrackingLink } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';

interface BlogTrackingLinksPanelProps {
  open: boolean;
  onClose: () => void;
}

export const BlogTrackingLinksPanel: React.FC<BlogTrackingLinksPanelProps> = ({
  open,
  onClose,
}) => {
  const [links, setLinks] = useState<KtnTrackingLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [code, setCode] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('/tu-van');
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [label, setLabel] = useState('');

  const loadLinks = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await ktnApi.listTrackingLinks();
      setLinks(Array.isArray(res?.links) ? res.links : []);
    } catch {
      setErrorMsg('Chưa tải được danh sách link rút gọn lúc này. Vui lòng thử lại sau ít phút.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void loadLinks();
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destinationUrl.trim()) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await ktnApi.saveTrackingLink({
        code: code.trim() || undefined,
        destinationUrl: destinationUrl.trim(),
        utmSource: utmSource.trim(),
        utmMedium: utmSource === 'youtube' ? 'video' : utmSource === 'seeding' ? 'referral' : 'social',
        utmCampaign: utmCampaign.trim(),
        label: label.trim() || code.trim() || destinationUrl.trim(),
      });
      setCode('');
      setLabel('');
      setUtmCampaign('');
      await loadLinks();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể lưu link rút gọn.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (linkCode: string) => {
    try {
      await ktnApi.deleteTrackingLink(linkCode);
      setLinks((prev) => prev.filter((l) => l.code !== linkCode));
    } catch {
      setErrorMsg('Không thể xóa link.');
    }
  };

  const copyUrl = (shortUrl: string, itemCode: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(shortUrl).catch(() => {});
    }
    setCopiedCode(itemCode);
    setTimeout(() => setCopiedCode(''), 1800);
  };

  return (
    <div
      data-testid="blog-tracking-links-panel"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-900/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Quản lý link rút gọn dò nguồn khách"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-red-700" />
            <div>
              <h2 className="text-base font-bold text-stone-900">Quản lý Link /go/ dò traffic toàn trang</h2>
              <p className="text-xs text-stone-500">Tạo link gọn cho trang chủ, tư vấn, gia sư K12, bài viết và theo dõi số lượt bấm thực</p>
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
          {/* Form tạo link /go/ mới */}
          <form onSubmit={handleSave} className="p-3.5 rounded-xl border border-stone-200 bg-stone-50 space-y-3">
            <div className="text-xs font-bold text-stone-900">Tạo link rút gọn mới</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Đuôi /go/ (vd: hoc-thu-fb)"
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              />
              <input
                type="text"
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                placeholder="Đích đến (vd: /tu-van hoặc /blog/...)"
                required
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              />
              <select
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              >
                <option value="facebook">Nguồn: Facebook</option>
                <option value="zalo">Nguồn: Zalo</option>
                <option value="tiktok">Nguồn: TikTok</option>
                <option value="youtube">Nguồn: YouTube</option>
                <option value="seeding">Nguồn: CTV / Seeding</option>
                <option value="qr_offline">Nguồn: Mã QR tờ rơi</option>
              </select>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                placeholder="Chiến dịch (vd: khai-giang)"
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ghi chú dễ nhớ (tuỳ chọn)"
                className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Tạo link ngay
              </button>
            </div>
          </form>

          {errorMsg && (
            <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">{errorMsg}</p>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-stone-500">Đang tải danh sách link...</div>
          ) : links.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-500">Chưa có link rút gọn nào.</div>
          ) : (
            <div className="overflow-x-auto border border-stone-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="px-3 py-2 font-bold">Link rút gọn</th>
                    <th className="px-3 py-2 font-bold">Đích đến</th>
                    <th className="px-3 py-2 font-bold">Nguồn / Đợt</th>
                    <th className="px-3 py-2 font-bold text-right">Lượt bấm</th>
                    <th className="px-3 py-2 font-bold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {links.map((item) => {
                    const shortUrl = item.shortUrl || `https://khongtunhi.com/go/${item.code}`;
                    return (
                      <tr key={item.code} className="hover:bg-stone-50/70">
                        <td className="px-3 py-2">
                          <div className="font-mono font-bold text-stone-900">/go/{item.code}</div>
                          {item.label && <div className="text-[11px] text-stone-500 truncate max-w-[200px]">{item.label}</div>}
                        </td>
                        <td className="px-3 py-2 text-stone-700 max-w-[220px] truncate">{item.destinationUrl}</td>
                        <td className="px-3 py-2 text-stone-600">
                          {item.utmSource || 'trực tiếp'}
                          {item.utmCampaign ? ` · ${item.utmCampaign}` : ''}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-stone-900">{item.clickCount}</td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => copyUrl(shortUrl, item.code)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone-200 bg-white hover:bg-stone-100 text-[11px] font-semibold cursor-pointer"
                            >
                              {copiedCode === item.code ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              {copiedCode === item.code ? 'Đã chép' : 'Chép'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(item.code)}
                              className="p-1.5 rounded text-stone-400 hover:text-red-700 cursor-pointer"
                              title="Xóa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
