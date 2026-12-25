import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  X,
  Download,
} from 'lucide-react';
import type { KtnQuickPackLink } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';

interface QuickShareLinkModalProps {
  open: boolean;
  postId?: string;
  slug: string;
  title: string;
  onClose: () => void;
}

export const QuickShareLinkModal: React.FC<QuickShareLinkModalProps> = ({
  open,
  postId,
  slug,
  title,
  onClose,
}) => {
  const [campaign, setCampaign] = useState('');
  const [loading, setLoading] = useState(false);
  const [links, setLinks] = useState<KtnQuickPackLink[]>([]);
  const [copiedKey, setCopiedKey] = useState('');
  const [qrTargetUrl, setQrTargetUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSvg, setQrSvg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const origin =
    typeof window !== 'undefined' && /^https?:/i.test(window.location.origin)
      ? window.location.origin
      : 'https://khongtunhi.com';
  const cleanUrl = `${origin}/blog/${encodeURIComponent(slug)}`;

  const loadPack = async (campaignVal?: string) => {
    if (!slug) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await ktnApi.createQuickLinkPack({
        postId: postId || undefined,
        slug,
        title,
        campaign: campaignVal ?? campaign,
      });
      if (res?.ok && Array.isArray(res.links)) {
        setLinks(res.links);
        if (res.links[0]?.shortUrl && (Boolean(campaignVal) || !qrTargetUrl)) {
          setQrTargetUrl(res.links[0].shortUrl);
        }
      }
    } catch {
      setErrorMsg('Chưa tạo được link rút gọn lúc này. Bạn vẫn có thể sao chép link gốc bên trên.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && slug) {
      setQrTargetUrl(cleanUrl);
      void loadPack('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slug]);

  useEffect(() => {
    if (!open || !qrTargetUrl) return;
    let cancelled = false;
    import('qrcode')
      .then(async (QRCodeMod) => {
        const QRCode = QRCodeMod.default || QRCodeMod;
        const [png, svg] = await Promise.all([
          QRCode.toDataURL(qrTargetUrl, { width: 220, margin: 1 }),
          QRCode.toString(qrTargetUrl, { type: 'svg', width: 220, margin: 1 }),
        ]);
        if (!cancelled) {
          setQrDataUrl(png);
          setQrSvg(svg);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, qrTargetUrl]);

  if (!open) return null;

  const copyText = (text: string, key: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const gscInspectUrl = `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(
    `${origin}/`
  )}&url=${encodeURIComponent(cleanUrl)}`;

  const downloadQrPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `qr-${slug}.png`;
    a.click();
  };

  const downloadQrSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${slug}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      data-testid="quick-share-link-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-900/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Lấy link chia sẻ và dò nguồn khách 1 chạm"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div>
            <h2 className="text-base font-bold text-stone-900">Link chia sẻ & dò nguồn khách</h2>
            <p className="text-xs text-stone-500">Chép link theo từng kênh để hệ thống tự đếm khách đọc & điền tư vấn</p>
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
          {/* Link gốc chuẩn SEO */}
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-stone-700">Đường dẫn gốc chuẩn Google (Canonical)</span>
              <a
                href={gscInspectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline"
              >
                Gửi Google lập chỉ mục
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={cleanUrl}
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-base sm:text-xs text-stone-800"
              />
              <button
                type="button"
                onClick={() => copyText(cleanUrl, 'origin')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                {copiedKey === 'origin' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'origin' ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
          </div>

          {/* Tên chiến dịch tùy chọn */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="Tên đợt/chiến dịch (tuỳ chọn, vd: khai-giang-t9)"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-stone-400"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadPack(campaign)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-bold text-stone-800 cursor-pointer"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Tạo lại bộ link
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">{errorMsg}</p>
          )}

          {/* 5 link rút gọn /go/... theo kênh */}
          <div className="space-y-2">
            {links.map((item) => (
              <div
                key={item.code}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-stone-200 bg-white"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-stone-900">{item.label}</span>
                    <span className="text-[11px] text-stone-500">({item.clickCount} lượt bấm)</span>
                  </div>
                  <p className="text-xs text-stone-600 truncate font-mono mt-0.5">{item.shortUrl}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrTargetUrl(item.shortUrl)}
                    title="Tạo mã QR cho link này"
                    className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                      qrTargetUrl === item.shortUrl
                        ? 'border-stone-900 bg-stone-100 text-stone-900'
                        : 'border-stone-200 bg-white hover:bg-stone-50 text-stone-600'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(item.shortUrl, item.code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {copiedKey === item.code ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === item.code ? 'Đã chép' : 'Sao chép'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Mã QR tải về cho tờ rơi / slide / Zalo */}
          {qrDataUrl && (
            <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl border border-stone-200 bg-stone-50">
              <img
                src={qrDataUrl}
                alt="Mã QR bài viết"
                className="w-24 h-24 rounded-lg border border-stone-200 bg-white p-1"
              />
              <div className="flex-1 min-w-[180px] space-y-2">
                <p className="text-xs font-bold text-stone-900">Mã QR đang tạo cho:</p>
                <p className="text-[11px] text-stone-600 break-all font-mono">{qrTargetUrl}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadQrPng}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải ảnh PNG
                  </button>
                  <button
                    type="button"
                    onClick={downloadQrSvg}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải in ấn SVG
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end px-4 py-3 border-t border-stone-200 bg-stone-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
          >
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};
